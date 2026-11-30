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
import Joi from 'joi';
import { isValidEvent } from './validation';

export const STATE_EVENT_IMAGE_PACK = 'm.room.image_pack';

export type ImagePackUsage = 'emoticon' | 'sticker';

export type ImagePackImageInfo = {
  w?: number;
  h?: number;
  mimetype?: string;
  size?: number;
};

export type ImagePackImage = {
  url: string;
  body?: string;
  info?: ImagePackImageInfo;
};

export type ImagePackMeta = {
  display_name?: string;
  avatar_url?: string;
  usage?: string[];
  attribution?: string;
};

export type ImagePackEvent = {
  images: Record<string, ImagePackImage>;
  pack?: ImagePackMeta;
};

const mxcPattern = /^mxc:\/\/[^/]+\/.+/;

const imageInfoSchema = Joi.object<ImagePackImageInfo, true>({
  w: Joi.number().positive(),
  h: Joi.number().positive(),
  mimetype: Joi.string(),
  size: Joi.number(),
}).unknown();

const imageSchema = Joi.object<ImagePackImage, true>({
  url: Joi.string().pattern(mxcPattern).required(),
  body: Joi.string(),
  info: imageInfoSchema,
}).unknown();

const packSchema = Joi.object<ImagePackMeta, true>({
  display_name: Joi.string(),
  avatar_url: Joi.string().pattern(mxcPattern),
  // Unknown usage values are tolerated and ignored
  usage: Joi.array().items(Joi.string()),
  attribution: Joi.string(),
}).unknown();

// based on https://github.com/matrix-org/matrix-spec/blob/main/data/event-schemas/schema/m.room.image_pack.yaml
// Images are validated individually by getStickerPacks so that a single broken
// image does not hide the whole pack. Shortcode grammar is intentionally not
// enforced, as the spec asks clients to still render malformed shortcodes.
const imagePackEventSchema = Joi.object<ImagePackEvent, true>({
  images: Joi.object().pattern(Joi.string(), Joi.any()).required(),
  pack: packSchema,
}).unknown();

export function isValidImagePackEvent(
  event: StateEvent<unknown>,
): event is StateEvent<ImagePackEvent> {
  return isValidEvent(event, STATE_EVENT_IMAGE_PACK, imagePackEventSchema);
}

export type Sticker = {
  shortcode: string;
  url: string;
  body?: string;
  info?: ImagePackImageInfo;
};

export type StickerPack = {
  stateKey: string;
  displayName: string;
  avatarUrl?: string;
  attribution?: string;
  stickers: Sticker[];
};

function isStickerPack(pack: ImagePackMeta | undefined): boolean {
  const usage = pack?.usage;
  // If absent or empty, all usage types are assumed
  return !usage || usage.length === 0 || usage.includes('sticker');
}

/**
 * Convert image pack state events into a list of packs usable as stickers.
 *
 * Packs that are not intended to be used as stickers, as well as invalid
 * images and packs without any valid image, are skipped.
 *
 * @param events - the `m.room.image_pack` state events of the room
 * @param fallbackDisplayName - name used if the pack has no display name,
 *                              usually the room name
 */
export function getStickerPacks(
  events: StateEvent<ImagePackEvent>[],
  fallbackDisplayName?: string,
): StickerPack[] {
  const packs: StickerPack[] = [];

  for (const event of events) {
    const { images, pack } = event.content;

    if (!isStickerPack(pack)) {
      continue;
    }

    const stickers: Sticker[] = [];
    for (const [shortcode, image] of Object.entries(images)) {
      const { error, value } = imageSchema.validate(image);
      if (error) {
        continue;
      }
      stickers.push({
        shortcode,
        url: value.url,
        body: value.body,
        info: value.info,
      });
    }

    if (stickers.length === 0) {
      continue;
    }

    packs.push({
      stateKey: event.state_key,
      displayName:
        pack?.display_name || fallbackDisplayName || event.state_key || '',
      avatarUrl: pack?.avatar_url,
      attribution: pack?.attribution,
      stickers,
    });
  }

  return packs.sort(
    (a, b) =>
      a.displayName.localeCompare(b.displayName) ||
      a.stateKey.localeCompare(b.stateKey),
  );
}
