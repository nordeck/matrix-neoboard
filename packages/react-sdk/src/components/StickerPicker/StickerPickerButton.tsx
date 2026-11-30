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

import EmojiEmotionsOutlinedIcon from '@mui/icons-material/EmojiEmotionsOutlined';
import { Popover } from '@mui/material';
import { unstable_useId as useId } from '@mui/utils';
import loglevel from 'loglevel';
import { MouseEvent, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sticker } from '../../model';
import { ToolbarButton } from '../common/Toolbar';
import { StickerPicker } from './StickerPicker';
import { useInsertSticker } from './useInsertSticker';
import { useStickerPacks } from './useStickerPacks';

export type StickerPickerButtonProps = {
  disabled?: boolean;
};

/**
 * A toolbar button that opens a picker for the stickers defined in the
 * image packs (`m.room.image_pack`) of the room.
 *
 * Renders nothing if the room has no sticker packs.
 */
export function StickerPickerButton({ disabled }: StickerPickerButtonProps) {
  const { t } = useTranslation('neoboard');
  const packs = useStickerPacks();
  const insertSticker = useInsertSticker();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);
  const buttonId = useId();
  const pickerId = useId();

  const handleClick = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    setAnchorEl(event.currentTarget);
  }, []);

  const handleClose = useCallback(() => {
    setAnchorEl(null);
  }, []);

  const handleSelect = useCallback(
    (sticker: Sticker) => {
      handleClose();
      insertSticker(sticker).catch((e) =>
        loglevel.error('Could not insert sticker', e),
      );
    },
    [handleClose, insertSticker],
  );

  if (packs.length === 0) {
    return null;
  }

  return (
    <>
      <ToolbarButton
        id={buttonId}
        aria-label={t('toolsBar.stickerTool', 'Stickers')}
        aria-haspopup="dialog"
        aria-expanded={open ? 'true' : undefined}
        aria-controls={open ? pickerId : undefined}
        disabled={disabled}
        onClick={handleClick}
      >
        <EmojiEmotionsOutlinedIcon />
      </ToolbarButton>
      <Popover
        anchorEl={anchorEl}
        open={open && !disabled}
        onClose={handleClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        transformOrigin={{ vertical: 'top', horizontal: 'center' }}
        slotProps={{
          paper: {
            role: 'dialog',
            'aria-labelledby': buttonId,
          },
        }}
      >
        <StickerPicker id={pickerId} packs={packs} onSelect={handleSelect} />
      </Popover>
    </>
  );
}
