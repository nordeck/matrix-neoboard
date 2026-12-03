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

import { beforeEach, describe, expect, it } from 'vitest';
import {
  mockEllipseElement,
  mockWhiteboardManager,
} from '../../../../lib/testUtils';
import { WhiteboardSlideInstance } from '../../../../state';
import { selectElement } from './SelectableElement';

describe('selectElement', () => {
  let slide: WhiteboardSlideInstance;

  beforeEach(() => {
    const { whiteboardManager } = mockWhiteboardManager({
      slides: [
        [
          'slide-0',
          [
            ['element-0', mockEllipseElement()],
            ['element-1', mockEllipseElement({ locked: true })],
          ],
        ],
      ],
    });
    slide = whiteboardManager
      .getActiveWhiteboardInstance()!
      .getSlide('slide-0');
    slide.setActiveElementIds(['element-0']);
  });

  it('should add a locked element to the selection with shift', () => {
    selectElement(slide, true, 'element-1', 'mouse');

    expect(slide.getActiveElementIds()).toEqual(['element-0', 'element-1']);
  });

  it('should remove a locked element from the selection with shift', () => {
    slide.setActiveElementIds(['element-0', 'element-1']);

    selectElement(slide, true, 'element-1', 'mouse');

    expect(slide.getActiveElementIds()).toEqual(['element-0']);
  });
});
