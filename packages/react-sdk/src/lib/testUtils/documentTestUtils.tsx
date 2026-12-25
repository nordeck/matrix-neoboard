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

import { WidgetApi } from '@matrix-widget-toolkit/api';
import { WidgetApiMockProvider } from '@matrix-widget-toolkit/react';
import range from 'lodash/range';
import { Fragment, PropsWithChildren, useState } from 'react';
import { Provider } from 'react-redux';
import { BehaviorSubject, NEVER, Subject, of } from 'rxjs';
import { Mocked, vi } from 'vitest';
import { ElementAttachFrameProvider } from '../../components/ElementAttachFrameProvider';
import { SvgScaleContextProvider } from '../../components/Whiteboard/SvgScaleContext';
import {
  HOTKEY_SCOPE_WHITEBOARD,
  usePauseHotkeysScope,
} from '../../components/WhiteboardHotkeysProvider';
import {
  CurvePathElement,
  Element,
  FrameElement,
  ImageElement,
  LinePathElement,
  PolylinePathElement,
  ShapeElement,
  Slide,
  SlideProvider,
  WhiteboardDocument,
  WhiteboardDocumentVersion,
  WhiteboardManager,
  WhiteboardManagerProvider,
  createWhiteboardDocument,
  useActiveSlide,
} from '../../state';
import {
  CommunicationChannel,
  Message,
  PeerConnectionStatistics,
  SessionStatistics,
} from '../../state/communication';
import { SharedMap, YArray, YMap } from '../../state/crdt/y';
import {
  MismatchedSnapshot,
  SynchronizedDocument,
  WhiteboardInstance,
} from '../../state/types';
import { WhiteboardInstanceImpl } from '../../state/whiteboardInstanceImpl';
import { createStore } from '../../store';
import { isInfiniteCanvasMode } from '../isInfiniteCanvasMode';
import { isMatrixRtcMode } from '../isMatrixRtcMode';
import { mockWhiteboard } from './matrixTestUtils';

type MockWhiteboardOptions =
  | {
      slideCount: number;
      whiteboardDocumentVersion?: WhiteboardDocumentVersion;
      slides?: undefined;
    }
  | {
      slideCount?: undefined;
      whiteboardDocumentVersion?: WhiteboardDocumentVersion;
      slides: Array<[string, Array<[string, Element]>]>;
    };

/**
 * Creates a whiteboard manager that returns a single whiteboard with known test data.
 *
 * @remarks Only use for tests
 */
