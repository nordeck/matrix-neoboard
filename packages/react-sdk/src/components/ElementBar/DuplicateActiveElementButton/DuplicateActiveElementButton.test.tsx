/*
 * Copyright 2023 Nordeck IT + Consulting GmbH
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

import { getEnvironment } from '@matrix-widget-toolkit/mui';
import { MockedWidgetApi, mockWidgetApi } from '@matrix-widget-toolkit/testing';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentType, PropsWithChildren } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mockEllipseElement,
  mockFrameElement,
  mockLineElement,
  mockWhiteboardManager,
  WhiteboardTestingContextProvider,
} from '../../../lib/testUtils';
import { Element, WhiteboardSlideInstance } from '../../../state';
import { calculateBoundingRectForElements } from '../../../state/crdt/documents/elements';
import { Toolbar } from '../../common/Toolbar';
import {
  duplicate,
  DuplicateActiveElementButton,
} from './DuplicateActiveElementButton';

vi.mock('@matrix-widget-toolkit/mui', async () => ({
  ...(await vi.importActual<typeof import('@matrix-widget-toolkit/mui')>(
    '@matrix-widget-toolkit/mui',
  )),
  getEnvironment: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(getEnvironment).mockImplementation((name, defaultValue) =>
    name === 'REACT_APP_INFINITE_CANVAS' ? 'false' : defaultValue,
  );
});

describe('duplicate', () => {
  it('should duplicate a points element', async () => {
    const element: Element = {
      type: 'path',
      kind: 'line',
      position: { x: 10, y: 20 },
      points: [
        { x: 0, y: 0 },
        { x: 80, y: 70 },
      ],
      strokeColor: '#ff0000',
    };

    expect(
      duplicate(element, 40, calculateBoundingRectForElements([element])),
    ).toEqual({
      ...element,
      // 10 is x, 80 is the width and 40 is the grid cell size
      position: { x: 10 + 80 + 40, y: 20 },
    });
  });

  it('should duplicate a shape element', async () => {
    const element: Element = {
      type: 'shape',
      kind: 'rectangle',
      position: { x: 10, y: 20 },
      width: 80,
      height: 70,
      fillColor: '#000',
      textFontFamily: 'Inter',
      text: '',
    };

    expect(
      duplicate(element, 40, calculateBoundingRectForElements([element])),
    ).toEqual({
      ...element,
      // 10 is x, 80 is the width and 40 is the grid cell size
      position: { x: 10 + 80 + 40, y: 20 },
    });
  });

  it('should duplicate multiple elements', () => {
    const element0: Element = {
      type: 'path',
      kind: 'line',
      position: { x: 10, y: 20 },
      points: [
        { x: 0, y: 0 },
        { x: 80, y: 70 },
      ],
      strokeColor: '#ff0000',
    };

    const element1: Element = {
      type: 'shape',
      kind: 'rectangle',
      position: { x: 10, y: 20 },
      width: 80,
      height: 70,
      fillColor: '#000',
      textFontFamily: 'Inter',
      text: '',
    };

    expect(
      duplicate(
        element0,
        40,
        calculateBoundingRectForElements([element0, element1]),
      ),
    ).toEqual({
      ...element0,
      // 10 is x, 80 is the width and 40 is the grid cell size
      position: { x: 10 + 80 + 40, y: 20 },
    });

    expect(
      duplicate(
        element1,
        40,
        calculateBoundingRectForElements([element0, element1]),
      ),
    ).toEqual({
      ...element1,
      // 10 is x, 80 is the width and 40 is the grid cell size
      position: { x: 10 + 80 + 40, y: 20 },
    });
  });

  it('should stop at the right edge when duplicating points elements', async () => {
    const element: Element = {
      type: 'path',
      kind: 'line',
      position: { x: 1920 - 120, y: 20 },
      points: [
        { x: 0, y: 0 },
        { x: 80, y: 70 },
      ],
      strokeColor: '#ff0000',
    };

    expect(
      duplicate(element, 40, calculateBoundingRectForElements([element])),
    ).toEqual({
      ...element,
      // 80 is the width
      position: { x: 1920 - 80, y: 20 },
    });
  });

  it('should stop at the right edge when duplicating shape elements', async () => {
    const element: Element = {
      type: 'shape',
      kind: 'rectangle',
      position: { x: 1920 - 120, y: 20 },
      width: 80,
      height: 70,
      fillColor: '#000',
      textFontFamily: 'Inter',
      text: '',
    };

    expect(
      duplicate(element, 40, calculateBoundingRectForElements([element])),
    ).toEqual({
      ...element,
      // 80 is the width
      position: { x: 1920 - 80, y: 20 },
    });
  });

  it('should stop at the right edge when duplicating multiple elements', () => {
    const element0: Element = {
      type: 'path',
      kind: 'line',
      position: { x: 1920 - 120, y: 20 },
      points: [
        { x: 0, y: 0 },
        { x: 80, y: 70 },
      ],
      strokeColor: '#ff0000',
    };

    const element1: Element = {
      type: 'shape',
      kind: 'rectangle',
      position: { x: 1920 - 120, y: 20 },
      width: 80,
      height: 70,
      fillColor: '#000',
      textFontFamily: 'Inter',
      text: '',
    };

    expect(
      duplicate(
        element0,
        40,
        calculateBoundingRectForElements([element0, element1]),
      ),
    ).toEqual({
      ...element0,
      // 80 is the width
      position: { x: 1920 - 80, y: 20 },
    });

    expect(
      duplicate(
        element1,
        40,
        calculateBoundingRectForElements([element0, element1]),
      ),
    ).toEqual({
      ...element1,
      // 80 is the width
      position: { x: 1920 - 80, y: 20 },
    });
  });

  it('should stay put if already at the right edge when duplicating a points element', async () => {
    const element: Element = {
      type: 'path',
      kind: 'line',
      position: { x: 1920 - 80, y: 20 },
      points: [
        { x: 0, y: 0 },
        { x: 80, y: 70 },
      ],
      strokeColor: '#ff0000',
    };

    expect(
      duplicate(element, 40, calculateBoundingRectForElements([element])),
    ).toEqual({
      ...element,
      // 80 is the width
      position: { x: 1920 - 80, y: 20 },
    });
  });

  it('should stay put if already at the right edge when duplicating a shape element', async () => {
    const element: Element = {
      type: 'shape',
      kind: 'rectangle',
      position: { x: 1920 - 80, y: 20 },
      width: 80,
      height: 70,
      fillColor: '#000',
      textFontFamily: 'Inter',
      text: '',
    };

    expect(
      duplicate(element, 40, calculateBoundingRectForElements([element])),
    ).toEqual({
      ...element,
      // 80 is the width
      position: { x: 1920 - 80, y: 20 },
    });
  });

  it('should stay put if already at the right edge when duplicating multiple elements', () => {
    const element0: Element = {
      type: 'path',
      kind: 'line',
      position: { x: 1920 - 80, y: 20 },
      points: [
        { x: 0, y: 0 },
        { x: 80, y: 70 },
      ],
      strokeColor: '#ff0000',
    };

    const element1: Element = {
      type: 'shape',
      kind: 'rectangle',
      position: { x: 1920 - 80, y: 20 },
      width: 80,
      height: 70,
      fillColor: '#000',
      textFontFamily: 'Inter',
      text: '',
    };

    expect(
      duplicate(
        element0,
        40,
        calculateBoundingRectForElements([element0, element1]),
      ),
    ).toEqual({
      ...element0,
      // 80 is the width
      position: { x: 1920 - 80, y: 20 },
    });

    expect(
      duplicate(
        element1,
        40,
        calculateBoundingRectForElements([element0, element1]),
      ),
    ).toEqual({
      ...element1,
      // 80 is the width
      position: { x: 1920 - 80, y: 20 },
    });
  });
});

describe('<DuplicateActiveElementButton />', () => {
  let widgetApi: MockedWidgetApi;
  let Wrapper: ComponentType<PropsWithChildren<Record<never, never>>>;
  let slide: WhiteboardSlideInstance;

  beforeEach(() => {
    widgetApi = mockWidgetApi();

    const { whiteboardManager } = mockWhiteboardManager({
      slides: [
        [
          'slide-0',
          [
            ['element-0', mockFrameElement()],
            ['element-1', mockLineElement()],
            ['element-2', mockEllipseElement()],
            ['element-3', mockEllipseElement()],
          ],
        ],
      ],
    });
    slide = whiteboardManager
      .getActiveWhiteboardInstance()!
      .getSlide('slide-0');

    Wrapper = ({ children }) => (
      <WhiteboardTestingContextProvider
        whiteboardManager={whiteboardManager}
        widgetApi={widgetApi}
      >
        <Toolbar>{children}</Toolbar>
      </WhiteboardTestingContextProvider>
    );
  });

  afterEach(() => widgetApi.stop());

  it('if only frames are selected it should not be shown', () => {
    slide.setActiveElementIds(['element-0']);

    render(<DuplicateActiveElementButton />, { wrapper: Wrapper });

    expect(
      screen.queryByRole('button', { name: 'Duplicate the active element' }),
    ).not.toBeInTheDocument();
  });

  describe('selection groups', () => {
    it('should duplicate nested selection groups', async () => {
      // outer
      // ├── inner
      // │   ├── element-1
      // │   └── element-2
      // └── element-3
      slide.toggleSelectionGroup(['element-1', 'element-2']);
      slide.toggleSelectionGroup(['element-1', 'element-2', 'element-3']);
      slide.setActiveElementIds(['element-1', 'element-2', 'element-3']);
      const selectionGroups = slide.getSelectionGroupsOfElements([
        'element-1',
        'element-2',
        'element-3',
      ]);
      expect(Object.keys(selectionGroups)).toHaveLength(2);

      render(<DuplicateActiveElementButton />, { wrapper: Wrapper });

      await userEvent.click(
        screen.getByRole('button', { name: 'Duplicate the active elements' }),
      );

      const elementIds = slide.getElementIds();
      expect(elementIds).toHaveLength(7);

      // the duplicated elements are in new groups with the same hierarchy
      const [newElement1, newElement2, newElement3] = elementIds.slice(4);
      const newGroups = slide.getSelectionGroupsOfElements([
        newElement1,
        newElement2,
        newElement3,
      ]);
      const [newInner, newOuter] = [newElement1, newElement3].map((elementId) =>
        Object.keys(newGroups).find((groupId) =>
          newGroups[groupId].includes(elementId),
        )!,
      );
      expect(newGroups).toEqual({
        [newInner]: [newElement1, newElement2],
        [newOuter]: [newInner, newElement3],
      });

      // the original groups are not changed
      expect(
        slide.getSelectionGroupsOfElements([
          'element-1',
          'element-2',
          'element-3',
        ]),
      ).toEqual(selectionGroups);
    });
  });
});
