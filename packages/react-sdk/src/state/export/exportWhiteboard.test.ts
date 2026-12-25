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

import { mockWidgetApi } from '@matrix-widget-toolkit/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FetchMock } from 'vitest-fetch-mock';
import * as lib from '../../lib';
import {
  mockCurveElement,
  mockEllipseElement,
  mockFrameElement,
  mockImageElement,
  mockLineElement,
  mockRectangleElement,
  mockTriangleElement,
} from '../../lib/testUtils/documentTestUtils';
import {
  createWhiteboardDocument,
  Element,
  generateAddElement,
  generateAddSelectionGroup,
  generateAddSelectionGroups,
  generateAddSlide,
  generateInitializeSelectionGroup,
  generateLockSlide,
  generateMoveElement,
  generateMoveSlide,
  WhiteboardDocumentVersion,
} from '../crdt';
import { exportWhiteboard } from './exportWhiteboard';

const fetch = global.fetch as FetchMock;

// mock convertBlobToBase64 because testing with FileReader is painful
vi.mock('../../lib/convertBlobToBase64', async () => ({
  convertBlobToBase64: vi.fn(),
}));

const slide0 = 'IN4h74suMiIAK4AVMAdl_';

describe('convertWhiteboardToExportFormat', () => {
  afterEach(() => {
    fetch.mockReset();
  });

  it('should return slides in the correct order', async () => {
    const document = createWhiteboardDocument();

    document.performChange((doc) => {
      const [addSlide1, slide1] = generateAddSlide();
      addSlide1(doc);

      const [addSlide2, slide2] = generateAddSlide();
      addSlide2(doc);

      const moveSlide1ToFront = generateMoveSlide(slide1, 0);
      moveSlide1ToFront(doc);

      const [addElementToSlide0] = generateAddElement(
        slide0,
        mockEllipseElement({ kind: 'circle' }),
      );
      addElementToSlide0(doc);

      const [addElementToSlide1] = generateAddElement(
        slide1,
        mockEllipseElement({ kind: 'ellipse' }),
      );
      addElementToSlide1(doc);

      const [addElementToSlide2] = generateAddElement(
        slide2,
        mockEllipseElement({ kind: 'triangle' }),
      );
      addElementToSlide2(doc);
    });

    expect(
      await exportWhiteboard(
        WhiteboardDocumentVersion.v0,
        document.getData(),
        mockWidgetApi(),
      ),
    ).toEqual({
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          { elements: [mockEllipseElement({ kind: 'ellipse' })] },
          { elements: [mockEllipseElement({ kind: 'circle' })] },
          { elements: [mockEllipseElement({ kind: 'triangle' })] },
        ],
      },
    });
  });

  it('should export images', async () => {
    const document = createWhiteboardDocument();
    document.performChange((doc) => {
      const [addElement0] = generateAddElement(slide0, mockImageElement());
      addElement0(doc);
    });

    vi.mocked(lib.convertBlobToBase64).mockImplementation(
      async (blob: Blob) => {
        const text = await readBlobAsText(blob);
        // ensure that the response data is passed into the function
        expect(text).toEqual('image content');
        return btoa('encoded image content');
      },
    );

    fetch.mockResponse((req) => {
      if (
        req.url ===
        'https://example.com/_matrix/media/v3/download/example.com/test1234'
      ) {
        return 'test image data';
      }
      return '';
    });

    expect(
      await exportWhiteboard(
        WhiteboardDocumentVersion.v0,
        document.getData(),
        mockWidgetApi(),
      ),
    ).toEqual({
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [{ elements: [mockImageElement()] }],
        files: [
          // expect the file with base64 encoded content
          {
            data: btoa('encoded image content'),
            mxc: 'mxc://example.com/test1234',
          },
        ],
      },
    });
  });

  it('should deduplicate exported images', async () => {
    const document = createWhiteboardDocument();
    // add the mock image element twice
    document.performChange((doc) => {
      const [addElement0] = generateAddElement(slide0, mockImageElement());
      addElement0(doc);
    });
    document.performChange((doc) => {
      const [addElement1] = generateAddElement(slide0, mockImageElement());
      addElement1(doc);
    });

    // expect only one download to happen
    fetch.mockResponse((req) => {
      if (
        req.url ===
        'https://example.com/_matrix/media/v3/download/example.com/test1234'
      ) {
        return 'test image data';
      }
      return '';
    });

    vi.mocked(lib.convertBlobToBase64).mockImplementation(
      async (blob: Blob) => {
        const text = await readBlobAsText(blob);
        // ensure that the response data is passed into the function
        expect(text).toEqual('image content');
        return btoa('encoded image content');
      },
    );
    expect(
      await exportWhiteboard(
        WhiteboardDocumentVersion.v0,
        document.getData(),
        mockWidgetApi(),
      ),
    ).toEqual({
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [{ elements: [mockImageElement(), mockImageElement()] }],
        files: [
          // expect one file in the exported data
          {
            data: btoa('encoded image content'),
            mxc: 'mxc://example.com/test1234',
          },
        ],
      },
    });
  });

  it('should skip image downloads with errors', async () => {
    const document = createWhiteboardDocument();
    document.performChange((doc) => {
      const [addElement0] = generateAddElement(slide0, mockImageElement());
      addElement0(doc);

      const [addElement1] = generateAddElement(
        slide0,
        mockImageElement({
          mxc: 'mxc://example.com/test5678',
        }),
      );
      addElement1(doc);
    });

    fetch.mockResponse((req) => {
      // simulate 500 error for the first file
      if (
        req.url.includes('https://example.com/_matrix/media/') &&
        req.url.includes('/download/example.com/test1234')
      ) {
        return {
          status: 500,
          body: '{}',
        };
      }
      // let the FileReader raise an error for the second file
      if (
        req.url.includes('https://example.com/_matrix/media/') &&
        req.url.includes('/download/example.com/test5678')
      ) {
        return 'test image data';
      }
      return '';
    });
    vi.spyOn(lib, 'convertBlobToBase64').mockRejectedValue('test error');

    expect(
      await exportWhiteboard(
        WhiteboardDocumentVersion.v0,
        document.getData(),
        mockWidgetApi(),
      ),
    ).toEqual({
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          {
            elements: [
              mockImageElement(),
              mockImageElement({ mxc: 'mxc://example.com/test5678' }),
            ],
          },
        ],
      },
    });
  });

  it('should return elements in the correct order', async () => {
    const document = createWhiteboardDocument();

    document.performChange((doc) => {
      const [addElement0] = generateAddElement(
        slide0,
        mockEllipseElement({ kind: 'circle' }),
      );
      addElement0(doc);

      const [addElement1, element1] = generateAddElement(
        slide0,
        mockEllipseElement({ kind: 'ellipse' }),
      );
      addElement1(doc);

      const [addElement2] = generateAddElement(
        slide0,
        mockEllipseElement({ kind: 'triangle' }),
      );
      addElement2(doc);

      const moveElement1ToFront = generateMoveElement(slide0, element1, 2);
      moveElement1ToFront(doc);
    });

    expect(
      await exportWhiteboard(
        WhiteboardDocumentVersion.v0,
        document.getData(),
        mockWidgetApi(),
      ),
    ).toEqual({
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          {
            elements: [
              mockEllipseElement({ kind: 'circle' }),
              mockEllipseElement({ kind: 'triangle' }),
              mockEllipseElement({ kind: 'ellipse' }),
            ],
          },
        ],
      },
    });
  });

  it('should export ids for connected elements', async () => {
    const document = createWhiteboardDocument();

    const ellipseId = 'element-id-1';
    const lineId = 'element-id-2';
    const triangleId = 'element-id-3';

    document.performChange((doc) => {
      const [addElement0] = generateAddElement(slide0, mockRectangleElement());
      addElement0(doc);

      const [addElement1] = generateAddElement(
        slide0,
        mockEllipseElement({
          connectedPaths: [lineId],
        }),
        ellipseId,
      );
      addElement1(doc);

      const [addElement2] = generateAddElement(
        slide0,
        mockLineElement({
          connectedElementStart: ellipseId,
          connectedElementEnd: triangleId,
        }),
        lineId,
      );
      addElement2(doc);

      const [addElement3] = generateAddElement(
        slide0,
        {
          ...mockTriangleElement({
            connectedPaths: [lineId],
          }),
          id: 'some-id', // element validation allows custom field, should not go to export
        } as unknown as Element,
        triangleId,
      );
      addElement3(doc);
    });

    expect(
      await exportWhiteboard(
        WhiteboardDocumentVersion.v0,
        document.getData(),
        mockWidgetApi(),
      ),
    ).toEqual({
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          {
            elements: [
              mockRectangleElement(),
              {
                id: ellipseId,
                ...mockEllipseElement({
                  connectedPaths: [lineId],
                }),
              },
              {
                id: lineId,
                ...mockLineElement({
                  connectedElementStart: ellipseId,
                  connectedElementEnd: triangleId,
                }),
              },
              {
                id: triangleId,
                ...mockTriangleElement({
                  connectedPaths: [lineId],
                }),
              },
            ],
          },
        ],
      },
    });
  });

  it('should export frames and attached elements with ids', async () => {
    const document = createWhiteboardDocument();

    const frameId = 'element-id-1';
    const ellipseId = 'element-id-2';
    const lineId = 'element-id-3';

    document.performChange((doc) => {
      const [addElement0] = generateAddElement(slide0, mockRectangleElement());
      addElement0(doc);

      const [addElement1] = generateAddElement(
        slide0,
        mockFrameElement({
          attachedElements: [ellipseId, lineId],
        }),
        frameId,
      );
      addElement1(doc);

      const [addElement2] = generateAddElement(
        slide0,
        mockEllipseElement({
          attachedFrame: frameId,
        }),
        ellipseId,
      );
      addElement2(doc);

      const [addElement3] = generateAddElement(
        slide0,
        mockLineElement({
          attachedFrame: frameId,
        }),
        lineId,
      );
      addElement3(doc);
    });

    expect(
      await exportWhiteboard(
        WhiteboardDocumentVersion.v0,
        document.getData(),
        mockWidgetApi(),
      ),
    ).toEqual({
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          {
            elements: [
              mockRectangleElement(),
              {
                id: frameId,
                ...mockFrameElement({
                  attachedElements: [ellipseId, lineId],
                }),
              },
              {
                id: ellipseId,
                ...mockEllipseElement({
                  attachedFrame: frameId,
                }),
              },
              {
                id: lineId,
                ...mockLineElement({
                  attachedFrame: frameId,
                }),
              },
            ],
          },
        ],
      },
    });
  });

  it('should include the lock status of a slide', async () => {
    const document = createWhiteboardDocument();

    document.performChange((doc) => {
      const [addSlide1, slide1] = generateAddSlide();
      addSlide1(doc);

      const lockSlide1 = generateLockSlide(slide1, '@user-id:example.com');
      lockSlide1(doc);
    });

    expect(
      await exportWhiteboard(
        WhiteboardDocumentVersion.v0,
        document.getData(),
        mockWidgetApi(),
      ),
    ).toEqual({
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [{ elements: [] }, { elements: [], lock: {} }],
      },
    });
  });

  it('should export whiteboard document v1 version', async () => {
    const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    expect(
      await exportWhiteboard(
        WhiteboardDocumentVersion.v1,
        document.getData(),
        mockWidgetApi(),
      ),
    ).toEqual({
      version: 'net.nordeck.whiteboard@v2',
      whiteboard: {
        slides: [{ elements: [] }],
      },
    });
  });

  it('should export a curve element', async () => {
    const document = createWhiteboardDocument();

    document.performChange((doc) => {
      const [addElement0] = generateAddElement(slide0, mockCurveElement());
      addElement0(doc);
    });

    expect(
      await exportWhiteboard(
        WhiteboardDocumentVersion.v1,
        document.getData(),
        mockWidgetApi(),
      ),
    ).toEqual({
      version: 'net.nordeck.whiteboard@v2',
      whiteboard: {
        slides: [{ elements: [mockCurveElement()] }],
      },
    });
  });

  describe('selection groups', () => {
    it('should export selection groups and ids of grouped elements', async () => {
      const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      document.performChange(generateInitializeSelectionGroup(slide0));

      const [addElement0, element0] = generateAddElement(
        slide0,
        mockLineElement(),
      );
      document.performChange(addElement0);
      const [addElement1, element1] = generateAddElement(
        slide0,
        mockLineElement(),
      );
      document.performChange(addElement1);
      // not grouped, exported without an id
      const [addElement2] = generateAddElement(slide0, mockLineElement());
      document.performChange(addElement2);

      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      document.performChange(addGroup0);

      expect(
        await exportWhiteboard(
          WhiteboardDocumentVersion.v1,
          document.getData(),
          mockWidgetApi(),
        ),
      ).toEqual({
        version: 'net.nordeck.whiteboard@v2',
        whiteboard: {
          slides: [
            {
              elements: [
                { id: element0, ...mockLineElement() },
                { id: element1, ...mockLineElement() },
                mockLineElement(),
              ],
              selectionGroups: [{ id: group0, members: [element0, element1] }],
            },
          ],
        },
      });
    });

    it('should export nested selection groups', async () => {
      const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      document.performChange(generateInitializeSelectionGroup(slide0));

      const [addElement0, element0] = generateAddElement(
        slide0,
        mockLineElement(),
      );
      document.performChange(addElement0);
      const [addElement1, element1] = generateAddElement(
        slide0,
        mockLineElement(),
      );
      document.performChange(addElement1);
      const [addElement2, element2] = generateAddElement(
        slide0,
        mockLineElement(),
      );
      document.performChange(addElement2);

      document.performChange(
        generateAddSelectionGroups(slide0, {
          'group-0': [element0, element1],
          'group-1': ['group-0', element2],
        }),
      );

      expect(
        await exportWhiteboard(
          WhiteboardDocumentVersion.v1,
          document.getData(),
          mockWidgetApi(),
        ),
      ).toEqual({
        version: 'net.nordeck.whiteboard@v2',
        whiteboard: {
          slides: [
            {
              elements: [
                { id: element0, ...mockLineElement() },
                { id: element1, ...mockLineElement() },
                { id: element2, ...mockLineElement() },
              ],
              selectionGroups: [
                { id: 'group-0', members: [element0, element1] },
                { id: 'group-1', members: ['group-0', element2] },
              ],
            },
          ],
        },
      });
    });

    it('should not export unknown elements and empty selection groups', async () => {
      const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      document.performChange(generateInitializeSelectionGroup(slide0));

      const [addElement0, element0] = generateAddElement(
        slide0,
        mockLineElement(),
      );
      document.performChange(addElement0);
      const [addElement1, element1] = generateAddElement(
        slide0,
        mockLineElement(),
      );
      document.performChange(addElement1);

      document.performChange(
        generateAddSelectionGroups(slide0, {
          'group-0': [element0, element1, 'not-exists'],
          'group-1': [],
        }),
      );

      expect(
        await exportWhiteboard(
          WhiteboardDocumentVersion.v1,
          document.getData(),
          mockWidgetApi(),
        ),
      ).toEqual({
        version: 'net.nordeck.whiteboard@v2',
        whiteboard: {
          slides: [
            {
              elements: [
                { id: element0, ...mockLineElement() },
                { id: element1, ...mockLineElement() },
              ],
              selectionGroups: [
                { id: 'group-0', members: [element0, element1] },
              ],
            },
          ],
        },
      });
    });

    it('should not export selection groups with one member', async () => {
      const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      document.performChange(generateInitializeSelectionGroup(slide0));

      const [addElement0, element0] = generateAddElement(
        slide0,
        mockLineElement(),
      );
      document.performChange(addElement0);
      const [addGroup0] = generateAddSelectionGroup(slide0, [element0]);
      document.performChange(addGroup0);

      expect(
        await exportWhiteboard(
          WhiteboardDocumentVersion.v1,
          document.getData(),
          mockWidgetApi(),
        ),
      ).toEqual({
        version: 'net.nordeck.whiteboard@v2',
        whiteboard: {
          slides: [{ elements: [mockLineElement()] }],
        },
      });
    });

    it('should not export selection groups if there are none', async () => {
      const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      document.performChange(generateInitializeSelectionGroup(slide0));

      expect(
        await exportWhiteboard(
          WhiteboardDocumentVersion.v1,
          document.getData(),
          mockWidgetApi(),
        ),
      ).toEqual({
        version: 'net.nordeck.whiteboard@v2',
        whiteboard: {
          slides: [{ elements: [] }],
        },
      });
    });
  });
});

const readBlobAsText = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
};