export function mockWhiteboardManager(
  opts: MockWhiteboardOptions = { slideCount: 1 },
): {
  whiteboardManager: Mocked<WhiteboardManager>;
  communicationChannel: Mocked<CommunicationChannel>;
  messageSubject: Subject<Message>;
  setPresentationMode: (
    enable: boolean,
    enableEdit?: boolean,
    presentationType?: 'presentation' | 'presenting',
  ) => void;
  synchronizedDocument: SynchronizedDocument<WhiteboardDocument>;
  mismatchedSnapshotSubject: Subject<MismatchedSnapshot | undefined>;
} {
  const document = createWhiteboardDocument(opts.whiteboardDocumentVersion);

  // we can't use the existing operations because we want to have predictable
  // slide and element ids.
  document.performChange((doc) => {
    const slides =
      opts.slides ??
      range(opts.slideCount).map((idx) => [
        `slide-${idx}`,
        [[`element-${idx}`, mockEllipseElement()]],
      ]);

    doc.set('slideIds', YArray.from(slides.map(([id]) => id)));
    doc.set(
      'slides',
      new YMap(
        slides.map(([slideId, elements]) => {
          const slide = new YMap<unknown>() as SharedMap<Slide>;
          slide.set(
            'elements',
            new YMap(
              elements.map(([id, element]) => [
                id,
                new YMap(Object.entries(element)),
              ]),
            ),
          );
          slide.set('elementIds', YArray.from(elements.map(([id]) => id)));
          slide.set(
            'frameElementIds',
            YArray.from(
              elements
                .filter(([_, element]) => element.type === 'frame')
                .map(([id]) => id),
            ),
          );
          slide.set('selectionGroups', new YMap());
          return [slideId, slide];
        }),
      ),
    );
  });

  // clear the undo manager after the initialization
  document.getUndoManager().clear();

  const messageSubject = new Subject<Message>();
  const peerConnections = {
    'peer-0': mockPeerConnectionStatistics(
      '@user-alice:example.com',
      'connected',
    ),
  };
  const sessions: Record<string, SessionStatistics> = isMatrixRtcMode()
    ? {
        other: { userId: '@user-alice:example.com' },
      }
    : {};
  const communicationChannel = {
    broadcastMessage: vi.fn(),
    observeMessages: vi.fn(() => messageSubject),
    getStatistics: vi.fn(() => ({
      localSession: {
        sessionId: 'own',
      },
      peerConnections,
      sessions,
    })),
    observeStatistics: vi.fn(() =>
      of({
        localSession: {
          sessionId: 'own',
        },
        peerConnections,
        sessions,
      }),
    ),
    destroy: vi.fn(),
  };

  const mismatchedSnapshotSubject = new Subject<
    MismatchedSnapshot | undefined
  >();
  const synchronizedDocument: SynchronizedDocument<WhiteboardDocument> = {
    getDocument: () => document,
    observeDocumentStatistics: () => NEVER,
    observeIsLoading: () => of(false),
    observeMismatchedSnapshot: vi
      .fn()
      .mockReturnValue(mismatchedSnapshotSubject),
    destroy: () => {},
    persist: vi.fn().mockResolvedValue(undefined),
  };

  const whiteboardInstance = new WhiteboardInstanceImpl(
    synchronizedDocument,
    communicationChannel,
    mockWhiteboard(),
    '@user-id:example.com',
  );

  const activeWhiteboardSubject = new BehaviorSubject<
    WhiteboardInstance | undefined
  >(whiteboardInstance);
  const whiteboardManager: Mocked<WhiteboardManager> = {
    getActiveWhiteboardInstance: vi.fn().mockReturnValue(whiteboardInstance),
    getActiveWhiteboardSubject: vi
      .fn()
      .mockReturnValue(activeWhiteboardSubject),
    selectActiveWhiteboardInstance: vi.fn(),
    clear: vi.fn().mockImplementation(() => {
      activeWhiteboardSubject.next(undefined);
    }),
  };

  return {
    whiteboardManager,
    communicationChannel,
    messageSubject,
    synchronizedDocument,
    mismatchedSnapshotSubject,
    setPresentationMode: (enable, enableEdit, presentationType) => {
      let senderUserId: string;
      let senderSessionId: string;

      if (!presentationType || presentationType === 'presentation') {
        senderUserId = '@user-alice:example.com';
        senderSessionId = 'other';
      } else if (presentationType === 'presenting') {
        senderUserId = '@user-id:example.com';
        senderSessionId = 'own';
      } else {
        throw new Error(`unexpected presentation type ${presentationType}`);
      }

      if (isInfiniteCanvasMode()) {
        messageSubject.next({
          senderUserId,
          senderSessionId,
          type: 'net.nordeck.whiteboard.present_frame',
          content: {
            view: enable
              ? {
                  isEditMode: enableEdit ? enableEdit : false,
                  frameId: 'frame-0',
                }
              : undefined,
          },
        });
      } else {
        messageSubject.next({
          senderUserId,
          senderSessionId,
          type: 'net.nordeck.whiteboard.present_slide',
          content: {
            view: enable
              ? {
                  isEditMode: enableEdit ? enableEdit : false,
                  slideId: 'slide-0',
                }
              : undefined,
          },
        });
      }
    },
  };
}

/**
 * Register all providers that are needed to test components that use the whiteboard state.
 *
 * @remarks Only use for tests
 */
export function WhiteboardTestingContextProvider({
  children,
  whiteboardManager,
  widgetApi,
}: PropsWithChildren<{
  whiteboardManager: WhiteboardManager;
  widgetApi: WidgetApi;
}>) {
  const [store] = useState(() => createStore({ widgetApi }));
  return (
    <SvgScaleContextProvider>
      <WidgetApiMockProvider value={widgetApi}>
        <Provider store={store}>
          <WhiteboardManagerProvider whiteboardManager={whiteboardManager}>
            <ProvideActiveSlide>
              <ElementAttachFrameProvider>
                {children}
              </ElementAttachFrameProvider>
            </ProvideActiveSlide>
          </WhiteboardManagerProvider>
        </Provider>
      </WidgetApiMockProvider>
    </SvgScaleContextProvider>
  );
}

function ProvideActiveSlide({ children }: PropsWithChildren<{}>) {
  const { activeSlideId } = useActiveSlide();

  if (!activeSlideId) {
    return <Fragment />;
  }

  return <SlideProvider slideId={activeSlideId}>{children}</SlideProvider>;
}

export function mockPeerConnectionStatistics(
  remoteUserId: string,
  connectionState: string,
  remoteSessionId: string = 'other',
  remoteParticipantIdentities?: string[],
): PeerConnectionStatistics {
  return {
    remoteUserId,
    connectionState,
    remoteSessionId,
    remoteParticipantIdentities,
    impolite: true,
    bytesReceived: 0,
    bytesSent: 0,
    packetsReceived: 0,
    packetsSent: 0,
    signalingState: 'stable',
    iceConnectionState: 'connected',
    iceGatheringState: 'complete',
    dataChannelState: 'open',
  };
}

export function mockRectangleElement(
  shape: Partial<ShapeElement> = {},
): ShapeElement {
  return {
    type: 'shape',
    kind: 'rectangle',
    position: { x: 0, y: 1 },
    fillColor: '#ffffff',
    height: 100,
    width: 50,
    text: '',
    textFontFamily: 'Inter',
    ...shape,
  };
}

