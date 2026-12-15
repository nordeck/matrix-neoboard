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
import findLastIndex from 'lodash/findLastIndex';
import uniq from 'lodash/uniq';
import { ChangeFn } from '../types';
import { SharedMap, YArray, YMap } from '../y';
import { Element } from './elements';
import { Slide, SlideLock, WhiteboardDocument } from './whiteboardDocument';

export function getSlide(
  doc: SharedMap<WhiteboardDocument>,
  slideId: string,
): SharedMap<Slide> | undefined {
  return doc.get('slides').get(slideId);
}

/** Get the ordered list of slides. */
export function getNormalizedSlideIds(
  doc: SharedMap<WhiteboardDocument>,
): string[] {
  const slideIds = doc.get('slideIds').toArray();
  const slides = doc.get('slides');

  // We can get into conflicts if two users are moving the same slide at the
  // same time. As a result, we might have duplicate entries in the slide ids.
  // To solve this, we always use the first entry.
  // Another possible conflict is that we still have duplicates referencing
  // slides that don't exist anymore, therefore we check that the slide is
  // still there.
  return uniq(slideIds).filter((s) => slides.get(s));
}

/** Return the lock state of the slide. */
export function getSlideLock(
  doc: SharedMap<WhiteboardDocument>,
  slideId: string,
): SlideLock | undefined {
  const slide = getSlide(doc, slideId);

  return slide?.get('lock');
}

/**
 * Add a new slide at the end of the list of slides and returns the new
 * slide id.
 */
export function generateAddSlide(): [ChangeFn<WhiteboardDocument>, string] {
  const slideId = nanoid();

  const changeFn = (doc: SharedMap<WhiteboardDocument>) => {
    cleanupSlideIds(doc);

    const slide = new YMap<unknown>() as SharedMap<Slide>;
    slide.set('elements', new YMap());
    slide.set('elementIds', new YArray());
    slide.set('selectionGroups', new YMap());
    doc.get('slides').set(slideId, slide);
    doc.get('slideIds').push([slideId]);
  };

  return [changeFn, slideId];
}

/** Returns true if the slide has a selectionGroups map. */
export function hasSlideSelectionGroups(
  doc: SharedMap<WhiteboardDocument>,
  slideId: string,
): boolean {
  return getSlide(doc, slideId)?.has('selectionGroups') ?? false;
}

/**
 * Initializes selectionGroups of the slide only if it's missing.
 */
export function generateInitializeSelectionGroup(
  slideId: string,
): ChangeFn<WhiteboardDocument> {
  const changeFn = (doc: SharedMap<WhiteboardDocument>) => {
    const slide = getSlide(doc, slideId);
    if (!slide) {
      throw new Error(`Slide not found: ${slideId}`);
    }
    if (slide.get('selectionGroups')) return;
    slide.set('selectionGroups', new YMap());
  };
  return changeFn;
}

/**
 * Removes all selection groups with given groupIds.
 */
export function generateCleanupSelectionGroups(
  slideId: string,
  groupIds: string[],
): ChangeFn<WhiteboardDocument> {
  const changeFn = (doc: SharedMap<WhiteboardDocument>) => {
    const slide = getSlide(doc, slideId);
    if (!slide) {
      throw new Error(`Slide not found: ${slideId}`);
    }

    const groups = slide.get('selectionGroups');
    if (!groups) {
      throw new Error(`No selection groups in slide ${slideId}`);
    }

    groupIds.forEach((id) => {
      groups.delete(id);
    });
  };

  return changeFn;
}

export function generateAddSelectionGroup(
  slideId: string,
  elementIds: string[],
): [ChangeFn<WhiteboardDocument>, string] {
  const groupId = nanoid();

  const changeFn = (doc: SharedMap<WhiteboardDocument>) => {
    const slide = getSlide(doc, slideId);
    if (!slide) {
      throw new Error(`Slide not found: ${slideId}`);
    }

    const groups = slide.get('selectionGroups');
    if (!groups) {
      throw new Error(`No selection groups in slide ${slideId}`);
    }

    // create set for dedupe and fast "has" query
    const idSet = new Set(elementIds);

    // Elements may belong to their respective groups, dissolve those groups.
    // Collect first, so we don't mutate the map while iterating it.
    const groupIdsToDelete: string[] = [];
    groups.forEach((elements, gid) => {
      if (Array.isArray(elements) && elements.some((e) => idSet.has(e))) {
        groupIdsToDelete.push(gid);
      }
    });
    groupIdsToDelete.forEach((gid) => groups.delete(gid));

    const uniqueIds = [...idSet];
    groups.set(groupId, uniqueIds);
  };

  return [changeFn, groupId];
}

