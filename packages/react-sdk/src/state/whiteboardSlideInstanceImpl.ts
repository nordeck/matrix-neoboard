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
import first from 'lodash/first';
import isEqual from 'lodash/isEqual';
import uniq from 'lodash/uniq';
import {
  Observable,
  Subject,
  combineLatest,
  concat,
  defer,
  distinctUntilChanged,
  filter,
  map,
  of,
  scan,
  takeUntil,
  throttleTime,
  timer,
} from 'rxjs';
import { isDefined } from '../lib';
import {
  CURSOR_UPDATE_MESSAGE,
  CommunicationChannel,
  CursorUpdate,
  Message,
  isValidCursorUpdateMessage,
} from './communication';
import {
  Document,
  Element,
  FrameElement,
  PathElement,
  Point,
  ShapeElement,
  UpdateElementPatch,
  WhiteboardDocument,
  generateAddElement,
  generateAddElements,
  generateLockSlide,
  generateMoveDown,
  generateMoveElements,
  generateMoveSlideFrame,
  generateMoveUp,
  generateUnlockSlide,
  generateUpdateElement,
  getElement,
  getNormalizedElementIds,
  getNormalizedFrameElementIds,
  getSlideLock,
} from './crdt';
import {
  generate,
  generateAddSelectionGroup,
  generateCleanupSelectionGroups,
  generateInitializeSelectionGroup,
  generateRemoveElements,
  generateRemoveSelectionGroup,
  getNormalizedSelectionGroups,
  getSmallSelectionGroupIds,
  hasSlideSelectionGroups,
  keepFramesBelowOtherElements,
} from './crdt/documents/operations';
import {
  ElementUpdate,
  Elements,
  PointerType,
  WhiteboardSlideInstance,
  WhiteboardUndoManagerContext,
} from './types';
import {
  ElementFrameChange,
  changeElementFrame,
  changeFrameElements,
  connectShapeElement,
  deleteRelations,
  disconnectPathElement,
  disconnectShapeElement,
  findConnectingPaths,
  findConnectingShapes,
  findElementDetachFrame,
  findNotSelectedAttachedElements,
  getFrameAttachments,
  getFrameElementsChanges,
} from './utils';

export class WhiteboardSlideInstanceImpl implements WhiteboardSlideInstance {
  private readonly destroySubject = new Subject<void>();

  private readonly activeElementIdsSubject = new Subject<string[]>();
  private activeElementIds: string[] = [];
  private frameElements: Elements<FrameElement> = {};

  private selectionGroups = new Map<string, Set<string>>();
  private selectionGroupOfElement = new Map<string, string>();

  /** True if both results contain the same groups with the same members. */
  private cheapCompare(
    a: ReturnType<typeof getNormalizedSelectionGroups>,
    b: ReturnType<typeof getNormalizedSelectionGroups>,
  ): boolean {
    const ga = a.selectionGroups;
    const gb = b.selectionGroups;

    if (ga.size !== gb.size) return false;

    for (const [groupId, membersA] of ga) {
      const membersB = gb.get(groupId);
      if (!membersB) return false;
      if (membersA.size !== membersB.size) return false;
      for (const id of membersA) {
        if (!membersB.has(id)) return false;
      }
    }
    return true;
  }

  private readonly dataObservable = concat(
    defer(() => of(this.document.getData())),
    this.document.observeChanges(),
  ).pipe(takeUntil(this.destroySubject));
  private readonly elementIdsObservable: Observable<string[]> =
    this.dataObservable.pipe(
      map((doc) => getNormalizedElementIds(doc, this.slideId)),
      distinctUntilChanged(isEqual),
    );
  private readonly frameElementIdsObservable: Observable<string[]> =
    this.dataObservable.pipe(
      map((doc) => {
        return getNormalizedFrameElementIds(doc, this.slideId);
      }),
      distinctUntilChanged(isEqual),
    );
  private readonly frameElementsObservable = this.dataObservable.pipe(
    map((doc) => {
      const frameElements: Elements<FrameElement> = {};
      for (const elementId of getNormalizedElementIds(doc, this.slideId)) {
        const element = getElement(doc, this.slideId, elementId)?.toJSON();
        if (element && element.type === 'frame') {
          frameElements[elementId] = element;
        }
      }
      return frameElements;
    }),
    distinctUntilChanged(isEqual),
  );

