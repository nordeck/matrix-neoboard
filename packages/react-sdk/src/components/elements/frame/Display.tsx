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

import { useTheme } from '@mui/material';
import React, {
  MutableRefObject,
  PointerEvent,
  PropsWithChildren,
  useCallback,
  useRef,
} from 'react';
import {
  FrameElement,
  isPositionClose,
  Point,
  useWhiteboardSlideInstance,
} from '../../../state';
import { useLayoutState } from '../../Layout';
import {
  ElementContextMenu,
  MoveableElement,
  SelectableElement,
  WithExtendedSelectionProps,
} from '../../Whiteboard';
import { useSvgCanvasContext } from '../../Whiteboard/SvgCanvas';

type DisplayProps = FrameElement & WithExtendedSelectionProps;

const FrameDisplay: React.FC<DisplayProps> = ({
  elementId,
  activeElementIds = [],
  active,
  readOnly,
  elements = {},
  frameHasElementMoved = false,
  ...frameProps
}) => {
  const theme = useTheme();

  const renderedChild = (
    <g data-testid={`element-frame-${elementId}`}>
      <rect
        x={frameProps.position.x}
        y={frameProps.position.y}
        fill={theme.palette.common.white}
        height={frameProps.height}
        stroke={
          frameHasElementMoved
            ? theme.palette.primary.main
            : theme.palette.grey[500]
        }
        strokeWidth="2"
        width={frameProps.width}
      />
    </g>
  );

  // Remember whether the gesture is performed by a pen on an unselected frame,
  // the DraggableCore (MoveableElement) can't tell a pen and a finger apart.
  const isPenOnUnselectedFrameRef = useRef(false);

  if (readOnly) {
    return renderedChild;
  }

  return (
    <FrameDragSelect
      elementId={elementId}
      isPenOnUnselectedFrameRef={isPenOnUnselectedFrameRef}
    >
      <SelectableElement
        active={active}
        readOnly={readOnly}
        elementId={elementId}
        isFrameElement={true}
      >
        <MoveableElement
          elementId={elementId}
          elements={elements}
          isPenOnUnselectedFrameRef={isPenOnUnselectedFrameRef}
        >
          <ElementContextMenu
            elementId={elementId}
            activeElementIds={activeElementIds}
          >
            {renderedChild}
          </ElementContextMenu>
        </MoveableElement>
      </SelectableElement>
    </FrameDragSelect>
  );
};

export default React.memo(FrameDisplay);

/**
 * Wrapper component that allows starting a drag select above an unselected frame (like on the empty
 * canvas area) with the mouse left button or a pen.
 * Can't have  this in FrameDisplay directly because useLayoutState hook can't be used in SlidePreview (readOnly condition).
 */
function FrameDragSelect({
  elementId,
  children,
  isPenOnUnselectedFrameRef,
}: PropsWithChildren<{
  elementId: string;
  isPenOnUnselectedFrameRef: MutableRefObject<boolean>;
}>) {
  const slideInstance = useWhiteboardSlideInstance();
  const { activeTool, setDragSelectStartCoords } = useLayoutState();
  const { calculateSvgCoords } = useSvgCanvasContext();
  const isInSelectionMode = activeTool === 'select';

  const dragSelectStartPositionRef = useRef<Point>();

  const handlePointerDownCapture = useCallback(
    (event: PointerEvent) => {
      // Clear the pending drag select for every pointer gesture start.
      dragSelectStartPositionRef.current = undefined;

      if (!event.isPrimary) return;

      // Only the primary pointer resets the per-gesture pen state.
      // Should not block a finger from panning right after drag select.
      isPenOnUnselectedFrameRef.current = false;

      // should not start the drag select if another tool than select is active
      if (!isInSelectionMode) {
        return;
      }

      // only a mouse left button or a pen tip can start the drag select
      if (event.pointerType === 'touch' || event.button !== 0) {
        return;
      }

      const activeElementIds = slideInstance.getActiveElementIds();
      if (activeElementIds.includes(elementId)) return;

      // drag select may be allowed to start on the next pointer move
      isPenOnUnselectedFrameRef.current = event.pointerType === 'pen';
      dragSelectStartPositionRef.current = {
        x: event.clientX,
        y: event.clientY,
      };
    },
    [elementId, isInSelectionMode, isPenOnUnselectedFrameRef, slideInstance],
  );

  const handlePointerMoveCapture = useCallback(
    (event: PointerEvent) => {
      const startPosition = dragSelectStartPositionRef.current;
      if (!startPosition) return;

      // should not start the drag select once a move without the left button cancelled it
      if (event.buttons !== 1) {
        dragSelectStartPositionRef.current = undefined;
        return;
      }

      // Ignore small movements
      if (
        isPositionClose(startPosition, { x: event.clientX, y: event.clientY })
      ) {
        return;
      }

      // Once the drag select has started, the frame's handlers are no longer involved.
      // Pointer events will land on the drag select layer instead.
      dragSelectStartPositionRef.current = undefined;
      setDragSelectStartCoords(calculateSvgCoords(startPosition));

      if (
        event.pointerType === 'pen' &&
        event.target instanceof Element &&
        event.target.hasPointerCapture(event.pointerId)
      ) {
        // release the event capture, or the drag select layer won't get pointer move events
        event.target.releasePointerCapture(event.pointerId);
      }
    },
    [calculateSvgCoords, setDragSelectStartCoords],
  );

  const handlePointerUpCapture = useCallback(() => {
    dragSelectStartPositionRef.current = undefined;
  }, []);

  // The handlers are registered in the capture phase, so they run before the
  // inner selectable element, which stops the propagation of pointer events to Selectable/Movable
  return (
    <g
      onPointerDownCapture={handlePointerDownCapture}
      onPointerMoveCapture={handlePointerMoveCapture}
      onPointerUpCapture={handlePointerUpCapture}
    >
      {children}
    </g>
  );
}
