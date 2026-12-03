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

import { useTheme } from '@mui/material';
import { useElementOverrides } from '../../../ElementOverridesProvider';
import { useLayoutState } from '../../../Layout';
import { getRenderProperties } from '../../../elements/line/getRenderProperties';
import { useSvgScaleContext } from '../../SvgScaleContext';
import {
  getBoundingRectForElements,
  getRotationTransformForElements,
} from '../utils';

function SelectionAnchor({
  x,
  y,
  borderWidth,
  color,
}: {
  x: number;
  y: number;
  borderWidth: number;
  color: string;
}) {
  const { scale } = useSvgScaleContext();
  const selectionAnchorFill = 'white';
  const selectionAnchorCornerRadius = 3 / scale;
  const selectionAnchorSize = 10 / scale;

  return (
    <rect
      x={x - selectionAnchorSize / 2}
      y={y - selectionAnchorSize / 2}
      fill={selectionAnchorFill}
      width={selectionAnchorSize}
      height={selectionAnchorSize}
      stroke={color}
      strokeWidth={borderWidth}
      rx={selectionAnchorCornerRadius}
      ry={selectionAnchorCornerRadius}
    />
  );
}

export type ElementBorderProps = {
  elementIds: string[];
  padding?: number;
  /** If true, the border is grey to show that the selection is locked. */
  locked?: boolean;
};

export function ElementBorder({
  elementIds,
  padding = 1,
  locked = false,
}: ElementBorderProps) {
  const theme = useTheme();
  const borderColor = locked
    ? theme.palette.grey[500]
    : theme.palette.primary.main;
  const { activeTool } = useLayoutState();
  const isInSelectionMode = activeTool === 'select';
  const { scale } = useSvgScaleContext();
  const elements = Object.values(useElementOverrides(elementIds));

  const { offsetX, offsetY, width, height } =
    getBoundingRectForElements(elements);

  const scaledPadding = padding / scale;
  const selectionBorderWidth = 2 / scale;
  const selectionX = offsetX - (selectionBorderWidth / 2 + scaledPadding);
  const selectionY = offsetY - (selectionBorderWidth / 2 + scaledPadding);
  const selectionWidth = width + 2 * (selectionBorderWidth / 2 + scaledPadding);
  const selectionHeight =
    height + 2 * (selectionBorderWidth / 2 + scaledPadding);
  const lineRenderProperties =
    elements.length === 1 &&
    elements[0] !== undefined &&
    'kind' in elements[0] &&
    elements[0].kind === 'line' &&
    getRenderProperties(elements[0]);

  const rotationParameters = getRotationTransformForElements(elements);
  let rotationTransform: string | undefined;
  if (rotationParameters) {
    const { rotation, center } = rotationParameters;
    rotationTransform = `rotate(${rotation} ${offsetX + center.x} ${offsetY + center.y})`;
  }

  if (!isInSelectionMode) return <></>;

  return (
    <g>
      {!lineRenderProperties && (
        <g
          transform={rotationTransform}
          data-testid={`selection-solid-line-borders`}
        >
          <line
            data-testid={`${elementIds[0]}-border-top`}
            fill="none"
            stroke={borderColor}
            strokeWidth={selectionBorderWidth}
            x1={selectionX}
            x2={selectionX + selectionWidth}
            y1={selectionY}
            y2={selectionY}
          />
          <line
            data-testid={`${elementIds[0]}-border-right`}
            fill="none"
            stroke={borderColor}
            strokeWidth={selectionBorderWidth}
            x1={selectionX + selectionWidth}
            x2={selectionX + selectionWidth}
            y1={selectionY}
            y2={selectionY + selectionHeight}
          />
          <line
            data-testid={`${elementIds[0]}-border-bottom`}
            fill="none"
            stroke={borderColor}
            strokeWidth={selectionBorderWidth}
            x1={selectionX + selectionWidth}
            x2={selectionX}
            y1={selectionY + selectionHeight}
            y2={selectionY + selectionHeight}
          />
          <line
            data-testid={`${elementIds[0]}-border-left`}
            fill="none"
            stroke={borderColor}
            strokeWidth={selectionBorderWidth}
            x1={selectionX}
            x2={selectionX}
            y1={selectionY + selectionHeight}
            y2={selectionY}
          />
        </g>
      )}

      {lineRenderProperties ? (
        <>
          <SelectionAnchor
            x={lineRenderProperties.points.start.x}
            y={lineRenderProperties.points.start.y}
            borderWidth={selectionBorderWidth}
            color={borderColor}
          />
          <SelectionAnchor
            x={lineRenderProperties.points.end.x}
            y={lineRenderProperties.points.end.y}
            borderWidth={selectionBorderWidth}
            color={borderColor}
          />
        </>
      ) : (
        <g
          transform={rotationTransform}
          data-testid={`selection-anchors-shape`}
        >
          <SelectionAnchor
            x={selectionX}
            y={selectionY}
            borderWidth={selectionBorderWidth}
            color={borderColor}
          />
          <SelectionAnchor
            x={selectionX + selectionWidth}
            y={selectionY}
            borderWidth={selectionBorderWidth}
            color={borderColor}
          />
          <SelectionAnchor
            x={selectionX + selectionWidth}
            y={selectionY + selectionHeight}
            borderWidth={selectionBorderWidth}
            color={borderColor}
          />
          <SelectionAnchor
            x={selectionX}
            y={selectionY + selectionHeight}
            borderWidth={selectionBorderWidth}
            color={borderColor}
          />
        </g>
      )}
    </g>
  );
}
