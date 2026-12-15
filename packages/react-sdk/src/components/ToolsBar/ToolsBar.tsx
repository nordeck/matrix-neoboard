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

import CircleIcon from '@mui/icons-material/Circle';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ForwardIcon from '@mui/icons-material/Forward';
import NorthEastIcon from '@mui/icons-material/NorthEast';
import SquareIcon from '@mui/icons-material/Square';
import TitleRoundedIcon from '@mui/icons-material/TitleRounded';
import { visuallyHidden } from '@mui/utils';
import { ChangeEvent, ReactElement, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isInfiniteCanvasMode } from '../../lib';
import { useSlideIsLocked, useWhiteboardSlideInstance } from '../../state';
import { Toolbar, ToolbarButton, ToolbarRadioGroup } from '../common/Toolbar';
import { ToolbarRadio } from '../common/Toolbar/ToolbarRadio';
import { CursorDefaultIcon } from '../icons/CursorDefaultIcon';
import { LineIcon } from '../icons/LineIcon';
import { RoundedSquareIcon } from '../icons/RoundedSquareIcon';
import { StickyNoteIcon } from '../icons/StickyNoteIcon';
import { TriangleIcon } from '../icons/TriangleIcon';
import { UploadIcon } from '../icons/UploadIcon';
import { useSlideImageUpload } from '../ImageUpload';
import { ActiveTool, useLayoutState } from '../Layout';
import { PenToolsBar } from '../PenToolsBar';
import { FrameButton } from './FrameButton';
import { SecondaryToolbarWrapper } from './SecondaryToolbarWrapper';

export function ToolsBar() {
  const { t } = useTranslation('neoboard');
  const isLocked = useSlideIsLocked();
  const slide = useWhiteboardSlideInstance();
  const { activeTool, setActiveTool } = useLayoutState();
  // Secondary toolbars are rendered here, directly after the toolbar, so that the
  // Tab order leads from the primary toolbar into secondary.
  const [secondaryToolbarContainer, setSecondaryToolbarContainer] =
    useState<HTMLDivElement | null>(null);

  const handleRadioClick = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      if (event.target.checked) {
        setActiveTool(event.target.value as ActiveTool);
        // Clear active elements, so that when using a tool the active elements are not in the way
        slide.setActiveElementIds([]);
      }
    },
    [setActiveTool, slide],
  );

  const tools: Array<{ label: string; icon: ReactElement; value: ActiveTool }> =
    [
      {
        label: t('toolsBar.selectTool', 'Select'),
        icon: <CursorDefaultIcon />,
        value: 'select',
      },
      {
        label: t('toolsBar.stickyNote', 'Sticky note'),
        icon: <StickyNoteIcon />,
        value: 'sticky-note',
      },
      {
        label: t('toolsBar.roundedRectangleTool', 'Rounded rectangle'),
        icon: <RoundedSquareIcon />,
        value: 'rounded-rectangle',
      },
      {
        label: t('toolsBar.rectangleTool', 'Rectangle'),
        icon: <SquareIcon />,
        value: 'rectangle',
      },
      {
        label: t('toolsBar.ellipseTool', 'Ellipse'),
        icon: <CircleIcon />,
        value: 'ellipse',
      },
      {
        label: t('toolsBar.triangleTool', 'Triangle'),
        icon: <TriangleIcon />,
        value: 'triangle',
      },
      {
        label: t('toolsBar.blockArrowTool', 'Block arrow'),
        icon: <ForwardIcon />,
        value: 'block-arrow',
      },
      {
        label: t('toolsBar.arrowTool', 'Arrow'),
        icon: <NorthEastIcon />,
        value: 'arrow',
      },
      {
        label: t('toolsBar.lineTool', 'Line'),
        icon: <LineIcon />,
        value: 'line',
      },
      {
        label: t('toolsBar.penTool', 'Pen'),
        icon: <EditRoundedIcon />,
        value: 'pen',
      },
      {
        label: t('toolsBar.textTool', 'Text'),
        icon: <TitleRoundedIcon />,
        value: 'text',
      },
    ];

  // Tools that display a secondary toolbar while they are active
  const secondaryToolbars: Partial<Record<ActiveTool, ReactElement>> = {
    pen: <PenToolsBar />,
  };

  const toolsBarTitle = t('toolsBar.title', 'Tools');
  const { getRootProps, getInputProps } = useSlideImageUpload({ noDrag: true });

  return (
    <>
      {/* We are hiding it for screen readers and instead expect the button to be used */}
      <input aria-hidden={true} {...getInputProps()} onClick={undefined} />
      <Toolbar
        aria-label={toolsBarTitle}
        sx={{ pointerEvents: 'initial' }}
        data-guided-tour-target="toolsbar"
      >
        <ToolbarRadioGroup flexWrap="wrap" aria-label={toolsBarTitle}>
          {tools.map(({ label, icon, value }) => {
            const button = (
              <ToolbarRadio
                inputProps={{ 'aria-label': label }}
                disabled={isLocked}
                icon={icon}
                checkedIcon={icon}
                key={value}
                value={value}
                checked={activeTool === value && !isLocked}
                onChange={handleRadioClick}
                // The tooltip would cover the secondary toolbar of the active tool
                hideTooltip={
                  value in secondaryToolbars &&
                  activeTool === value &&
                  !isLocked
                }
              />
            );

            // Some tools display a secondary toolbar when active
            const secondaryToolbar = secondaryToolbars[value];
            if (secondaryToolbar) {
              return (
                <SecondaryToolbarWrapper
                  key={value}
                  item={button}
                  container={secondaryToolbarContainer}
                  secondaryToolbar={
                    activeTool === value ? secondaryToolbar : undefined
                  }
                />
              );
            }

            return button;
          })}
          {isInfiniteCanvasMode() && <FrameButton />}
          <ToolbarButton
            aria-label={t('toolsBar.imageUploadTool', 'Upload image')}
            disabled={isLocked}
            {...getRootProps()}
            // This must be button and it MUST be after getRootProps as the dropzone would otherwise set it to the "presentation" role
            // However in this case we want it to be a button
            role="button"
          >
            <UploadIcon sx={{ height: 22 }} />
          </ToolbarButton>
        </ToolbarRadioGroup>
      </Toolbar>
      {/* Container is directly after Toolbar in DOM so that you can enter the secondary toolbar by using tab and back using shift-tab */}
      <div ref={setSecondaryToolbarContainer} />
      {/* Announces the appearance of the pen toolbar to screen readers */}
      <div role="status" style={visuallyHidden}>
        {activeTool === 'pen' && !isLocked
          ? t(
              'toolsBar.penToolsBarAnnouncement',
              'Pen toolbar available. Press Tab to move into it.',
            )
          : ''}
      </div>
    </>
  );
}
