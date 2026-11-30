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

import { WidgetApi } from '@matrix-widget-toolkit/api';
import { useWidgetApi } from '@matrix-widget-toolkit/react';
import loglevel from 'loglevel';
import { useCallback } from 'react';
import { uint8ArrayToMimeType } from '../../imageUtils';
import { determineImageSize } from '../../lib';
import { Sticker } from '../../model';
import { Size, useWhiteboardSlideInstance } from '../../state';
import { addImagesToSlide } from '../ImageUpload/addImagesToSlide';
import { useSvgScaleContext } from '../Whiteboard';

/**
 * The maximum length of the longest side of an inserted sticker.
 * The spec recommends stickers to be at least 512x512 pixels.
 */
export const stickerMaxSize = 512;

const defaultStickerSize: Size = {
  width: stickerMaxSize,
  height: stickerMaxSize,
};

/**
 * Scale a size down so that the longest side is at most {@link stickerMaxSize}
 * while keeping the aspect ratio.
 */
export function limitStickerSize(size: Size): Size {
  const longestSide = Math.max(size.width, size.height);
  if (longestSide <= stickerMaxSize) {
    return size;
  }
  const factor = stickerMaxSize / longestSide;
  return {
    width: Math.round(size.width * factor),
    height: Math.round(size.height * factor),
  };
}

async function determineStickerSize(
  widgetApi: WidgetApi,
  sticker: Sticker,
): Promise<Size> {
  const { w, h } = sticker.info ?? {};
  if (w !== undefined && h !== undefined && w > 0 && h > 0) {
    return { width: w, height: h };
  }

  // The pack does not provide the size, determine it from the image itself
  try {
    const { file } = await widgetApi.downloadFile(sticker.url);
    if (!(file instanceof Blob)) {
      throw new Error('Got non Blob file response');
    }
    const imageData = await file.arrayBuffer();
    const mimeType = uint8ArrayToMimeType(new Uint8Array(imageData));
    return await determineImageSize(imageData, mimeType);
  } catch (e) {
    loglevel.warn('Could not determine sticker size, using default', e);
    return defaultStickerSize;
  }
}

/**
 * Returns a function that inserts a sticker from an image pack as an image
 * element at the centre of the current viewport.
 */
export function useInsertSticker(): (sticker: Sticker) => Promise<void> {
  const widgetApi = useWidgetApi();
  const slide = useWhiteboardSlideInstance();
  const { viewportCanvasCenter } = useSvgScaleContext();

  return useCallback(
    async (sticker: Sticker) => {
      const size = limitStickerSize(
        await determineStickerSize(widgetApi, sticker),
      );

      addImagesToSlide(
        slide,
        [
          {
            uploadResult: {
              mxc: sticker.url,
              fileName: sticker.body ?? sticker.shortcode,
              size,
            },
          },
        ],
        viewportCanvasCenter,
      );
    },
    [widgetApi, slide, viewportCanvasCenter],
  );
}
