/*
 * Copyright 2023 Nordeck IT + Consulting GmbH
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { getEnvironment } from '@matrix-widget-toolkit/mui';
import { MockedWidgetApi, mockWidgetApi } from '@matrix-widget-toolkit/testing';
import { firstValueFrom, Subject, take, toArray } from 'rxjs';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  Mocked,
  vi,
} from 'vitest';
import {
  mockCircleElement,
  mockEllipseElement,
  mockFrameElement,
  mockLineElement,
} from '../lib/testUtils';
import { mockWhiteboard } from '../lib/testUtils/matrixTestUtils';
import {
  CommunicationChannel,
  CommunicationChannelStatistics,
  Message,
  PeerConnectionStatistics,
} from './communication';
import {
  createWhiteboardDocument,
  Document,
  DocumentStatistics,
  generateAddElement,
  generateAddElements,
  generateAddSelectionGroup,
  generateAddSlide,
  generateInitializeSelectionGroup,
  generateMoveSlide,
  generateRemoveSlide,
  getNormalizedElementIds,
  getNormalizedSlideIds,
  getSlide,
  WhiteboardDocument,
  WhiteboardDocumentVersion,
} from './crdt';
import { WhiteboardDocumentExport } from './export';
import {
  MismatchedSnapshot,
  PresentationState,
  SynchronizedDocument,
} from './types';
import {
  findNewActiveSlideId,
  WhiteboardInstanceImpl,
} from './whiteboardInstanceImpl';
import { WhiteboardSlideInstanceImpl } from './whiteboardSlideInstanceImpl';

vi.mock('@matrix-widget-toolkit/mui', async () => ({
  ...(await vi.importActual<typeof import('@matrix-widget-toolkit/mui')>(
    '@matrix-widget-toolkit/mui',
  )),
  getEnvironment: vi.fn(),
}));

let widgetApi: MockedWidgetApi;

afterEach(() => widgetApi.stop());

beforeEach(() => {
  widgetApi = mockWidgetApi();
});

// createWhiteboardDocument() always contains a slide with this id
const slide0 = 'IN4h74suMiIAK4AVMAdl_';

describe('WhiteboardInstanceImpl', () => {
  let observeCommunicationStatisticsSubject: Subject<CommunicationChannelStatistics>;
  let observeIsLoadingSubject: Subject<boolean>;
  let observeMismatchedSnapshotSubject: Subject<MismatchedSnapshot | undefined>;
  let communicationChannel: Mocked<CommunicationChannel>;
  let messageSubject: Subject<Message>;
  let observeDocumentStatisticsSubject: Subject<DocumentStatistics>;
  let synchronizedDocument: Mocked<SynchronizedDocument<WhiteboardDocument>>;
  let document: Document<WhiteboardDocument>;

  beforeEach(async () => {
    vi.mocked(getEnvironment).mockImplementation(
      (_, defaultValue) => defaultValue,
    );

    observeCommunicationStatisticsSubject =
      new Subject<CommunicationChannelStatistics>();
    observeIsLoadingSubject = new Subject<boolean>();
    observeMismatchedSnapshotSubject = new Subject<
      MismatchedSnapshot | undefined
    >();
    observeDocumentStatisticsSubject = new Subject<DocumentStatistics>();
    messageSubject = new Subject<Message>();

    communicationChannel = {
      broadcastMessage: vi.fn(),
      observeMessages: vi.fn().mockReturnValue(messageSubject),
      getStatistics: vi.fn().mockReturnValue({
        localSession: {
          sessionId: 'own',
        },
        peerConnections: {},
      }),
      observeStatistics: vi
        .fn()
        .mockReturnValue(observeCommunicationStatisticsSubject),
      destroy: vi.fn(),
    };

    document = createWhiteboardDocument();

    synchronizedDocument = {
      getDocument: vi.fn().mockReturnValue(document),
      destroy: vi.fn(),
      observeDocumentStatistics: vi
        .fn()
        .mockReturnValue(observeDocumentStatisticsSubject),
      observeIsLoading: vi.fn().mockReturnValue(observeIsLoadingSubject),
      observeMismatchedSnapshot: vi
        .fn()
        .mockReturnValue(observeMismatchedSnapshotSubject),
      persist: vi.fn(),
    };
  });

  it('should create slide instances for all slides', () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    expect(whiteboardInstance.getSlide(slide0)).toBeInstanceOf(
      WhiteboardSlideInstanceImpl,
    );
  });

  it('should return the whiteboard id', () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    expect(whiteboardInstance.getWhiteboardId()).toBe('$event-id-0');
  });

  it('should add slide instances for added slides', () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const [changeFn, slideId] = generateAddSlide();
    document.performChange(changeFn);

    expect(whiteboardInstance.getSlide(slideId)).toBeInstanceOf(
      WhiteboardSlideInstanceImpl,
    );
  });

  it('should delete slide instances for removed slides', () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const destroySlideSpy = vi.spyOn(
      whiteboardInstance.getSlide(slide0) as WhiteboardSlideInstanceImpl,
      'destroy',
    );

    const changeFn = generateRemoveSlide(slide0);
    document.performChange(changeFn);

    expect(destroySlideSpy).toHaveBeenCalled();
    expect(() => whiteboardInstance.getSlide(slide0)).toThrow(
      'SlideId does not exist',
    );
  });

  it('should provide statistics of the communication channel', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    expect(whiteboardInstance.getWhiteboardStatistics()).toEqual({
      communicationChannel: {
        localSession: {
          sessionId: 'own',
        },
        peerConnections: {},
      },
    });

    const statistics = firstValueFrom(
      whiteboardInstance.observeWhiteboardStatistics(),
    );

    const peerConnectionStatistics: PeerConnectionStatistics = {
      remoteSessionId: 'other',
      remoteUserId: 'user',
      impolite: true,
      bytesReceived: 0,
      bytesSent: 0,
      packetsReceived: 0,
      packetsSent: 0,
      connectionState: 'connected',
      signalingState: 'stable',
      iceConnectionState: 'connected',
      iceGatheringState: 'complete',
    };

    observeCommunicationStatisticsSubject.next({
      localSession: {
        sessionId: 'own',
      },
      peerConnections: { key: peerConnectionStatistics },
      sessions: {},
    });

    expect(await statistics).toEqual({
      communicationChannel: {
        localSession: {
          sessionId: 'own',
        },
        peerConnections: { key: peerConnectionStatistics },
        sessions: {},
      },
    });
  });

  it('should provide statistics of the document', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    expect(whiteboardInstance.getWhiteboardStatistics()).toEqual({
      communicationChannel: {
        localSession: {
          sessionId: 'own',
        },
        peerConnections: {},
      },
    });

    const statistics = firstValueFrom(
      whiteboardInstance.observeWhiteboardStatistics(),
    );

    observeDocumentStatisticsSubject.next({
      contentSizeInBytes: 100,
      documentSizeInBytes: 200,
    });

    expect(await statistics).toEqual({
      communicationChannel: {
        localSession: {
          sessionId: 'own',
        },
        peerConnections: {},
      },
      document: {
        contentSizeInBytes: 100,
        documentSizeInBytes: 200,
      },
    });
  });

  it('should provide loading state of the document', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    expect(whiteboardInstance.isLoading()).toBe(true);

    const loading = firstValueFrom(
      whiteboardInstance.observeIsLoading().pipe(take(2), toArray()),
    );

    observeIsLoadingSubject.next(false);

    expect(await loading).toEqual([true, false]);
    expect(whiteboardInstance.isLoading()).toBe(false);
  });

  it('should merge a mismatched snapshot having older document version', async () => {
    const document1 = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    const persist = firstValueFrom(document1.observePersist());

    synchronizedDocument.getDocument.mockReturnValue(document1);

    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const mismatchedSnapshotDetails = firstValueFrom(
      whiteboardInstance
        .observeMismatchedSnapshotDetails()
        .pipe(take(3), toArray()),
    );

    const remoteDocument = createWhiteboardDocument(
      WhiteboardDocumentVersion.v0,
    );

    const ellipseElement = mockEllipseElement();
    const [addElement0] = generateAddElement(slide0, ellipseElement);
    remoteDocument.performChange(addElement0);

    observeMismatchedSnapshotSubject.next({
      documentVersion: remoteDocument.getDocumentVersion(),
      data: remoteDocument.store(),
    });

    whiteboardInstance.mergeMismatchedSnapshot();

    expect(whiteboardInstance.getMismatchedSnapshotDetails()).toBeUndefined();
    expect(await mismatchedSnapshotDetails).toEqual([
      undefined,
      { canUpdate: true },
      undefined,
    ]);

    expect(document1.getData().toJSON().slides[slide0].elementIds.length).toBe(
      2,
    );
    expect(
      document1.getData().toJSON().slides[slide0].frameElementIds?.length,
    ).toBe(1);

    await expect(persist).resolves.toEqual(document1);
  });

  it('should fail to merge a mismatched snapshot having newer document version', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const mismatchedSnapshotDetails = firstValueFrom(
      whiteboardInstance
        .observeMismatchedSnapshotDetails()
        .pipe(take(2), toArray()),
    );

    const remoteDocument = createWhiteboardDocument(
      WhiteboardDocumentVersion.v1,
    );
    observeMismatchedSnapshotSubject.next({
      documentVersion: remoteDocument.getDocumentVersion(),
      data: remoteDocument.store(),
    });

    expect(await mismatchedSnapshotDetails).toEqual([
      undefined,
      { canUpdate: false },
    ]);

    expect(() => whiteboardInstance.mergeMismatchedSnapshot()).toThrow(
      "Update generation failed: update from '1' to '0' is not implemented",
    );
  });

  it('should select the first slide of the whiteboard after the document was loaded initially', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    // initially, the whiteboard is initiated with the initial slide
    expect(whiteboardInstance.isLoading()).toBe(true);
    expect(whiteboardInstance.getActiveSlideId()).toBe(slide0);
    expect(whiteboardInstance.getActiveSlide()).toBeInstanceOf(
      WhiteboardSlideInstanceImpl,
    );

    // create a new document where new slide is added as the first slide
    // this simulates a document that is loaded from the element room
    const remoteDocument = createWhiteboardDocument();
    const [addSlideChangeFn, slide1] = generateAddSlide();
    const moveSlideChangeFn = generateMoveSlide(slide1, 0);
    remoteDocument.performChange((doc) => {
      addSlideChangeFn(doc);
      moveSlideChangeFn(doc);
    });
    synchronizedDocument.getDocument().mergeFrom(remoteDocument.store());

    // notify that the loading was successful
    observeIsLoadingSubject.next(false);

    // now the first slide of the updated document should be selected
    expect(whiteboardInstance.isLoading()).toBe(false);
    expect(whiteboardInstance.getActiveSlideId()).toBe(slide1);
  });

  it('should add a new slide', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const slide1 = whiteboardInstance.addSlide();

    expect(whiteboardInstance.getSlide(slide1)).toBeDefined();
  });

  it('should add a new slide at index', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const slide1 = whiteboardInstance.addSlide();
    const slide2 = whiteboardInstance.addSlide(1);

    expect(whiteboardInstance.getSlideIds()).toEqual([slide0, slide2, slide1]);
  });

  it('should add new slides between existing slides', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const slide1 = whiteboardInstance.addSlide();
    const slide2 = whiteboardInstance.addSlide();
    const newSlide1 = whiteboardInstance.addSlide(1);
    const newSlide3 = whiteboardInstance.addSlide(3);

    expect(whiteboardInstance.getSlideIds()).toEqual([
      slide0,
      newSlide1,
      slide1,
      newSlide3,
      slide2,
    ]);
  });

  it('should duplicate a slide', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const slide1 = whiteboardInstance.duplicateSlide(slide0);

    expect(whiteboardInstance.getSlide(slide1)).toBeDefined();
  });

  it('should move a slide', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const slide1 = whiteboardInstance.addSlide();
    const slide2 = whiteboardInstance.addSlide();

    expect(whiteboardInstance.getSlideIds()).toEqual([slide0, slide1, slide2]);

    whiteboardInstance.moveSlide(slide1, 0);

    expect(whiteboardInstance.getSlideIds()).toEqual([slide1, slide0, slide2]);
  });

  it('should remove a slide', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const slide1 = whiteboardInstance.addSlide();
    const slide2 = whiteboardInstance.addSlide();

    expect(whiteboardInstance.getSlideIds()).toEqual([slide0, slide1, slide2]);

    const destroySlideSpy = vi.spyOn(
      whiteboardInstance.getSlide(slide1) as WhiteboardSlideInstanceImpl,
      'destroy',
    );

    whiteboardInstance.removeSlide(slide1);

    expect(destroySlideSpy).toHaveBeenCalled();
    expect(whiteboardInstance.getSlideIds()).toEqual([slide0, slide2]);
  });

  it('should focus on slide', () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    whiteboardInstance.focusOn(slide0);

    expect(communicationChannel.broadcastMessage).toHaveBeenCalledWith(
      'net.nordeck.whiteboard.focus_on',
      { slideId: slide0 },
      { reliable: true },
    );
  });

  it('should observe focus on messages and focus slide', () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const slide1 = whiteboardInstance.addSlide();

    messageSubject.next({
      type: 'net.nordeck.whiteboard.focus_on',
      content: { slideId: slide1 },
      senderSessionId: 'session-id',
      senderUserId: '@another-user-id:example.com',
    });

    expect(whiteboardInstance.getActiveSlideId()).toBe(slide1);
  });

  it('should throw if slide does not exist', () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    expect(() => whiteboardInstance.getSlide('not-exists')).toThrow(
      'SlideId does not exist',
    );
  });

  it('should observe all slide ids', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const slideIds = firstValueFrom(
      whiteboardInstance.observeSlideIds().pipe(take(2), toArray()),
    );

    const slide1 = whiteboardInstance.addSlide();

    expect(await slideIds).toEqual([[slide0], [slide0, slide1]]);
  });

  it('should select the first slide as active slide', () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    expect(whiteboardInstance.getActiveSlideId()).toEqual(slide0);
  });

  it('should deselect the active slide when removed', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const observedActiveSlides = firstValueFrom(
      whiteboardInstance.observeActiveSlideId().pipe(take(2), toArray()),
    );

    const slide1 = whiteboardInstance.addSlide();
    whiteboardInstance.removeSlide(slide0);

    expect(whiteboardInstance.getActiveSlideId()).toEqual(slide1);
    expect(await observedActiveSlides).toEqual([slide0, slide1]);
  });

  it('should switch a specific slide', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const observedActiveSlides = firstValueFrom(
      whiteboardInstance.observeActiveSlideId().pipe(take(2), toArray()),
    );

    const slide1 = whiteboardInstance.addSlide();
    whiteboardInstance.setActiveSlideId('not-exists');
    whiteboardInstance.setActiveSlideId(slide1);

    expect(whiteboardInstance.getActiveSlideId()).toEqual(slide1);
    expect(await observedActiveSlides).toEqual([slide0, slide1]);
  });

  it('should switch a specific active frame', async () => {
    const document1 = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    synchronizedDocument.getDocument.mockReturnValue(document1);

    vi.mocked(getEnvironment).mockImplementation((name, defaultValue) =>
      name === 'REACT_APP_INFINITE_CANVAS' ? 'true' : defaultValue,
    );

    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const observedActiveFrameElements = firstValueFrom(
      whiteboardInstance.observeActiveFrameElementId().pipe(take(3), toArray()),
    );

    observeIsLoadingSubject.next(false);

    const slideInstance = whiteboardInstance.getSlide(slide0);
    const frameId1 = slideInstance.addElement(mockFrameElement());
    whiteboardInstance.setActiveFrameElementId('not-exists');
    whiteboardInstance.setActiveFrameElementId(frameId1);

    expect(whiteboardInstance.getActiveFrameElementId()).toEqual(frameId1);

    whiteboardInstance.setActiveFrameElementId(undefined);
    expect(whiteboardInstance.getActiveFrameElementId()).toBeUndefined();

    expect(await observedActiveFrameElements).toEqual([
      undefined,
      frameId1,
      undefined,
    ]);
  });

  it('should reset active element selection when selecting a slide', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const slide1 = whiteboardInstance.addSlide();
    const slideInstance = whiteboardInstance.getSlide(slide1);
    const element0 = slideInstance.addElement(mockLineElement());
    whiteboardInstance.getSlide(slide1).setActiveElementId(element0);

    whiteboardInstance.setActiveSlideId(slide1);

    expect(whiteboardInstance.getSlide(slide1).getActiveElementIds()).toEqual(
      [],
    );
  });

  it('should reset active element selection when switching a frame', () => {
    const document1 = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    synchronizedDocument.getDocument.mockReturnValue(document1);

    vi.mocked(getEnvironment).mockImplementation((name, defaultValue) =>
      name === 'REACT_APP_INFINITE_CANVAS' ? 'true' : defaultValue,
    );

    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    observeIsLoadingSubject.next(false);

    const slideInstance = whiteboardInstance.getSlide(slide0);
    const element0 = slideInstance.addElement(mockLineElement());
    const frameId1 = slideInstance.addElement(mockFrameElement());
    slideInstance.setActiveElementId(element0);

    whiteboardInstance.setActiveFrameElementId(frameId1);

    expect(slideInstance.getActiveElementIds()).toEqual([]);
  });

  it('should undo and redo change', () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const slideInstance = whiteboardInstance.getSlide(slide0);
    const element0 = slideInstance.addElement(mockLineElement());
    expect(slideInstance.getElementIds()).toEqual([element0]);

    whiteboardInstance.undo();
    expect(slideInstance.getElementIds()).toEqual([]);

    whiteboardInstance.redo();
    expect(slideInstance.getElementIds()).toEqual([element0]);
  });

  it('should undo change and restore the selected slide and element', () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    // prepare a new slide
    const slide1 = whiteboardInstance.addSlide();
    const slide1Instance = whiteboardInstance.getSlide(slide1);
    whiteboardInstance.setActiveSlideId(slide1);
    const element0 = slide1Instance.addElement(mockLineElement());
    slide1Instance.setActiveElementId(element0);

    // change the element and switch back to slide0
    slide1Instance.updateElement(element0, { strokeColor: '#ff0000' });
    slide1Instance.setActiveElementId(undefined);
    whiteboardInstance.setActiveSlideId(slide0);

    // delete slide 0
    whiteboardInstance.removeSlide(slide0);

    expect(whiteboardInstance.getSlideIds()).toEqual([slide1]);
    expect(whiteboardInstance.getActiveSlideId()).toEqual(slide1);
    expect(slide1Instance.getActiveElementIds()).toEqual([]);

    whiteboardInstance.undo();

    expect(whiteboardInstance.getSlideIds()).toEqual([slide0, slide1]);
    expect(whiteboardInstance.getActiveSlideId()).toEqual(slide0);
    expect(whiteboardInstance.getSlide(slide0).getActiveElementIds()).toEqual(
      [],
    );
    expect(slide1Instance.getActiveElementIds()).toEqual([]);
    expect(slide1Instance.getElement(element0)).toMatchObject({
      strokeColor: '#ff0000',
    });

    whiteboardInstance.undo();

    expect(whiteboardInstance.getSlideIds()).toEqual([slide0, slide1]);
    expect(whiteboardInstance.getActiveSlideId()).toEqual(slide1);
    expect(slide1Instance.getActiveElementIds()).toEqual([element0]);
    expect(slide1Instance.getElement(element0)).toMatchObject({
      strokeColor: '#ffffff',
    });
  });

  it('should observe undo redo state', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const undoRedoStates = firstValueFrom(
      whiteboardInstance.observeUndoRedoState().pipe(take(4), toArray()),
    );

    const slide1 = whiteboardInstance.addSlide();
    expect(whiteboardInstance.getSlideIds()).toEqual([slide0, slide1]);

    whiteboardInstance.undo();
    expect(whiteboardInstance.getSlideIds()).toEqual([slide0]);

    whiteboardInstance.redo();
    expect(whiteboardInstance.getSlideIds()).toEqual([slide0, slide1]);

    expect(await undoRedoStates).toEqual([
      { canUndo: false, canRedo: false }, // at start
      { canUndo: true, canRedo: false }, // after add slide
      { canUndo: false, canRedo: true }, // after undo
      { canUndo: true, canRedo: false }, // after redo
    ]);
  });

  it('should export', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    expect(await whiteboardInstance.export(widgetApi)).toEqual({
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [{ elements: [] }],
      },
    });
  });

  it('should export a mismatched snapshot if received', async () => {
    const document1 = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    synchronizedDocument.getDocument.mockReturnValue(document1);

    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const remoteDocument = createWhiteboardDocument(
      WhiteboardDocumentVersion.v0,
    );

    const ellipseElement = mockEllipseElement();
    const [addElement0] = generateAddElement(slide0, ellipseElement);
    remoteDocument.performChange(addElement0);

    observeMismatchedSnapshotSubject.next({
      documentVersion: remoteDocument.getDocumentVersion(),
      data: remoteDocument.store(),
    });

    expect(await whiteboardInstance.export(widgetApi)).toEqual({
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [{ elements: [mockEllipseElement()] }],
      },
    });
  });

  it('should import', () => {
    const exportDocument: WhiteboardDocumentExport = {
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          {
            elements: [mockCircleElement()],
          },
        ],
      },
    };

    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    whiteboardInstance.import(exportDocument);

    const doc = document.getData();

    const [slide0] = getNormalizedSlideIds(doc);

    const [slide0Element0] = getNormalizedElementIds(doc, slide0);

    expect(document.getData().toJSON()).toEqual({
      slides: {
        [slide0]: {
          elements: {
            [slide0Element0]: mockCircleElement(),
          },
          elementIds: [slide0Element0],
          selectionGroups: {},
        },
      },
      slideIds: [slide0],
    });
  });

  it('should import initial whiteboard export into document with frames version', () => {
    const document1 = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    synchronizedDocument.getDocument.mockReturnValue(document1);

    const exportDocument: WhiteboardDocumentExport = {
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          {
            elements: [mockCircleElement()],
          },
        ],
      },
    };

    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    whiteboardInstance.import(exportDocument);

    expect(document1.getData().toJSON().slides[slide0].elementIds.length).toBe(
      2,
    );
    expect(
      document1.getData().toJSON().slides[slide0].frameElementIds?.length,
    ).toBe(1);
  });

  it('should close observables on destroy', async () => {
    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const statistics = firstValueFrom(
      whiteboardInstance.observeWhiteboardStatistics().pipe(toArray()),
    );
    const slideIds = firstValueFrom(
      whiteboardInstance.observeSlideIds().pipe(toArray()),
    );
    const activeSlideId = firstValueFrom(
      whiteboardInstance.observeActiveSlideId().pipe(toArray()),
    );
    const activeFrameElementId = firstValueFrom(
      whiteboardInstance.observeActiveFrameElementId().pipe(toArray()),
    );
    const destroySlideSpy = vi.spyOn(
      whiteboardInstance.getSlide(slide0) as WhiteboardSlideInstanceImpl,
      'destroy',
    );
    const undoRedoState = firstValueFrom(
      whiteboardInstance.observeUndoRedoState().pipe(toArray()),
    );
    const presentationManager = whiteboardInstance.getPresentationManager();

    const presentationState: Promise<PresentationState[]> = presentationManager
      ? firstValueFrom(
          presentationManager?.observePresentationState().pipe(toArray()),
        )
      : Promise.resolve([]);

    whiteboardInstance.destroy();

    expect(await statistics).toEqual([]);
    expect(await slideIds).toEqual([[slide0]]);
    expect(await activeSlideId).toEqual([slide0]);
    expect(await activeFrameElementId).toEqual([undefined]);
    expect(await undoRedoState).toEqual([{ canUndo: false, canRedo: false }]);
    expect(await presentationState).toEqual([{ type: 'idle' }]);

    expect(synchronizedDocument.destroy).toHaveBeenCalled();
    expect(communicationChannel.destroy).toHaveBeenCalled();

    expect(destroySlideSpy).toHaveBeenCalled();
  });

  it('should sort the frames of the document after it was loaded initially', () => {
    // frameElementIds only exist in v1 documents
    document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
    synchronizedDocument.getDocument.mockReturnValue(document);

    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    // simulate a loaded document where frames are mixed with other elements
    const slide = whiteboardInstance.getSlide(slide0);
    const [addElementsChangeFn, [line0, frame0, line1, frame1]] =
      generateAddElements(slide0, [
        mockLineElement(),
        mockFrameElement(),
        mockLineElement(),
        mockFrameElement(),
      ]);
    document.performChange(addElementsChangeFn);

    expect(whiteboardInstance.isLoading()).toBe(true);
    expect(slide.getElementIds()).toEqual([line0, frame0, line1, frame1]);

    observeIsLoadingSubject.next(false);

    expect(whiteboardInstance.isLoading()).toBe(false);
    expect(slide.getElementIds()).toEqual([frame0, frame1, line0, line1]);
  });

  it('should clear the undo manager after the frames were sorted', async () => {
    // frameElementIds only exist in v1 documents
    document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
    synchronizedDocument.getDocument.mockReturnValue(document);

    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const undoRedoStates = firstValueFrom(
      whiteboardInstance.observeUndoRedoState().pipe(take(3), toArray()),
    );

    // simulate a loaded document where a frame is behind another element
    const [addElementsChangeFn] = generateAddElements(slide0, [
      mockLineElement(),
      mockFrameElement(),
    ]);
    document.performChange(addElementsChangeFn);

    observeIsLoadingSubject.next(false);

    expect(await undoRedoStates).toEqual([
      { canUndo: false, canRedo: false }, // at start
      { canUndo: true, canRedo: false }, // after add elements
      { canUndo: false, canRedo: false }, // after sort and clear
    ]);
  });

  it('should not change the order if the frames are already sorted after the document was loaded initially', () => {
    // frameElementIds only exist in v1 documents
    document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
    synchronizedDocument.getDocument.mockReturnValue(document);

    const whiteboardInstance = new WhiteboardInstanceImpl(
      synchronizedDocument,
      communicationChannel,
      mockWhiteboard(),
      '@user-id:example.com',
    );

    const slide = whiteboardInstance.getSlide(slide0);
    const [addElementsChangeFn, [frame0, line0, line1]] = generateAddElements(
      slide0,
      [mockFrameElement(), mockLineElement(), mockLineElement()],
    );
    document.performChange(addElementsChangeFn);

    observeIsLoadingSubject.next(false);

    expect(slide.getElementIds()).toEqual([frame0, line0, line1]);
  });

  describe('selection groups', () => {
    beforeEach(() => {
      // infinite canvas: a single slide with frames
      document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      synchronizedDocument.getDocument.mockReturnValue(document);
    });

    it('should initialize missing selection groups after the document was loaded initially', () => {
      new WhiteboardInstanceImpl(
        synchronizedDocument,
        communicationChannel,
        mockWhiteboard(),
        '@user-id:example.com',
      );

      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toBeUndefined();

      observeIsLoadingSubject.next(false);

      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({});
    });

    it('should clear the undo manager after the selection groups were initialized', async () => {
      const whiteboardInstance = new WhiteboardInstanceImpl(
        synchronizedDocument,
        communicationChannel,
        mockWhiteboard(),
        '@user-id:example.com',
      );

      const undoRedoStates = firstValueFrom(
        whiteboardInstance.observeUndoRedoState().pipe(take(3), toArray()),
      );

      // simulate a loaded document without selection groups
      const [addElementChangeFn] = generateAddElement(
        slide0,
        mockLineElement(),
      );
      document.performChange(addElementChangeFn);

      observeIsLoadingSubject.next(false);

      expect(await undoRedoStates).toEqual([
        { canUndo: false, canRedo: false }, // at start
        { canUndo: true, canRedo: false }, // after add element
        { canUndo: false, canRedo: false }, // after initialize and clear
      ]);
    });

    it('should clean up too small selection groups after the document was loaded initially', () => {
      new WhiteboardInstanceImpl(
        synchronizedDocument,
        communicationChannel,
        mockWhiteboard(),
        '@user-id:example.com',
      );

      // simulate a loaded document with
      // group0 valid
      // group1 bad selection group with 1 member (will get purged)
      const [addElementsChangeFn, [line0, line1, line2]] = generateAddElements(
        slide0,
        [mockLineElement(), mockLineElement(), mockLineElement()],
      );
      document.performChange(addElementsChangeFn);
      document.performChange(generateInitializeSelectionGroup(slide0));
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        line0,
        line1,
      ]);
      document.performChange(addGroup0);
      const [addGroup1, group1] = generateAddSelectionGroup(slide0, [line2]);
      document.performChange(addGroup1);

      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ [group0]: [line0, line1], [group1]: [line2] });

      observeIsLoadingSubject.next(false);

      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ [group0]: [line0, line1] });
    });

    it('should clear the undo manager after the selection groups were cleaned up', async () => {
      const whiteboardInstance = new WhiteboardInstanceImpl(
        synchronizedDocument,
        communicationChannel,
        mockWhiteboard(),
        '@user-id:example.com',
      );

      const undoRedoStates = firstValueFrom(
        whiteboardInstance.observeUndoRedoState().pipe(take(3), toArray()),
      );

      // simulate a loaded document with a too small selection group
      document.performChange(generateInitializeSelectionGroup(slide0));
      const [addGroupChangeFn] = generateAddSelectionGroup(slide0, []);
      document.performChange(addGroupChangeFn);

      observeIsLoadingSubject.next(false);

      expect(await undoRedoStates).toEqual([
        { canUndo: false, canRedo: false }, // at start
        { canUndo: true, canRedo: false }, // after add selection group
        { canUndo: false, canRedo: false }, // after clean up and clear
      ]);
    });

    it('should not change valid selection groups after the document was loaded initially', async () => {
      const whiteboardInstance = new WhiteboardInstanceImpl(
        synchronizedDocument,
        communicationChannel,
        mockWhiteboard(),
        '@user-id:example.com',
      );

      const [addElementsChangeFn, [line0, line1]] = generateAddElements(
        slide0,
        [mockLineElement(), mockLineElement()],
      );
      document.performChange(addElementsChangeFn);
      document.performChange(generateInitializeSelectionGroup(slide0));
      const [addGroupChangeFn, group0] = generateAddSelectionGroup(slide0, [
        line0,
        line1,
      ]);
      document.performChange(addGroupChangeFn);

      observeIsLoadingSubject.next(false);

      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ [group0]: [line0, line1] });
      // nothing changed, so the undo manager is not cleared
      expect(
        await firstValueFrom(whiteboardInstance.observeUndoRedoState()),
      ).toEqual({ canUndo: true, canRedo: false });
    });
  });
});

describe('findNewActiveSlideId', () => {
  it('should keep selected slide', () => {
    expect(
      findNewActiveSlideId(
        'slide-1',
        ['slide-0', 'slide-1'],
        ['slide-0', 'slide-1'],
      ),
    ).toEqual('slide-1');
  });

  it('should select first slide', () => {
    expect(
      findNewActiveSlideId(
        undefined,
        ['slide-0', 'slide-1'],
        ['slide-0', 'slide-1'],
      ),
    ).toEqual('slide-0');
  });

  it('should handle no slides', () => {
    expect(findNewActiveSlideId(undefined, [], [])).toBeUndefined();
  });

  it('should handle removed slide', () => {
    expect(
      findNewActiveSlideId(
        'slide-1',
        ['slide-0', 'slide-2', 'slide-3'],
        ['slide-0', 'slide-1', 'slide-2', 'slide-3'],
      ),
    ).toEqual('slide-2');
  });

  it('should handle if last slide is removed', () => {
    expect(
      findNewActiveSlideId('slide-1', ['slide-0'], ['slide-0', 'slide-1']),
    ).toEqual('slide-0');
  });
});