  private readonly selectionGroupsObservable = this.dataObservable.pipe(
    map((doc) => getNormalizedSelectionGroups(doc, this.slideId)),
    distinctUntilChanged(this.cheapCompare),
  );

  private readonly cursorPositionSubject = new Subject<Point>();
  private readonly cursorPositionObservable: Observable<Record<string, Point>> =
    combineLatest([
      (
        this.communicationChannel?.observeMessages() ?? new Subject<Message>()
      ).pipe(
        filter(isValidCursorUpdateMessage),
        filter((m) => m.content.slideId === this.slideId),
        scan(
          (acc, m) => {
            return {
              ...acc,
              [m.senderUserId]: {
                position: m.content.position as Point,
                timestamp: Date.now(),
              },
            };
          },
          {} as Record<string, { position: Point; timestamp: number }>,
        ),
      ),
      timer(0, 1000),
    ]).pipe(
      map(([data]) =>
        Object.fromEntries<Point>(
          Object.entries(data)
            .filter(([_key, value]) => value.timestamp + 5000 > Date.now())
            .map(([key, value]) => [key, value.position]),
        ),
      ),
      distinctUntilChanged(isEqual),
      takeUntil(this.destroySubject),
    );
  private cursorPosition: Point | undefined;

  private activeElementSelectionPointerType:
    'mouse' | 'pen' | 'touch' | undefined;

  /**
   * Replace every grouped id by all members of its group.
   * Ungrouped ids pass through. Order is kept, no duplicates.
   */
  expandToSelectionGroups(elementIds: Iterable<string>): string[] {
    const result = new Set<string>(); // dedupe + keeps insertion order

    for (const id of elementIds) {
      if (result.has(id)) continue; // already added via its group

      const groupId = this.selectionGroupOfElement.get(id); // lookup 1, O(1)
      const members = groupId
        ? this.selectionGroups.get(groupId) // lookup 2, O(1)
        : undefined;

      if (members) {
        for (const member of members) result.add(member); // whole group
      } else {
        result.add(id); // ungrouped
      }
    }

    return [...result];
  }

  constructor(
    private readonly communicationChannel: CommunicationChannel | undefined,
    private readonly slideId: string,
    private readonly document: Document<WhiteboardDocument>,
    private readonly userId: string,
  ) {
    this.observeElementIds()
      .pipe(takeUntil(this.destroySubject))
      .subscribe(() => {
        this.activeElementIdsSubject.next(this.getActiveElementIds());
      });
    this.observeFrameElements()
      .pipe(takeUntil(this.destroySubject))
      .subscribe((value) => {
        this.frameElements = value;
      });

    this.selectionGroupsObservable
      .pipe(takeUntil(this.destroySubject))
      .subscribe(({ selectionGroups, selectionGroupOfElement }) => {
        // 1. refresh the cache that the O(1) lookups read (2b)
        this.selectionGroups = selectionGroups;
        this.selectionGroupOfElement = selectionGroupOfElement;

        // 2. keep the "whole group selected" rule true after group changes
        const expanded = this.expandToSelectionGroups(this.activeElementIds);
        if (!isEqual(expanded, this.activeElementIds)) {
          this.activeElementIds = expanded;
          this.activeElementIdsSubject.next(this.getActiveElementIds());
        }
      });

    if (this.communicationChannel) {
      this.cursorPositionSubject
        .pipe(
          takeUntil(this.destroySubject),
          throttleTime(100, undefined, { leading: true, trailing: true }),
        )
        .subscribe((position) => {
          this.communicationChannel?.broadcastMessage<CursorUpdate>(
            CURSOR_UPDATE_MESSAGE,
            {
              slideId: this.slideId,
              position,
            },
          );
        });
    }
  }

  lockSlide() {
    this.document.performChange(generateLockSlide(this.slideId, this.userId));
  }

  unlockSlide() {
    this.document.performChange(generateUnlockSlide(this.slideId));
  }

  addElement(element: Element): string {
    this.assertLocked();

    const newElement = deleteRelations(element);
    const [addElementChangeFn, elementId] = generateAddElement(
      this.slideId,
      newElement,
    );
    const changeFn = keepFramesBelowOtherElements(
      this.slideId,
      addElementChangeFn,
      [elementId],
      [newElement],
    );

    // set the active element ID first, so it is captured in the undomanager
    this.setActiveElementId(elementId);

    this.document.performChange(changeFn);

    return elementId;
  }

