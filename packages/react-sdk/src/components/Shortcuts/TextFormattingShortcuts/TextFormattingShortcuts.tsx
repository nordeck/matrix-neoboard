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

import React, { useCallback } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useToggleBold, useToggleItalic } from '../../../lib/text-formatting';
import { isSelectionLocked, useWhiteboardSlideInstance } from '../../../state';
import { HOTKEY_SCOPE_WHITEBOARD } from '../../WhiteboardHotkeysProvider';

export const TextFormattingShortcuts: React.FC = function () {
  const { toggleBold } = useToggleBold();
  const { toggleItalic } = useToggleItalic();
  const slideInstance = useWhiteboardSlideInstance();

  // The text formatting of locked elements can't be changed
  const handleToggleBold = useCallback(() => {
    if (
      !isSelectionLocked(slideInstance, slideInstance.getActiveElementIds())
    ) {
      toggleBold();
    }
  }, [slideInstance, toggleBold]);

  const handleToggleItalic = useCallback(() => {
    if (
      !isSelectionLocked(slideInstance, slideInstance.getActiveElementIds())
    ) {
      toggleItalic();
    }
  }, [slideInstance, toggleItalic]);

  useHotkeys(
    ['ctrl+b', 'meta+b'],
    handleToggleBold,
    {
      preventDefault: true,
      enableOnContentEditable: true,
      scopes: HOTKEY_SCOPE_WHITEBOARD,
    },
    [handleToggleBold],
  );

  useHotkeys(
    ['ctrl+i', 'meta+i'],
    handleToggleItalic,
    {
      preventDefault: true,
      enableOnContentEditable: true,
      scopes: HOTKEY_SCOPE_WHITEBOARD,
    },
    [handleToggleItalic],
  );

  return null;
};