export function generateRemoveSelectionGroup(slideId: string, groupId: string) {
  const changeFn = (doc: SharedMap<WhiteboardDocument>) => {
    const slide = getSlide(doc, slideId);
    if (!slide) {
      throw new Error(`Slide not found: ${slideId}`);
    }

    const groups = slide.get('selectionGroups');
    if (!groups) {
      throw new Error(`No selection groups in slide ${slideId}`);
    }

    groups.delete(groupId);
  };

  return changeFn;
}

/**
 * Return the ids of selection groups with fewer than 2 existing members.
 * Works on the raw data. Values that are not a string[] (future formats)
 * are never returned.
 */
export function getSmallSelectionGroupIds(
  doc: SharedMap<WhiteboardDocument>,
  slideId: string,
): string[] {
  const slide = getSlide(doc, slideId);
  const groups = slide?.get('selectionGroups');
  if (!slide || !groups) {
    return [];
  }

  const elements = slide.get('elements');
  const result: string[] = [];

  groups.forEach((elementIds, groupId) => {
    const existing = new Set(elementIds.filter((id) => elements.has(id)));
    if (existing.size < 2) {
      result.push(groupId);
    }
  });

  return result;
}

/**
 * Builds 2 way fast lookup sets in 1 pass between groups and elements
 */
export function getNormalizedSelectionGroups(
  doc: SharedMap<WhiteboardDocument>,
  slideId: string,
): {
  selectionGroups: Map<string, Set<string>>;
  selectionGroupOfElement: Map<string, string>;
} {
  const slide = getSlide(doc, slideId);

  const selectionGroups = new Map<string, Set<string>>();
  const selectionGroupOfElement = new Map<string, string>();

  if (!slide) {
    return { selectionGroups, selectionGroupOfElement };
  }

  const groups = slide.get('selectionGroups');

  if (!groups) {
    return { selectionGroups, selectionGroupOfElement };
  }

  const elements = slide.get('elements');

  // so that clients agree that element belongs to group with lowest key
  const sortedGroups = [...groups.keys()].sort();

  for (const gid of sortedGroups) {
    const elementIds = groups.get(gid);
    if (!Array.isArray(elementIds)) continue;

    // only elements that still exist
    const members = new Set<string>();
    for (const id of elementIds) {
      if (elements.has(id) && !selectionGroupOfElement.has(id)) members.add(id);
    }
    if (members.size === 0) continue;

    selectionGroups.set(gid, members);
    members.forEach((id) => selectionGroupOfElement.set(id, gid));
  }

  return { selectionGroups, selectionGroupOfElement };
}

export function generateDuplicateSlide(
  slideId: string,
): [ChangeFn<WhiteboardDocument>, string] {
  const [addSlide, newSlideId] = generateAddSlide();

  const changeFn = (doc: SharedMap<WhiteboardDocument>) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      throw new Error(`Slide not found: ${slideId}`);
    }

    const currentIndex = doc.get('slideIds').toArray().indexOf(slideId);

    addSlide(doc);

    getNormalizedElementIds(doc, slideId)
      .map((elementId) => getElement(doc, slideId, elementId)?.toJSON())
      .forEach((element) => {
        if (element) {
          const [addElement] = generateAddElement(newSlideId, element);
          addElement(doc);
        }
      });

    const moveSlide = generateMoveSlide(newSlideId, currentIndex + 1);
    moveSlide(doc);
  };

  return [changeFn, newSlideId];
}

/** Move a slide identified by its id to a different position */
export function generateMoveSlide(
  slideId: string,
  index: number,
): ChangeFn<WhiteboardDocument> {
  return (doc) => {
    cleanupSlideIds(doc);

    // This is not optimal. We don't have a true move operation available,
    // instead we removing an entry and adding it again. One thing is good:
    // none of the operations ever get lost. The delete operation is executed,
    // and even if executed twice, only the one element is deleted. Adding is
    // also always done, however, this operation can not be deduplicated and
    // can happen multiple times if conflicting. Therefore, we might end up
    // with a duplicate entry on conflicts. We have to make sure to handle
    // that later.
    // Best would be support for a move operation in Yjs directly.
    // See https://github.com/yjs/yjs/pull/357
    const slideIds = doc.get('slideIds');
    const currentIndex = slideIds.toArray().indexOf(slideId);

    if (currentIndex >= 0) {
      slideIds.delete(currentIndex, 1);
      slideIds.insert(index, [slideId]);
    }
  };
}