  addShapeElementAndAttach(element: ShapeElement): string {
    this.assertLocked();

    const { attachedFrame } = element;

    let attachFrameElement: [string, FrameElement] | undefined;
    if (attachedFrame) {
      const frameElement = this.getElement(attachedFrame);
      if (frameElement && frameElement.type === 'frame') {
        attachFrameElement = [attachedFrame, frameElement];
      }
    }

    const newElement: Element = {
      ...element,
      attachedFrame: attachFrameElement ? attachFrameElement[0] : undefined,
    };

    const [addElement, elementId] = generateAddElement(
      this.slideId,
      newElement,
    );

    const updates: ElementUpdate[] = [];
    if (attachFrameElement) {
      const [frameElementId, frameElement] = attachFrameElement;
      const patch = changeFrameElements(frameElement, {
        attachElementIds: [elementId],
        detachElementIds: [],
      });
      if (patch) {
        updates.push({
          elementId: frameElementId,
          patch: patch,
        });
      }
    }

    // set the active element ID first, so it is captured in the undomanager
    this.setActiveElementId(elementId);

    this.document.performChange(
      generate([
        addElement,
        ...updates.map(({ elementId, patch }) =>
          generateUpdateElement(this.slideId, elementId, patch),
        ),
      ]),
    );

    return elementId;
  }

  addPathElementAndRelate(element: PathElement): string {
    this.assertLocked();

    const { connectedElementStart, connectedElementEnd, attachedFrame } =
      element;

    let startElement: [string, ShapeElement] | undefined;
    if (connectedElementStart) {
      const connectedElement = this.getElement(connectedElementStart);
      if (connectedElement && connectedElement.type === 'shape') {
        startElement = [connectedElementStart, connectedElement];
      }
    }
    let endElement: [string, ShapeElement] | undefined;
    if (connectedElementEnd) {
      const connectedElement = this.getElement(connectedElementEnd);
      if (connectedElement && connectedElement.type === 'shape') {
        endElement = [connectedElementEnd, connectedElement];
      }
    }
    let attachFrameElement: [string, FrameElement] | undefined;
    if (attachedFrame) {
      const frameElement = this.getElement(attachedFrame);
      if (frameElement && frameElement.type === 'frame') {
        attachFrameElement = [attachedFrame, frameElement];
      }
    }

    const newElement: Element = {
      ...element,
      connectedElementStart: startElement ? startElement[0] : undefined,
      connectedElementEnd: endElement ? endElement[0] : undefined,
      attachedFrame: attachFrameElement ? attachFrameElement[0] : undefined,
    };

    const [addElement, elementId] = generateAddElement(
      this.slideId,
      newElement,
    );

    const updates: ElementUpdate[] = [];
    if (startElement) {
      const [startElementId, shapeElement] = startElement;
      updates.push({
        elementId: startElementId,
        patch: connectShapeElement(shapeElement, elementId),
      });
    }
    if (endElement) {
      const [endElementId, shapeElement] = endElement;
      updates.push({
        elementId: endElementId,
        patch: connectShapeElement(shapeElement, elementId),
      });
    }
    if (attachFrameElement) {
      const [frameElementId, frameElement] = attachFrameElement;
      const patch = changeFrameElements(frameElement, {
        attachElementIds: [elementId],
        detachElementIds: [],
      });
      if (patch) {
        updates.push({
          elementId: frameElementId,
          patch: patch,
        });
      }
    }

    // set the active element ID first, so it is captured in the undomanager
    this.setActiveElementId(elementId);

    this.document.performChange(
      generate([
        addElement,
        ...updates.map(({ elementId, patch }) =>
          generateUpdateElement(this.slideId, elementId, patch),
        ),
      ]),
    );

    return elementId;
  }

  addElements(elements: Array<Element>): string[] {
    this.assertLocked();

    const newElements = elements.map((e) => deleteRelations(e));
    const [addElementsChangeFn, elementIds] = generateAddElements(
      this.slideId,
      newElements,
    );
    const changeFn = keepFramesBelowOtherElements(
      this.slideId,
      addElementsChangeFn,
      elementIds,
      newElements,
    );

    // set the active element IDs first, so it is captured in the undomanager
    this.setActiveElementIds(elementIds);

    this.document.performChange(changeFn);

    return elementIds;
  }

