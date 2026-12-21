/*
 * Copyright 2022 Nordeck IT + Consulting GmbH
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

export {
  calculateBoundingRectForElements,
  calculateFittedElementSize,
  clampElementPosition,
  copyElementWithAttachedFrame,
  disallowElementIds,
  findFrameToAttach,
  frameElementSchema,
  imageElementSchema,
  includesShapeWithText,
  includesTextShape,
  isCurvePathElement,
  isLinePathElement,
  isPolylinePathElement,
  isPositionClose,
  isRotatableElement,
  isShapeElementPair,
  isShapeWithText,
  isTextShape,
  isValidElement,
  modifyElementPosition,
  pathElementSchema,
  positionElementsToWhiteboard,
  shapeElementSchema,
} from './elements';
export type {
  CurvePathElement,
  Element,
  ElementBase,
  ElementKind,
  FrameElement,
  ImageElement,
  ImageMimeType,
  LinePathElement,
  PathElement,
  PathKind,
  PolylinePathElement,
  ShapeElement,
  ShapeKind,
  Size,
  TextAlignment,
} from './elements';
export {
  generateAddElement,
  generateAddElements,
  generateAddSelectionGroup,
  generateAddSelectionGroups,
  generateAddSlide,
  generateCleanupSelectionGroups,
  generateDuplicateSlide,
  generateInitializeSelectionGroup,
  generateLockSlide,
  generateMoveDown,
  generateMoveElement,
  generateMoveElements,
  generateMoveSlide,
  generateMoveSlideFrame,
  generateMoveUp,
  generateRemoveElement,
  generateRemoveSelectionGroup,
  generateRemoveSlide,
  generateSetSlideFrameElementIds,
  generateUnlockSlide,
  generateUpdateElement,
  getElement,
  getFrameElementIds,
  getNormalizedElementIds,
  getNormalizedFrameElementIds,
  getNormalizedSelectionGroups,
  getNormalizedSlideIds,
  getPurgeableSelectionGroupIdsOfSlide,
  getSlide,
  getSlideLock,
  keepFramesBelowOtherElements,
} from './operations';
export type { UpdateElementPatch } from './operations';
export {
  angleBetweenPoints,
  calculateBoundingRectForPoints,
  isPointWithinBoundingRect,
  pointSchema,
  rotatePoint,
} from './point';
export type { BoundingRect, Point } from './point';
export {
  buildSelectionGroupTree,
  cheapCompareSelectionGroupTrees,
  convertSelectionGroupTreeToSelectionGroup,
  createEmptySelectionGroupTree,
  getPurgeableSelectionGroupIds,
  getSelectionGroupLeafElementIds,
  getSelectionGroupSubtree,
  getTopLevelItemIds,
} from './selectionGroupTree';
export type { SelectionGroupTree } from './selectionGroupTree';
export { getInfiniteCanvasElements } from './updates';
export {
  WhiteboardDocumentVersion,
  createWhiteboardDocument,
  generateUpdate,
  isValidWhiteboardDocument,
  isValidWhiteboardDocumentSnapshot,
  isValidWhiteboardDocumentVersion,
  isWhiteboardDocumentVersion,
  selectWhiteboardDocumentVersionsUpTo,
} from './whiteboardDocument';
export type {
  Slide,
  SlideLock,
  WhiteboardDocument,
} from './whiteboardDocument';
export {
  frameHeight,
  frameWidth,
  framesWhiteboardHeight,
  framesWhiteboardWidth,
  slidesWhiteboardHeight,
  slidesWhiteboardWidth,
} from './whiteboardDocumentConstants';
