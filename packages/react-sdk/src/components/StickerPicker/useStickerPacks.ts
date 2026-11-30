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

import { useMemo } from 'react';
import { getStickerPacks, StickerPack } from '../../model';
import { useGetImagePacksQuery, useGetRoomNameQuery } from '../../store';

/**
 * Returns the image packs of the current room that can be used as stickers.
 */
export function useStickerPacks(): StickerPack[] {
  const { data: imagePacks } = useGetImagePacksQuery();
  const { data: roomName } = useGetRoomNameQuery();

  return useMemo(
    () =>
      getStickerPacks(imagePacks?.events ?? [], roomName?.event?.content.name),
    [imagePacks, roomName],
  );
}