/** Soft delete a slide by slide id. */
export function generateRemoveSlide(
  slideId: string,
): ChangeFn<WhiteboardDocument> {
  return (doc) => {
    doc.get('slides').delete(slideId);
    cleanupSlideIds(doc);
  };
}

/** Lock a slide to disable all edit operations in the UI. */
export function generateLockSlide(
  slideId: string,
  userId: string,
): ChangeFn<WhiteboardDocument> {
  return (doc) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      return;
    }

    slide.set('lock', { userId });
  };
}

/** Unlock a slide. */
export function generateUnlockSlide(
  slideId: string,
): ChangeFn<WhiteboardDocument> {
  return (doc) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      return;
    }

    slide.delete('lock');
  };
}

/**
 * Removes all duplicate or leftover slide IDs that may occur due to
 * conflicts.
 **/
function cleanupSlideIds(doc: SharedMap<WhiteboardDocument>): void {
  const discoveredSlideIds = new Set();
  let i = 0;

  const slideIds = doc.get('slideIds');
  const slides = doc.get('slides');

  while (i < slideIds.length) {
    const slideId = slideIds.get(i);
    const isDuplicate = discoveredSlideIds.has(slideId);
    const isLeftover = !slides.has(slideId);

    if (isDuplicate || isLeftover) {
      slideIds.delete(i);
    } else {
      discoveredSlideIds.add(slideId);
      ++i;
    }
  }
}

/** Get data for a single element. */
export function getElement(
  doc: SharedMap<WhiteboardDocument>,
  slideId: string,
  elementId: string,
): SharedMap<Element> | undefined {
  const slide = getSlide(doc, slideId);

  if (!slide) {
    return undefined;
  }

  return slide.get('elements').get(elementId);
}

/** Get the ordered list of elements, */
export function getNormalizedElementIds(
  doc: SharedMap<WhiteboardDocument>,
  slideId: string,
): string[] {
  const slide = getSlide(doc, slideId);

  if (!slide) {
    return [];
  }

  const elementIds = slide.get('elementIds').toArray();
  const elements = slide.get('elements');
  // We can get into conflicts if two users are moving the same element at the
  // same time. As a result, we might have duplicate entries in the element ids.
  // To solve this, we always use the first entry.
  // Another possible conflict is that we still have duplicates referencing
  // elements that don't exist anymore, therefore we check that the element is
  // still there.
  return uniq(elementIds).filter((e) => elements.get(e));
}

/**
 * Add a new element at the end of the list of elements and returns the new
 * element ID.
 */
export function generateAddElement(
  slideId: string,
  element: Element,
  elementId?: string,
): [ChangeFn<WhiteboardDocument>, string] {
  const newElementId = elementId ?? nanoid();

  const changeFn = (doc: SharedMap<WhiteboardDocument>) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      throw new Error(`Slide not found: ${slideId}`);
    }

    cleanupElementIds(slide);

    const elementMap = new YMap(Object.entries(element)) as SharedMap<Element>;

    slide.get('elements').set(newElementId, elementMap);
    slide.get('elementIds').push([newElementId]);
    if (element.type === 'frame') {
      slide.get('frameElementIds')?.push([newElementId]);
    }
  };

  return [changeFn, newElementId];
}

/**
 * Add new elements at the end of the list of elements and returns the new
 * element IDs.
 */
export function generateAddElements(
  slideId: string,
  elements: Array<Element>,
  elementIds?: Array<string>,
): [ChangeFn<WhiteboardDocument>, Array<string>] {
  const newElementIds = elementIds ?? elements.map(() => nanoid());

  const changeFn = (doc: SharedMap<WhiteboardDocument>) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      throw new Error(`Slide not found: ${slideId}`);
    }

    cleanupElementIds(slide);

    elements.forEach((element, index) => {
      const elementMap = new YMap(
        Object.entries(element),
      ) as SharedMap<Element>;

      slide.get('elements').set(newElementIds[index], elementMap);
      slide.get('elementIds').push([newElementIds[index]]);
      if (element.type === 'frame') {
        slide.get('frameElementIds')?.push([newElementIds[index]]);
      }
    });
  };

  return [changeFn, newElementIds];
}

