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

import { Box, ButtonBase, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import { unstable_useId as useId } from '@mui/utils';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sticker, StickerPack } from '../../model';
import { StickerThumbnail } from './StickerThumbnail';

const thumbnailSize = 64;

export type StickerPickerProps = {
  id?: string;
  packs: StickerPack[];
  onSelect: (sticker: Sticker) => void;
};

/**
 * Shows the stickers of the given packs, grouped by pack.
 */
export function StickerPicker({ id, packs, onSelect }: StickerPickerProps) {
  const { t } = useTranslation('neoboard');
  const [selectedStateKey, setSelectedStateKey] = useState<string>();
  const tabsId = useId();

  const selectedPack =
    packs.find((p) => p.stateKey === selectedStateKey) ?? packs[0];

  if (!selectedPack) {
    return null;
  }

  const panelId = `${tabsId}-panel`;

  return (
    <Box id={id} sx={{ width: 4 * (thumbnailSize + 8) + 16 + 4 }}>
      {packs.length > 1 && (
        <Tabs
          value={selectedPack.stateKey}
          onChange={(_, value: string) => setSelectedStateKey(value)}
          variant="scrollable"
          scrollButtons="auto"
          aria-label={t('stickerPicker.packs', 'Sticker packs')}
          sx={{ borderBottom: 1, borderColor: 'divider' }}
        >
          {packs.map((pack) => (
            <Tab
              key={pack.stateKey}
              value={pack.stateKey}
              label={pack.displayName}
              id={`${tabsId}-tab-${pack.stateKey}`}
              aria-controls={panelId}
              sx={{ textTransform: 'none', minWidth: 0 }}
            />
          ))}
        </Tabs>
      )}

      <Box
        id={panelId}
        role={packs.length > 1 ? 'tabpanel' : undefined}
        aria-label={selectedPack.displayName}
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 1,
          p: 1,
          maxHeight: 4 * (thumbnailSize + 8) + 16,
          overflowY: 'auto',
        }}
      >
        {selectedPack.stickers.map((sticker) => {
          const label = sticker.body ?? sticker.shortcode;
          return (
            <Tooltip key={sticker.shortcode} title={`:${sticker.shortcode}:`}>
              <ButtonBase
                aria-label={t(
                  'stickerPicker.insert',
                  'Insert sticker {{name}}',
                  {
                    name: label,
                  },
                )}
                onClick={() => onSelect(sticker)}
                sx={{
                  width: thumbnailSize,
                  height: thumbnailSize,
                  borderRadius: 1,
                  p: 0.5,
                  '&:hover, &.Mui-focusVisible': {
                    bgcolor: 'action.hover',
                  },
                }}
              >
                <StickerThumbnail mxc={sticker.url} size={thumbnailSize - 8} />
              </ButtonBase>
            </Tooltip>
          );
        })}
      </Box>

      {selectedPack.attribution && (
        <Typography
          variant="caption"
          color="text.secondary"
          component="p"
          sx={{ px: 1, pb: 1 }}
        >
          {selectedPack.attribution}
        </Typography>
      )}
    </Box>
  );
}
