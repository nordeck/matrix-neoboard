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

import { styled } from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useUnmount } from 'react-use';
import { findForegroundColor } from '../../../../lib';
import {
  TextAlignment,
  useIsSelectionLocked,
  useWhiteboardSlideInstance,
} from '../../../../state';
import { TextFontFamily } from '../../../../state/crdt/documents/elements';
import { TextEditor } from './TextEditor';

export type ForeignObjectNoInteractionProps = {
  paddingTop?: number;
  paddingLeft?: number;
  paddingRight?: number;
  paddingBottom?: number;
  fontFamily: TextFontFamily;
};

const ForeignObjectNoInteraction = styled(
  'foreignObject',
)<ForeignObjectNoInteractionProps>(({ fontFamily }) => ({
  fontFamily: fontFamily,
  // disable the pointer events because the foreignObject is always square
  // while the actual element might be a triangle or a circle.
  pointerEvents: 'none',
}));

export type TextElementProps = {
  active?: boolean;
  text: string;
  textAlignment: TextAlignment;
  textBold: boolean;
  textItalic: boolean;
  textUnderline: boolean;

  x: number;
  y: number;
  width: number;
  height: number;

  fillColor: string;
  elementId: string;
  textColor?: string;
  fontSize?: number;
  fontFamily: TextFontFamily;

  setTextToolsEnabled: ((enabled: boolean) => void) | undefined;
};

export const TextElement = ({
  active,
  text,
  textAlignment,
  textBold,
  textItalic,
  textUnderline,
  x,
  y,
  width,
  height,
  fillColor,
  elementId,
  textColor,
  fontSize,
  fontFamily,
  setTextToolsEnabled,
}: TextElementProps) => {
  const slideInstance = useWhiteboardSlideInstance();
  const [unsubmittedText, setUnsubmittedText] = useState(text);
  const activeElement = slideInstance.getElement(elementId);
  // Only observe the lock state of the active element to avoid a document
  // subscription for every text element on the board
  const elementIds = useMemo(
    () => (active ? [elementId] : []),
    [active, elementId],
  );
  const isLocked = useIsSelectionLocked(elementIds);
  const color = textColor ?? findForegroundColor(fillColor);

  useEffect(() => {
    setUnsubmittedText(text);
  }, [text]);

  const handleTextChange = useCallback((text: string) => {
    setUnsubmittedText(text);
  }, []);

  const handleBlur = useCallback(() => {
    if (unsubmittedText !== text) {
      // TODO: Implement concurrent editing of text
      slideInstance.updateElement(elementId, {
        text: unsubmittedText,
      });
    }
  }, [elementId, slideInstance, text, unsubmittedText]);

  // If text editing is exited before the blur is received force a submit
  useUnmount(handleBlur);

  // Edit mode on mount only for empty text fields
  const editModeOnMount =
    activeElement?.type === 'shape' &&
    activeElement?.kind === 'rectangle' &&
    activeElement.fillColor === 'transparent' &&
    activeElement.text.trim() === '';

  // foreign object can't have negative dimensions
  if (height < 0 || width < 0) {
    return null;
  }

  return (
    <ForeignObjectNoInteraction
      x={x}
      y={y}
      height={height}
      width={width}
      fontFamily={fontFamily}
    >
      <TextEditor
        color={color}
        content={unsubmittedText}
        contentAlignment={textAlignment}
        contentBold={textBold}
        contentItalic={textItalic}
        contentUnderline={textUnderline}
        editModeOnMount={editModeOnMount}
        editable={active && !isLocked}
        onBlur={handleBlur}
        onChange={handleTextChange}
        height={height}
        width={width}
        fontSize={fontSize}
        setTextToolsEnabled={setTextToolsEnabled}
      />
    </ForeignObjectNoInteraction>
  );
};