/** Move an element identified by its id to a different position */
export function generateMoveElement(
  slideId: string,
  elementId: string,
  index: number | ((elementIds: string[], currentIndex: number) => number),
): ChangeFn<WhiteboardDocument> {
  return (doc) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      return;
    }

    cleanupElementIds(slide);

    const slideElementIds = slide.get('elementIds');

    // This is not optimal. We don't have a true move operation available,
    // instead we removing an entry and adding it again. One thing is good:
    // non of the operations ever get lost. The delete operation is executed,
    // and even if executed twice, only the one element is deleted. Adding is
    // also always done, however, this operation can not be deduplicated and
    // can happen multiple times if conflicting. Therefore we might end up
    // with a duplicate entry on conflicts. We have to make sure to handle
    // that later.
    // Best would be support for a move operation in Yjs directly.
    // See https://github.com/yjs/yjs/pull/357
    const currentIndex = slideElementIds.toArray().indexOf(elementId);

    if (currentIndex >= 0) {
      const nextIndex =
        typeof index === 'number'
          ? index
          : index(slideElementIds.toArray(), currentIndex);

      if (nextIndex >= 0) {
        slideElementIds.delete(currentIndex);
        slideElementIds.insert(nextIndex, [elementId]);
      }
    }
  };
}

export function generateMoveElements(
  slideId: string,
  elementIds: string[],
  position: 'top' | 'bottom',
): ChangeFn<WhiteboardDocument> {
  return (doc) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      return;
    }

    cleanupElementIds(slide);

    const slideElementIds = slide.get('elementIds');

    // This is not optimal. We don't have a true move operation available,
    // instead we removing an entry and adding it again. One thing is good:
    // non of the operations ever get lost. The delete operation is executed,
    // and even if executed twice, only the one element is deleted. Adding is
    // also always done, however, this operation can not be deduplicated and
    // can happen multiple times if conflicting. Therefore we might end up
    // with a duplicate entry on conflicts. We have to make sure to handle
    // that later.
    // Best would be support for a move operation in Yjs directly.
    // See https://github.com/yjs/yjs/pull/357

    for (const elementId of elementIds) {
      const currentIndex = slideElementIds.toArray().indexOf(elementId);

      if (currentIndex >= 0) {
        const nextIndex = position === 'top' ? slideElementIds.length - 1 : 0;

        if (nextIndex >= 0) {
          slideElementIds.delete(currentIndex);
          slideElementIds.insert(nextIndex, [elementId]);
        }
      }
    }
  };
}

/** Move the element one step upwards to the top. */
export function generateMoveUp(
  slideId: string,
  elementId: string,
): ChangeFn<WhiteboardDocument> {
  return generateMoveElement(
    slideId,
    elementId,
    (_, currentIndex) => currentIndex + 1,
  );
}

/** Move the element one step downwards to the bottom. */
export function generateMoveDown(
  slideId: string,
  elementId: string,
): ChangeFn<WhiteboardDocument> {
  return generateMoveElement(
    slideId,
    elementId,
    (_, currentIndex) => currentIndex - 1,
  );
}

// helper type to allow us to omit properties from a union type
export type DistributiveOmit<
  T,
  K extends (T extends unknown ? keyof T : never),
> = T extends unknown
  ? {
      [P in keyof Omit<T, Extract<keyof T, K>>]: Omit<
        T,
        Extract<keyof T, K>
      >[P];
    }
  : never;

export type UpdateElementPatch = Partial<
  DistributiveOmit<Element, 'type' | 'kind'>
>;

export function generateUpdateElement(
  slideId: string,
  elementId: string,
  patch: UpdateElementPatch,
): ChangeFn<WhiteboardDocument> {
  return (doc) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      return;
    }

    const element = getElement(doc, slideId, elementId);

    if (element) {
      Object.entries(patch).forEach(([key, value]) => {
        (element as YMap<unknown>).set(key, value);
      });
    }
  };
}

/** Delete an element by element id. */
export function generateRemoveElement(
  slideId: string,
  elementId: string,
): ChangeFn<WhiteboardDocument> {
  return generateRemoveElements(slideId, [elementId]);
}

/**
 * Delete elements by their IDs.
 *
 * @param elementIds - list of IDs of elements to be removed
 */
export function generateRemoveElements(
  slideId: string,
  elementIds: string[],
): ChangeFn<WhiteboardDocument> {
  return (doc) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      return;
    }

    elementIds.forEach((elementId) => slide.get('elements').delete(elementId));
    cleanupElementIds(slide);
  };
}

/**
 * Set frame element ids for the slide from the frame elements.
 */
export function generateSetSlideFrameElementIds(
  slideId: string,
): ChangeFn<WhiteboardDocument> {
  return (doc: SharedMap<WhiteboardDocument>) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      throw new Error(`Slide not found: ${slideId}`);
    }

    const frameElementIds: string[] = [];

    for (const [elementId, element] of slide.get('elements')) {
      if (element.get('type') === 'frame') {
        frameElementIds.push(elementId);
      }
    }

    slide.set('frameElementIds', YArray.from(frameElementIds));
  };
}

