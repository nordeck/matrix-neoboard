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
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { ComponentType, PropsWithChildren } from 'react';
import {
  Mocked,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  WhiteboardTestingContextProvider,
  mockWhiteboardManager,
} from '../../lib/testUtils/documentTestUtils';
import { WhiteboardManager } from '../../state';
import { ImageUploadProvider } from '../ImageUpload';
import { LayoutStateProvider } from '../Layout';
import { SnackbarProvider } from '../Snackbar';
import { ToolsBar } from './ToolsBar';

vi.mock('@matrix-widget-toolkit/mui', async () => ({
  ...(await vi.importActual<typeof import('@matrix-widget-toolkit/mui')>(
    '@matrix-widget-toolkit/mui',
  )),
  getEnvironment: vi.fn(),
}));

let widgetApi: MockedWidgetApi;

beforeEach(() => {
  // jsdom doesn't implement ResizeObserver
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );

  vi.mocked(getEnvironment).mockImplementation((name, defaultValue) =>
    name === 'REACT_APP_INFINITE_CANVAS' ? 'false' : defaultValue,
  );

  widgetApi = mockWidgetApi();
});

afterEach(() => {
  vi.unstubAllGlobals();
  widgetApi.stop();
  vi.restoreAllMocks();
});

describe('<ToolsBar/>', () => {
  let whiteboardManager: Mocked<WhiteboardManager>;
  let setPresentationMode: (
    enable: boolean,
    enableEdit?: boolean,
    presentationType?: 'presentation' | 'presenting',
  ) => void;
  let Wrapper: ComponentType<PropsWithChildren<{}>>;

  beforeEach(() => {
    ({ whiteboardManager, setPresentationMode } = mockWhiteboardManager());

    Wrapper = ({ children }) => (
      <LayoutStateProvider>
        <SnackbarProvider>
          <WhiteboardTestingContextProvider
            whiteboardManager={whiteboardManager}
            widgetApi={widgetApi}
          >
            <ImageUploadProvider>{children}</ImageUploadProvider>
          </WhiteboardTestingContextProvider>
        </SnackbarProvider>
      </LayoutStateProvider>
    );
  });

  it('should render without exploding', () => {
    render(<ToolsBar />, { wrapper: Wrapper });

    const toolbar = screen.getByRole('toolbar', { name: 'Tools' });
    const radiogroup = within(toolbar).getByRole('radiogroup', {
      name: 'Tools',
    });

    expect(
      within(radiogroup).getByRole('radio', { name: 'Select' }),
    ).toBeChecked();
    expect(
      within(radiogroup).getByRole('radio', { name: 'Text' }),
    ).not.toBeChecked();
    expect(
      within(radiogroup).getByRole('radio', { name: 'Pen' }),
    ).not.toBeChecked();
    expect(
      within(radiogroup).getByRole('radio', { name: 'Ellipse' }),
    ).not.toBeChecked();
    expect(
      within(radiogroup).getByRole('radio', { name: 'Rectangle' }),
    ).not.toBeChecked();
    expect(
      within(radiogroup).getByRole('radio', { name: 'Rounded rectangle' }),
    ).not.toBeChecked();
    expect(
      within(radiogroup).getByRole('radio', { name: 'Sticky note' }),
    ).not.toBeChecked();
    expect(
      within(radiogroup).getByRole('radio', { name: 'Triangle' }),
    ).not.toBeChecked();
    expect(
      within(radiogroup).getByRole('radio', { name: 'Line' }),
    ).not.toBeChecked();
    expect(
      within(radiogroup).getByRole('radio', { name: 'Arrow' }),
    ).not.toBeChecked();
    expect(
      within(radiogroup).getByRole('radio', { name: 'Block arrow' }),
    ).not.toBeChecked();
    expect(
      screen.getByRole('button', { name: 'Upload image' }),
    ).toBeInTheDocument();
  });

  it('should render the upload image', () => {
    render(<ToolsBar />, { wrapper: Wrapper });

    expect(
      screen.getByRole('button', { name: 'Upload image' }),
    ).toBeInTheDocument();
  });

  it('should provide anchor for the guided tour', () => {
    render(<ToolsBar />, { wrapper: Wrapper });

    const toolbar = screen.getByRole('toolbar', { name: 'Tools' });

    expect(toolbar).toHaveAttribute('data-guided-tour-target', 'toolsbar');
  });

  it('should disable all buttons if the slide is locked and not active', () => {
    whiteboardManager
      .getActiveWhiteboardInstance()
      ?.getSlide('slide-0')
      .lockSlide();

    render(<ToolsBar />, { wrapper: Wrapper });

    expect(screen.getByRole('radio', { name: 'Select' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Text' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Pen' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Ellipse' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Rectangle' })).toBeDisabled();
    expect(
      screen.getByRole('radio', { name: 'Rounded rectangle' }),
    ).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Sticky note' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Triangle' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Line' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Arrow' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Upload image' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Block arrow' })).toBeDisabled();

    expect(screen.getByRole('radio', { name: 'Select' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Text' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Pen' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Ellipse' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Rectangle' })).not.toBeChecked();
    expect(
      screen.getByRole('radio', { name: 'Rounded rectangle' }),
    ).not.toBeChecked();
    expect(
      screen.getByRole('radio', { name: 'Sticky note' }),
    ).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Triangle' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Line' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Arrow' })).not.toBeChecked();
    expect(
      screen.getByRole('radio', { name: 'Block arrow' }),
    ).not.toBeChecked();
  });

  it('should have no accessibility violations', async () => {
    const { container } = render(<ToolsBar />, { wrapper: Wrapper });

    expect(await axe.run(container)).toHaveNoViolations();
  });

  it('should switch to the pen tool and unselect elements', async () => {
    const slide = whiteboardManager
      .getActiveWhiteboardInstance()
      ?.getSlide('slide-0');

    slide?.setActiveElementIds(['element-0']);
    render(<ToolsBar />, { wrapper: Wrapper });

    const toolbar = screen.getByRole('toolbar', { name: 'Tools' });
    const radiogroup = within(toolbar).getByRole('radiogroup', {
      name: 'Tools',
    });

    const penTool = within(radiogroup).getByRole('radio', {
      name: 'Pen',
      checked: false,
    });

    await userEvent.click(penTool);

    expect(penTool).toBeChecked();
    expect(slide?.getActiveElementIds()).toEqual([]);
  });

  it('should not show the create frame button by default', () => {
    render(<ToolsBar />, { wrapper: Wrapper });

    expect(
      screen.queryByRole('button', { name: 'Create frame' }),
    ).not.toBeInTheDocument();
  });

  it('should show the create frame button in infinite canvas mode', () => {
    vi.mocked(getEnvironment).mockImplementation((name, defaultValue) =>
      name === 'REACT_APP_INFINITE_CANVAS' ? 'true' : defaultValue,
    );

    render(<ToolsBar />, { wrapper: Wrapper });

    expect(
      screen.getByRole('button', { name: 'Create frame' }),
    ).toBeInTheDocument();
  });

  it.each<{ type: 'presenting' | 'presentation'; isEditMode: boolean }>([
    { type: 'presentation', isEditMode: true },
    { type: 'presenting', isEditMode: true },
    { type: 'presenting', isEditMode: true },
    { type: 'presenting', isEditMode: false },
  ])(
    'should disable the create frame button in infinite canvas mode in presentation mode type $type and edit mode is $isEditMode',
    ({ type: presentationType, isEditMode }) => {
      setPresentationMode(true, isEditMode, presentationType);

      vi.mocked(getEnvironment).mockImplementation((name, defaultValue) =>
        name === 'REACT_APP_INFINITE_CANVAS' ? 'true' : defaultValue,
      );

      render(<ToolsBar />, { wrapper: Wrapper });

      expect(
        screen.getByRole('button', { name: 'Create frame' }),
      ).toBeDisabled();
    },
  );

  it('should only show the pen secondary menu while the pen tool is selected', async () => {
    render(<ToolsBar />, { wrapper: Wrapper });

    const toolbar = screen.getByRole('toolbar', { name: 'Tools' });
    const radiogroup = within(toolbar).getByRole('radiogroup', {
      name: 'Tools',
    });

    expect(screen.queryByRole('toolbar', { name: 'Pen' })).toBeNull();

    const penTool = within(radiogroup).getByRole('radio', {
      name: 'Pen',
      checked: false,
    });
    await userEvent.click(penTool);

    expect(screen.getByRole('toolbar', { name: 'Pen' })).toBeInTheDocument();

    const selectTool = within(radiogroup).getByRole('radio', {
      name: 'Select',
      checked: false,
    });
    await userEvent.click(selectTool);

    expect(screen.queryByRole('toolbar', { name: 'Pen' })).toBeNull();
  });

  describe('tooltip of a tool with a secondary toolbar', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function setupUser() {
      return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    }

    // Waits longer than the enter delay of the tooltip
    function passTooltipEnterDelay() {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }

    function getTool(name: string) {
      const radiogroup = within(
        screen.getByRole('toolbar', { name: 'Tools' }),
      ).getByRole('radiogroup', { name: 'Tools' });

      return within(radiogroup).getByRole('radio', { name });
    }

    it('should not show the tooltip of the active pen tool, so that it does not cover the secondary toolbar', async () => {
      const user = setupUser();
      render(<ToolsBar />, { wrapper: Wrapper });

      // inactive tools still show their tooltip
      await user.hover(getTool('Rectangle'));
      passTooltipEnterDelay();
      expect(
        screen.getByRole('tooltip', { name: 'Rectangle' }),
      ).toBeInTheDocument();

      // clicking the pen tool keeps the pointer on it
      await user.click(getTool('Pen'));
      passTooltipEnterDelay();

      expect(screen.getByRole('toolbar', { name: 'Pen' })).toBeInTheDocument();
      expect(screen.queryByRole('tooltip', { name: 'Pen' })).toBeNull();
    });

    it('should show the tooltip of the pen tool again once another tool is selected', async () => {
      const user = setupUser();
      render(<ToolsBar />, { wrapper: Wrapper });

      await user.click(getTool('Pen'));
      await user.click(getTool('Select'));

      await user.hover(getTool('Pen'));
      passTooltipEnterDelay();

      expect(screen.getByRole('tooltip', { name: 'Pen' })).toBeInTheDocument();
    });

    it('should show the tooltip of the pen tool if the slide is locked', async () => {
      const user = setupUser();
      render(<ToolsBar />, { wrapper: Wrapper });

      await user.click(getTool('Pen'));

      act(() => {
        whiteboardManager
          .getActiveWhiteboardInstance()
          ?.getSlide('slide-0')
          .lockSlide();
      });

      expect(getTool('Pen')).toBeDisabled();

      await user.hover(getTool('Pen'));
      passTooltipEnterDelay();

      expect(screen.getByRole('tooltip', { name: 'Pen' })).toBeInTheDocument();
    });
  });
});
