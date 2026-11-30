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

import { StateEvent } from '@matrix-widget-toolkit/api';
import isError from 'lodash/isError';
import {
  ImagePackEvent,
  STATE_EVENT_IMAGE_PACK,
  isValidImagePackEvent,
} from '../../model';
import { ThunkExtraArgument } from '../store';
import { baseApi } from './baseApi';

/**
 * Endpoints to read the image packs (`m.room.image_pack`) of the current room.
 *
 * @remarks this api extends the {@link baseApi} so it should
 *          not be registered at the store.
 */
export const imagePackApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /**
     * Return all valid image pack events of the room.
     */
    getImagePacks: builder.query<
      { events: StateEvent<ImagePackEvent>[] },
      void
    >({
      queryFn: async (_, { extra }) => {
        const widgetApi = await (extra as ThunkExtraArgument).widgetApi;

        try {
          const events = await widgetApi.receiveStateEvents(
            STATE_EVENT_IMAGE_PACK,
          );

          return {
            data: { events: events.filter(isValidImagePackEvent) },
          };
        } catch (e) {
          return {
            error: {
              name: 'LoadFailed',
              message: `Could not load image packs: ${
                isError(e) ? e.message : e
              }`,
            },
          };
        }
      },

      async onCacheEntryAdded(
        _,
        { cacheDataLoaded, cacheEntryRemoved, extra, updateCachedData },
      ) {
        const widgetApi = await (extra as ThunkExtraArgument).widgetApi;

        // wait until first data is cached
        await cacheDataLoaded;

        const subscription = widgetApi
          .observeStateEvents(STATE_EVENT_IMAGE_PACK)
          .subscribe((event) => {
            updateCachedData((draft) => {
              const index = draft.events.findIndex(
                (e) => e.state_key === event.state_key,
              );

              if (!isValidImagePackEvent(event)) {
                // The pack was removed (e.g. empty content) or became invalid
                if (index >= 0) {
                  draft.events.splice(index, 1);
                }
              } else if (index >= 0) {
                draft.events[index] = event;
              } else {
                draft.events.push(event);
              }
            });
          });

        // wait until subscription is cancelled
        await cacheEntryRemoved;

        subscription.unsubscribe();
      },
    }),
  }),
});

export const { useGetImagePacksQuery } = imagePackApi;
