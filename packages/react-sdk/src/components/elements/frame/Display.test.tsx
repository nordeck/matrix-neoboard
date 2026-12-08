/*
 * Copyright 2025 Nordeck IT + Consulting GmbH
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

import { MockedWidgetApi, mockWidgetApi } from '@matrix-widget-toolkit/testing';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ComponentType, PropsWithChildren } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mockFrameElement,
  mockWhiteboardManager,
  WhiteboardTestingContextProvider,
} from '../../../lib/testUtils';
import { FrameElement, Point, WhiteboardSlideInstance } from '../../../state';
import { ActiveTool, LayoutStateProvider, useLayoutState } from '../../Layout';
import { useSvgScaleContext } from '../../Whiteboard';
import { SvgCanvas } from '../../Whiteboard/SvgCanvas';
import { SvgScaleContextType } from '../../Whiteboard/SvgScaleContext';
import FrameDisplay from './Display';

// pass the client position through, so the tests can tell which position was converted
vi.mock('../../Whiteboard/SvgCanvas/utils', async () => ({
  ...(await vi.importActual('../../Whiteboard/SvgCanvas/utils')),
  calculateSvgCoords: (position: Point) => position,
}));

describe('<FrameDisplay />', () => {
  let widgetApi: MockedWidgetApi;
  let activeSlide: WhiteboardSlideInstance;
  let dragSelectStartCoords: Point | undefined;
  let setDragSelectStartCoords: (point?: Point) => void;
  let setActiveTool: (tool: ActiveTool) => void;
  let svgScaleContextState: SvgScaleContextType;
  let Wrapper: ComponentType<PropsWithChildren<{}>>;

  beforeEach(() => {
    widgetApi = mockWidgetApi();

    const { whiteboardManager } = mockWhiteboardManager();
    activeSlide = whiteboardManager
      .getActiveWhiteboardInstance()!
      .getSlide('slide-0');

    function LayoutStateExtractor() {
      ({ dragSelectStartCoords, setDragSelectStartCoords, setActiveTool } =
        useLayoutState());
      return null;
    }

    function SvgScaleContextExtractor() {
      svgScaleContextState = useSvgScaleContext();
      return null;
    }

    Wrapper = ({ children }) => {
      return (
        <LayoutStateProvider>
          <LayoutStateExtractor />
          <WhiteboardTestingContextProvider
            whiteboardManager={whiteboardManager}
            widgetApi={widgetApi}
          >
            <SvgScaleContextExtractor />
            <SvgCanvas viewportWidth={200} viewportHeight={200}>
              {children}
            </SvgCanvas>
          </WhiteboardTestingContextProvider>
        </LayoutStateProvider>
      );
    };
  });

  afterEach(() => {
    widgetApi.stop();
  });

  it('should render as expected', () => {
    const element = mockFrameElement();
    render(
      <FrameDisplay
        elementId="element-0"
        activeElementIds={[]}
        elements={{}}
        {...element}
        active={false}
        readOnly={false}
      />,
      {
        wrapper: Wrapper,
      },
    );

    expect(screen.getByTestId('element-frame-element-0'))
      .toMatchInlineSnapshot(`
      <g
        data-testid="element-frame-element-0"
      >
        <rect
          fill="#fff"
          height="100"
          stroke="#9e9e9e"
          stroke-width="2"
          width="200"
          x="10"
          y="20"
        />
      </g>
    `);
  });

  describe('drag select', () => {
    let frameElement: FrameElement;
    let frameId: string;
    let commonProps: FrameElement & { elementId: string; readOnly: boolean };

    beforeEach(() => {
      frameElement = mockFrameElement({
        position: { x: 0, y: 0 },
        width: 200,
        height: 200,
      });
      frameId = activeSlide.addElement(frameElement);
      // adding an element selects it
      activeSlide.setActiveElementId(undefined);

      commonProps = { elementId: frameId, readOnly: false, ...frameElement };
    });

    it.each(['mouse', 'pen'] as const)(
      'should start the drag select with %s above an unselected frame',
      (pointerType) => {
        render(<FrameDisplay {...commonProps} active={false} />, {
          wrapper: Wrapper,
        });
        const frame = screen.getByTestId(`element-frame-${frameId}`);

        pressAndMove(frame, pointerType);

        expect(dragSelectStartCoords).toEqual({ x: 60, y: 60 });
      },
    );

    it.each(['mouse', 'pen'] as const)(
      'should not start the drag select with %s above a selected frame',
      (pointerType) => {
        activeSlide.setActiveElementIds([frameId]);
        render(<FrameDisplay {...commonProps} active={true} />, {
          wrapper: Wrapper,
        });
        const frame = screen.getByTestId(`element-frame-${frameId}`);

        pressAndMove(frame, pointerType);

        expect(dragSelectStartCoords).toBeUndefined();
        expect(activeSlide.getActiveElementIds()).toEqual([frameId]);
      },
    );

    it('should not start the drag select with a touch above an unselected frame', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      pressAndMove(frame, 'touch');

      expect(dragSelectStartCoords).toBeUndefined();
      expect(activeSlide.getActiveElementIds()).toEqual([]);
    });

    it('should not start the drag select on small movements', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      pressAndMove(frame, 'mouse', { x: 60, y: 60 }, { x: 1, y: 1 });

      expect(dragSelectStartCoords).toBeUndefined();
    });

    it('should not pan the canvas during drag select', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);
      const initialTranslation = svgScaleContextState.translation;

      // Like a browser, fire each pointer event followed by its compatibility
      // touch event (react-draggable doesn't listen to pointer events).
      fireEvent.pointerDown(frame, {
        isPrimary: true,
        pointerType: 'pen',
        button: 0,
        buttons: 1,
        clientX: 600,
        clientY: 600,
      });

      // react-draggable reads the position from targetTouches/changedTouches
      fireEvent.touchStart(frame, {
        touches: [{ identifier: 0, clientX: 600, clientY: 600 }],
        targetTouches: [{ identifier: 0, clientX: 600, clientY: 600 }],
        changedTouches: [{ identifier: 0, clientX: 600, clientY: 600 }],
      });

      fireEvent.pointerMove(frame, {
        isPrimary: true,
        pointerType: 'pen',
        button: -1,
        buttons: 1,
        clientX: 700,
        clientY: 750,
      });
      fireEvent.touchMove(frame, {
        touches: [{ identifier: 0, clientX: 700, clientY: 750 }],
        targetTouches: [{ identifier: 0, clientX: 700, clientY: 750 }],
        changedTouches: [{ identifier: 0, clientX: 700, clientY: 750 }],
      });

      // the pen started a drag select
      expect(dragSelectStartCoords).toEqual({ x: 600, y: 600 });

      fireEvent.pointerUp(frame, {
        isPrimary: true,
        pointerType: 'pen',
        button: 0,
        buttons: 0,
        clientX: 700,
        clientY: 750,
      });
      fireEvent.touchEnd(frame, {
        touches: [],
        targetTouches: [],
        changedTouches: [{ identifier: 0, clientX: 700, clientY: 750 }],
      });

      // pan should not happen
      expect(svgScaleContextState.translation).toEqual(initialTranslation);
    });

    it('should start the drag select from the position the pointer was pressed at', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      pressAndMove(frame, 'mouse', { x: 30, y: 40 }, { x: 20, y: 30 });

      expect(dragSelectStartCoords).toEqual({ x: 30, y: 40 });
    });

    it('should not start the drag select if the pointer was not pressed initially above the frame', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      // assume the pointer was pressed outside of frame and then moved over the frame (dragSelectStartPositionRef unset)
      fireEvent.pointerMove(frame, {
        isPrimary: true,
        pointerType: 'mouse',
        button: -1,
        buttons: 1,
        clientX: 100,
        clientY: 100,
      });

      expect(dragSelectStartCoords).toBeUndefined();
    });

    it('should not start the drag select just by receiving pointerMove after drag select was released', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      fireEvent.pointerDown(frame, {
        isPrimary: true,
        pointerType: 'mouse',
        button: 0,
        buttons: 1,
        clientX: 60,
        clientY: 60,
      });
      fireEvent.pointerUp(frame, {
        isPrimary: true,
        pointerType: 'mouse',
        button: 0,
        buttons: 0,
        clientX: 60,
        clientY: 60,
      });

      //  dragSelectStartPositionRef cleared

      fireEvent.pointerMove(frame, {
        isPrimary: true,
        pointerType: 'mouse',
        button: -1,
        buttons: 1,
        clientX: 100,
        clientY: 100,
      });

      expect(dragSelectStartCoords).toBeUndefined();
    });

    it('should not start the drag select once a move (without the left button) cancelled it', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      fireEvent.pointerDown(frame, {
        isPrimary: true,
        pointerType: 'mouse',
        button: 0,
        buttons: 1,
        clientX: 60,
        clientY: 60,
      });
      // the left button is no longer pressed
      fireEvent.pointerMove(frame, {
        isPrimary: true,
        pointerType: 'mouse',
        button: -1,
        buttons: 0,
        clientX: 61,
        clientY: 61,
      });

      //  dragSelectStartPositionRef cleared by previous move

      fireEvent.pointerMove(frame, {
        isPrimary: true,
        pointerType: 'mouse',
        button: -1,
        buttons: 1,
        clientX: 100,
        clientY: 100,
      });

      expect(dragSelectStartCoords).toBeUndefined();
    });

    it('should not block a finger from panning right after drag select', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      // Pen gesture follows the drag-select route.
      pressAndMove(frame, 'pen', { x: 600, y: 600 }, { x: 100, y: 150 });
      fireEvent.pointerUp(frame, {
        isPrimary: true,
        pointerType: 'pen',
        button: 0,
        buttons: 0,
        clientX: 700,
        clientY: 750,
      });
      expect(dragSelectStartCoords).toEqual({ x: 600, y: 600 });
      expect(svgScaleContextState.translation).toEqual({ x: 0, y: 0 });
      // DragSelect layer clears the start coords
      act(() => setDragSelectStartCoords(undefined));

      // Finger gesture follows. Draggable can't tell the difference, but isPenOnUnselectedFrameRef gets cleared, so handlers follow the canvas pan route.
      fireEvent.pointerDown(frame, {
        isPrimary: true,
        pointerType: 'touch',
        button: 0,
        buttons: 1,
        clientX: 600,
        clientY: 600,
      });
      fireEvent.touchStart(frame, {
        touches: [{ identifier: 0, clientX: 600, clientY: 600 }],
        targetTouches: [{ identifier: 0, clientX: 600, clientY: 600 }],
        changedTouches: [{ identifier: 0, clientX: 600, clientY: 600 }],
      });
      fireEvent.pointerMove(frame, {
        isPrimary: true,
        pointerType: 'touch',
        button: -1,
        buttons: 1,
        clientX: 700,
        clientY: 750,
      });
      fireEvent.touchMove(frame, {
        touches: [{ identifier: 0, clientX: 700, clientY: 750 }],
        targetTouches: [{ identifier: 0, clientX: 700, clientY: 750 }],
        changedTouches: [{ identifier: 0, clientX: 700, clientY: 750 }],
      });
      fireEvent.touchEnd(frame, {
        touches: [],
        targetTouches: [],
        changedTouches: [{ identifier: 0, clientX: 700, clientY: 750 }],
      });

      // Finger panned the canvas instead of starting a drag select
      expect(dragSelectStartCoords).toBeUndefined();
      expect(svgScaleContextState.translation).toEqual({ x: 100, y: 150 });
    });

    it('should not start the drag select if a non primary pointer is down', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      fireEvent.pointerDown(frame, {
        isPrimary: true,
        pointerType: 'pen',
        button: 0,
        buttons: 1,
        clientX: 60,
        clientY: 60,
      });

      // A second pointer (another pen/stylus) touches while the primary pen is down.
      fireEvent.pointerDown(frame, {
        isPrimary: false,
        pointerType: 'pen',
        button: 0,
        buttons: 1,
        clientX: 300,
        clientY: 300,
      });
      fireEvent.pointerMove(frame, {
        isPrimary: true,
        pointerType: 'pen',
        button: -1,
        buttons: 1,
        clientX: 100,
        clientY: 100,
      });

      expect(dragSelectStartCoords).toBeUndefined();
    });

    it('should not let a non primary pointer unblock the canvas pan of the primary pen', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);
      const initialTranslation = svgScaleContextState.translation;

      fireEvent.pointerDown(frame, {
        isPrimary: true,
        pointerType: 'pen',
        button: 0,
        buttons: 1,
        clientX: 600,
        clientY: 600,
      });
      fireEvent.touchStart(frame, {
        touches: [{ identifier: 0, clientX: 600, clientY: 600 }],
        targetTouches: [{ identifier: 0, clientX: 600, clientY: 600 }],
        changedTouches: [{ identifier: 0, clientX: 600, clientY: 600 }],
      });

      // A second pointer is pressed while the primary pen is down.
      // It must not reset the per-gesture pen state of the primary pen.
      fireEvent.pointerDown(frame, {
        isPrimary: false,
        pointerType: 'pen',
        button: 0,
        buttons: 1,
        clientX: 300,
        clientY: 300,
      });

      fireEvent.pointerMove(frame, {
        isPrimary: true,
        pointerType: 'pen',
        button: -1,
        buttons: 1,
        clientX: 700,
        clientY: 750,
      });
      fireEvent.touchMove(frame, {
        touches: [{ identifier: 0, clientX: 700, clientY: 750 }],
        targetTouches: [{ identifier: 0, clientX: 700, clientY: 750 }],
        changedTouches: [{ identifier: 0, clientX: 700, clientY: 750 }],
      });
      fireEvent.touchEnd(frame, {
        touches: [],
        targetTouches: [],
        changedTouches: [{ identifier: 0, clientX: 700, clientY: 750 }],
      });

      // gesture results with no drag select and no pan
      expect(dragSelectStartCoords).toBeUndefined();
      expect(svgScaleContextState.translation).toEqual(initialTranslation);
    });

    it('should not start the drag select if 2 primary pointers are pressed during the gesture', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      fireEvent.pointerDown(frame, {
        isPrimary: true,
        pointerType: 'pen',
        button: 0,
        buttons: 1,
        clientX: 60,
        clientY: 60,
      });

      // A second primary pointer type (touch) is pressed while the pen is down.
      fireEvent.pointerDown(frame, {
        isPrimary: true,
        pointerType: 'touch',
        button: 0,
        buttons: 1,
        clientX: 300,
        clientY: 300,
      });
      fireEvent.pointerMove(frame, {
        isPrimary: true,
        pointerType: 'pen',
        button: -1,
        buttons: 1,
        clientX: 100,
        clientY: 100,
      });

      expect(dragSelectStartCoords).toBeUndefined();
    });

    it('should not start the drag select from a previous gesture whose pointer up was missed', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      // The pointer is pressed above the frame, but released outside of it,
      // the frame never receives the pointer up.
      fireEvent.pointerDown(frame, {
        isPrimary: true,
        pointerType: 'mouse',
        button: 0,
        buttons: 1,
        clientX: 60,
        clientY: 60,
      });

      // The frame gets selected in the meantime, so the next pointer down
      // returns early. It must still clear the start position of the previous
      // gesture, otherwise the move below would start a drag select from it.
      act(() => activeSlide.setActiveElementIds([frameId]));
      fireEvent.pointerDown(frame, {
        isPrimary: true,
        pointerType: 'mouse',
        button: 0,
        buttons: 1,
        clientX: 80,
        clientY: 80,
      });
      fireEvent.pointerMove(frame, {
        isPrimary: true,
        pointerType: 'mouse',
        button: -1,
        buttons: 1,
        clientX: 100,
        clientY: 100,
      });

      expect(dragSelectStartCoords).toBeUndefined();
    });

    it('should not start the drag select if another tool than select is active', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      act(() => setActiveTool('rectangle'));
      pressAndMove(frame, 'mouse');

      expect(dragSelectStartCoords).toBeUndefined();
    });

    it('should start the drag select only once per gesture', () => {
      render(<FrameDisplay {...commonProps} active={false} />, {
        wrapper: Wrapper,
      });
      const frame = screen.getByTestId(`element-frame-${frameId}`);

      pressAndMove(frame, 'mouse');
      expect(dragSelectStartCoords).toEqual({ x: 60, y: 60 });

      // The DragSelect layer ends the drag select
      act(() => setDragSelectStartCoords(undefined));

      // Further moves of the same gesture must not start it again
      fireEvent.pointerMove(frame, {
        isPrimary: true,
        pointerType: 'mouse',
        button: -1,
        buttons: 1,
        clientX: 100,
        clientY: 100,
      });

      expect(dragSelectStartCoords).toBeUndefined();
    });
  });
});

function pressAndMove(
  element: HTMLElement,
  pointerType: 'mouse' | 'pen' | 'touch',
  clientXY: Point = { x: 60, y: 60 },
  delta: Point = { x: 5, y: 5 },
) {
  fireEvent.pointerDown(element, {
    isPrimary: true,
    pointerType,
    button: 0,
    buttons: 1,
    clientX: clientXY.x,
    clientY: clientXY.y,
  });
  fireEvent.pointerMove(element, {
    isPrimary: true,
    pointerType,
    button: -1,
    buttons: 1,
    clientX: clientXY.x + delta.x,
    clientY: clientXY.y + delta.y,
  });
}
