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

import { useWidgetApi } from '@matrix-widget-toolkit/react';
import { IDownloadFileActionFromWidgetResponseData } from 'matrix-widget-api';
import { useEffect, useRef, useState } from 'react';
import { getSVGUnsafe } from '../../../imageUtils';
import {
  acquireImageUrl,
  convertMxcToHttpUrl,
  releaseImageUrl,
  WidgetApiActionError,
} from '../../../lib';

/**
 * Resolve an mxc URI to a URL that can be used as an image source.
 *
 * The media is downloaded via the widget API and shared between all users of
 * the same mxc via the image blob cache. If the widget API download action is
 * not available, it falls back to a plain HTTP URL built from the base URL.
 *
 * @param mxc - the mxc URI of the image
 * @param baseUrl - the homeserver base URL used for the HTTP fallback
 * @returns the image URL (undefined while loading) and whether loading failed
 */
export function useMxcImageUrl(
  mxc: string,
  baseUrl: string | undefined,
): { imageUri: string | undefined; error: boolean } {
  const widgetApi = useWidgetApi();
  const [imageUri, setImageUri] = useState<undefined | string>();
  const [error, setError] = useState(false);

  // Track whether this effect instance is still live. Using a ref so the
  // .then()/.catch() closures always read the current value without needing
  // to be listed as effect dependencies.
  const cancelledRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;
    setError(false);

    const download = async (): Promise<string> => {
      let result: IDownloadFileActionFromWidgetResponseData;
      try {
        result = await widgetApi.downloadFile(mxc);
      } catch {
        throw new WidgetApiActionError('downloadFile not available');
      }

      if (!(result.file instanceof Blob)) {
        throw new Error('Got non Blob file response');
      }

      // Check if the blob is an SVG
      // The try catch is because of the blob to text conversion
      let blob: Blob;
      try {
        const text = await result.file.text();

        // Check if the string is an SVG
        // We use this call as a condition here. If it works we know it's an SVG. If it throws an error we know it's not an SVG
        getSVGUnsafe(text);
        blob = result.file.slice(0, result.file.size, 'image/svg+xml');
      } catch {
        // If it fails, return the blob as is
        blob = result.file.slice(0, result.file.size);
      }

      const url = URL.createObjectURL(blob);
      if (url === '') {
        throw new Error('Failed to create object URL');
      }
      return url;
    };

    acquireImageUrl(mxc, download)
      .then((url: string) => {
        if (!cancelledRef.current) {
          setImageUri(url);
        }
        return undefined;
      })
      .catch((error: Error) => {
        if (cancelledRef.current) return;
        if (error instanceof WidgetApiActionError) {
          // Widget API unavailable — fall back to plain HTTP URL (not cached,
          // no blob to revoke).
          if (baseUrl !== undefined) {
            setImageUri(convertMxcToHttpUrl(mxc, baseUrl) ?? '');
          } else {
            setError(true);
          }
        } else {
          setError(true);
        }
      });

    return () => {
      cancelledRef.current = true;
      // Always release — acquireImageUrl always increments the ref count.
      // releaseImageUrl is a no-op if the entry was already removed (e.g. on
      // download failure).
      releaseImageUrl(mxc);
    };
  }, [baseUrl, mxc, widgetApi]);

  return { imageUri, error };
}
