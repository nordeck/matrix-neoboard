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

import { MockedWidgetApi, mockWidgetApi } from '@matrix-widget-toolkit/testing';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentType, PropsWithChildren } from 'react';
import { Mocked, afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DisableWhiteboardHotkeys,
  WhiteboardTestingContextProvider,
  mockEllipseElement,
  mockLineElement,
  mockWhiteboardManager,
} from '../../../lib/testUtils';
import {
  WhiteboardInstance,
  WhiteboardManager,
  WhiteboardSlideInstance,
} from '../../../state';
import { WhiteboardHotkeysProvider } from '../../WhiteboardHotkeysProvider';
import { SelectGroupShortcut } from './SelectGroupShortcut';

let widgetApi: MockedWidgetApi;

afterEach(() => widgetApi.stop());

beforeEach(() => {
  widgetApi = mockWidgetApi();
});

describe('<SelectGroupShortcut>', () => {
  let Wrapper: ComponentType<PropsWithChildren<{}>>;
  let whiteboardManager: Mocked<WhiteboardManager>;
  let activeWhiteboardInstance: WhiteboardInstance;
  let activeSlide: WhiteboardSlideInstance;
  let setPresentationMode: (
    enable: boolean,
    enableEdit?: boolean,
    presentationType?: 'presentation' | 'presenting',
  ) => void;

  beforeEach(() => {
    ({ whiteboardManager, setPresentationMode } = mockWhiteboardManager({
      slides: [
        [
          'slide-0',
          [
            ['element-0', mockLineElement()],
            ['element-1', mockEllipseElement()],
            ['element-2', mockEllipseElement()],
          ],
        ],
      ],
    }));
    activeWhiteboardInstance = whiteboardManager.getActiveWhiteboardInstance()!;
    activeSlide = activeWhiteboardInstance.getSlide('slide-0');

    Wrapper = ({ children }) => (
      <WhiteboardHotkeysProvider>
        <WhiteboardTestingContextProvider
          whiteboardManager={whiteboardManager}
          widgetApi={widgetApi}
        >
          {children}
        </WhiteboardTestingContextProvider>
      </WhiteboardHotkeysProvider>
    );
  });

  it.each(['{Control>}g{/Control}', '{meta>}g{/meta}'])(
    'should group the active elements with %s',
    async (key) => {
      activeSlide.setActiveElementIds(['element-0', 'element-1']);

      render(<SelectGroupShortcut />, { wrapper: Wrapper });

      await userEvent.keyboard(key);

      const groups = activeSlide.getSelectionGroupsOfElements(
        activeSlide.getElementIds(),
      );
      expect(Object.values(groups)).toEqual([['element-0', 'element-1']]);
    },
  );

  it.each(['{Control>}g{/Control}', '{meta>}g{/meta}'])(
    'should ungroup the active selection group with %s',
    async (key) => {
      activeSlide.toggleSelectionGroup(['element-0', 'element-1']);
      activeSlide.setActiveElementIds(['element-0', 'element-1']);

      render(<SelectGroupShortcut />, { wrapper: Wrapper });

      await userEvent.keyboard(key);

      expect(
        activeSlide.getSelectionGroupsOfElements(activeSlide.getElementIds()),
      ).toEqual({});
    },
  );

  it.each(['{Control>}g{/Control}', '{meta>}g{/meta}'])(
    'should ignore %s if keyboard scope is disabled',
    async (key) => {
      activeSlide.setActiveElementIds(['element-0', 'element-1']);

      render(
        <DisableWhiteboardHotkeys>
          <SelectGroupShortcut />
        </DisableWhiteboardHotkeys>,
        { wrapper: Wrapper },
      );

      await userEvent.keyboard(key);

      expect(
        activeSlide.getSelectionGroupsOfElements(activeSlide.getElementIds()),
      ).toEqual({});
    },
  );

  it.each(['{Control>}g{/Control}', '{meta>}g{/meta}'])(
    'should ignore %s if slide is locked',
    async (key) => {
      activeSlide.lockSlide();
      activeSlide.setActiveElementIds(['element-0', 'element-1']);

      render(<SelectGroupShortcut />, { wrapper: Wrapper });

      await userEvent.keyboard(key);

      const groups = activeSlide.getSelectionGroupsOfElements(
        activeSlide.getElementIds(),
      );
      expect(Object.values(groups)).toEqual([]);
    },
  );

  it.each(['{Control>}g{/Control}', '{meta>}g{/meta}'])(
    'should not group with %s if the presentation mode is active and is not in edit mode',
    async (key) => {
      setPresentationMode(true, false);
      activeSlide.setActiveElementIds(['element-0', 'element-1']);

      render(<SelectGroupShortcut />, { wrapper: Wrapper });

      await userEvent.keyboard(key);

      const groups = activeSlide.getSelectionGroupsOfElements(
        activeSlide.getElementIds(),
      );
      expect(Object.values(groups)).toEqual([]);
    },
  );

  it.each(['{Control>}g{/Control}', '{meta>}g{/meta}'])(
    'should not ungroup with %s if the presentation mode is active and is not in edit mode',
    async (key) => {
      activeSlide.toggleSelectionGroup(['element-0', 'element-1']);
      setPresentationMode(true, false);
      activeSlide.setActiveElementIds(['element-0', 'element-1']);

      render(<SelectGroupShortcut />, { wrapper: Wrapper });

      await userEvent.keyboard(key);

      const groups = activeSlide.getSelectionGroupsOfElements(
        activeSlide.getElementIds(),
      );
      expect(Object.values(groups)).toEqual([['element-0', 'element-1']]);
    },
  );

  it.each(['{Control>}g{/Control}', '{meta>}g{/meta}'])(
    'should group with %s if the presentation mode is active and is in edit mode',
    async (key) => {
      setPresentationMode(true, true);
      activeSlide.setActiveElementIds(['element-0', 'element-1']);

      render(<SelectGroupShortcut />, { wrapper: Wrapper });

      await userEvent.keyboard(key);

      const groups = activeSlide.getSelectionGroupsOfElements(
        activeSlide.getElementIds(),
      );
      expect(Object.values(groups)).toEqual([['element-0', 'element-1']]);
    },
  );

  it.each(['{Control>}g{/Control}', '{meta>}g{/meta}'])(
    'should group with %s if presenting',
    async (key) => {
      setPresentationMode(true, false, 'presenting');
      activeSlide.setActiveElementIds(['element-0', 'element-1']);

      render(<SelectGroupShortcut />, { wrapper: Wrapper });

      await userEvent.keyboard(key);

      const groups = activeSlide.getSelectionGroupsOfElements(
        activeSlide.getElementIds(),
      );
      expect(Object.values(groups)).toEqual([['element-0', 'element-1']]);
    },
  );
});
