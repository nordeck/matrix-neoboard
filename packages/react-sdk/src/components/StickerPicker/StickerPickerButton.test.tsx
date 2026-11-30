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
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
import { mockImagePack } from '../../lib/testUtils/matrixTestUtils';
import { WhiteboardManager } from '../../state';
import { Toolbar } from '../common/Toolbar';
import { StickerPickerButton } from './StickerPickerButton';

let widgetApi: MockedWidgetApi;

beforeEach(() => {
  widgetApi = mockWidgetApi();
  vi.mocked(URL.createObjectURL).mockReturnValue('blob:sticker');
  widgetApi.downloadFile.mockResolvedValue({ file: new Blob(['x']) });
});

afterEach(() => {
  widgetApi.stop();
});

describe('<StickerPickerButton/>', () => {
  let whiteboardManager: Mocked<WhiteboardManager>;
  let Wrapper: ComponentType<PropsWithChildren<{}>>;

  beforeEach(() => {
    ({ whiteboardManager } = mockWhiteboardManager());

    Wrapper = ({ children }) => (
      <WhiteboardTestingContextProvider
        whiteboardManager={whiteboardManager}
        widgetApi={widgetApi}
      >
        <Toolbar>{children}</Toolbar>
      </WhiteboardTestingContextProvider>
    );
  });

  function getSlide() {
    return whiteboardManager.getActiveWhiteboardInstance()!.getSlide('slide-0');
  }

  it('should render nothing if there are no sticker packs', async () => {
    widgetApi.mockSendStateEvent(
      mockImagePack({ content: { pack: { usage: ['emoticon'] } } }),
    );

    render(<StickerPickerButton />, { wrapper: Wrapper });

    // wait for the query to load
    await waitFor(() =>
      expect(widgetApi.receiveStateEvents).toHaveBeenCalledWith(
        'm.room.image_pack',
      ),
    );
    expect(
      screen.queryByRole('button', { name: 'Stickers' }),
    ).not.toBeInTheDocument();
  });

  it('should render a disabled button', async () => {
    widgetApi.mockSendStateEvent(mockImagePack());

    render(<StickerPickerButton disabled />, { wrapper: Wrapper });

    expect(
      await screen.findByRole('button', { name: 'Stickers' }),
    ).toBeDisabled();
  });

  it('should show the packs and insert a sticker', async () => {
    widgetApi.mockSendStateEvent(mockImagePack());
    widgetApi.mockSendStateEvent(
      mockImagePack({
        state_key: 'pack-2',
        content: {
          images: { dog: { url: 'mxc://example.com/dog', body: 'A dog' } },
          pack: { display_name: 'Dogs', attribution: 'By someone' },
        },
      }),
    );

    render(<StickerPickerButton />, { wrapper: Wrapper });

    await userEvent.click(
      await screen.findByRole('button', { name: 'Stickers' }),
    );

    const dialog = screen.getByRole('dialog', { name: 'Stickers' });
    expect(screen.getByRole('tab', { name: 'Animals' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await userEvent.click(screen.getByRole('tab', { name: 'Dogs' }));
    expect(dialog).toHaveTextContent('By someone');
    expect(
      screen.getByRole('button', { name: 'Insert sticker A dog' }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Animals' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Insert sticker A cat' }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );

    const slide = getSlide();
    const elementIds = slide.getElementIds();
    const element = slide.getElement(elementIds[elementIds.length - 1]);
    expect(element).toEqual(
      expect.objectContaining({
        type: 'image',
        mxc: 'mxc://example.com/cat',
        fileName: 'A cat',
        width: 256,
        height: 128,
      }),
    );
  });

  it('should limit the size of large stickers without info', async () => {
    widgetApi.mockSendStateEvent(
      mockImagePack({
        content: {
          images: { big: { url: 'mxc://example.com/big', body: 'Big' } },
        },
      }),
    );

    render(<StickerPickerButton />, { wrapper: Wrapper });

    await userEvent.click(
      await screen.findByRole('button', { name: 'Stickers' }),
    );
    // The blob is no valid image, so the default size is used
    await userEvent.click(
      screen.getByRole('button', { name: 'Insert sticker Big' }),
    );

    await waitFor(() => {
      const slide = getSlide();
      const elementIds = slide.getElementIds();
      expect(slide.getElement(elementIds[elementIds.length - 1])).toEqual(
        expect.objectContaining({
          mxc: 'mxc://example.com/big',
          width: 512,
          height: 512,
        }),
      );
    });
  });
});