  addElementsWithRelations(
    elements: Elements,
    selectionGroups?: string[][],
  ): string[] {
    this.assertLocked();

    // Generate new id for each element
    const newElementIdsMap = new Map<string, string>();
    for (const elementId of Object.keys(elements)) {
      newElementIdsMap.set(elementId, nanoid());
    }

    /**
     * Modify elements with new ids.
     * Update element ids in relations.
     * Remove relations to unknown elements.
     * */
    const newElements: Elements = {};
    const elementFrameChanges: Record<string, ElementFrameChange> = {};
    for (const [elementId, element] of Object.entries(elements)) {
      let newElement: Element;
      if (element.type === 'shape') {
        const { connectedPaths } = element;

        let newConnectedPaths: string[] | undefined;
        if (connectedPaths) {
          newConnectedPaths = connectedPaths
            .map((connectedElementId) =>
              newElementIdsMap.get(connectedElementId),
            )
            .filter(isDefined);
          newConnectedPaths =
            newConnectedPaths.length == 0 ? undefined : newConnectedPaths;
        }
        newElement = {
          ...element,
          connectedPaths: newConnectedPaths,
        };
      } else if (element.type === 'path') {
        const { connectedElementStart, connectedElementEnd } = element;

        newElement = {
          ...element,
          connectedElementStart: connectedElementStart
            ? newElementIdsMap.get(connectedElementStart)
            : undefined,
          connectedElementEnd: connectedElementEnd
            ? newElementIdsMap.get(connectedElementEnd)
            : undefined,
        };
      } else {
        newElement = element;
      }

      if (newElement.type === 'frame') {
        const { attachedElements } = newElement;

        let newAttachedElements: string[] | undefined;
        if (attachedElements) {
          newAttachedElements = attachedElements
            .map((elementId) => newElementIdsMap.get(elementId))
            .filter(isDefined);
          newAttachedElements =
            newAttachedElements.length === 0 ? undefined : newAttachedElements;
        }
        newElement = {
          ...newElement,
          attachedElements: newAttachedElements,
        };
      } else {
        const { attachedFrame } = newElement;
        let newAttachedFrame: string | undefined;
        if (attachedFrame) {
          const documentElement = this.getElement(attachedFrame);
          const newElementId = newElementIdsMap.get(elementId);
          if (
            !newElementIdsMap.has(attachedFrame) && // check that we don't reference one of the passed elements
            documentElement !== undefined &&
            documentElement.type === 'frame' &&
            newElementId
          ) {
            // allow to reference an existing frame
            newAttachedFrame = attachedFrame;

            // Update the frame
            const patch = changeFrameElements(documentElement, {
              attachElementIds: [newElementId],
              detachElementIds: [],
            });
            if (patch) {
              elementFrameChanges[newElementId] = {
                newFrameId: attachedFrame,
              };
            }
          } else if (elements[attachedFrame]?.type === 'frame') {
            // allow to reference a frame for elements, take new id
            newAttachedFrame = newElementIdsMap.get(attachedFrame);
          }
        }
        newElement = {
          ...newElement,
          attachedFrame: newAttachedFrame,
        };
      }

      const newElementId = newElementIdsMap.get(elementId);
      if (!newElementId) {
        throw new Error('New element id must be defined');
      }

      newElements[newElementId] = newElement;
    }

    const frameElementsChanges = getFrameElementsChanges(elementFrameChanges);

    // Attach elements to frame
    const framesUpdates: ElementUpdate[] = [];
    for (const [frameElementId, changes] of Object.entries(
      frameElementsChanges,
    )) {
      const frameElement = this.getElement(frameElementId);
      if (frameElement && frameElement.type === 'frame') {
        const patch = changeFrameElements(frameElement, changes);
        if (patch) {
          framesUpdates.push({
            elementId: frameElementId,
            patch,
          });
        }
      }
    }

    const [addElementsChangeFn, elementIds] = generateAddElements(
      this.slideId,
      Object.values(newElements),
      Object.keys(newElements),
    );

    const changeFn = keepFramesBelowOtherElements(
      this.slideId,
      addElementsChangeFn,
      elementIds,
      Object.values(newElements),
    );

    // set the active element IDs first, so it is captured in the undo manager
    this.setActiveElementIds(elementIds);

    // create new selection groups
    const selectionGroupChangeFns = (selectionGroups ?? [])
      .map((ids) => ids.map((id) => newElementIdsMap.get(id)).filter(isDefined))
      .map((ids) => ids.filter((id) => newElements[id]?.type !== 'frame'))
      .filter((ids) => ids.length >= 2)
      .map((ids) => generateAddSelectionGroup(this.slideId, ids)[0]);

    this.document.performChange(
      generate([
        changeFn,
        ...framesUpdates.map(({ elementId, patch }) =>
          generateUpdateElement(this.slideId, elementId, patch),
        ),
        ...selectionGroupChangeFns,
      ]),
    );

    return elementIds;
  }

