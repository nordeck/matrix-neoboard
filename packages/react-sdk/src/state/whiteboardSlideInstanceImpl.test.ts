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

import { nanoid } from '@reduxjs/toolkit';
import { waitFor } from '@testing-library/react';
import { last } from 'lodash';
import { firstValueFrom, skip, Subject, take, toArray } from 'rxjs';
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
  mockEllipseElement,
  mockFrameElement,
  mockLineElement,
  mockRectangleElement,
} from '../lib/testUtils';
import {
  CommunicationChannel,
  CommunicationChannelStatistics,
  Message,
} from './communication';
import {
  createWhiteboardDocument,
  Document,
  generateAddElement,
  generateAddElements,
  generateAddSelectionGroup,
  generateRemoveElement,
  getSlide,
  getSlideLock,
  WhiteboardDocument,
  WhiteboardDocumentVersion,
} from './crdt';
import { Elements } from './types';
import { WhiteboardSlideInstanceImpl } from './whiteboardSlideInstanceImpl';

const slide0 = 'IN4h74suMiIAK4AVMAdl_';

vi.mock('@reduxjs/toolkit', async () => ({
  ...(await vi.importActual<typeof import('@reduxjs/toolkit')>(
    '@reduxjs/toolkit',
  )),
  nanoid: vi.fn(),
}));

