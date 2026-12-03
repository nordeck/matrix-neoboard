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

import { Box } from '@mui/material';
import { Fragment, useCallback, useState } from 'react';
import {
  findActiveAndAttachedElementIds,
  includesShapeWithText,
  includesTextShape,
  useActiveElements,
  useIsSelectionLocked,
  useIsWhiteboardLoading,
  usePresentationMode,
  useSlideElementIds,
  useSlideIsLocked,
  useWhiteboardSlideInstance,
  type Point,
} from '../../state';
import { useGetElementAttachFrame } from '../ElementAttachFrameProvider';
import ElementBar from '../ElementBar/ElementBar';
import {
  useElementOverrides,
  useGetElementOverride,
} from '../ElementOverridesProvider';
import { useSlideImageDropUpload } from '../ImageUpload';
import { useLayoutState } from '../Layout';
import {
  infiniteCanvasMode,
  whiteboardHeight,
  whiteboardWidth,
} from './constants';
import { CursorRenderer } from './CursorRenderer';
import { DraftPicker } from './Draft/DraftPicker';
import ConnectedElement from './Element/ConnectedElement';
import {
  ElementBarWrapper,
  ElementBorder,
  ElementOutline,
  MoveableElement,
  ResizeElement,
  RotateElement,
  UnSelectElementHandler,
} from './ElementBehaviors';
import { DragSelect } from './ElementBehaviors/Selection/DragSelect';
import { DotGrid } from './Grid';
import { PinchZoomHandler } from './PinchZoomHandler';
import { SlideSkeleton } from './SlideSkeleton';
import { SvgCanvas } from './SvgCanvas';

const WhiteboardHost = ({
  elementIds,
  readOnly = false,
  hideCursors = false,
  hideDotGrid = false,
  withOutline = false,
}: {
  elementIds: string[];
  readOnly?: boolean;
  hideCursors?: boolean;
  hideDotGrid?: boolean;
  withOutline?: boolean;
}) => {
  const slideInstance = useWhiteboardSlideInstance();
  const {
    isShowCollaboratorsCursors,
    dragSelectStartCoords,
    isRotating,
    activeTool,
  } = useLayoutState();
  const { activeElementIds, activeElementSet } = useActiveElements();

  const activeAndAttachedElementIds = findActiveAndAttachedElementIds(
    activeElementIds,
    slideInstance.getFrameElements(),
  );
  const elements = useElementOverrides(activeAndAttachedElementIds);
  const isSelectionLocked = useIsSelectionLocked(activeElementIds);
  const getElementOverride = useGetElementOverride();
  const { isFrameHasElementMoved, isElementMovedHasFrame } =
    useGetElementAttachFrame();

  const { handleUploadDragEnter, uploadDragOverlay } =
    useSlideImageDropUpload();

  const [textToolsEnabled, setTextToolsEnabled] = useState(false);

  const hasElementWithText =
    includesTextShape(Object.values(elements)) ||
    includesShapeWithText(Object.values(elements));

  const showTextTools = textToolsEnabled || hasElementWithText;

  const isInPenMode = activeTool === 'pen';

  const ChildrenWrapper = infiniteCanvasMode ? PinchZoomHandler : Fragment;

  return (
    <Box
      flex={1}
      display="flex"
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
      alignContent="space-around"
      position="relative"
      data-guided-tour-target="canvas"
      onDragEnter={handleUploadDragEnter}
      {...(infiniteCanvasMode && {
        sx: {
          touchAction: 'none',
          WebkitTouchCallout: 'none',
          WebkitUserSelect: 'none',
          userSelect: 'none',
        },
        overflow: 'hidden',
      })}
    >
      <SvgCanvas
        viewportWidth={whiteboardWidth}
        viewportHeight={whiteboardHeight}
        additionalChildren={
          dragSelectStartCoords === undefined &&
          !readOnly &&
          !isRotating &&
          !isInPenMode &&
          activeElementIds.length > 0 && (
            <ElementBarWrapper elementIds={activeElementIds}>
              <ElementBar showTextTools={showTextTools} />
            </ElementBarWrapper>
          )
        }
        topLevelChildren={uploadDragOverlay}
        rounded
        withOutline={withOutline}
        onMouseMove={useCallback(
          (position: Point) => {
            slideInstance.setCursorPosition(position);
            slideInstance.publishCursorPosition(position);
          },
          [slideInstance],
        )}
        onMouseLeave={useCallback(() => {
          slideInstance.setCursorPosition(undefined);
        }, [slideInstance])}
      >
        <ChildrenWrapper>
          {!hideDotGrid && <DotGrid />}
          {!readOnly && <UnSelectElementHandler />}

          {elementIds.map((elementId) => {
            const override = getElementOverride(elementId);
            const isSelected = activeElementSet.has(elementId);

            return (
              <ConnectedElement
                id={elementId}
                key={elementId}
                readOnly={readOnly}
                override={override}
                activeElementIds={isSelected ? activeElementIds : undefined}
                elements={isSelected ? elements : undefined}
                setTextToolsEnabled={setTextToolsEnabled}
                frameHasElementMoved={isFrameHasElementMoved(elementId)}
                elementMovedHasFrame={isElementMovedHasFrame(elementId)}
              />
            );
          })}

          {!readOnly && <DraftPicker />}

          {!readOnly && activeElementIds.length > 0 && (
            <MoveableElement elements={elements}>
              <ElementBorder
                elementIds={activeElementIds}
                locked={isSelectionLocked}
              />
            </MoveableElement>
          )}

          {dragSelectStartCoords && <DragSelect />}

          {!readOnly && activeElementIds.length > 0 && !isInPenMode && (
            <>
              <ElementOutline elementIds={activeElementIds} />
              {dragSelectStartCoords === undefined && !isSelectionLocked && (
                <ResizeElement
                  elementIds={
                    // To resize a single frame without resizing its attached elements, pass only one active element.
                    activeElementIds.length === 1
                      ? activeElementIds
                      : activeAndAttachedElementIds
                  }
                />
              )}
            </>
          )}

          {!readOnly && activeElementIds.length === 1 && !isSelectionLocked && (
            <RotateElement elementId={activeElementIds[0]} />
          )}

          {isShowCollaboratorsCursors && !hideCursors && <CursorRenderer />}
        </ChildrenWrapper>
      </SvgCanvas>
    </Box>
  );
};

export const WhiteboardHostConnected = () => {
  const { loading } = useIsWhiteboardLoading();
  const isLocked = useSlideIsLocked();
  const elementIds = useSlideElementIds();
  const { state: presentationState } = usePresentationMode();
  const isPresenting = presentationState.type === 'presenting';
  const isViewingPresentation = presentationState.type === 'presentation';
  const isEditEnabled =
    presentationState.type === 'idle' || presentationState.isEditMode;

  if (loading) {
    return <SlideSkeleton />;
  }

  return (
    <WhiteboardHost
      elementIds={elementIds}
      readOnly={isLocked || (isViewingPresentation && !isEditEnabled)}
      hideCursors={!isEditEnabled}
      hideDotGrid={isViewingPresentation}
      withOutline={isPresenting}
    />
  );
};
