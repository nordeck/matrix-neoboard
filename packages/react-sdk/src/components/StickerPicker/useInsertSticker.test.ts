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

import { describe, expect, it } from 'vitest';
import { limitStickerSize } from './useInsertSticker';

describe('limitStickerSize', () => {
  it('should keep small sizes', () => {
    expect(limitStickerSize({ width: 256, height: 128 })).toEqual({
      width: 256,
      height: 128,
    });
  });

  it('should scale down large sizes keeping the aspect ratio', () => {
    expect(limitStickerSize({ width: 2048, height: 1024 })).toEqual({
      width: 512,
      height: 256,
    });
    expect(limitStickerSize({ width: 600, height: 1200 })).toEqual({
      width: 256,
      height: 512,
    });
  });
});