  removeElements(elementIds: string[]): void {
    this.assertLocked();

    const updates: {
      elementId: string;
      patch: UpdateElementPatch;
    }[] = [];

    const elements: Elements = this.getElements(elementIds);

    const connectedElementIds = [
      ...findConnectingPaths(elements),
      ...findConnectingShapes(elements),
    ];

    const detachElementIds = findNotSelectedAttachedElements(elements);
    const elementDetachFrame = findElementDetachFrame(elements);
    const frameDetachElements = getFrameAttachments(elementDetachFrame);

    const changeElementIds = [
      ...detachElementIds,
      ...Object.keys(frameDetachElements),
    ];

    const changeElementIdsAll = uniq([
      ...connectedElementIds,
      ...changeElementIds,
    ]);

    for (const elementId of changeElementIdsAll) {
      const element = this.getElement(elementId);

      if (!element) {
        continue;
      }

      const { type: elementType } = element;

      let connectPatch: UpdateElementPatch | undefined;
      if (connectedElementIds.includes(elementId)) {
        if (elementType === 'path') {
          connectPatch = disconnectPathElement(element, elementIds);
        } else if (elementType === 'shape') {
          connectPatch = disconnectShapeElement(element, elementIds, true);
        }
      }

      let attachPatch: UpdateElementPatch | undefined;
      if (changeElementIds.includes(elementId)) {
        if (elementType === 'frame') {
          const detachElementIds = frameDetachElements[elementId];
          if (detachElementIds) {
            attachPatch = changeFrameElements(element, {
              attachElementIds: [],
              detachElementIds,
            });
          }
        } else {
          attachPatch = changeElementFrame(element, undefined);
        }
      }

      if (connectPatch || attachPatch) {
        updates.push({
          elementId,
          patch: {
            ...connectPatch,
            ...attachPatch,
          },
        });
      }
    }

    this.document.performChange(
      generate([
        ...updates.map(({ elementId, patch }) =>
          generateUpdateElement(this.slideId, elementId, patch),
        ),
        generateRemoveElements(this.slideId, elementIds),
      ]),
    );
  }

  updateElement(elementId: string, patch: UpdateElementPatch): void {
    this.assertLocked();

    this.document.performChange(
      generateUpdateElement(this.slideId, elementId, patch),
    );
  }

  updateElements(
    updates: {
      elementId: string;
      patch: UpdateElementPatch;
    }[],
  ): void {
    this.assertLocked();

    this.document.performChange(
      generate(
        updates.map(({ elementId, patch }) =>
          generateUpdateElement(this.slideId, elementId, patch),
        ),
      ),
    );
  }

  moveElementDown(elementId: string): void {
    this.assertLocked();

    const elementIds = this.getElementIds();
    const frameIds = new Set(this.getFrameElementIds());
    const index = elementIds.indexOf(elementId);

    if (index <= 0) {
      return;
    }

    const elementIsNotFrame = !frameIds.has(elementId);
    const elementBelowIsFrame = frameIds.has(elementIds[index - 1]);

    // Other elements must not go below a frame
    if (elementIsNotFrame && elementBelowIsFrame) {
      return;
    }

    this.document.performChange(generateMoveDown(this.slideId, elementId));
  }

  moveElementsToBottom(elementIds: string[]): void {
    this.assertLocked();

    const { selectedFrameIds, otherFrameIds, selectedOtherIds } =
      this.splitElementIdsByType(elementIds);

    // The selected elements go to the bottom, the frames stay below them
    this.document.performChange((doc) => {
      generateMoveElements(
        this.slideId,
        [...selectedOtherIds].reverse(),
        'bottom',
      )(doc);
      generateMoveElements(
        this.slideId,
        [...selectedFrameIds, ...otherFrameIds].reverse(),
        'bottom',
      )(doc);
    });
  }

