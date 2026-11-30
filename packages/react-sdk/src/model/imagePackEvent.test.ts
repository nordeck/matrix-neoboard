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

import { describe, expect, it } from 'vitest';
import { mockImagePack } from '../lib/testUtils/matrixTestUtils';
import { getStickerPacks, isValidImagePackEvent } from './imagePackEvent';

describe('isValidImagePackEvent', () => {
  it('should permit valid event', () => {
    expect(isValidImagePackEvent(mockImagePack())).toBe(true);
  });

  it('should permit minimal event', () => {
    expect(
      isValidImagePackEvent(
        mockImagePack({ content: { images: {}, pack: undefined } }),
      ),
    ).toBe(true);
  });

  it('should permit additional properties', () => {
    expect(
      isValidImagePackEvent({
        ...mockImagePack(),
        content: {
          ...mockImagePack().content,
          additional: 'tmp',
          pack: { usage: ['sticker', 'unknown'], other: 1 },
        },
      }),
    ).toBe(true);
  });

  it('should reject event with empty content', () => {
    expect(isValidImagePackEvent({ ...mockImagePack(), content: {} })).toBe(
      false,
    );
  });

  it.each<object>([
    { images: undefined },
    { images: 'no-object' },
    { pack: { display_name: 1 } },
    { pack: { avatar_url: 'https://example.com/avatar.png' } },
    { pack: { usage: 'sticker' } },
  ])('should reject event with patch %j', (patch: object) => {
    expect(
      isValidImagePackEvent({
        ...mockImagePack(),
        content: { ...mockImagePack().content, ...patch },
      }),
    ).toBe(false);
  });

  it('should reject event with wrong type', () => {
    expect(
      isValidImagePackEvent({ ...mockImagePack(), type: 'im.ponies.emotes' }),
    ).toBe(false);
  });
});

describe('getStickerPacks', () => {
  it('should convert packs to sticker packs', () => {
    expect(getStickerPacks([mockImagePack()])).toEqual([
      {
        stateKey: 'pack-1',
        displayName: 'Animals',
        avatarUrl: undefined,
        attribution: undefined,
        stickers: [
          {
            shortcode: 'cat',
            url: 'mxc://example.com/cat',
            body: 'A cat',
            info: { w: 256, h: 128, mimetype: 'image/png' },
          },
        ],
      },
    ]);
  });

  it.each([[undefined], [[]], [['sticker']], [['emoticon', 'sticker']]])(
    'should include packs with usage %j',
    (usage) => {
      expect(
        getStickerPacks([mockImagePack({ content: { pack: { usage } } })]),
      ).toHaveLength(1);
    },
  );

  it('should skip emoticon-only packs', () => {
    expect(
      getStickerPacks([
        mockImagePack({ content: { pack: { usage: ['emoticon'] } } }),
      ]),
    ).toEqual([]);
  });

  it('should skip invalid images and empty packs', () => {
    const packs = getStickerPacks([
      mockImagePack({
        state_key: 'a',
        content: {
          images: {
            ok: { url: 'mxc://example.com/ok' },
            http: { url: 'https://example.com/image.png' },
            missing: {} as never,
          },
        },
      }),
      mockImagePack({
        state_key: 'b',
        content: { images: { bad: { url: 'invalid' } } },
      }),
    ]);

    expect(packs).toHaveLength(1);
    expect(packs[0].stickers.map((s) => s.shortcode)).toEqual(['ok']);
  });

  it('should keep stickers with malformed shortcodes', () => {
    const packs = getStickerPacks([
      mockImagePack({
        content: { images: { 'a:b c': { url: 'mxc://example.com/x' } } },
      }),
    ]);

    expect(packs[0].stickers[0].shortcode).toBe('a:b c');
  });

  it('should fall back to the room name and then the state key', () => {
    const events = [
      mockImagePack({ state_key: 'z-pack', content: { pack: {} } }),
    ];

    expect(getStickerPacks(events, 'My Room')[0].displayName).toBe('My Room');
    expect(getStickerPacks(events)[0].displayName).toBe('z-pack');
  });

  it('should sort packs by display name', () => {
    const packs = getStickerPacks([
      mockImagePack({
        state_key: '1',
        content: { pack: { display_name: 'Zebras' } },
      }),
      mockImagePack({
        state_key: '2',
        content: { pack: { display_name: 'Ants' } },
      }),
    ]);

    expect(packs.map((p) => p.displayName)).toEqual(['Ants', 'Zebras']);
  });
});