/**
 * Return the ordered list of frame elements for the presentation as are stored in the slide.
 * A normalized version should normally be used, however this operation is useful when need to get a value as it is.
 */
export function getFrameElementIds(
  doc: SharedMap<WhiteboardDocument>,
  slideId: string,
): string[] | undefined {
  const slide = getSlide(doc, slideId);

  if (!slide) {
    return undefined;
  }

  return slide.get('frameElementIds')?.toArray();
}

/**
 * Return the ordered list of frame elements for the presentation.
 */
export function getNormalizedFrameElementIds(
  doc: SharedMap<WhiteboardDocument>,
  slideId: string,
): string[] {
  const slide = getSlide(doc, slideId);

  if (!slide) {
    return [];
  }

  const frameElementIds = slide.get('frameElementIds')?.toArray();

  if (!frameElementIds) {
    return [];
  }

  const elements = slide.get('elements');
  return uniq(frameElementIds).filter((e) => elements.get(e));
}

/** Move a frame identified by its id to a different position */
export function generateMoveSlideFrame(
  slideId: string,
  frameElementId: string,
  index: number,
): ChangeFn<WhiteboardDocument> {
  return (doc) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      return;
    }

    cleanupElementIds(slide);

    const frameElementIds = doc
      .get('slides')
      .get(slideId)
      ?.get('frameElementIds');
    if (frameElementIds) {
      const currentIndex = frameElementIds.toArray().indexOf(frameElementId);

      if (currentIndex >= 0) {
        frameElementIds.delete(currentIndex, 1);
        frameElementIds.insert(index, [frameElementId]);
      }
    }
  };
}

/** Apply all changes one by one. */
export function generate(
  changes: ChangeFn<WhiteboardDocument>[],
): ChangeFn<WhiteboardDocument> {
  return (doc) => {
    for (const change of changes) {
      change(doc);
    }
  };
}

/**
 * Wraps a change that appends new elements at the top of the slide so that
 * new frames are placed on top of the last existing frame instead, below all
 * other elements. The order of the new frames is preserved.
 * @param slideId - the id of the slide
 * @param addChangeFn - the change that adds the elements
 * @param newElementIds - ids of the new elements
 * @param newElements - the new elements, in the same order as the ids
 */
export function keepFramesBelowOtherElements(
  slideId: string,
  addChangeFn: ChangeFn<WhiteboardDocument>,
  newElementIds: string[],
  newElements: Element[],
): ChangeFn<WhiteboardDocument> {
  const newFrameIds = newElementIds.filter(
    (_, index) => newElements[index].type === 'frame',
  );

  if (newFrameIds.length === 0) {
    return addChangeFn;
  }

  return (doc) => {
    const slide = getSlide(doc, slideId);

    if (!slide) {
      throw new Error(`Slide not found: ${slideId}`);
    }

    const elements = slide.get('elements');
    const lastFrameIndex = findLastIndex(
      getNormalizedElementIds(doc, slideId),
      (id) => elements.get(id)?.get('type') === 'frame',
    );

    addChangeFn(doc);

    newFrameIds.forEach((frameId, index) => {
      generateMoveElement(slideId, frameId, lastFrameIndex + 1 + index)(doc);
    });
  };
}

/**
 * Removes all duplicate or leftover element IDs that may occur due to
 * conflicts.
 **/
function cleanupElementIds(slide: SharedMap<Slide>): void {
  const discoveredElementIds = new Set();
  let i = 0;

  const elementIds = slide.get('elementIds');
  const elements = slide.get('elements');

  while (i < elementIds.length) {
    const elementId = elementIds.get(i);
    const isDuplicate = discoveredElementIds.has(elementId);
    const isLeftover = !elements.has(elementId);

    if (isDuplicate || isLeftover) {
      elementIds.delete(i);
    } else {
      discoveredElementIds.add(elementId);
      ++i;
    }
  }

  const frameElementIds = slide.get('frameElementIds');
  if (frameElementIds) {
    const discoveredFrameElementIds = new Set();
    i = 0;

    while (i < frameElementIds.length) {
      const elementId = frameElementIds.get(i);
      const isDuplicate = discoveredFrameElementIds.has(elementId);
      const isLeftover = !elements.has(elementId);

      if (isDuplicate || isLeftover) {
        frameElementIds.delete(i);
      } else {
        discoveredFrameElementIds.add(elementId);
        ++i;
      }
    }
  }
}
