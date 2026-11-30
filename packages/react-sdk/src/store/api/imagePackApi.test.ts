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
import { waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockImagePack } from '../../lib/testUtils/matrixTestUtils';
import { createStore } from '../store';
import { imagePackApi } from './imagePackApi';

let widgetApi: MockedWidgetApi;

afterEach(() => widgetApi.stop());

beforeEach(() => {
  widgetApi = mockWidgetApi();
});

describe('getImagePacks', () => {
  it('should return all valid image packs', async () => {
    const pack1 = widgetApi.mockSendStateEvent(mockImagePack());
    const pack2 = widgetApi.mockSendStateEvent(
      mockImagePack({ state_key: 'pack-2' }),
    );
    widgetApi.mockSendStateEvent({
      ...mockImagePack({ state_key: 'invalid' }),
      content: {},
    });

    const store = createStore({ widgetApi });

    await expect(
      store.dispatch(imagePackApi.endpoints.getImagePacks.initiate()).unwrap(),
    ).resolves.toEqual({ events: [pack1, pack2] });
  });

  it('should handle missing image packs', async () => {
    const store = createStore({ widgetApi });

    await expect(
      store.dispatch(imagePackApi.endpoints.getImagePacks.initiate()).unwrap(),
    ).resolves.toEqual({ events: [] });
  });

  it('should handle load errors', async () => {
    widgetApi.receiveStateEvents.mockRejectedValue(new Error('Some Error'));

    const store = createStore({ widgetApi });

    await expect(
      store.dispatch(imagePackApi.endpoints.getImagePacks.initiate()).unwrap(),
    ).rejects.toEqual({
      message: 'Could not load image packs: Some Error',
      name: 'LoadFailed',
    });
  });

  it('should observe added, updated and removed image packs', async () => {
    const store = createStore({ widgetApi });
    const select = () =>
      imagePackApi.endpoints.getImagePacks.select()(store.getState()).data;

    store.dispatch(imagePackApi.endpoints.getImagePacks.initiate());

    await waitFor(() => expect(select()).toEqual({ events: [] }));

    const pack1 = widgetApi.mockSendStateEvent(mockImagePack());
    const pack2 = widgetApi.mockSendStateEvent(
      mockImagePack({ state_key: 'pack-2' }),
    );

    await waitFor(() => expect(select()).toEqual({ events: [pack1, pack2] }));

    const pack1Updated = widgetApi.mockSendStateEvent(
      mockImagePack({ content: { pack: { display_name: 'Updated' } } }),
    );

    await waitFor(() =>
      expect(select()).toEqual({ events: [pack1Updated, pack2] }),
    );

    widgetApi.mockSendStateEvent({ ...mockImagePack(), content: {} });

    await waitFor(() => expect(select()).toEqual({ events: [pack2] }));
  });
});