  moveElementUp(elementId: string): void {
    this.assertLocked();

    const elementIds = this.getElementIds();
    const index = elementIds.indexOf(elementId);
    const frameIds = new Set(this.getFrameElementIds());

    if (index < 0 || index >= elementIds.length - 1) {
      return;
    }

    const elementIsFrame = frameIds.has(elementId);
    const elementAboveIsNotFrame = !frameIds.has(elementIds[index + 1]);

    // Frames must not go above other elements
    if (elementIsFrame && elementAboveIsNotFrame) {
      return;
    }

    this.document.performChange(generateMoveUp(this.slideId, elementId));
  }

  moveElementsToTop(elementIds: string[]): void {
    this.assertLocked();

    const { selectedFrameIds, otherFrameIds, selectedOtherIds } =
      this.splitElementIdsByType(elementIds);

    this.document.performChange((doc) => {
      // Other elements go to the very top
      generateMoveElements(this.slideId, selectedOtherIds, 'top')(doc);

      // Frames only go to the top of the frames, below all other elements
      if (selectedFrameIds.length > 0) {
        generateMoveElements(
          this.slideId,
          [...otherFrameIds, ...selectedFrameIds].reverse(),
          'bottom',
        )(doc);
      }
    });
  }

  /**
   * Splits the ids into the selected frames, the selected other elements and
   * the not selected frames. All lists are sorted by their order in the slide.
   */
  private splitElementIdsByType(elementIds: string[]): {
    selectedFrameIds: string[];
    selectedOtherIds: string[];
    otherFrameIds: string[];
  } {
    const allIds = this.getElementIds();
    const elementIdsSet = new Set(elementIds);
    const frameIds = new Set(this.getFrameElementIds());

    const selectedFrameIds: string[] = [];
    const selectedOtherIds: string[] = [];
    const otherFrameIds: string[] = [];

    for (const id of allIds) {
      const isFrame = frameIds.has(id);

      if (!elementIdsSet.has(id)) {
        if (isFrame) {
          otherFrameIds.push(id);
        }
      } else if (isFrame) {
        selectedFrameIds.push(id);
      } else {
        selectedOtherIds.push(id);
      }
    }

    return { selectedFrameIds, selectedOtherIds, otherFrameIds };
  }

  checkFramesNeedSorting(): boolean {
    const elementIds = this.getElementIds();
    const frameIds = new Set(this.getFrameElementIds());
    let seenNonFrame = false;

    for (const elementId of elementIds) {
      if (!frameIds.has(elementId)) {
        seenNonFrame = true;
      } else if (seenNonFrame) {
        return true;
      }
    }

    return false;
  }

  sortFramesToBack(): void {
    const frameIds = this.getFrameElementIds();

    // moves frames to the bottom maintaining their z-value
    if (frameIds.length > 0) {
      const frameIdsSorted = this.sortElementIds(frameIds).reverse();
      this.document.performChange(
        generateMoveElements(this.slideId, frameIdsSorted, 'bottom'),
      );
    }
  }

  initializeSelectionGroups(): boolean {
    if (hasSlideSelectionGroups(this.document.getData(), this.slideId)) {
      return false;
    }
    this.document.performChange(generateInitializeSelectionGroup(this.slideId));
    return true;
  }

  cleanupSelectionGroups(): boolean {
    const groupIds = getSmallSelectionGroupIds(
      this.document.getData(),
      this.slideId,
    );

    if (groupIds.length === 0) {
      return false;
    }

    this.document.performChange(
      generateCleanupSelectionGroups(this.slideId, groupIds),
    );
    return true;
  }

  toggleSelectionGroup(elementIds: string[]): void {
    this.assertLocked();

    const ids = this.getGroupableElementIds(elementIds);

    // Ungroup if the elements are exactly one whole group
    const groupId = this.getWholeSelectionGroupId(ids);
    if (groupId !== undefined) {
      this.document.performChange(
        generateRemoveSelectionGroup(this.slideId, groupId),
      );
      return;
    }

    // Group
    if (ids.length >= 2) {
      const [changeFn] = generateAddSelectionGroup(this.slideId, ids);
      this.document.performChange(changeFn);
    }
  }

