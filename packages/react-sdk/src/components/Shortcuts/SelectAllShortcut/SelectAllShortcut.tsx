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

import { useCallback } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  useActiveFrame,
  usePresentationMode,
  useWhiteboardSlideInstance,
} from '../../../state';
import { HOTKEY_SCOPE_WHITEBOARD } from '../../WhiteboardHotkeysProvider';

export function SelectAllShortcut() {
  const slideInstance = useWhiteboardSlideInstance();
  const { state: presentationState } = usePresentationMode();
  const { activeFrameElementId } = useActiveFrame();

  const isViewingPresentation =
    presentationState.type === 'presentation' && !presentationState.isEditMode;

  const handleSelectAll = useCallback(() => {
    if (isViewingPresentation) return;

    // get active frame if any and use it to filter element ids
    const activeFrame = activeFrameElementId
      ? slideInstance.getFrameElements()[activeFrameElementId]
      : undefined;

    let elementIds: string[] = slideInstance.getElementIds();

    if (activeFrame) {
      const { attachedElements } = activeFrame;

      if (!attachedElements || attachedElements.length === 0) {
        elementIds = [];
      } else {
        elementIds = elementIds.filter((elementId) => {
          return attachedElements.includes(elementId);
        });
      }
    }

    // Locked elements can only be selected by clicking them
    const elements = slideInstance.getElements(elementIds);
    elementIds = elementIds.filter((elementId) => !elements[elementId]?.locked);

    if (elementIds.length > 0) {
      slideInstance.setActiveElementIds(elementIds);
    }
  }, [isViewingPresentation, activeFrameElementId, slideInstance]);

  useHotkeys(
    ['ctrl+a', 'meta+a'],
    handleSelectAll,
    {
      preventDefault: true,
      enableOnContentEditable: true,
      scopes: HOTKEY_SCOPE_WHITEBOARD,
    },
    [handleSelectAll],
  );

  return null;
}
