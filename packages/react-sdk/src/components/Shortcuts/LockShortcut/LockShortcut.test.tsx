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
import { afterEach, beforeEach, describe, expect, it, Mocked } from 'vitest';
import {
  DisableWhiteboardHotkeys,
  mockEllipseElement,
  mockWhiteboardManager,
  WhiteboardTestingContextProvider,
} from '../../../lib/testUtils';
import { WhiteboardManager, WhiteboardSlideInstance } from '../../../state';
import { WhiteboardHotkeysProvider } from '../../WhiteboardHotkeysProvider';
import { LockShortcut } from './LockShortcut';

describe('<LockShortcut>', () => {
  let widgetApi: MockedWidgetApi;
  let Wrapper: ComponentType<PropsWithChildren<{}>>;
  let whiteboardManager: Mocked<WhiteboardManager>;
  let activeSlide: WhiteboardSlideInstance;
  let setPresentationMode: (
    enable: boolean,
    enableEdit?: boolean,
    presentationType?: 'presentation' | 'presenting',
  ) => void;

  beforeEach(() => {
    widgetApi = mockWidgetApi();

    ({ whiteboardManager, setPresentationMode } = mockWhiteboardManager({
      slides: [
        [
          'slide-0',
          [
            ['element-0', mockEllipseElement()],
            ['element-1', mockEllipseElement()],
          ],
        ],
      ],
    }));
    activeSlide = whiteboardManager
      .getActiveWhiteboardInstance()!
      .getSlide('slide-0');
    activeSlide.setActiveElementIds(['element-0', 'element-1']);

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

  afterEach(() => widgetApi.stop());

  it.each([
    '{Control>}{Shift>}l{/Shift}{/Control}',
    '{Meta>}{Shift>}l{/Shift}{/Meta}',
  ])('should lock and unlock the selected elements with %s', async (key) => {
    render(<LockShortcut />, { wrapper: Wrapper });

    await userEvent.keyboard(key);

    expect(activeSlide.getElement('element-0')?.locked).toBe(true);
    expect(activeSlide.getElement('element-1')?.locked).toBe(true);

    await userEvent.keyboard(key);

    expect(activeSlide.getElement('element-0')?.locked).toBe(false);
    expect(activeSlide.getElement('element-1')?.locked).toBe(false);
  });

  it('should lock all selected elements if only some are locked', async () => {
    activeSlide.updateElement('element-0', { locked: true });

    render(<LockShortcut />, { wrapper: Wrapper });

    await userEvent.keyboard('{Control>}{Shift>}l{/Shift}{/Control}');

    expect(activeSlide.getElement('element-0')?.locked).toBe(true);
    expect(activeSlide.getElement('element-1')?.locked).toBe(true);
  });

  it('should ignore the shortcut if keyboard scope is disabled', async () => {
    render(
      <DisableWhiteboardHotkeys>
        <LockShortcut />
      </DisableWhiteboardHotkeys>,
      { wrapper: Wrapper },
    );

    await userEvent.keyboard('{Control>}{Shift>}l{/Shift}{/Control}');

    expect(activeSlide.getElement('element-0')?.locked).toBeUndefined();
  });

  it('should ignore the shortcut while viewing a presentation', async () => {
    setPresentationMode(true, false);
    activeSlide.setActiveElementIds(['element-0']);

    render(<LockShortcut />, { wrapper: Wrapper });

    await userEvent.keyboard('{Control>}{Shift>}l{/Shift}{/Control}');

    expect(activeSlide.getElement('element-0')?.locked).toBeUndefined();
  });

  it('should lock the selected elements while presenting', async () => {
    setPresentationMode(true, false, 'presenting');
    activeSlide.setActiveElementIds(['element-0']);

    render(<LockShortcut />, { wrapper: Wrapper });

    await userEvent.keyboard('{Control>}{Shift>}l{/Shift}{/Control}');

    expect(activeSlide.getElement('element-0')?.locked).toBe(true);
  });

  it('should lock the selected elements in presentation edit mode', async () => {
    setPresentationMode(true, true);
    activeSlide.setActiveElementIds(['element-0']);

    render(<LockShortcut />, { wrapper: Wrapper });

    await userEvent.keyboard('{Control>}{Shift>}l{/Shift}{/Control}');

    expect(activeSlide.getElement('element-0')?.locked).toBe(true);
  });
});