  isWholeSelectionGroup(elementIds: string[]): boolean {
    return (
      this.getWholeSelectionGroupId(this.getGroupableElementIds(elementIds)) !==
      undefined
    );
  }

  /** Unique ids of existing elements that can be group members (no frames). */
  private getGroupableElementIds(elementIds: string[]): string[] {
    return [...new Set(elementIds)].filter((id) => {
      const element = this.getElement(id);
      return element !== undefined && element.type !== 'frame';
    });
  }

  /** Id of the group whose members are exactly the given ids, otherwise undefined. */
  private getWholeSelectionGroupId(ids: string[]): string | undefined {
    if (ids.length === 0) {
      return undefined;
    }

    const groupId = this.selectionGroupOfElement.get(ids[0]);
    const members =
      groupId !== undefined ? this.selectionGroups.get(groupId) : undefined;

    return members !== undefined &&
      members.size === ids.length &&
      ids.every((id) => members.has(id))
      ? groupId
      : undefined;
  }

  moveFrame(frameElementId: string, index: number): void {
    this.assertLocked();

    this.document.performChange(
      generateMoveSlideFrame(this.slideId, frameElementId, index),
    );
  }

  getElement(elementId: string): Element | undefined {
    return getElement(
      this.document.getData(),
      this.slideId,
      elementId,
    )?.toJSON();
  }

  getElements(elementIds: string[]): Elements {
    const elements: Elements = {};
    for (const elementId of elementIds) {
      const element = this.getElement(elementId);
      if (element) {
        elements[elementId] = element;
      }
    }
    return elements;
  }

  getFrameElements(): Elements<FrameElement> {
    return this.frameElements;
  }

  observeElement(elementId: string): Observable<Element | undefined> {
    return this.dataObservable.pipe(
      map((doc) => getElement(doc, this.slideId, elementId)?.toJSON()),
      distinctUntilChanged(isEqual),
    );
  }

  observeElements(elementIds: string[]): Observable<Elements> {
    return this.dataObservable.pipe(
      map((doc) => {
        const elements: Elements = {};
        for (const elementId of elementIds) {
          const element = getElement(doc, this.slideId, elementId)?.toJSON();
          if (element) {
            elements[elementId] = element;
          }
        }
        return elements;
      }),
      distinctUntilChanged(isEqual),
    );
  }

  observeFrameElements(): Observable<Elements<FrameElement>> {
    return this.frameElementsObservable;
  }

  getElementIds(): string[] {
    return getNormalizedElementIds(this.document.getData(), this.slideId);
  }

  observeElementIds(): Observable<string[]> {
    return this.elementIdsObservable;
  }

  getFrameElementIds(): string[] {
    return getNormalizedFrameElementIds(this.document.getData(), this.slideId);
  }

  observeFrameElementIds(): Observable<string[]> {
    return this.frameElementIdsObservable;
  }

  setCursorPosition(position: Point | undefined) {
    this.cursorPosition = position;
  }

  getCursorPosition(): Point | undefined {
    return this.cursorPosition;
  }

  observeCursorPositions(): Observable<Record<string, Point>> {
    return this.cursorPositionObservable;
  }

  publishCursorPosition(position: Point) {
    this.cursorPositionSubject.next(position);
  }

  getActiveElementId(): string | undefined {
    const activeElementId = first(this.activeElementIds);
    return activeElementId && this.getElementIds().includes(activeElementId)
      ? activeElementId
      : undefined;
  }

  getActiveElementIds(): string[] {
    const elementIdSet = new Set(this.getElementIds());
    return this.activeElementIds.filter((id) => elementIdSet.has(id));
  }

  observeActiveElementId(): Observable<string | undefined> {
    return this.observeActiveElementIds().pipe(
      map((elements) => first(elements)),
    );
  }

  observeActiveElementIds(): Observable<string[]> {
    return concat(
      defer(() => of(this.getActiveElementIds())),
      this.activeElementIdsSubject,
    ).pipe(distinctUntilChanged(isEqual));
  }

