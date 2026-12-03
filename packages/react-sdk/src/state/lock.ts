/*
 * Copyright 2026 Nordeck IT + Consulting GmbH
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

// Do not import from the index file to prevent cyclic dependencies
import { useMemo } from 'react';
import { Element, FrameElement } from './crdt';
import { Elements, WhiteboardSlideInstance } from './types';
import { useElements } from './useWhiteboardSlideInstance';
import { findActiveAndAttachedElementIds } from './utils';

/**
 * Checks whether any of the given elements is locked.
 * Only the given elements are checked. Use {@link isSelectionLocked} to also
 * include the elements attached to selected frames.
 * @param elements elements to check
 * @returns true if at least one element is locked
 */
export function isAnyElementLocked(elements: Elements): boolean {
  return Object.values(elements).some((element) => element.locked);
}

/**
 * Checks whether all of the given elements are locked.
 * A selection that contains unlocked elements is considered unlocked.
 * @param elements elements to check
 * @returns true if there is at least one element and all are locked
 */
export function areAllElementsLocked(elements: Elements): boolean {
  const values = Object.values(elements);
  return values.length > 0 && values.every((element) => element.locked);
}

/**
 * Finds all elements that move together with the given elements: the
 * elements themselves and the elements attached to selected frames.
 * Connected paths are not included: like in other whiteboards, a locked path
 * still follows the shapes it is connected to.
 * @param selectedElements the selected elements
 * @returns ids of the selected and the attached elements
 */
export function findLockScopeElementIds(selectedElements: Elements): string[] {
  const selectedFrameElements: Elements<FrameElement> = {};
  for (const [elementId, element] of Object.entries(selectedElements)) {
    if (element.type === 'frame') {
      selectedFrameElements[elementId] = element;
    }
  }

  return findActiveAndAttachedElementIds(
    Object.keys(selectedElements),
    selectedFrameElements,
  );
}

/**
 * Checks whether a selection is locked. A selection is locked if any selected
 * element or any element attached to a selected frame is locked, because all
 * of them would move together.
 * @param slideInstance the slide containing the elements
 * @param elementIds ids of the selected elements
 * @returns true if the selection can't be changed
 */
export function isSelectionLocked(
  slideInstance: WhiteboardSlideInstance,
  elementIds: string[],
): boolean {
  return isAnyElementLocked(
    slideInstance.getElements(
      findLockScopeElementIds(slideInstance.getElements(elementIds)),
    ),
  );
}

/**
 * Reactive version of {@link isSelectionLocked}.
 * @param elementIds ids of the selected elements. Must be a stable (memoized)
 *                   array, otherwise the elements are re-subscribed on every
 *                   render.
 * @returns true if the selection can't be changed
 */
export function useIsSelectionLocked(elementIds: string[]): boolean {
  // Re-evaluated when the attachments of the selection change
  const selectedElements = useElements(elementIds);
  const lockScopeElementIds = useMemo(
    () => findLockScopeElementIds(selectedElements),
    [selectedElements],
  );

  return isAnyElementLocked(useElements(lockScopeElementIds));
}

/**
 * Toggles the lock state of the given elements.
 * If all elements are locked, they are unlocked. Otherwise (none or only
 * some of them are locked) all of them are locked.
 * Does nothing if no elements are given or the slide is locked.
 * @param slideInstance the slide containing the elements
 * @param elementIds ids of the elements to toggle
 */
export function toggleElementsLock(
  slideInstance: WhiteboardSlideInstance,
  elementIds: string[],
): void {
  if (elementIds.length === 0 || slideInstance.isLocked()) {
    return;
  }

  const locked = !areAllElementsLocked(slideInstance.getElements(elementIds));

  slideInstance.updateElements(
    elementIds.map((elementId) => ({ elementId, patch: { locked } })),
  );
}

/**
 * Removes the lock state from an element, e.g. for a copy of it.
 * @param element the element
 * @returns a new element without the lock state
 */
export function withoutLock<T extends Element>(element: T): T {
  const { locked: _locked, ...newElement } = element;
  // Safe, because only the optional lock state is removed
  return newElement as T;
}
