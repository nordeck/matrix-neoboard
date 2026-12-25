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

import { getEnvironment } from '@matrix-widget-toolkit/mui';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mockEllipseElement,
  mockFrameElement,
  mockLineElement,
} from '../../../lib/testUtils';
import { Elements } from '../../../state';
import {
  ClipboardContent,
  deserializeFromClipboard,
  deserializeFromHtml,
  deserializeFromPlainText,
  escapeTextAsHtml,
  isValidElementsObject,
  serializeAsHtml,
  serializeAsPlainText,
  serializeToClipboard,
} from './serialization';

vi.mock('@matrix-widget-toolkit/mui', async () => ({
  ...(await vi.importActual<typeof import('@matrix-widget-toolkit/mui')>(
    '@matrix-widget-toolkit/mui',
  )),
  getEnvironment: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(getEnvironment).mockImplementation((name, defaultValue) =>
    name === 'REACT_APP_INFINITE_CANVAS' ? 'false' : defaultValue,
  );
});

describe('isValidElementsObject', () => {
  it('should accept elements', () => {
    const data = {
      'element-0': {
        type: 'path',
        position: { x: 1, y: 2 },
        kind: 'line',
        points: [],
        strokeColor: 'red',
      },
    };

    expect(isValidElementsObject(data)).toBe(true);
  });

  it('should accept elements with additional properties', () => {
    const data = {
      'element-0': {
        type: 'path',
        position: { x: 1, y: 2 },
        kind: 'line',
        points: [],
        strokeColor: 'red',
        additional: 'data',
      },
    };

    expect(isValidElementsObject(data)).toBe(true);
  });

  it('should reject elements', () => {
    const data = {
      constructor: {
        type: 'path',
        position: { x: 1, y: 2 },
        kind: 'line',
        points: [],
        strokeColor: 'red',
      },
    };

    expect(isValidElementsObject(data)).toBe(false);
  });
});

describe('serializeToClipboard', () => {
  it('should serialize plain text and HTML', () => {
    const clipboardContent = serializeToClipboard({
      elements: {
        ['element-id-0']: mockEllipseElement({ text: 'Hello World' }),
      },
    });

    expect(clipboardContent).toMatchInlineSnapshot(`
      {
        "text/html": "<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6eyJlbGVtZW50LWlkLTAiOnsidHlwZSI6InNoYXBlIiwia2luZCI6ImVsbGlwc2UiLCJwb3NpdGlvbiI6eyJ4IjowLCJ5IjoxfSwiZmlsbENvbG9yIjoiI2ZmZmZmZiIsInRleHRGb250RmFtaWx5IjoiSW50ZXIiLCJoZWlnaHQiOjEwMCwid2lkdGgiOjUwLCJ0ZXh0IjoiSGVsbG8gV29ybGQifX19(/net.nordeck.whiteboard)-->"></span><div>Hello World</div>",
        "text/plain": "Hello World",
      }
    `);
  });

  it('should serialize plain text and HTML for elements object', () => {
    const clipboardContent = serializeToClipboard({
      elements: {
        ['element-id-0']: mockEllipseElement({ text: 'Hello World' }),
      },
    });

    expect(clipboardContent).toMatchInlineSnapshot(`
      {
        "text/html": "<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6eyJlbGVtZW50LWlkLTAiOnsidHlwZSI6InNoYXBlIiwia2luZCI6ImVsbGlwc2UiLCJwb3NpdGlvbiI6eyJ4IjowLCJ5IjoxfSwiZmlsbENvbG9yIjoiI2ZmZmZmZiIsInRleHRGb250RmFtaWx5IjoiSW50ZXIiLCJoZWlnaHQiOjEwMCwid2lkdGgiOjUwLCJ0ZXh0IjoiSGVsbG8gV29ybGQifX19(/net.nordeck.whiteboard)-->"></span><div>Hello World</div>",
        "text/plain": "Hello World",
      }
    `);
  });
});

describe('deserializeFromClipboard', () => {
  it('should prefer deserializing from HTML', () => {
    const content = deserializeFromClipboard({
      'text/html':
        '<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6W3sidHlwZSI6InNoYXBlIiwia2luZCI6ImVsbGlwc2UiLCJwb3NpdGlvbiI6eyJ4IjowLCJ5IjoxfSwiZmlsbENvbG9yIjoiI2ZmZmZmZiIsImhlaWdodCI6MTAwLCJ3aWR0aCI6NTAsInRleHQiOiJIZWxsbyBIVE1MIn1dfQ==(/net.nordeck.whiteboard)-->"></span><div>Hello HTML</div>',
      'text/plain': 'Hello Plain',
    });

    expect(content).toEqual({
      elements: [
        {
          fillColor: '#ffffff',
          height: 100,
          kind: 'ellipse',
          position: { x: 0, y: 1 },
          text: 'Hello HTML',
          type: 'shape',
          width: 50,
        },
      ],
    });
  });

  it('should prefer deserializing from HTML for elements object', () => {
    const content = deserializeFromClipboard({
      'text/html':
        '<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6eyJlbGVtZW50LWlkLTAiOnsidHlwZSI6InNoYXBlIiwia2luZCI6ImVsbGlwc2UiLCJwb3NpdGlvbiI6eyJ4IjowLCJ5IjoxfSwiZmlsbENvbG9yIjoiI2ZmZmZmZiIsInRleHRGb250RmFtaWx5IjoiSW50ZXIiLCJoZWlnaHQiOjEwMCwid2lkdGgiOjUwLCJ0ZXh0IjoiSGVsbG8gV29ybGQifX19(/net.nordeck.whiteboard)-->"></span><div>Hello World</div>',
      'text/plain': 'Hello Plain',
    });

    expect(content).toEqual({
      elements: {
        ['element-id-0']: mockEllipseElement({ text: 'Hello World' }),
      },
    });
  });

  it('should fallback deserializing from plain text', () => {
    const content = deserializeFromClipboard({
      'text/html': '<div>Hello HTML</div>',
      'text/plain': 'Hello Plain',
    });

    expect(content).toEqual({
      elements: [
        {
          fillColor: 'transparent',
          textFontFamily: 'Inter',
          height: 300,
          kind: 'rectangle',
          position: { x: 660, y: 390 },
          text: 'Hello Plain',
          type: 'shape',
          width: 600,
        },
      ],
    });
  });

  it('should try deserializing plain text as HTML', () => {
    const content = deserializeFromClipboard({
      'text/plain':
        '<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6W3sidHlwZSI6InNoYXBlIiwia2luZCI6ImVsbGlwc2UiLCJwb3NpdGlvbiI6eyJ4IjowLCJ5IjoxfSwiZmlsbENvbG9yIjoiI2ZmZmZmZiIsImhlaWdodCI6MTAwLCJ3aWR0aCI6NTAsInRleHQiOiJIZWxsbyBIVE1MIn1dfQ==(/net.nordeck.whiteboard)-->"></span><div>Hello Html</div>',
    });

    expect(content).toEqual({
      elements: [
        {
          fillColor: '#ffffff',
          height: 100,
          kind: 'ellipse',
          position: { x: 0, y: 1 },
          text: 'Hello HTML',
          type: 'shape',
          width: 50,
        },
      ],
    });
  });

  it('should ignore other clipboard data types', () => {
    const content = deserializeFromClipboard({
      'image/png': 'PNG…',
    } as ClipboardContent);

    expect(content).toEqual({});
  });
});

describe('serializeAsPlainText', () => {
  it('should serialize text of elements', () => {
    expect(
      serializeAsPlainText({
        elements: {
          ['element-id-0']: mockEllipseElement({ text: 'Hello World' }),
        },
      }),
    ).toBe('Hello World');
  });

  it('should serialize text of multiple elements', () => {
    expect(
      serializeAsPlainText({
        elements: {
          ['element-id-0']: mockEllipseElement({ text: 'Hello World' }),
          ['element-id-1']: mockEllipseElement({ text: 'With\nLine\nBreaks' }),
        },
      }),
    ).toBe('Hello World With\nLine\nBreaks');
  });

  it('should serialize empty text of elements without text', () => {
    expect(
      serializeAsPlainText({
        elements: {
          ['element-id-0']: mockLineElement(),
        },
      }),
    ).toBe('');
  });
});

describe('deserializeFromPlainText', () => {
  it('should create a new element from plain text', () => {
    const content = deserializeFromPlainText('Hello World');

    expect(content).toEqual({
      elements: [
        {
          fillColor: 'transparent',
          textFontFamily: 'Inter',
          height: 300,
          kind: 'rectangle',
          position: { x: 660, y: 390 },
          text: 'Hello World',
          type: 'shape',
          width: 600,
        },
      ],
    });
  });
});

describe('serializeAsHtml', () => {
  it('should serialize elements as HTML', () => {
    const content = serializeAsHtml({
      elements: {
        ['element-id-0']: mockEllipseElement({ text: 'Hello World' }),
      },
    });

    expect(content).toMatchInlineSnapshot(
      `"<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6eyJlbGVtZW50LWlkLTAiOnsidHlwZSI6InNoYXBlIiwia2luZCI6ImVsbGlwc2UiLCJwb3NpdGlvbiI6eyJ4IjowLCJ5IjoxfSwiZmlsbENvbG9yIjoiI2ZmZmZmZiIsInRleHRGb250RmFtaWx5IjoiSW50ZXIiLCJoZWlnaHQiOjEwMCwid2lkdGgiOjUwLCJ0ZXh0IjoiSGVsbG8gV29ybGQifX19(/net.nordeck.whiteboard)-->"></span><div>Hello World</div>"`,
    );
  });

  it('should serialize multiple elements as HTML', () => {
    const content = serializeAsHtml({
      elements: {
        ['element-id-0']: mockEllipseElement({ text: 'Hello World' }),
        ['element-id-1']: mockEllipseElement({ text: 'Multi\nLine' }),
        ['element-id-2']: mockLineElement(),
      },
    });

    expect(content).toMatchInlineSnapshot(
      `"<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6eyJlbGVtZW50LWlkLTAiOnsidHlwZSI6InNoYXBlIiwia2luZCI6ImVsbGlwc2UiLCJwb3NpdGlvbiI6eyJ4IjowLCJ5IjoxfSwiZmlsbENvbG9yIjoiI2ZmZmZmZiIsInRleHRGb250RmFtaWx5IjoiSW50ZXIiLCJoZWlnaHQiOjEwMCwid2lkdGgiOjUwLCJ0ZXh0IjoiSGVsbG8gV29ybGQifSwiZWxlbWVudC1pZC0xIjp7InR5cGUiOiJzaGFwZSIsImtpbmQiOiJlbGxpcHNlIiwicG9zaXRpb24iOnsieCI6MCwieSI6MX0sImZpbGxDb2xvciI6IiNmZmZmZmYiLCJ0ZXh0Rm9udEZhbWlseSI6IkludGVyIiwiaGVpZ2h0IjoxMDAsIndpZHRoIjo1MCwidGV4dCI6Ik11bHRpXG5MaW5lIn0sImVsZW1lbnQtaWQtMiI6eyJ0eXBlIjoicGF0aCIsImtpbmQiOiJsaW5lIiwicG9zaXRpb24iOnsieCI6MCwieSI6MX0sInN0cm9rZUNvbG9yIjoiI2ZmZmZmZiIsInBvaW50cyI6W3sieCI6MCwieSI6MX0seyJ4IjoyLCJ5IjozfV19fX0=(/net.nordeck.whiteboard)-->"></span><div>Hello World</div><div>Multi<br>Line</div>"`,
    );
  });
});

describe('deserializeFromHtml', () => {
  it('should deserialize elements from HTML', () => {
    const content = deserializeFromHtml(
      '<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6W3sidHlwZSI6InNoYXBlIiwia2luZCI6ImVsbGlwc2UiLCJwb3NpdGlvbiI6eyJ4IjowLCJ5IjoxfSwiZmlsbENvbG9yIjoiI2ZmZmZmZiIsImhlaWdodCI6MTAwLCJ3aWR0aCI6NTAsInRleHQiOiJIZWxsbyBXb3JsZCJ9XX0=(/net.nordeck.whiteboard)-->"></span><div>Hello World</div>',
    );

    expect(content).toEqual({
      elements: [
        {
          fillColor: '#ffffff',
          height: 100,
          kind: 'ellipse',
          position: { x: 0, y: 1 },
          text: 'Hello World',
          type: 'shape',
          width: 50,
        },
      ],
    });
  });

  it('should ignore invalid elements', () => {
    const content = deserializeFromHtml(
      '<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6W3sidHlwZSI6InNoYXBlIiwia2luZCI6Im32Yml1c3N0cmlwIiwicG9zaXRpb24iOnsieCI6MCwieSI6MX0sImZpbGxDb2xvciI6IiNmZmZmZmYiLCJoZWlnaHQiOjEwMCwid2lkdGgiOjUwLCJ0ZXh0IjoiSGVsbG8gV29ybGQifV19(/net.nordeck.whiteboard)-->"></span><div>Hello World</div>',
    );

    expect(content).toEqual({ elements: [] });
  });

  it('should ignore elements object with invalid element', () => {
    const content = deserializeFromHtml(
      '<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6IHsiZWxlbWVudC0xIjogeyJ0eXBlIjoic2hhcGUiLCJraW5kIjoibWJpdXNzdHJpcCIsInBvc2l0aW9uIjp7IngiOjAsInkiOjF9LCJmaWxsQ29sb3IiOiIjZmZmZmZmIiwiaGVpZ2h0IjoxMDAsIndpZHRoIjo1MCwidGV4dCI6IkhlbGxvIFdvcmxkIn19fQ==(/net.nordeck.whiteboard)-->"></span><div>Hello World</div>',
    );

    expect(content).toEqual({});
  });

  it('should ignore invalid elements object', () => {
    const content = deserializeFromHtml(
      '<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6IHswOiB7InR5cGUiOiJzaGFwZSIsImtpbmQiOiJtYml1c3N0cmlwIiwicG9zaXRpb24iOnsieCI6MCwieSI6MX0sImZpbGxDb2xvciI6IiNmZmZmZmYiLCJoZWlnaHQiOjEwMCwid2lkdGgiOjUwLCJ0ZXh0IjoiSGVsbG8gV29ybGQifX19(/net.nordeck.whiteboard)-->"></span><div>Hello World</div>',
    );

    expect(content).toEqual({});
  });

  it('should ignore invalid JSON', () => {
    const content = deserializeFromHtml(
      '<span data-meta="<--(net.nordeck.whiteboard)eyJl(/net.nordeck.whiteboard)-->"></span><div>Hello World</div>',
    );

    expect(content).toEqual({});
  });

  it('should ignore missing start marker', () => {
    const content = deserializeFromHtml('<div>Hello World</div>');

    expect(content).toEqual({});
  });

  it('should ignore missing end marker', () => {
    const content = deserializeFromHtml(
      '<span data-meta="<--(net.nordeck.whiteboard)eyJlbGVtZW50cyI6W3sidHlwZSI6InNoYXBlIiwia2luZCI6Im32Yml1c3N0cmlwIiwicG9zaXRpb24iOnsieCI6MCwieSI6MX0sImZpbGxDb2xvciI6IiNmZmZmZmYiLCJoZWlnaHQiOjEwMCwid2lkdGgiOjUwLCJ0ZXh0IjoiSGVsbG8gV29ybGQifV19"></span><div>Hello World</div>',
    );

    expect(content).toEqual({});
  });
});

describe('escapeTextAsHtml', () => {
  it('should convert a single line string and escape HTML', () => {
    expect(escapeTextAsHtml('Hello <b>World</b>')).toEqual(
      'Hello &lt;b&gt;World&lt;/b&gt;',
    );
  });

  it('should convert a multiline line string and escape HTML', () => {
    expect(escapeTextAsHtml('Hello\n\nWorld\n2 > 1')).toEqual(
      'Hello<br><br>World<br>2 &gt; 1',
    );
  });
});

describe('selection groups', () => {
  const elements = {
    'element-id-0': mockEllipseElement({ text: 'Hello World' }),
    'element-id-1': mockLineElement(),
    'element-id-2': mockLineElement(),
    'frame-id-0': mockFrameElement(),
  };

  it('should serialize and deserialize nested selection groups', () => {
    // outer
    // ├── inner
    // │   ├── element-id-0
    // │   └── element-id-1
    // └── element-id-2
    const content = {
      elements,
      selectionGroups: {
        inner: ['element-id-0', 'element-id-1'],
        outer: ['inner', 'element-id-2'],
      },
    };

    expect(deserializeFromClipboard(serializeToClipboard(content))).toEqual(
      content,
    );
  });

  it('should deserialize selection groups from plain text as HTML', () => {
    const content = {
      elements,
      selectionGroups: { 'group-id-0': ['element-id-0', 'element-id-1'] },
    };

    expect(
      deserializeFromClipboard({ 'text/plain': serializeAsHtml(content) }),
    ).toEqual(content);
  });

  it.each([
    // Rejected by selectionGroupsSchema
    ['null', null],
    ['not an object', 'group-id-0'],
    ['a group is not an array', { 'group-id-0': 'element-id-0' }],
    [
      'a member is not a string',
      // would be a valid group without the schema, as unknown members are ignored
      { 'group-id-0': ['element-id-0', 'element-id-1', 1] },
    ],
    // Accepted by selectionGroupsSchema, but not a valid group hierarchy
    ['a group is empty', { 'group-id-0': [] }],
    ['a group is too small', { 'group-id-0': ['element-id-0'] }],
    ['all members are unknown', { 'group-id-0': ['unknown-0', 'unknown-1'] }],
    [
      'only one member is not a frame',
      { 'group-id-0': ['element-id-0', 'frame-id-0'] },
    ],
    [
      'groups are cyclic',
      {
        'group-id-0': ['group-id-1', 'element-id-0'],
        'group-id-1': ['group-id-0', 'element-id-1'],
      },
    ],
  ])(
    'should ignore selection groups but keep elements if %s',
    (_testname, selectionGroups) => {
      const content = deserializeFromHtml(
        serializeAsHtml({
          elements,
          selectionGroups: selectionGroups as unknown as Record<
            string,
            string[]
          >,
        }),
      );

      expect(content).toEqual({ elements });
    },
  );

  it('should ignore unknown elements and frames in a selection group', () => {
    const content = deserializeFromHtml(
      serializeAsHtml({
        elements,
        selectionGroups: {
          'group-id-0': [
            'element-id-0',
            'unknown-0',
            'frame-id-0',
            'element-id-1',
          ],
        },
      }),
    );

    expect(content).toEqual({
      elements,
      selectionGroups: { 'group-id-0': ['element-id-0', 'element-id-1'] },
    });
  });

  it('should keep an element only in the group with the lowest id', () => {
    const content = deserializeFromHtml(
      serializeAsHtml({
        elements: { ...elements, 'element-id-3': mockLineElement() },
        selectionGroups: {
          'group-id-1': ['element-id-1', 'element-id-2', 'element-id-3'],
          'group-id-0': ['element-id-0', 'element-id-1'],
        },
      }),
    );

    expect(content.selectionGroups).toEqual({
      'group-id-0': ['element-id-0', 'element-id-1'],
      'group-id-1': ['element-id-2', 'element-id-3'],
    });
  });

  it('should ignore selection groups if elements are an array and not an elements object', () => {
    // if we receive array { elements: [ellipse, line, line] }
    // and not object { elements: { 'element-id-0': ellipse, 'element-id-1': line } }
    // remove selectionGroups field because we have no element ids to assign to a group,
    // some old tests in this file use the array instead of object (base64 encoded)

    const elementsArray = Object.values(elements) as unknown as Elements;
    const content = deserializeFromHtml(
      serializeAsHtml({
        elements: elementsArray,
        selectionGroups: { 'group-id-0': ['0', '1'] },
      }),
    );

    expect(content).toEqual({ elements: Object.values(elements) });
  });
});
