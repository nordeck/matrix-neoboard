/*
 * Copyright 2024 Nordeck IT + Consulting GmbH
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

import clamp from 'lodash/clamp';
import {
  BoundingRect,
  calculateBoundingRectForElements,
  Element,
  Elements,
  PathElement,
  Point,
} from '../../../../state';
import { ElementOverrideUpdate } from '../../../ElementOverridesProvider';
import { snapToGrid } from '../../Grid';
import { gridCellSize } from '../../constants';
import {
  computeResizingConnectingPathElementOverDeltaPoints,
  computeResizingConnectingPathElements,
} from '../Resizable';

export function calculateMoveElementsOverrideUpdates(
  elements: Elements,
  dx: number,
  dy: number,
  connectingPathElements: Record<string, PathElement>,
): ElementOverrideUpdate[] {
  const delta: Point = { x: dx, y: dy };

  const elementOverrides: ElementOverrideUpdate[] = Object.entries(
    elements,
  ).map(([elementId, element]) => ({
    elementId,
    elementOverride: {
      position: { x: element.position.x + dx, y: element.position.y + dy },
    },
  }));

  const pathOverrides: ElementOverrideUpdate[] = Object.entries(
    connectingPathElements,
  ).map(([pathId, path]) => ({
    elementId: pathId,
    elementOverride: computeResizingConnectingPathElementOverDeltaPoints(
      { position: path.position, points: path.points },
      [
        path.connectedElementStart && elements[path.connectedElementStart]
          ? delta
          : undefined,
        path.connectedElementEnd && elements[path.connectedElementEnd]
          ? delta
          : undefined,
      ],
    ),
  }));

  return [...elementOverrides, ...pathOverrides];
}

export function calculateElementOverrideUpdates(
  elements: Elements,
  rectX: number,
  rectY: number,
  viewportWidth: number,
  viewportHeight: number,
  connectingPathElements?: Record<string, PathElement>,
  boundingRect?: BoundingRect,
): ElementOverrideUpdate[] {
  const {
    offsetX,
    offsetY,
    width: rectWidth,
    height: rectHeight,
  } = calculateBoundingRectForElements(Object.values(elements));

  const deltaX = rectX - offsetX;
  const deltaY = rectY - offsetY;

  const overrides: ElementOverrideUpdate[] = Object.entries(elements).map(
    ([elemId, element]) => {
      const x = element.position.x + deltaX;
      const y = element.position.y + deltaY;

      return {
        elementId: elemId,
        elementOverride: {
          position: {
            x: clamp(x, x - rectX, viewportWidth - 1 - (rectX + rectWidth - x)),
            y: clamp(
              y,
              y - rectY,
              viewportHeight - 1 - (rectY + rectHeight - y),
            ),
          },
        },
      };
    },
  );

  if (connectingPathElements && boundingRect) {
    const startDimensions = {
      x: boundingRect.offsetX,
      y: boundingRect.offsetY,
      width: boundingRect.width,
      height: boundingRect.height,
    };
    const endDimensions = {
      x: rectX,
      y: rectY,
      width: rectWidth,
      height: rectHeight,
    };
    overrides.push(
      ...computeResizingConnectingPathElements(
        connectingPathElements,
        elements,
        startDimensions,
        endDimensions,
      ),
    );
  }

  return overrides;
}

/**
 * Changes elements overrides to snap to the grid.
 *
 * The selection is snapped as a whole: a single snap offset is calculated so
 * that the grabbed element snaps to the grid, and this offset is applied to
 * every selected element. This keeps the relative positions of the selected
 * elements intact, e.g. the offset between overlapping sticky notes.
 * If the selection is not moved by one of its elements (e.g. by its border),
 * the top-left most position of the selected elements is snapped instead.
 * Connected path elements are resized to follow the snapped elements.
 *
 * @param elementOverrideUpdates elements overrides
 * @param elements selected elements with overrides
 * @param connectingPathElements not selected connecting paths
 * @param grabbedElementId the element the selection is moved by, if any
 * @return elements overrides with snapping applied
 */
export function snapToGridElementOverrideUpdates(
  elementOverrideUpdates: ElementOverrideUpdate[],
  elements: Elements,
  connectingPathElements: Record<string, PathElement>,
  grabbedElementId?: string,
): ElementOverrideUpdate[] {
  const snapDelta = calculateSnapToGridDelta(elements, grabbedElementId);

  return elementOverrideUpdates.map(({ elementId, elementOverride }) => {
    const element = elements[elementId];

    if (element) {
      const position = elementOverride?.position ?? element.position;
      return {
        elementId,
        elementOverride: {
          ...elementOverride,
          position: {
            x: position.x + snapDelta.x,
            y: position.y + snapDelta.y,
          },
        },
      };
    }

    const pathElement = connectingPathElements[elementId];

    if (pathElement) {
      return {
        elementId,
        elementOverride: computeResizingConnectingPathElementOverDeltaPoints(
          {
            position: elementOverride?.position ?? pathElement.position,
            points: elementOverride?.points ?? pathElement.points,
          },
          [
            pathElement.connectedElementStart &&
            elements[pathElement.connectedElementStart]
              ? snapDelta
              : undefined,
            pathElement.connectedElementEnd &&
            elements[pathElement.connectedElementEnd]
              ? snapDelta
              : undefined,
          ],
        ),
      };
    }

    return { elementId, elementOverride };
  });
}

/**
 * Calculates the offset that snaps the selection to the grid.
 *
 * The position of the grabbed element is snapped, so the element under the
 * cursor ends up on the grid. Without a grabbed element, the top-left most
 * position of the elements is snapped.
 *
 * The element positions are used instead of the bounding rect, so that a
 * single element snaps exactly like before, also when it is rotated.
 *
 * @param elements the elements to snap
 * @param grabbedElementId the element the selection is moved by, if any
 * @return the offset to apply to all elements
 */
function calculateSnapToGridDelta(
  elements: Elements,
  grabbedElementId: string | undefined,
): Point {
  const grabbedElement =
    grabbedElementId !== undefined ? elements[grabbedElementId] : undefined;
  const anchor = grabbedElement
    ? grabbedElement.position
    : findTopLeftMostPosition(Object.values(elements));

  if (!anchor) {
    return { x: 0, y: 0 };
  }

  return {
    x: snapToGrid(anchor.x, gridCellSize) - anchor.x,
    y: snapToGrid(anchor.y, gridCellSize) - anchor.y,
  };
}

/**
 * Finds the smallest x and the smallest y of the element positions.
 *
 * @param elements the elements
 * @return the top-left most position, or undefined if there are no elements
 */
function findTopLeftMostPosition(elements: Element[]): Point | undefined {
  if (elements.length === 0) {
    return undefined;
  }

  let x = Infinity;
  let y = Infinity;
  for (const { position } of elements) {
    x = Math.min(x, position.x);
    y = Math.min(y, position.y);
  }

  return { x, y };
}