export function mockCircleElement(
  shape: Partial<ShapeElement> = {},
): ShapeElement {
  return {
    type: 'shape',
    kind: 'circle',
    position: { x: 0, y: 1 },
    fillColor: '#ffffff',
    textFontFamily: 'Inter',
    height: 100,
    width: 50,
    text: '',
    ...shape,
  };
}

export function mockTriangleElement(
  shape: Partial<ShapeElement> = {},
): ShapeElement {
  return {
    type: 'shape',
    kind: 'triangle',
    position: { x: 0, y: 1 },
    fillColor: '#ffffff',
    textFontFamily: 'Inter',
    height: 100,
    width: 50,
    text: '',
    ...shape,
  };
}

export function mockBlockArrowElement(
  shape: Partial<ShapeElement> = {},
): ShapeElement {
  return {
    type: 'shape',
    kind: 'block-arrow',
    position: { x: 0, y: 1 },
    fillColor: '#ffffff',
    height: 100,
    width: 50,
    text: '',
    textFontFamily: 'Inter',
    ...shape,
  };
}

export function mockEllipseElement(
  shape: Partial<ShapeElement> = {},
): ShapeElement {
  return {
    type: 'shape',
    kind: 'ellipse',
    position: { x: 0, y: 1 },
    fillColor: '#ffffff',
    textFontFamily: 'Inter',
    height: 100,
    width: 50,
    text: '',
    ...shape,
  };
}

export function mockLineElement(
  path: Partial<LinePathElement> = {},
): LinePathElement {
  return {
    type: 'path',
    kind: 'line',
    position: { x: 0, y: 1 },
    strokeColor: '#ffffff',
    points: [
      { x: 0, y: 1 },
      { x: 2, y: 3 },
    ],
    ...path,
  };
}

export function mockPolylineElement(
  path: Partial<PolylinePathElement> = {},
): PolylinePathElement {
  return {
    type: 'path',
    kind: 'polyline',
    position: { x: 0, y: 1 },
    strokeColor: '#ffffff',
    points: [
      { x: 0, y: 1 },
      { x: 2, y: 3 },
      { x: 4, y: 5 },
    ],
    ...path,
  };
}

export function mockCurveElement(
  path: Partial<CurvePathElement> = {},
): CurvePathElement {
  return {
    type: 'path',
    kind: 'curve',
    position: { x: 0, y: 1 },
    strokeColor: '#ffffff',
    points: [
      { x: 0, y: 0 },
      { x: 4, y: 6 },
    ],
    svgPathD: 'M0,0 C2,4 4,6 4,6',
    ...path,
  };
}

export function mockImageElement(
  image: Partial<ImageElement> = {},
): ImageElement {
  return {
    type: 'image',
    mxc: 'mxc://example.com/test1234',
    fileName: 'test.jpg',
    position: { x: 10, y: 20 },
    width: 200,
    height: 100,
    ...image,
  };
}

export function mockFrameElement(
  frame: Partial<FrameElement> = {},
): FrameElement {
  return {
    type: 'frame',
    position: { x: 10, y: 20 },
    width: 200,
    height: 100,
    ...frame,
  };
}

/**
 * Text elements are rectangles with a transparent background.
 */
export function mockTextElement(shape: Partial<ShapeElement> = {}): Element {
  return {
    type: 'shape',
    kind: 'rectangle',
    position: { x: 0, y: 1 },
    fillColor: 'transparent',
    textFontFamily: 'Inter',
    height: 100,
    width: 50,
    text: 'text',
    ...shape,
  };
}

export function DisableWhiteboardHotkeys({ children }: PropsWithChildren<{}>) {
  usePauseHotkeysScope(HOTKEY_SCOPE_WHITEBOARD);
  return <>{children}</>;
}

/**
 * Mock the fullscreen API {@link https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API}
 *
 * Set document.fullscreenElement to null.
 * Mock document.exitFullscreen() to reset document.fullscreenElement to null.
 * Also mock document.documentElement.requestFullscreen() to set document.fullscreenElement to an empty object.
 * Both mocked functions dispatch a "fullscreenchange" event on document and return a resolved Promise.
 */
export function mockFullscreenApi(): void {
  // @ts-expect-error Ignore TS and linter here for setting a mocked API
  document.fullscreenElement = null;

  document.exitFullscreen = vi.fn(function () {
    // @ts-expect-error Ignore TS and linter here for setting a mocked API
    document.fullscreenElement = null;
    document.dispatchEvent(new Event('fullscreenchange'));
    return Promise.resolve();
  });

  document.documentElement.requestFullscreen = vi.fn(function () {
    // @ts-expect-error Ignore TS and linter here for setting a mocked API
    document.fullscreenElement = {};
    document.dispatchEvent(new Event('fullscreenchange'));
    return Promise.resolve();
  });
}
