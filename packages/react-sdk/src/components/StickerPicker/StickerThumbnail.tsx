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
import BrokenImageIcon from '@mui/icons-material/BrokenImage';
import { Skeleton, styled } from '@mui/material';
import { useState } from 'react';
import { useMxcImageUrl } from '../elements/image/useMxcImageUrl';

const Img = styled('img')({
  width: '100%',
  height: '100%',
  objectFit: 'contain',
  userSelect: 'none',
  pointerEvents: 'none',
});

export type StickerThumbnailProps = {
  mxc: string;
  size: number;
};

/**
 * Renders a preview of an image pack image.
 */
export function StickerThumbnail({ mxc, size }: StickerThumbnailProps) {
  const widgetApi = useWidgetApi();
  const { imageUri, error } = useMxcImageUrl(
    mxc,
    widgetApi.widgetParameters.baseUrl,
  );
  const [renderError, setRenderError] = useState(false);

  if (error || renderError) {
    return <BrokenImageIcon color="disabled" />;
  }

  if (imageUri === undefined) {
    return <Skeleton variant="rounded" width={size} height={size} />;
  }

  return (
    <Img
      src={imageUri}
      alt=""
      draggable={false}
      onError={() => setRenderError(true)}
    />
  );
}