beforeEach(() => {
  let count = 0;
  vi.mocked(nanoid).mockImplementation(() => `mock-nanoid-${count++}`);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('WhiteboardSlideInstanceImpl', () => {
  const observeStatisticsSubject =
    new Subject<CommunicationChannelStatistics>();
  let messageChannel: Subject<Message>;
  let communicationChannel: Mocked<CommunicationChannel>;
  let document: Document<WhiteboardDocument>;
  let slideInstance: WhiteboardSlideInstanceImpl;

  beforeEach(async () => {
    messageChannel = new Subject<Message>();
    communicationChannel = {
      broadcastMessage: vi.fn(),
      observeMessages: vi.fn().mockReturnValue(messageChannel),
      getStatistics: vi.fn().mockReturnValue({
        localSession: {
          sessionId: 'own',
        },
        peerConnections: {},
      }),
      observeStatistics: vi.fn().mockReturnValue(observeStatisticsSubject),
      destroy: vi.fn(),
    };

    document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    slideInstance = new WhiteboardSlideInstanceImpl(
      communicationChannel,
      slide0,
      document,
      '@user-id:example.com',
    );
  });

  it('should lock slide', () => {
    slideInstance.lockSlide();

    expect(getSlideLock(document.getData(), slide0)).toEqual({
      userId: '@user-id:example.com',
    });
    expect(slideInstance.isLocked()).toEqual(true);
  });

  it('should unlock a slide', () => {
    slideInstance.lockSlide();
    slideInstance.unlockSlide();

    expect(slideInstance.isLocked()).toEqual(false);
  });

  it('should add element and select it as active element', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);

    expect(slideInstance.getElement(element0)).toEqual(element);
    expect(slideInstance.getActiveElementId()).toEqual(element0);
  });

  it('should delete connection data when shape element is added', () => {
    const element = mockEllipseElement({ connectedPaths: ['element-id-1'] });
    const element0 = slideInstance.addElement(element);

    expect(slideInstance.getElement(element0)).toEqual(mockEllipseElement());
    expect(slideInstance.getActiveElementId()).toEqual(element0);
  });

  it('should delete attach frame data when line element is added', () => {
    const element = mockLineElement({ attachedFrame: 'frame-id-1' });
    const element0 = slideInstance.addElement(element);

    expect(slideInstance.getElement(element0)).toEqual(mockLineElement());
    expect(slideInstance.getActiveElementId()).toEqual(element0);
  });

  it('should add shape element and attach to existing frame element', () => {
    const frameElement1 = mockFrameElement();
    const frameElementId1 = slideInstance.addElement(frameElement1);

    const shapeElement = mockRectangleElement({
      attachedFrame: frameElementId1,
    });
    const shapeElementId = slideInstance.addShapeElementAndAttach(shapeElement);

    expect(slideInstance.getElement(shapeElementId)).toEqual(shapeElement);
    expect(slideInstance.getElement(frameElementId1)).toEqual({
      ...frameElement1,
      attachedElements: [shapeElementId],
    });
    expect(slideInstance.getActiveElementId()).toEqual(shapeElementId);
  });

  it('should add frames and elements', () => {
    const frameElement1 = mockFrameElement();
    const frameElementId1 = slideInstance.addElement(frameElement1);
    const frameElement2 = mockFrameElement();
    const frameElementId2 = slideInstance.addElement(frameElement2);

    const shapeElement = mockRectangleElement();
    const shapeElementId = slideInstance.addElement(shapeElement);

    slideInstance.updateElements([
      {
        elementId: frameElementId2,
        patch: {
          attachedElements: [shapeElementId],
        },
      },
      {
        elementId: shapeElementId,
        patch: {
          attachedFrame: frameElementId2,
        },
      },
    ]);

    expect(slideInstance.getFrameElements()).toEqual({
      [frameElementId1]: frameElement1,
      [frameElementId2]: {
        ...frameElement2,
        attachedElements: [shapeElementId],
      },
    });
    expect(slideInstance.getElementIds()).toEqual([
      frameElementId1,
      frameElementId2,
      shapeElementId,
    ]);
    expect(slideInstance.getFrameElementIds()).toEqual([
      frameElementId1,
      frameElementId2,
    ]);
  });

  it('should add shape element and filter out unknown frame', () => {
    const shapeElement = mockRectangleElement({
      attachedFrame: 'unknown-frame-id',
    });
    const shapeElementId = slideInstance.addShapeElementAndAttach(shapeElement);

    expect(slideInstance.getElement(shapeElementId)).toEqual({
      ...shapeElement,
      attachedFrame: undefined,
    });
    expect(slideInstance.getActiveElementId()).toEqual(shapeElementId);
  });

  it('should add line element and connect to existing shape elements', () => {
    const elementShape1 = mockRectangleElement();
    const elementShapeId1 = slideInstance.addElement(elementShape1);
    const elementShape2 = mockRectangleElement();
    const elementShapeId2 = slideInstance.addElement(elementShape2);

    const elementLine = mockLineElement({
      connectedElementStart: elementShapeId1,
      connectedElementEnd: elementShapeId2,
    });
    const elementLineId = slideInstance.addPathElementAndRelate(elementLine);

    expect(slideInstance.getElement(elementLineId)).toEqual({
      ...elementLine,
      connectedElementStart: elementShapeId1,
      connectedElementEnd: elementShapeId2,
    });
    expect(slideInstance.getElement(elementShapeId1)).toEqual({
      ...elementShape1,
      connectedPaths: [elementLineId],
    });
    expect(slideInstance.getElement(elementShapeId2)).toEqual({
      ...elementShape2,
      connectedPaths: [elementLineId],
    });
    expect(slideInstance.getActiveElementId()).toEqual(elementLineId);
  });

  it('should add line element and connect to existing shape element and filter out unknown connection start', () => {
    const elementShape1 = mockRectangleElement();
    const elementShapeId1 = slideInstance.addElement(elementShape1);

    const elementLine = mockLineElement({
      connectedElementStart: elementShapeId1,
      connectedElementEnd: 'unknown-id-1',
    });
    const elementLineId = slideInstance.addPathElementAndRelate(elementLine);

    expect(slideInstance.getElement(elementLineId)).toEqual(
      mockLineElement({
        connectedElementStart: elementShapeId1,
      }),
    );
    expect(slideInstance.getElement(elementShapeId1)).toEqual({
      ...elementShape1,
      connectedPaths: [elementLineId],
    });
    expect(slideInstance.getActiveElementId()).toEqual(elementLineId);
  });

  it('should add line element and connect to existing shape element and filter out unknown connection end', () => {
    const elementShape1 = mockRectangleElement();
    const elementShapeId1 = slideInstance.addElement(elementShape1);

    const elementLine = mockLineElement({
      connectedElementStart: 'unknown-id-1',
      connectedElementEnd: elementShapeId1,
    });
    const elementLineId = slideInstance.addPathElementAndRelate(elementLine);

    expect(slideInstance.getElement(elementLineId)).toEqual(
      mockLineElement({
        connectedElementEnd: elementShapeId1,
      }),
    );
    expect(slideInstance.getElement(elementShapeId1)).toEqual({
      ...elementShape1,
      connectedPaths: [elementLineId],
    });
    expect(slideInstance.getActiveElementId()).toEqual(elementLineId);
  });

  it('should add line and shape elements and connect', () => {
    const elementLine = mockLineElement();
    const elementLineId = slideInstance.addElement(elementLine);
    const elementShape = mockRectangleElement();
    const elementShapeId = slideInstance.addElement(elementShape);

    slideInstance.updateElements([
      {
        elementId: elementLineId,
        patch: {
          connectedElementStart: elementShapeId,
        },
      },
      {
        elementId: elementShapeId,
        patch: {
          connectedPaths: [elementLineId],
        },
      },
    ]);

    expect(slideInstance.getElement(elementLineId)).toEqual({
      ...elementLine,
      connectedElementStart: elementShapeId,
    });
    expect(slideInstance.getElement(elementShapeId)).toEqual({
      ...elementShape,
      connectedPaths: [elementLineId],
    });
  });

  it('should add line element and attach to existing frame element', () => {
    const frameElement1 = mockFrameElement();
    const frameElementId1 = slideInstance.addElement(frameElement1);

    const lineElement = mockLineElement({
      attachedFrame: frameElementId1,
    });
    const lineElementId = slideInstance.addPathElementAndRelate(lineElement);

    expect(slideInstance.getElement(lineElementId)).toEqual(lineElement);
    expect(slideInstance.getElement(frameElementId1)).toEqual({
      ...frameElement1,
      attachedElements: [lineElementId],
    });
    expect(slideInstance.getActiveElementId()).toEqual(lineElementId);
  });

  it('should add line element and filter out unknown frame', () => {
    const lineElement = mockLineElement({
      attachedFrame: 'unknown-frame-id',
    });
    const lineElementId = slideInstance.addPathElementAndRelate(lineElement);

    expect(slideInstance.getElement(lineElementId)).toEqual({
      ...lineElement,
      attachedFrame: undefined,
    });
    expect(slideInstance.getActiveElementId()).toEqual(lineElementId);
  });

  it('should add elements and select them as active elements', () => {
    const element0 = mockEllipseElement();
    const element1 = mockLineElement();
    const elementIds = slideInstance.addElements([element0, element1]);

    expect(slideInstance.getElement(elementIds[0])).toEqual(element0);
    expect(slideInstance.getElement(elementIds[1])).toEqual(element1);
    expect(slideInstance.getActiveElementIds()).toEqual(elementIds);
  });

  it('should add elements without connections and select them as active elements', () => {
    const element0 = mockEllipseElement();
    const element1 = mockLineElement();

    const elements: Elements = {
      [`element-id-0`]: element0,
      [`element-id-1`]: element1,
    };

    const elementIds = slideInstance.addElementsWithRelations(elements);
    expect(elementIds).toEqual(['mock-nanoid-0', 'mock-nanoid-1']);

    expect(slideInstance.getElements(elementIds)).toEqual({
      [`mock-nanoid-0`]: element0,
      [`mock-nanoid-1`]: element1,
    });
    expect(slideInstance.getActiveElementIds()).toEqual(elementIds);
  });

  it('should add connected elements and select them as active elements', () => {
    const element0 = mockEllipseElement();
    const element1 = mockLineElement({
      connectedElementStart: 'element-id-2',
      connectedElementEnd: 'element-id-3',
    });
    const element2 = mockEllipseElement({ connectedPaths: ['element-id-1'] });
    const element3 = mockEllipseElement({ connectedPaths: ['element-id-1'] });

    const elements: Elements = {
      [`element-id-0`]: element0,
      [`element-id-1`]: element1,
      [`element-id-2`]: element2,
      [`element-id-3`]: element3,
    };

    const elementIds = slideInstance.addElementsWithRelations(elements);
    expect(elementIds).toEqual([
      'mock-nanoid-0',
      'mock-nanoid-1',
      'mock-nanoid-2',
      'mock-nanoid-3',
    ]);

    expect(slideInstance.getElements(elementIds)).toEqual({
      [`mock-nanoid-0`]: element0,
      [`mock-nanoid-1`]: mockLineElement({
        connectedElementStart: 'mock-nanoid-2',
        connectedElementEnd: 'mock-nanoid-3',
      }),
      [`mock-nanoid-2`]: mockEllipseElement({
        connectedPaths: ['mock-nanoid-1'],
      }),
      [`mock-nanoid-3`]: mockEllipseElement({
        connectedPaths: ['mock-nanoid-1'],
      }),
    });
    expect(slideInstance.getActiveElementIds()).toEqual(elementIds);
  });

  it('should add connected elements and filter out unknown connection data and select them as active elements', () => {
    const element0 = mockEllipseElement();
    const element1 = mockLineElement({
      connectedElementStart: 'unknown-id-1',
      connectedElementEnd: 'element-id-3',
    });
    const element2 = mockEllipseElement({ connectedPaths: ['unknown-id-2'] });
    const element3 = mockEllipseElement({ connectedPaths: ['element-id-1'] });

    const elements: Elements = {
      [`element-id-0`]: element0,
      [`element-id-1`]: element1,
      [`element-id-2`]: element2,
      [`element-id-3`]: element3,
    };

    const elementIds = slideInstance.addElementsWithRelations(elements);
    expect(elementIds).toEqual([
      'mock-nanoid-0',
      'mock-nanoid-1',
      'mock-nanoid-2',
      'mock-nanoid-3',
    ]);

    expect(slideInstance.getElements(elementIds)).toEqual({
      [`mock-nanoid-0`]: element0,
      [`mock-nanoid-1`]: mockLineElement({
        connectedElementEnd: 'mock-nanoid-3',
      }),
      [`mock-nanoid-2`]: mockEllipseElement(),
      [`mock-nanoid-3`]: mockEllipseElement({
        connectedPaths: ['mock-nanoid-1'],
      }),
    });
    expect(slideInstance.getActiveElementIds()).toEqual(elementIds);
  });

  it('should add frame with attached elements and select them as active elements', () => {
    const frameElement = mockFrameElement({
      attachedElements: ['element-id-1', 'element-id-2'],
    });
    const shapeElement = mockRectangleElement({
      attachedFrame: 'element-id-0',
    });
    const lineElement = mockLineElement({
      attachedFrame: 'element-id-0',
    });

    const elementIds = slideInstance.addElementsWithRelations({
      'element-id-0': frameElement,
      'element-id-1': shapeElement,
      'element-id-2': lineElement,
    });
    expect(elementIds).toEqual([
      'mock-nanoid-0',
      'mock-nanoid-1',
      'mock-nanoid-2',
    ]);
    const [frameElementId, shapeElementId, lineElementId] = elementIds;

    expect(slideInstance.getElement(frameElementId)).toEqual({
      ...frameElement,
      attachedElements: [shapeElementId, lineElementId],
    });
    expect(slideInstance.getElement(shapeElementId)).toEqual({
      ...shapeElement,
      attachedFrame: frameElementId,
    });
    expect(slideInstance.getElement(lineElementId)).toEqual({
      ...lineElement,
      attachedFrame: frameElementId,
    });
    expect(slideInstance.getActiveElementIds()).toEqual([
      frameElementId,
      shapeElementId,
      lineElementId,
    ]);
  });

  it('should add frame with attached elements and filer out unknown attach data and select them as active elements', () => {
    const frameElement = mockFrameElement({
      attachedElements: ['element-id-1', 'unknown-element-id-1'],
    });
    const shapeElement = mockRectangleElement({
      attachedFrame: 'element-id-0',
    });
    const lineElement = mockLineElement({
      attachedFrame: 'unknown-frame-id-1',
    });

    const elementIds = slideInstance.addElementsWithRelations({
      'element-id-0': frameElement,
      'element-id-1': shapeElement,
      'element-id-2': lineElement,
    });
    expect(elementIds).toEqual([
      'mock-nanoid-0',
      'mock-nanoid-1',
      'mock-nanoid-2',
    ]);
    const [frameElementId, shapeElementId, lineElementId] = elementIds;

    expect(slideInstance.getElement(frameElementId)).toEqual({
      ...frameElement,
      attachedElements: [shapeElementId],
    });
    expect(slideInstance.getElement(shapeElementId)).toEqual({
      ...shapeElement,
      attachedFrame: frameElementId,
    });
    expect(slideInstance.getElement(lineElementId)).toEqual({
      ...lineElement,
      attachedFrame: undefined,
    });
    expect(slideInstance.getActiveElementIds()).toEqual([
      frameElementId,
      shapeElementId,
      lineElementId,
    ]);
  });

  it('should add elements and attach to existing frame element and select them as active elements', () => {
    const frameElement1 = mockFrameElement();
    const frameElement2 = mockFrameElement();
    const frameElementId1 = slideInstance.addElement(frameElement1);
    const frameElementId2 = slideInstance.addElement(frameElement2);

    const shapeElement = mockRectangleElement({
      attachedFrame: frameElementId1,
    });
    const lineElement = mockLineElement({
      attachedFrame: frameElementId1,
    });
    const shapeElement2 = mockRectangleElement({
      attachedFrame: frameElementId2,
    });
    const [shapeElementId, lineElementId, shapeElementId2] =
      slideInstance.addElementsWithRelations({
        'element-id-0': shapeElement,
        'element-id-1': lineElement,
        'element-id-2': shapeElement2,
      });

    expect(slideInstance.getElement(shapeElementId)).toEqual(shapeElement);
    expect(slideInstance.getElement(lineElementId)).toEqual(lineElement);
    expect(slideInstance.getElement(shapeElementId2)).toEqual(shapeElement2);
    expect(slideInstance.getElement(frameElementId1)).toEqual({
      ...frameElement1,
      attachedElements: [shapeElementId, lineElementId],
    });
    expect(slideInstance.getElement(frameElementId2)).toEqual({
      ...frameElement2,
      attachedElements: [shapeElementId2],
    });
    expect(slideInstance.getActiveElementIds()).toEqual([
      shapeElementId,
      lineElementId,
      shapeElementId2,
    ]);
  });

  it('should throw when adding element to a locked slide', () => {
    slideInstance.lockSlide();

    const element = mockLineElement();

    expect(() => slideInstance.addElement(element)).toThrow(
      'Can not modify slide, slide is locked',
    );
  });

  it('should select the active element before adding the element to the document', () => {
    const setActiveElementIdSpy = vi.spyOn(slideInstance, 'setActiveElementId');

    const performChangeSpy = vi
      .spyOn(document, 'performChange')
      .mockImplementation((callback) => {
        const elementId = last(setActiveElementIdSpy.mock.calls)?.[0];

        callback(document.getData());

        expect(elementId).toEqual(expect.any(String));
        expect(elementId).toEqual(slideInstance.getActiveElementId());
      });

    const element0 = slideInstance.addElement(mockLineElement());

    expect(performChangeSpy).toHaveBeenCalled();
    expect(slideInstance.getActiveElementId()).toEqual(element0);
  });

  it('should remove a single element', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);

    expect(slideInstance.getElement(element0)).toEqual(element);

    slideInstance.removeElements([element0]);

    expect(slideInstance.getElement(element0)).toBeUndefined();
  });

  describe('removeElements', () => {
    it('should remove multiple elements', () => {
      const element1 = mockLineElement();
      const element1Id = slideInstance.addElement(element1);
      const element2 = mockLineElement();
      const element2Id = slideInstance.addElement(element2);
      const element3 = mockLineElement();
      const element3Id = slideInstance.addElement(element3);

      slideInstance.removeElements([element1Id, element2Id]);

      // check whether the elements to be removed are actually removed
      expect(slideInstance.getElement(element1Id)).toBeUndefined();
      expect(slideInstance.getElement(element2Id)).toBeUndefined();

      // chat that the elements not to be removed are still there
      expect(slideInstance.getElement(element3Id)).toEqual(element3);
    });
  });

  it('should remove connected shape', () => {
    const elementLine = mockLineElement();
    const elementLineId = slideInstance.addElement(elementLine);
    const elementShape = mockRectangleElement();
    const elementShapeId = slideInstance.addElement(elementShape);

    slideInstance.updateElements([
      {
        elementId: elementLineId,
        patch: {
          connectedElementStart: elementShapeId,
        },
      },
      {
        elementId: elementShapeId,
        patch: {
          connectedPaths: [elementLineId],
        },
      },
    ]);
    slideInstance.removeElements([elementShapeId]);

    expect(slideInstance.getElement(elementLineId)).toEqual(elementLine);
  });

  it('should remove connected line', () => {
    const elementLine = mockLineElement();
    const elementLineId = slideInstance.addElement(elementLine);
    const elementShape = mockRectangleElement();
    const elementShapeId = slideInstance.addElement(elementShape);

    slideInstance.updateElements([
      {
        elementId: elementLineId,
        patch: {
          connectedElementStart: elementShapeId,
        },
      },
      {
        elementId: elementShapeId,
        patch: {
          connectedPaths: [elementLineId],
        },
      },
    ]);
    slideInstance.removeElements([elementLineId]);

    expect(slideInstance.getElement(elementShapeId)).toEqual(elementShape);
  });

  it('should remove connected line with two connections to shape', () => {
    const elementLine = mockLineElement();
    const elementLineId = slideInstance.addElement(elementLine);
    const elementShape = mockRectangleElement();
    const elementShapeId = slideInstance.addElement(elementShape);

    slideInstance.updateElements([
      {
        elementId: elementLineId,
        patch: {
          connectedElementStart: elementShapeId,
          connectedElementEnd: elementShapeId,
        },
      },
      {
        elementId: elementShapeId,
        patch: {
          connectedPaths: [elementLineId, elementLineId],
        },
      },
    ]);
    slideInstance.removeElements([elementLineId]);

    expect(slideInstance.getElement(elementShapeId)).toEqual(elementShape);
  });

  it('should remove attached frame', () => {
    const elementFrame = mockFrameElement();
    const elementFrameId = slideInstance.addElement(elementFrame);
    const elementShape = mockRectangleElement();
    const elementShapeId = slideInstance.addElement(elementShape);

    slideInstance.updateElements([
      {
        elementId: elementFrameId,
        patch: {
          attachedElements: [elementShapeId],
        },
      },
      {
        elementId: elementShapeId,
        patch: {
          attachedFrame: elementFrameId,
        },
      },
    ]);

    expect(slideInstance.getFrameElementIds()).toEqual([elementFrameId]);

    slideInstance.removeElements([elementFrameId]);

    expect(slideInstance.getFrameElementIds()).toEqual([]);
    expect(slideInstance.getElement(elementShapeId)).toEqual(elementShape);
  });

  it('should remove attached element', () => {
    const elementFrame = mockFrameElement();
    const elementFrameId = slideInstance.addElement(elementFrame);
    const elementShape = mockRectangleElement();
    const elementShapeId = slideInstance.addElement(elementShape);

    slideInstance.updateElements([
      {
        elementId: elementFrameId,
        patch: {
          attachedElements: [elementShapeId],
        },
      },
      {
        elementId: elementShapeId,
        patch: {
          attachedFrame: elementFrameId,
        },
      },
    ]);
    slideInstance.removeElements([elementShapeId]);

    expect(slideInstance.getElement(elementFrameId)).toEqual(elementFrame);
  });

  it('should throw when removing element from a locked slide', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    slideInstance.lockSlide();

    expect(() => slideInstance.removeElements([element0])).toThrow(
      'Can not modify slide, slide is locked',
    );
  });

  it('should update element', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);

    expect(slideInstance.getElement(element0)).toEqual(element);

    slideInstance.updateElement(element0, {
      strokeColor: '#000000',
    });

    expect(slideInstance.getElement(element0)).toEqual({
      ...element,
      strokeColor: '#000000',
    });
  });

  it('should update elements', () => {
    const element = mockLineElement();
    const element1 = mockEllipseElement();
    const elementId0 = slideInstance.addElement(element);
    const elementId1 = slideInstance.addElement(element1);

    expect(slideInstance.getElement(elementId0)).toEqual(element);
    expect(slideInstance.getElement(elementId1)).toEqual(element1);

    const updates = [
      {
        elementId: elementId0,
        patch: {
          strokeColor: '#000000',
        },
      },
      {
        elementId: elementId1,
        patch: {
          strokeColor: '#ff0000',
        },
      },
    ];
    slideInstance.updateElements(updates);

    expect(slideInstance.getElement(elementId0)).toEqual({
      ...element,
      strokeColor: '#000000',
    });
    expect(slideInstance.getElement(elementId1)).toEqual({
      ...element1,
      strokeColor: '#ff0000',
    });
  });

  it('should throw when updating element on a locked slide', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    slideInstance.lockSlide();

    expect(() =>
      slideInstance.updateElement(element0, {
        strokeColor: '#000000',
      }),
    ).toThrow('Can not modify slide, slide is locked');
  });

  it('should move element to bottom', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    const element1 = slideInstance.addElement(element);
    const element2 = slideInstance.addElement(element);

    expect(slideInstance.getElementIds()).toEqual([
      element0,
      element1,
      element2,
    ]);

    slideInstance.moveElementsToBottom([element2]);

    expect(slideInstance.getElementIds()).toEqual([
      element2,
      element0,
      element1,
    ]);
  });

  it('should move elements to bottom', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    const element1 = slideInstance.addElement(element);
    const element2 = slideInstance.addElement(element);

    expect(slideInstance.getElementIds()).toEqual([
      element0,
      element1,
      element2,
    ]);

    slideInstance.moveElementsToBottom([element1, element2]);

    expect(slideInstance.getElementIds()).toEqual([
      element1,
      element2,
      element0,
    ]);
  });

  it('should move elements to bottom when order is different to elements in the slide', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    const element1 = slideInstance.addElement(element);
    const element2 = slideInstance.addElement(element);

    expect(slideInstance.getElementIds()).toEqual([
      element0,
      element1,
      element2,
    ]);

    slideInstance.moveElementsToBottom([element2, element1]);

    expect(slideInstance.getElementIds()).toEqual([
      element1,
      element2,
      element0,
    ]);
  });

  it('should throw when moving element to bottom on a locked slide', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    slideInstance.lockSlide();

    expect(() => slideInstance.moveElementsToBottom([element0])).toThrow(
      'Can not modify slide, slide is locked',
    );
  });

  it('should move element down', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    const element1 = slideInstance.addElement(element);
    const element2 = slideInstance.addElement(element);

    expect(slideInstance.getElementIds()).toEqual([
      element0,
      element1,
      element2,
    ]);

    slideInstance.moveElementDown(element2);

    expect(slideInstance.getElementIds()).toEqual([
      element0,
      element2,
      element1,
    ]);
  });

  it('should throw when moving element down on a locked slide', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    slideInstance.lockSlide();

    expect(() => slideInstance.moveElementDown(element0)).toThrow(
      'Can not modify slide, slide is locked',
    );
  });

  it('should move element up', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    const element1 = slideInstance.addElement(element);
    const element2 = slideInstance.addElement(element);

    expect(slideInstance.getElementIds()).toEqual([
      element0,
      element1,
      element2,
    ]);

    slideInstance.moveElementUp(element1);

    expect(slideInstance.getElementIds()).toEqual([
      element0,
      element2,
      element1,
    ]);
  });

  it('should throw when moving element up on a locked slide', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    slideInstance.lockSlide();

    expect(() => slideInstance.moveElementUp(element0)).toThrow(
      'Can not modify slide, slide is locked',
    );
  });

  it('should move element to top', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    const element1 = slideInstance.addElement(element);
    const element2 = slideInstance.addElement(element);

    expect(slideInstance.getElementIds()).toEqual([
      element0,
      element1,
      element2,
    ]);

    slideInstance.moveElementsToTop([element0]);

    expect(slideInstance.getElementIds()).toEqual([
      element1,
      element2,
      element0,
    ]);
  });

  it('should move elements to top', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    const element1 = slideInstance.addElement(element);
    const element2 = slideInstance.addElement(element);

    expect(slideInstance.getElementIds()).toEqual([
      element0,
      element1,
      element2,
    ]);

    slideInstance.moveElementsToTop([element0, element1]);

    expect(slideInstance.getElementIds()).toEqual([
      element2,
      element0,
      element1,
    ]);
  });

  it('should move elements to top when order is different to elements in the slide', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    const element1 = slideInstance.addElement(element);
    const element2 = slideInstance.addElement(element);

    expect(slideInstance.getElementIds()).toEqual([
      element0,
      element1,
      element2,
    ]);

    slideInstance.moveElementsToTop([element1, element0]);

    expect(slideInstance.getElementIds()).toEqual([
      element2,
      element0,
      element1,
    ]);
  });

  it('should throw when moving element to top on a locked slide', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    slideInstance.lockSlide();

    expect(() => slideInstance.moveElementsToTop([element0])).toThrow(
      'Can not modify slide, slide is locked',
    );
  });

  it('should move a frame', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    const element1 = slideInstance.addElement(element);
    const element2 = slideInstance.addElement(element);
    const frameElement = mockFrameElement();
    const frameElement0 = slideInstance.addElement(frameElement);
    const frameElement1 = slideInstance.addElement(frameElement);

    expect(slideInstance.getElementIds()).toEqual([
      frameElement0,
      frameElement1,
      element0,
      element1,
      element2,
    ]);

    expect(slideInstance.getFrameElementIds()).toEqual([
      frameElement0,
      frameElement1,
    ]);

    slideInstance.moveFrame(frameElement1, 0);

    expect(slideInstance.getElementIds()).toEqual([
      frameElement0,
      frameElement1,
      element0,
      element1,
      element2,
    ]);
    expect(slideInstance.getFrameElementIds()).toEqual([
      frameElement1,
      frameElement0,
    ]);
  });

  it('should observe element', async () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);

    const elementUpdates = firstValueFrom(
      slideInstance.observeElement(element0).pipe(take(3), toArray()),
    );

    slideInstance.updateElement(element0, {
      strokeColor: '#000000',
    });
    slideInstance.removeElements([element0]);

    expect(await elementUpdates).toEqual([
      element,
      { ...element, strokeColor: '#000000' },
      undefined,
    ]);
  });

  it('should observe elements', async () => {
    const element = mockLineElement();
    const element1 = mockEllipseElement();
    const elementId0 = slideInstance.addElement(element);
    const elementId1 = slideInstance.addElement(element1);

    const elementUpdates = firstValueFrom(
      slideInstance
        .observeElements([elementId0, elementId1])
        .pipe(take(3), toArray()),
    );

    slideInstance.updateElement(elementId0, {
      strokeColor: '#000000',
    });
    slideInstance.removeElements([elementId0]);

    expect(await elementUpdates).toEqual([
      { [elementId0]: element, [elementId1]: element1 },
      {
        [elementId0]: { ...element, strokeColor: '#000000' },
        [elementId1]: element1,
      },
      { [elementId1]: element1 },
    ]);
  });

  it('should observe frame elements', async () => {
    const frameElement1 = mockFrameElement();
    const frameElementId1 = slideInstance.addElement(frameElement1);
    const frameElement2 = mockFrameElement();
    const frameElementId2 = slideInstance.addElement(frameElement2);

    const frameUpdates = firstValueFrom(
      slideInstance.observeFrameElements().pipe(take(2), toArray()),
    );

    const shapeElement = mockRectangleElement();
    const shapeElementId = slideInstance.addElement(shapeElement);

    slideInstance.updateElements([
      {
        elementId: frameElementId2,
        patch: {
          attachedElements: [shapeElementId],
        },
      },
      {
        elementId: shapeElementId,
        patch: {
          attachedFrame: frameElementId2,
        },
      },
    ]);

    expect(await frameUpdates).toEqual([
      { [frameElementId1]: frameElement1, [frameElementId2]: frameElement2 },
      {
        [frameElementId1]: frameElement1,
        [frameElementId2]: {
          ...frameElement2,
          attachedElements: [shapeElementId],
        },
      },
    ]);
  });

  it('should observe element ids', async () => {
    const elementIds = firstValueFrom(
      slideInstance.observeElementIds().pipe(take(4), toArray()),
    );

    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    const element1 = slideInstance.addElement(element);
    slideInstance.removeElements([element0]);

    expect(await elementIds).toEqual([
      [],
      [element0],
      [element0, element1],
      [element1],
    ]);
  });

  it('should observe frame element ids', async () => {
    const frameElementIds = firstValueFrom(
      slideInstance.observeFrameElementIds().pipe(take(3), toArray()),
    );

    const element = mockLineElement();
    const frameElement = mockFrameElement();
    const element0 = slideInstance.addElement(element);
    const frameElement0 = slideInstance.addElement(frameElement);
    slideInstance.addElement(element);
    slideInstance.removeElements([element0, frameElement0]);

    expect(await frameElementIds).toEqual([[], [frameElement0], []]);
  });

  it('should observe cursor positions', async () => {
    vi.useFakeTimers();

    const cursorPositions = firstValueFrom(
      slideInstance.observeCursorPositions().pipe(take(1), toArray()),
    );

    messageChannel.next({
      type: 'net.nordeck.whiteboard.cursor_update',
      content: {
        slideId: slide0,
        position: { x: 1, y: 2 },
      },
      senderUserId: '@user-id:example.com',
      senderSessionId: 'session-id',
    });

    messageChannel.next({
      type: 'net.nordeck.whiteboard.cursor_update',
      content: {
        slideId: slide0,
        position: { x: 2, y: 1 },
      },
      senderUserId: '@another-user-id:example.com',
      senderSessionId: 'session-id',
    });

    vi.advanceTimersByTime(1000);

    expect(await cursorPositions).toEqual([
      {
        '@user-id:example.com': { x: 1, y: 2 },
        '@another-user-id:example.com': { x: 2, y: 1 },
      },
    ]);
  });

  it('should combine cursor positions from different sessions of the same user', async () => {
    vi.useFakeTimers();

    const cursorPositions = firstValueFrom(
      slideInstance.observeCursorPositions().pipe(take(2), toArray()),
    );

    messageChannel.next({
      type: 'net.nordeck.whiteboard.cursor_update',
      content: {
        slideId: slide0,
        position: { x: 1, y: 2 },
      },
      senderUserId: '@user-id:example.com',
      senderSessionId: 'session-id',
    });

    vi.advanceTimersByTime(1000);

    messageChannel.next({
      type: 'net.nordeck.whiteboard.cursor_update',
      content: {
        slideId: slide0,
        position: { x: 2, y: 1 },
      },
      senderUserId: '@user-id:example.com',
      senderSessionId: 'another-session-id',
    });

    vi.advanceTimersByTime(1000);

    expect(await cursorPositions).toEqual([
      { '@user-id:example.com': { x: 1, y: 2 } },
      { '@user-id:example.com': { x: 2, y: 1 } },
    ]);
  });

  it('should ignore cursor positions for other slides', async () => {
    vi.useFakeTimers();

    const cursorPositions = firstValueFrom(
      slideInstance.observeCursorPositions().pipe(take(1), toArray()),
    );

    messageChannel.next({
      type: 'net.nordeck.whiteboard.cursor_update',
      content: {
        slideId: slide0,
        position: { x: 1, y: 2 },
      },
      senderUserId: '@user-id:example.com',
      senderSessionId: 'session-id',
    });

    vi.advanceTimersByTime(1000);

    messageChannel.next({
      type: 'net.nordeck.whiteboard.cursor_update',
      content: {
        slideId: 'another-slide',
        position: { x: 2, y: 1 },
      },
      senderUserId: '@user-id:example.com',
      senderSessionId: 'session-id',
    });

    vi.advanceTimersByTime(1000);

    expect(await cursorPositions).toEqual([
      { '@user-id:example.com': { x: 1, y: 2 } },
    ]);
  });

  it('should forget cursors after 5 seconds', async () => {
    vi.useFakeTimers();

    const firstCursorPosition = firstValueFrom(
      slideInstance.observeCursorPositions().pipe(take(1)),
    );
    const secondCursorPosition = firstValueFrom(
      slideInstance.observeCursorPositions().pipe(skip(1), take(1)),
    );

    messageChannel.next({
      type: 'net.nordeck.whiteboard.cursor_update',
      content: {
        slideId: slide0,
        position: { x: 1, y: 2 },
      },
      senderUserId: '@user-id:example.com',
      senderSessionId: 'session-id',
    });

    vi.advanceTimersByTime(4999);
    expect(await firstCursorPosition).toEqual({
      '@user-id:example.com': { x: 1, y: 2 },
    });

    vi.advanceTimersByTime(1);
    expect(await secondCursorPosition).toEqual({});
  });

  it('should publish cursor position', async () => {
    slideInstance.publishCursorPosition({ x: 1, y: 2 });

    await waitFor(() => {
      expect(communicationChannel.broadcastMessage).toHaveBeenCalledWith(
        'net.nordeck.whiteboard.cursor_update',
        { slideId: slide0, position: { x: 1, y: 2 } },
      );
    });
  });

  it('should throttle publishing cursor position', async () => {
    slideInstance.publishCursorPosition({ x: 1, y: 2 });
    slideInstance.publishCursorPosition({ x: 3, y: 4 });
    slideInstance.publishCursorPosition({ x: 5, y: 6 });
    slideInstance.publishCursorPosition({ x: 7, y: 8 });

    await waitFor(() => {
      expect(communicationChannel.broadcastMessage).toHaveBeenCalledTimes(2);
    });

    expect(communicationChannel.broadcastMessage).toHaveBeenCalledWith(
      'net.nordeck.whiteboard.cursor_update',
      { slideId: slide0, position: { x: 1, y: 2 } },
    );
    expect(communicationChannel.broadcastMessage).toHaveBeenCalledWith(
      'net.nordeck.whiteboard.cursor_update',
      { slideId: slide0, position: { x: 7, y: 8 } },
    );
  });

  it('should switch to a specific element', async () => {
    const observedActiveElement = firstValueFrom(
      slideInstance.observeActiveElementId().pipe(take(4), toArray()),
    );

    const element0 = slideInstance.addElement(mockLineElement());
    slideInstance.setActiveElementId('not-exists');
    slideInstance.setActiveElementId(element0);

    expect(slideInstance.getActiveElementId()).toEqual(element0);
    expect(await observedActiveElement).toEqual([
      undefined,
      element0,
      undefined,
      element0,
    ]);
  });

  it('should select multiple elements', async () => {
    const element0 = slideInstance.addElement(mockLineElement());
    const element1 = slideInstance.addElement(mockLineElement());
    slideInstance.setActiveElementId('not-exists');

    const observedActiveElements = firstValueFrom(
      slideInstance.observeActiveElementIds().pipe(take(3), toArray()),
    );

    expect(slideInstance.getActiveElementIds()).toEqual([]);

    slideInstance.addActiveElementId(element0);
    slideInstance.addActiveElementId(element1);
    slideInstance.addActiveElementId(element1);

    expect(slideInstance.getActiveElementIds()).toEqual([element0, element1]);
    expect(await observedActiveElements).toEqual([
      [],
      [element0],
      [element0, element1],
    ]);
  });

  it('should unset a selected element to a specific element', async () => {
    const observedActiveElement = firstValueFrom(
      slideInstance.observeActiveElementId().pipe(take(3), toArray()),
    );

    const element0 = slideInstance.addElement(mockLineElement());

    slideInstance.setActiveElementId(undefined);

    expect(slideInstance.getActiveElementId()).toEqual(undefined);
    expect(await observedActiveElement).toEqual([
      undefined,
      element0,
      undefined,
    ]);
  });

  it('should keep the selected element id to a specific element', async () => {
    const [addElement, element0] = generateAddElement(
      slide0,
      mockLineElement(),
    );
    const removeElement = generateRemoveElement(slide0, element0);

    slideInstance.setActiveElementId(element0);

    document.performChange(addElement);
    expect(slideInstance.getActiveElementId()).toEqual(element0);

    document.performChange(removeElement);
    expect(slideInstance.getActiveElementId()).toEqual(undefined);

    document.performChange(addElement);
    expect(slideInstance.getActiveElementId()).toEqual(element0);
  });

  it('should unselect specific elements when multiple elements are selected', async () => {
    const element0 = slideInstance.addElement(mockLineElement());
    const element1 = slideInstance.addElement(mockLineElement());
    slideInstance.setActiveElementId('not-exists');

    const observedActiveElement = firstValueFrom(
      slideInstance.observeActiveElementIds().pipe(take(5), toArray()),
    );

    slideInstance.addActiveElementId(element0);
    slideInstance.addActiveElementId(element1);
    slideInstance.unselectActiveElementId(element0);
    slideInstance.unselectActiveElementId(element1);

    expect(slideInstance.getActiveElementIds()).toEqual([]);
    expect(await observedActiveElement).toEqual([
      [],
      [element0],
      [element0, element1],
      [element1],
      [],
    ]);
  });

  it('should sort given element IDs based on the order of element IDs in the slide ignoring unknown ones', () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);
    const element1 = slideInstance.addElement(element);

    expect(
      slideInstance.sortElementIds([element1, element0, 'not-exists']),
    ).toEqual([element0, element1]);
  });

  it('should check if specific element is active when multiple elements are selected', async () => {
    const element0 = slideInstance.addElement(mockLineElement());
    const element1 = slideInstance.addElement(mockLineElement());
    slideInstance.setActiveElementId(undefined);
    slideInstance.addActiveElementId(element0);

    expect(slideInstance.getActiveElementIds()).toEqual([element0]);

    slideInstance.addActiveElementId(element1);
    expect(slideInstance.getActiveElementIds()).toEqual([element0, element1]);
  });

  it('should deselect the active element when removed', async () => {
    const observedActiveElement = firstValueFrom(
      slideInstance.observeActiveElementId().pipe(take(3), toArray()),
    );

    const element0 = slideInstance.addElement(mockLineElement());

    slideInstance.setActiveElementId(element0);
    slideInstance.removeElements([element0]);

    expect(slideInstance.getActiveElementId()).toEqual(undefined);
    expect(await observedActiveElement).toEqual([
      undefined,
      element0,
      undefined,
    ]);
  });

  it('should observe locked state', async () => {
    const lockUpdates = firstValueFrom(
      slideInstance.observeIsLocked().pipe(take(3), toArray()),
    );

    slideInstance.lockSlide();
    slideInstance.lockSlide();
    slideInstance.unlockSlide();

    expect(await lockUpdates).toEqual([false, true, false]);
  });

  it('should close observables on destroy', async () => {
    const element = mockLineElement();
    const element0 = slideInstance.addElement(element);

    const elementIds = firstValueFrom(
      slideInstance.observeElementIds().pipe(toArray()),
    );
    const elementUpdates = firstValueFrom(
      slideInstance.observeElement(element0).pipe(toArray()),
    );
    const cursorPositions = firstValueFrom(
      slideInstance.observeCursorPositions().pipe(toArray()),
    );
    const activeElement = firstValueFrom(
      slideInstance.observeActiveElementId().pipe(toArray()),
    );
    const isLocked = firstValueFrom(
      slideInstance.observeIsLocked().pipe(toArray()),
    );

    slideInstance.destroy();

    expect(await elementIds).toEqual([[element0]]);
    expect(await elementUpdates).toEqual([element]);
    expect(await cursorPositions).toEqual([]);
    expect(await activeElement).toEqual([element0]);
    expect(await isLocked).toEqual([false]);
  });

  it('should not need frame sorting for an empty slide', () => {
    const [addElementsChangeFn] = generateAddElements(slide0, []);
    document.performChange(addElementsChangeFn);

    expect(slideInstance.checkFramesNeedSorting()).toBe(false);
  });

  it('should not need frame sorting if there are only frames', () => {
    const [addElementsChangeFn] = generateAddElements(slide0, [
      mockFrameElement(),
      mockFrameElement(),
    ]);
    document.performChange(addElementsChangeFn);

    expect(slideInstance.checkFramesNeedSorting()).toBe(false);
  });

  it('should not need frame sorting if there are no frames', () => {
    const [addElementsChangeFn] = generateAddElements(slide0, [
      mockLineElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);

    expect(slideInstance.checkFramesNeedSorting()).toBe(false);
  });

  it('should not need frame sorting if all frames are below all other elements', () => {
    const [addElementsChangeFn] = generateAddElements(slide0, [
      mockFrameElement(),
      mockFrameElement(),
      mockLineElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);

    expect(slideInstance.checkFramesNeedSorting()).toBe(false);
  });

  it('should need frame sorting if a frame is above another element', () => {
    const [addElementsChangeFn] = generateAddElements(slide0, [
      mockLineElement(),
      mockFrameElement(),
    ]);
    document.performChange(addElementsChangeFn);

    expect(slideInstance.checkFramesNeedSorting()).toBe(true);
  });

  it('should need frame sorting if a non-frame element is between frames', () => {
    const [addElementsChangeFn] = generateAddElements(slide0, [
      mockFrameElement(),
      mockLineElement(),
      mockFrameElement(),
    ]);
    document.performChange(addElementsChangeFn);

    expect(slideInstance.checkFramesNeedSorting()).toBe(true);
  });

  it('should move frames to the bottom and keep the relative order', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockLineElement(),
      mockFrameElement(),
      mockLineElement(),
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [line0, frame0, line1, frame1, line2] = ids;

    slideInstance.sortFramesToBack();

    expect(slideInstance.getElementIds()).toEqual([
      frame0,
      frame1,
      line0,
      line1,
      line2,
    ]);
    expect(slideInstance.checkFramesNeedSorting()).toBe(false);
  });

  it('should not change a slide without frames when sorting frames', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockLineElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [line0, line1] = ids;

    slideInstance.sortFramesToBack();

    expect(slideInstance.getElementIds()).toEqual([line0, line1]);
  });

  it('should not move a frame up above another element', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, line0] = ids;

    slideInstance.moveElementUp(frame0);

    expect(slideInstance.getElementIds()).toEqual([frame0, line0]);
  });

  it('should move a frame up above another frame', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, frame1, line0] = ids;

    slideInstance.moveElementUp(frame0);

    expect(slideInstance.getElementIds()).toEqual([frame1, frame0, line0]);
  });

  it('should move a non-frame element up above another element', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockLineElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, line0, line1] = ids;

    slideInstance.moveElementUp(line0);

    expect(slideInstance.getElementIds()).toEqual([frame0, line1, line0]);
  });

  it('should not fail moving the topmost element up', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockLineElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [line0, line1] = ids;

    slideInstance.moveElementUp(line1);

    expect(slideInstance.getElementIds()).toEqual([line0, line1]);
  });

  it('should not move a non-frame element down below a frame', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, line0] = ids;

    slideInstance.moveElementDown(line0);

    expect(slideInstance.getElementIds()).toEqual([frame0, line0]);
  });

  it('should move a non-frame element down below another non-frame element', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockLineElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, line0, line1] = ids;

    slideInstance.moveElementDown(line1);

    expect(slideInstance.getElementIds()).toEqual([frame0, line1, line0]);
  });

  it('should move a frame down below another frame', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, frame1, line0] = ids;

    slideInstance.moveElementDown(frame1);

    expect(slideInstance.getElementIds()).toEqual([frame1, frame0, line0]);
  });

  it('should not fail moving the bottommost element down', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, line0] = ids;

    slideInstance.moveElementDown(frame0);

    expect(slideInstance.getElementIds()).toEqual([frame0, line0]);
  });

  it('should move non-frame elements to the bottom but keep them above the frames', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockFrameElement(),
      mockLineElement(),
      mockLineElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, frame1, line0, line1, line2] = ids;

    slideInstance.moveElementsToBottom([line2, line1]);

    expect(slideInstance.getElementIds()).toEqual([
      frame0,
      frame1,
      line1,
      line2,
      line0,
    ]);
  });

  it('should move frame to the bottom of the slide', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, frame1, line0] = ids;

    slideInstance.moveElementsToBottom([frame1]);

    expect(slideInstance.getElementIds()).toEqual([frame1, frame0, line0]);
  });

  it('should keep frames below other elements when moving a mixed selection to the bottom', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockFrameElement(),
      mockLineElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, frame1, line0, line1] = ids;

    slideInstance.moveElementsToBottom([line1, frame1]);

    expect(slideInstance.getElementIds()).toEqual([
      frame1,
      frame0,
      line1,
      line0,
    ]);
  });

  it('should move non-frame elements to the top of the slide', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockLineElement(),
      mockLineElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, line0, line1, line2] = ids;

    slideInstance.moveElementsToTop([line0, line1]);

    expect(slideInstance.getElementIds()).toEqual([
      frame0,
      line2,
      line0,
      line1,
    ]);
  });

  it('should move frame to the top of the frames but not above other elements', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, frame1, line0] = ids;

    slideInstance.moveElementsToTop([frame0]);

    expect(slideInstance.getElementIds()).toEqual([frame1, frame0, line0]);
  });

  it('should keep frames below other elements when moving a mixed selection to the top', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockFrameElement(),
      mockLineElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, frame1, line0, line1] = ids;

    slideInstance.moveElementsToTop([frame0, line0]);

    expect(slideInstance.getElementIds()).toEqual([
      frame1,
      frame0,
      line1,
      line0,
    ]);
  });

  it('should add a frame on top of the last frame but below other elements', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, frame1, line0] = ids;

    const newFrame = slideInstance.addElement(mockFrameElement());

    expect(slideInstance.getElementIds()).toEqual([
      frame0,
      frame1,
      newFrame,
      line0,
    ]);
  });

  it('should add the first frame below all other elements', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockLineElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [line0, line1] = ids;

    const newFrame = slideInstance.addElement(mockFrameElement());

    expect(slideInstance.getElementIds()).toEqual([newFrame, line0, line1]);
  });

  it('should add a non-frame element on top of all elements', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, line0] = ids;

    const newLine = slideInstance.addElement(mockLineElement());

    expect(slideInstance.getElementIds()).toEqual([frame0, line0, newLine]);
  });

  it('should add frames on top of the last frame but below other elements', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, line0] = ids;

    const [newLine0, newFrame0, newLine1, newFrame1] =
      slideInstance.addElements([
        mockLineElement(),
        mockFrameElement(),
        mockLineElement(),
        mockFrameElement(),
      ]);

    expect(slideInstance.getElementIds()).toEqual([
      frame0,
      newFrame0,
      newFrame1,
      line0,
      newLine0,
      newLine1,
    ]);
    expect(slideInstance.checkFramesNeedSorting()).toBe(false);
  });

  it('should add the first frames below all other elements', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [line0] = ids;

    const [newFrame0, newFrame1] = slideInstance.addElements([
      mockFrameElement(),
      mockFrameElement(),
    ]);

    expect(slideInstance.getElementIds()).toEqual([
      newFrame0,
      newFrame1,
      line0,
    ]);
  });

  it('should add frames with relations on top of the last frame but below other elements and keep the relations', () => {
    const [addElementsChangeFn, ids] = generateAddElements(slide0, [
      mockFrameElement(),
      mockLineElement(),
    ]);
    document.performChange(addElementsChangeFn);
    const [frame0, line0] = ids;

    const frameElement = mockFrameElement({
      attachedElements: ['copied-shape', 'copied-line'],
    });
    const shapeElement = mockRectangleElement({
      attachedFrame: 'copied-frame',
    });
    const lineElement = mockLineElement({
      attachedFrame: 'copied-frame',
    });

    // the frame is deliberately not the first element
    const [shapeId, frameId, lineId] = slideInstance.addElementsWithRelations({
      'copied-shape': shapeElement,
      'copied-frame': frameElement,
      'copied-line': lineElement,
    });

    expect(slideInstance.getElementIds()).toEqual([
      frame0,
      frameId,
      line0,
      shapeId,
      lineId,
    ]);
    expect(slideInstance.getElement(frameId)).toEqual({
      ...frameElement,
      attachedElements: [shapeId, lineId],
    });
    expect(slideInstance.getElement(shapeId)).toEqual({
      ...shapeElement,
      attachedFrame: frameId,
    });
    expect(slideInstance.getElement(lineId)).toEqual({
      ...lineElement,
      attachedFrame: frameId,
    });
    expect(slideInstance.getActiveElementIds()).toEqual([
      shapeId,
      frameId,
      lineId,
    ]);
    expect(slideInstance.checkFramesNeedSorting()).toBe(false);
  });

  describe('selection groups', () => {
    let element0: string;
    let element1: string;
    let element2: string;
    let element3: string;
    let frame0: string;

    beforeEach(() => {
      slideInstance.initializeSelectionGroups();

      [frame0, element0, element1, element2, element3] =
        slideInstance.addElements([
          mockFrameElement(),
          mockLineElement(),
          mockLineElement(),
          mockLineElement(),
          mockLineElement(),
        ]);
      slideInstance.setActiveElementIds([]);
    });

    it('should initialize missing selectionGroups field in doc', () => {
      document.performChange((doc) => {
        getSlide(doc, slide0)?.delete('selectionGroups');
      });
      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toBeUndefined();

      expect(slideInstance.initializeSelectionGroups()).toBe(true);
      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({});
    });

    it('should not initialize existing selectionGroups field in doc', () => {
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);

      expect(slideInstance.initializeSelectionGroups()).toBe(false);
      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ [group0]: [element0, element1] });
    });

    it('should clean up too small selection groups', () => {
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);
      const [addGroup1] = generateAddSelectionGroup(slide0, [element2]);
      document.performChange(addGroup1);

      expect(slideInstance.cleanupSelectionGroups()).toBe(true);
      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ [group0]: [element0, element1] });
    });

    it('should not clean up valid selection groups', () => {
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);
      const [addGroup1, group1] = generateAddSelectionGroup(slide0, [
        group0,
        element2,
      ]);
      document.performChange(addGroup1);

      expect(slideInstance.cleanupSelectionGroups()).toBe(false);
      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({
        [group0]: [element0, element1],
        [group1]: [group0, element2],
      });
    });

    it('should ungroup when a single selection group is selected', () => {
      const [addGroup0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);
      const [addGroup1, group1] = generateAddSelectionGroup(slide0, [
        element2,
        element3,
      ]);
      document.performChange(addGroup1);

      slideInstance.toggleSelectionGroup([element0, element1]);

      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ [group1]: [element2, element3] });
    });

    it('should ungroup only the outer selection group when a single nested selection group is selected', () => {
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);
      const [addGroup1] = generateAddSelectionGroup(slide0, [group0, element2]);
      document.performChange(addGroup1);

      slideInstance.toggleSelectionGroup([element0, element1, element2]);

      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ [group0]: [element0, element1] });
    });

    it('should group when only ungrouped elements are selected', () => {
      slideInstance.toggleSelectionGroup([element0, element1]);

      expect(
        Object.values(
          getSlide(document.getData(), slide0)
            ?.get('selectionGroups')
            ?.toJSON() ?? {},
        ),
      ).toEqual([[element0, element1]]);
    });

    it('should nest into a new selection group when a selection group and an element are selected', () => {
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);

      slideInstance.toggleSelectionGroup([element0, element1, element2]);

      expect(
        Object.values(
          getSlide(document.getData(), slide0)
            ?.get('selectionGroups')
            ?.toJSON() ?? {},
        ),
      ).toEqual([
        [element0, element1],
        [group0, element2],
      ]);
    });

    it('should nest into a new selection group when multiple selection groups are selected', () => {
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);
      const [addGroup1, group1] = generateAddSelectionGroup(slide0, [
        element2,
        element3,
      ]);
      document.performChange(addGroup1);

      slideInstance.toggleSelectionGroup([
        element0,
        element1,
        element2,
        element3,
      ]);

      expect(
        Object.values(
          getSlide(document.getData(), slide0)
            ?.get('selectionGroups')
            ?.toJSON() ?? {},
        ),
      ).toEqual([
        [element0, element1],
        [element2, element3],
        [group0, group1],
      ]);
    });

    it('should ignore frames, unknown and duplicate elements when grouping', () => {
      slideInstance.toggleSelectionGroup([
        frame0,
        element0,
        element0,
        'not-exists',
        element1,
      ]);

      expect(
        Object.values(
          getSlide(document.getData(), slide0)
            ?.get('selectionGroups')
            ?.toJSON() ?? {},
        ),
      ).toEqual([[element0, element1]]);
    });

    it('should not group less than two elements', () => {
      slideInstance.toggleSelectionGroup([]);
      slideInstance.toggleSelectionGroup([element0]);
      slideInstance.toggleSelectionGroup([frame0, element0]);

      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({});
    });

    it('should throw when toggling a selection group on a locked slide', () => {
      slideInstance.lockSlide();

      expect(() =>
        slideInstance.toggleSelectionGroup([element0, element1]),
      ).toThrow('Can not modify slide, slide is locked');
    });

    it('should check if elements are a whole selection group', () => {
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);
      const [addGroup1] = generateAddSelectionGroup(slide0, [group0, element2]);
      document.performChange(addGroup1);

      expect(
        slideInstance.isWholeSelectionGroup([element0, element1, element2]),
      ).toBe(true);
      expect(
        slideInstance.isWholeSelectionGroup([
          frame0,
          element0,
          element1,
          element2,
        ]),
      ).toBe(true);
      expect(
        slideInstance.isWholeSelectionGroup([
          element0,
          element1,
          element2,
          element3,
        ]),
      ).toBe(false);
      expect(slideInstance.isWholeSelectionGroup([element3])).toBe(false);
      expect(slideInstance.isWholeSelectionGroup([])).toBe(false);
    });

    it('should not be a whole selection group if there are multiple ones', () => {
      const [addGroup0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);
      const [addGroup1] = generateAddSelectionGroup(slide0, [
        element2,
        element3,
      ]);
      document.performChange(addGroup1);

      expect(
        slideInstance.isWholeSelectionGroup([
          element0,
          element1,
          element2,
          element3,
        ]),
      ).toBe(false);
    });

    it('should expand elements to all elements of their root selection groups', () => {
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);
      const [addGroup1] = generateAddSelectionGroup(slide0, [group0, element2]);
      document.performChange(addGroup1);

      expect(
        slideInstance.expandToSelectionGroups([element3, element1, element0]),
      ).toEqual([element3, element0, element1, element2]);
    });

    it('should select the whole selection group when an element is selected', () => {
      const [addGroup0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);

      slideInstance.setActiveElementId(element1);

      expect(slideInstance.getActiveElementIds()).toEqual([element0, element1]);
    });

    it('should select whole selection groups when multiple elements are selected', () => {
      const [addGroup0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);

      slideInstance.setActiveElementIds([element2, element1]);

      expect(slideInstance.getActiveElementIds()).toEqual([
        element2,
        element0,
        element1,
      ]);
    });

    it('should add and unselect whole selection groups', async () => {
      const [addGroup0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);

      const observedActiveElements = firstValueFrom(
        slideInstance.observeActiveElementIds().pipe(take(4), toArray()),
      );

      slideInstance.addActiveElementId(element2);
      slideInstance.addActiveElementId(element1);
      slideInstance.unselectActiveElementId(element0);

      expect(await observedActiveElements).toEqual([
        [],
        [element2],
        [element2, element0, element1],
        [element2],
      ]);
    });

    it('should select a single element again after its selection group is ungrouped', () => {
      const [addGroup0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);

      slideInstance.setActiveElementId(element0);
      expect(slideInstance.getActiveElementIds()).toEqual([element0, element1]);

      slideInstance.toggleSelectionGroup([element0, element1]);
      slideInstance.setActiveElementId(element0);

      expect(slideInstance.getActiveElementIds()).toEqual([element0]);
    });

    it('should expand the active elements when another user groups one of them', async () => {
      slideInstance.setActiveElementId(element0);

      const observedActiveElements = firstValueFrom(
        slideInstance.observeActiveElementIds().pipe(take(2), toArray()),
      );

      const [addGroup0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);

      // tests selectionGroupsObservable
      // 2. keep the "whole group selected" rule true after group changes

      expect(slideInstance.getActiveElementIds()).toEqual([element0, element1]);
      expect(await observedActiveElements).toEqual([
        [element0],
        [element0, element1],
      ]);
    });

    it('should return all elements sharing the same root selection group', () => {
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);
      const [addGroup1] = generateAddSelectionGroup(slide0, [group0, element2]);
      document.performChange(addGroup1);

      expect(
        slideInstance.getAllElementIdsSharingSameRootGroup(element0),
      ).toEqual(new Set([element0, element1, element2]));
      expect(
        slideInstance.getAllElementIdsSharingSameRootGroup(element3),
      ).toBeUndefined();
    });

    it('should refresh cached selection groups when the document changes', () => {
      expect(
        slideInstance.getAllElementIdsSharingSameRootGroup(element0),
      ).toBeUndefined();

      const [addGroup0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);

      expect(
        slideInstance.getAllElementIdsSharingSameRootGroup(element0),
      ).toEqual(new Set([element0, element1]));
    });

    it('should return only the selection groups of given elements', () => {
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);
      const [addGroup1] = generateAddSelectionGroup(slide0, [
        element2,
        element3,
      ]);
      document.performChange(addGroup1);

      expect(
        slideInstance.getSelectionGroupsOfElements([element0, element1]),
      ).toEqual({ [group0]: [element0, element1] });
    });

    it('should return only the part of nested selection groups that contains given elements', () => {
      const [element4, element5, element6] = slideInstance.addElements([
        mockLineElement(),
        mockLineElement(),
        mockLineElement(),
      ]);

      // outer
      // ├── inner0
      // │   ├── element0
      // │   └── element1
      // ├── inner1
      // │   ├── element2
      // │   └── element3
      // └── element4
      // other
      // ├── element5
      // └── element6
      const [addInner0, inner0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addInner0);
      const [addInner1, inner1] = generateAddSelectionGroup(slide0, [
        element2,
        element3,
      ]);
      document.performChange(addInner1);
      const [addOuter, outer] = generateAddSelectionGroup(slide0, [
        inner0,
        inner1,
        element4,
      ]);
      document.performChange(addOuter);
      const [addOther, other] = generateAddSelectionGroup(slide0, [
        element5,
        element6,
      ]);
      document.performChange(addOther);

      // all elements of outer: complete hierarchy without other
      expect(
        slideInstance.getSelectionGroupsOfElements([
          element0,
          element1,
          element2,
          element3,
          element4,
        ]),
      ).toEqual({
        [inner0]: [element0, element1],
        [inner1]: [element2, element3],
        [outer]: [inner0, inner1, element4],
      });

      // some elements: no inner1, no children that are not given
      expect(
        slideInstance.getSelectionGroupsOfElements([
          element0,
          element4,
          element5,
        ]),
      ).toEqual({
        [inner0]: [element0],
        [outer]: [inner0, element4],
        [other]: [element5],
      });
    });

    it('should add elements with nested selection groups using new ids', () => {
      const [newElement0, newElement1, newElement2] =
        slideInstance.addElementsWithRelations(
          {
            'copied-0': mockLineElement(),
            'copied-1': mockLineElement(),
            'copied-2': mockLineElement(),
          },
          {
            'copied-inner': ['copied-0', 'copied-1'],
            'copied-outer': ['copied-inner', 'copied-2'],
          },
        );

      const groups = slideInstance.getSelectionGroupsOfElements([
        newElement0,
        newElement1,
        newElement2,
      ]);
      const [innerGroup, outerGroup] = Object.keys(groups);

      expect(groups).toEqual({
        [innerGroup]: [newElement0, newElement1],
        [outerGroup]: [innerGroup, newElement2],
      });
      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual(groups);
      expect(innerGroup).not.toBe('copied-inner');
      expect(outerGroup).not.toBe('copied-outer');
    });

    it('should not modify existing selection groups when adding copies of them', () => {
      const [addInner, inner] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addInner);
      const [addOuter, outer] = generateAddSelectionGroup(slide0, [
        inner,
        element2,
      ]);
      document.performChange(addOuter);

      const [newElement0, newElement1, newElement2] =
        slideInstance.addElementsWithRelations(
          {
            [element0]: mockLineElement(),
            [element1]: mockLineElement(),
            [element2]: mockLineElement(),
          },
          { [inner]: [element0, element1], [outer]: [inner, element2] },
        );

      const newGroups = slideInstance.getSelectionGroupsOfElements([
        newElement0,
        newElement1,
        newElement2,
      ]);
      const [newInner, newOuter] = Object.keys(newGroups);

      expect(newGroups).toEqual({
        [newInner]: [newElement0, newElement1],
        [newOuter]: [newInner, newElement2],
      });
      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({
        [inner]: [element0, element1],
        [outer]: [inner, element2],
        ...newGroups,
      });
    });

    it('should filter out unknown elements from added selection groups', () => {
      const [newElement0, newElement1] = slideInstance.addElementsWithRelations(
        { 'copied-0': mockLineElement(), 'copied-1': mockLineElement() },
        { 'copied-group': ['copied-0', 'copied-1', 'not-exists'] },
      );

      expect(
        Object.values(
          getSlide(document.getData(), slide0)
            ?.get('selectionGroups')
            ?.toJSON() ?? {},
        ),
      ).toEqual([[newElement0, newElement1]]);
    });

    it('should not add selection groups with less than two known elements', () => {
      slideInstance.addElementsWithRelations(
        { 'copied-0': mockLineElement() },
        { 'copied-group': ['copied-0', 'not-exists'] },
      );

      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({});
    });

    it('should add only the inner selection group when the outer one has no other known children', () => {
      const [newElement0, newElement1] = slideInstance.addElementsWithRelations(
        { 'copied-0': mockLineElement(), 'copied-1': mockLineElement() },
        {
          'copied-inner': ['copied-0', 'copied-1'],
          'copied-outer': ['copied-inner', 'not-exists'],
        },
      );

      expect(
        Object.values(
          getSlide(document.getData(), slide0)
            ?.get('selectionGroups')
            ?.toJSON() ?? {},
        ),
      ).toEqual([[newElement0, newElement1]]);
    });

    it('should undo adding elements with selection groups in one step', () => {
      document.getUndoManager().clear();

      slideInstance.addElementsWithRelations(
        { 'copied-0': mockLineElement(), 'copied-1': mockLineElement() },
        { 'copied-group': ['copied-0', 'copied-1'] },
      );
      document.getUndoManager().undo();

      expect(
        getSlide(document.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({});
      expect(slideInstance.getElementIds()).toEqual([
        frame0,
        element0,
        element1,
        element2,
        element3,
      ]);
    });
  });
});
