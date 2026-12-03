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
  mockFrameElement,
  mockLineElement,
  mockWhiteboardManager,
} from '../lib/testUtils';
import {
  areAllElementsLocked,
  isAnyElementLocked,
  isSelectionLocked,
  toggleElementsLock,
  withoutLock,
} from './lock';
import { WhiteboardSlideInstance } from './types';

describe('isAnyElementLocked', () => {
  it('should return false for no elements', () => {
    expect(isAnyElementLocked({})).toBe(false);
  });

  it('should return false if no element is locked', () => {
    expect(
      isAnyElementLocked({
        'element-0': mockEllipseElement(),
        'element-1': mockLineElement({ locked: false }),
      }),
    ).toBe(false);
  });

  it('should return true if one element is locked', () => {
    expect(
      isAnyElementLocked({
        'element-0': mockEllipseElement(),
        'element-1': mockLineElement({ locked: true }),
      }),
    ).toBe(true);
  });
});

describe('areAllElementsLocked', () => {
  it('should return false for no elements', () => {
    expect(areAllElementsLocked({})).toBe(false);
  });

  it('should return false if only some elements are locked', () => {
    expect(
      areAllElementsLocked({
        'element-0': mockEllipseElement(),
        'element-1': mockLineElement({ locked: true }),
      }),
    ).toBe(false);
  });

  it('should return true if all elements are locked', () => {
    expect(
      areAllElementsLocked({
        'element-0': mockEllipseElement({ locked: true }),
        'element-1': mockLineElement({ locked: true }),
      }),
    ).toBe(true);
  });
});

describe('withoutLock', () => {
  it('should remove the lock state', () => {
    expect(withoutLock(mockEllipseElement({ locked: true }))).toEqual(
      mockEllipseElement(),
    );
  });

  it('should keep an element without lock state unchanged', () => {
    expect(withoutLock(mockEllipseElement())).toEqual(mockEllipseElement());
  });
});

describe('with a slide', () => {
  let slide: WhiteboardSlideInstance;

  beforeEach(() => {
    const { whiteboardManager } = mockWhiteboardManager({
      slides: [
        [
          'slide-0',
          [
            ['element-0', mockEllipseElement()],
            ['element-1', mockEllipseElement({ connectedPaths: ['line-0'] })],
            ['line-0', mockLineElement({ connectedElementStart: 'element-1' })],
            ['frame-0', mockFrameElement({ attachedElements: ['element-0'] })],
          ],
        ],
      ],
    });
    slide = whiteboardManager
      .getActiveWhiteboardInstance()!
      .getSlide('slide-0');
  });

  describe('isSelectionLocked', () => {
    it('should return false for an empty selection', () => {
      expect(isSelectionLocked(slide, [])).toBe(false);
    });

    it('should return false if the selection is unlocked', () => {
      slide.updateElement('element-1', { locked: true });

      expect(isSelectionLocked(slide, ['element-0'])).toBe(false);
    });

    it('should return true if a selected element is locked', () => {
      slide.updateElement('element-0', { locked: true });

      expect(isSelectionLocked(slide, ['element-0', 'element-1'])).toBe(true);
    });

    it('should return true if an element attached to a selected frame is locked', () => {
      slide.updateElement('element-0', { locked: true });

      expect(isSelectionLocked(slide, ['frame-0'])).toBe(true);
    });

    it('should return false if only a path connected to a selected element is locked', () => {
      slide.updateElement('line-0', { locked: true });

      expect(isSelectionLocked(slide, ['element-1'])).toBe(false);
    });
  });

  describe('toggleElementsLock', () => {
    it('should lock all elements if none is locked', () => {
      toggleElementsLock(slide, ['element-0', 'element-1']);

      expect(slide.getElement('element-0')?.locked).toBe(true);
      expect(slide.getElement('element-1')?.locked).toBe(true);
    });

    it('should lock all elements if only some are locked', () => {
      slide.updateElement('element-0', { locked: true });

      toggleElementsLock(slide, ['element-0', 'element-1']);

      expect(slide.getElement('element-0')?.locked).toBe(true);
      expect(slide.getElement('element-1')?.locked).toBe(true);
    });

    it('should unlock all elements if all are locked', () => {
      slide.updateElement('element-0', { locked: true });
      slide.updateElement('element-1', { locked: true });

      toggleElementsLock(slide, ['element-0', 'element-1']);

      expect(slide.getElement('element-0')?.locked).toBe(false);
      expect(slide.getElement('element-1')?.locked).toBe(false);
    });

    it('should do nothing if the slide is locked', () => {
      slide.lockSlide();

      toggleElementsLock(slide, ['element-0']);

      expect(slide.getElement('element-0')?.locked).toBeUndefined();
    });
  });
});