  setActiveElementId(elementId: string | undefined): void {
    this.activeElementIds = this.expandToSelectionGroups(
      elementId ? [elementId] : [],
    );
    this.activeElementIdsSubject.next(this.getActiveElementIds());

    this.updateDocumentUndoManagerCurrentElement(
      elementId ? this.activeElementIds : undefined,
    );
  }

  setActiveElementIds(elementIds: string[] | undefined): void {
    const expandedSelection = this.expandToSelectionGroups(elementIds ?? []);
    this.activeElementIds = expandedSelection;
    this.activeElementIdsSubject.next(this.getActiveElementIds());

    this.updateDocumentUndoManagerCurrentElement(expandedSelection);
  }

  addActiveElementId(elementId: string): void {
    if (
      this.getElementIds().includes(elementId) &&
      !this.activeElementIds.includes(elementId)
    ) {
      const expandedSelection = this.expandToSelectionGroups([
        ...this.activeElementIds.filter((activeElementId) =>
          this.getElementIds().includes(activeElementId),
        ),
        elementId,
      ]);

      this.activeElementIds = expandedSelection;
      this.activeElementIdsSubject.next(this.activeElementIds);

      this.updateDocumentUndoManagerCurrentElement(expandedSelection);
    }
  }

  unselectActiveElementId(elementId: string): void {
    const group = this.getElementSelectionGroup(elementId);

    const activeElementIds = this.activeElementIds.filter((activeElementId) =>
      group ? !group.has(activeElementId) : activeElementId !== elementId,
    );

    this.activeElementIds = activeElementIds;
    this.activeElementIdsSubject.next(activeElementIds);

    this.updateDocumentUndoManagerCurrentElement(this.activeElementIds);
  }

  sortElementIds(elementIds: string[]): string[] {
    const ids = this.getElementIds();

    return elementIds
      .filter((elementId) => ids.includes(elementId))
      .sort((a, b) => ids.indexOf(a) - ids.indexOf(b));
  }

  private updateDocumentUndoManagerCurrentElement(
    elementIds: string[] | undefined,
  ): void {
    this.document.getUndoManager().setContext<WhiteboardUndoManagerContext>({
      currentSlideId: this.slideId,
      currentElementIds: elementIds,
    });
  }

  isLocked(): boolean {
    return getSlideLock(this.document.getData(), this.slideId) !== undefined;
  }

  observeIsLocked(): Observable<boolean> {
    return this.dataObservable.pipe(
      map((doc) => getSlideLock(doc, this.slideId) !== undefined),
      distinctUntilChanged(),
    );
  }

  getActiveElementSelectionPointerType(): PointerType | undefined {
    return this.activeElementSelectionPointerType;
  }

  setActiveElementSelectionPointerType(
    pointerType: PointerType | undefined,
  ): void {
    this.activeElementSelectionPointerType = pointerType;
  }

  getSelectionGroups(): Map<string, Set<string>> {
    return this.selectionGroups;
  }

  getSelectionGroupElementIds(
    groupId: string,
  ): ReadonlySet<string> | undefined {
    return this.selectionGroups.get(groupId);
  }

  getSelectionGroupsOfElements(elementIds: string[]): string[][] {
    const membersByGroup = new Map<string, string[]>();

    for (const elementId of new Set(elementIds)) {
      const groupId = this.selectionGroupOfElement.get(elementId);
      if (groupId === undefined) continue;

      const members = membersByGroup.get(groupId);
      if (members) members.push(elementId);
      else membersByGroup.set(groupId, [elementId]);
    }

    return [...membersByGroup.values()].filter(
      (members) => members.length >= 2,
    );
  }

  observeSelectionGroups(): Observable<Map<string, Set<string>>> {
    return this.selectionGroupsObservable.pipe(
      map(({ selectionGroups }) => selectionGroups),
    );
  }

  getElementSelectionGroup(elementId: string): ReadonlySet<string> | undefined {
    const groupId = this.selectionGroupOfElement.get(elementId);
    if (!groupId) return undefined;
    return this.selectionGroups.get(groupId);
  }

  getElementSelectionGroupId(elementId: string): string | undefined {
    return this.selectionGroupOfElement.get(elementId);
  }

  destroy() {
    this.destroySubject.next();
    this.activeElementIdsSubject.complete();
    this.cursorPositionSubject.complete();
  }

  private assertLocked(): void {
    if (this.isLocked()) {
      throw new Error('Can not modify slide, slide is locked.');
    }
  }
}
