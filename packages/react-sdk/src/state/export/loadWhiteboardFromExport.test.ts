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

import { describe, expect, it } from 'vitest';
import {
  mockCircleElement,
  mockCurveElement,
  mockEllipseElement,
  mockFrameElement,
  mockLineElement,
  mockTriangleElement,
} from '../../lib/testUtils/documentTestUtils';
import {
  createWhiteboardDocument,
  getNormalizedElementIds,
  getNormalizedSlideIds,
  getSlide,
  WhiteboardDocumentVersion,
} from '../crdt';
import { generateLoadWhiteboardFromExport } from './loadWhiteboardFromExport';
import { WhiteboardDocumentExport } from './whiteboardDocumentExport';

describe('generateLoadWhiteboardFromExport', () => {
  it('should load the slides in the correct order', () => {
    const exportDocument: WhiteboardDocumentExport = {
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          { elements: [mockEllipseElement()] },
          { elements: [mockCircleElement()] },
          { elements: [mockTriangleElement()] },
        ],
      },
    };

    const document = createWhiteboardDocument();

    const importWhiteboard = generateLoadWhiteboardFromExport(
      exportDocument,
      '@user-id:example.com',
    );
    document.performChange(importWhiteboard);

    const doc = document.getData();

    const [slide0, slide1, slide2] = getNormalizedSlideIds(doc);

    const [slide0Element0] = getNormalizedElementIds(doc, slide0);
    const [slide1Element0] = getNormalizedElementIds(doc, slide1);
    const [slide2Element0] = getNormalizedElementIds(doc, slide2);

    expect(doc.toJSON()).toEqual({
      slides: {
        [slide0]: {
          elements: {
            [slide0Element0]: mockEllipseElement(),
          },
          elementIds: [slide0Element0],
          selectionGroups: {},
        },
        [slide1]: {
          elements: {
            [slide1Element0]: mockCircleElement(),
          },
          elementIds: [slide1Element0],
          selectionGroups: {},
        },
        [slide2]: {
          elements: {
            [slide2Element0]: mockTriangleElement(),
          },
          elementIds: [slide2Element0],
          selectionGroups: {},
        },
      },
      slideIds: [slide0, slide1, slide2],
    });
  });

  it('should load the elements in the correct order', () => {
    const exportDocument: WhiteboardDocumentExport = {
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          {
            elements: [
              mockCircleElement(),
              mockTriangleElement(),
              mockEllipseElement(),
            ],
          },
        ],
      },
    };

    const document = createWhiteboardDocument();

    const importWhiteboard = generateLoadWhiteboardFromExport(
      exportDocument,
      '@user-id:example.com',
    );
    document.performChange(importWhiteboard);

    const doc = document.getData();

    const [slide0] = getNormalizedSlideIds(doc);

    const [slide0Element0, slide0Element1, slide0Element2] =
      getNormalizedElementIds(doc, slide0);

    expect(doc.toJSON()).toEqual({
      slides: {
        [slide0]: {
          elements: {
            [slide0Element0]: mockCircleElement(),
            [slide0Element1]: mockTriangleElement(),
            [slide0Element2]: mockEllipseElement(),
          },
          elementIds: [slide0Element0, slide0Element1, slide0Element2],
          selectionGroups: {},
        },
      },
      slideIds: [slide0],
    });
  });

  it('should load the elements with ids', () => {
    const lineId = 'element-id-1';
    const triangleId = 'element-id-2';

    const exportDocument: WhiteboardDocumentExport = {
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          {
            elements: [
              mockCircleElement(),
              {
                id: triangleId,
                ...mockTriangleElement({ connectedPaths: [lineId] }),
              },
              {
                id: lineId,
                ...mockLineElement({
                  connectedElementStart: triangleId,
                }),
              },
            ],
          },
        ],
      },
    };

    const document = createWhiteboardDocument();

    const importWhiteboard = generateLoadWhiteboardFromExport(
      exportDocument,
      '@user-id:example.com',
    );
    document.performChange(importWhiteboard);

    const doc = document.getData();

    const [slide0] = getNormalizedSlideIds(doc);

    const [slide0Element0, slide0Element1, slide0Element2] =
      getNormalizedElementIds(doc, slide0);

    expect(slide0Element1).toEqual(triangleId);
    expect(slide0Element2).toEqual(lineId);

    expect(doc.toJSON()).toEqual({
      slides: {
        [slide0]: {
          elements: {
            [slide0Element0]: mockCircleElement(),
            [triangleId]: mockTriangleElement({
              connectedPaths: [lineId],
            }),
            [lineId]: mockLineElement({
              connectedElementStart: triangleId,
            }),
          },
          elementIds: [slide0Element0, slide0Element1, slide0Element2],
          selectionGroups: {},
        },
      },
      slideIds: [slide0],
    });
  });

  it('should load the lock status of a slide', () => {
    const exportDocument: WhiteboardDocumentExport = {
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          { elements: [] },
          { elements: [], lock: { userId: '@another-user-id:example.com' } },
        ],
      },
    };

    const document = createWhiteboardDocument();

    const importWhiteboard = generateLoadWhiteboardFromExport(
      exportDocument,
      '@user-id:example.com',
    );
    document.performChange(importWhiteboard);

    const doc = document.getData();

    const [slide0, slide1] = getNormalizedSlideIds(doc);

    expect(doc.toJSON()).toEqual({
      slides: {
        [slide0]: { elements: {}, elementIds: [], selectionGroups: {} },
        [slide1]: {
          elements: {},
          elementIds: [],
          selectionGroups: {},
          lock: { userId: '@user-id:example.com' },
        },
      },
      slideIds: [slide0, slide1],
    });
  });

  it('should insert the slides at the desired slide index', () => {
    const exportDocument: WhiteboardDocumentExport = {
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [
          { elements: [mockEllipseElement()] },
          { elements: [mockCircleElement()] },
        ],
      },
    };

    const document = createWhiteboardDocument();

    // Replace the whiteboard to make the output predictable.
    const importWhiteboard1 = generateLoadWhiteboardFromExport(
      exportDocument,
      '@user-id:example.com',
    );
    document.performChange(importWhiteboard1);

    // Import it a second time, but this time insert it into the existing whiteboard.
    const importWhiteboard2 = generateLoadWhiteboardFromExport(
      exportDocument,
      '@user-id:example.com',
      1,
    );
    document.performChange(importWhiteboard2);

    const doc = document.getData();

    const [slide0, slide1, slide2, slide3] = getNormalizedSlideIds(doc);

    const [slide0Element0] = getNormalizedElementIds(doc, slide0);
    const [slide1Element0] = getNormalizedElementIds(doc, slide1);
    const [slide2Element0] = getNormalizedElementIds(doc, slide2);
    const [slide3Element0] = getNormalizedElementIds(doc, slide3);

    expect(doc.toJSON()).toEqual({
      slides: {
        [slide0]: {
          elements: {
            [slide0Element0]: mockEllipseElement(),
          },
          elementIds: [slide0Element0],
          selectionGroups: {},
        },
        [slide1]: {
          elements: {
            [slide1Element0]: mockEllipseElement(),
          },
          elementIds: [slide1Element0],
          selectionGroups: {},
        },
        [slide2]: {
          elements: {
            [slide2Element0]: mockCircleElement(),
          },
          elementIds: [slide2Element0],
          selectionGroups: {},
        },
        [slide3]: {
          elements: {
            [slide3Element0]: mockCircleElement(),
          },
          elementIds: [slide3Element0],
          selectionGroups: {},
        },
      },
      slideIds: [slide0, slide1, slide2, slide3],
    });
  });

  it('should load v1 whiteboard without frames', () => {
    const exportDocument: WhiteboardDocumentExport = {
      version: 'net.nordeck.whiteboard@v2',
      whiteboard: {
        slides: [{ elements: [mockEllipseElement()] }],
      },
    };

    const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    const importWhiteboard = generateLoadWhiteboardFromExport(
      exportDocument,
      '@user-id:example.com',
    );
    document.performChange(importWhiteboard);

    const doc = document.getData();

    const [slide0] = getNormalizedSlideIds(doc);

    const [slide0Element0] = getNormalizedElementIds(doc, slide0);

    expect(doc.toJSON()).toEqual({
      slides: {
        [slide0]: {
          elements: {
            [slide0Element0]: mockEllipseElement(),
          },
          elementIds: [slide0Element0],
          selectionGroups: {},
          frameElementIds: [],
        },
      },
      slideIds: [slide0],
    });
  });

  it('should load v1 whiteboard with frames', () => {
    const exportDocument: WhiteboardDocumentExport = {
      version: 'net.nordeck.whiteboard@v2',
      whiteboard: {
        slides: [
          {
            elements: [
              mockEllipseElement(),
              mockFrameElement(),
              mockFrameElement({ position: { x: 5, y: 10 } }),
            ],
          },
        ],
      },
    };

    const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    const importWhiteboard = generateLoadWhiteboardFromExport(
      exportDocument,
      '@user-id:example.com',
    );
    document.performChange(importWhiteboard);

    const doc = document.getData();

    const [slide0] = getNormalizedSlideIds(doc);

    const [slide0Element0, slide0Element1, slide0Element2] =
      getNormalizedElementIds(doc, slide0);

    expect(doc.toJSON()).toEqual({
      slides: {
        [slide0]: {
          elements: {
            [slide0Element0]: mockEllipseElement(),
            [slide0Element1]: mockFrameElement(),
            [slide0Element2]: mockFrameElement({ position: { x: 5, y: 10 } }),
          },
          elementIds: [slide0Element0, slide0Element1, slide0Element2],
          selectionGroups: {},
          frameElementIds: [slide0Element1, slide0Element2],
        },
      },
      slideIds: [slide0],
    });
  });

  it('should fail to load v1 whiteboard with several slides', () => {
    const exportDocument: WhiteboardDocumentExport = {
      version: 'net.nordeck.whiteboard@v2',
      whiteboard: {
        slides: [
          { elements: [mockEllipseElement()] },
          { elements: [mockEllipseElement()] },
        ],
      },
    };

    expect(() =>
      generateLoadWhiteboardFromExport(exportDocument, '@user-id:example.com'),
    ).toThrow('Must have a single slide');
  });

  it('should load a curve element', () => {
    const exportDocument: WhiteboardDocumentExport = {
      version: 'net.nordeck.whiteboard@v1',
      whiteboard: {
        slides: [{ elements: [mockCurveElement()] }],
      },
    };

    const document = createWhiteboardDocument();

    const importWhiteboard = generateLoadWhiteboardFromExport(
      exportDocument,
      '@user-id:example.com',
    );
    document.performChange(importWhiteboard);

    const doc = document.getData();

    const [slide0] = getNormalizedSlideIds(doc);

    const [slide0Element0] = getNormalizedElementIds(doc, slide0);

    expect(doc.toJSON()).toEqual({
      slides: {
        [slide0]: {
          elements: {
            [slide0Element0]: mockCurveElement(),
          },
          elementIds: [slide0Element0],
          selectionGroups: {},
        },
      },
      slideIds: [slide0],
    });
  });

  describe('selection groups', () => {
    it('should load selection groups', () => {
      const exportDocument: WhiteboardDocumentExport = {
        version: 'net.nordeck.whiteboard@v2',
        whiteboard: {
          slides: [
            {
              elements: [
                { id: 'element-0', ...mockLineElement() },
                { id: 'element-1', ...mockLineElement() },
                mockLineElement(),
              ],
              selectionGroups: [
                { id: 'group-0', members: ['element-0', 'element-1'] },
              ],
            },
          ],
        },
      };

      const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

      const importWhiteboard = generateLoadWhiteboardFromExport(
        exportDocument,
        '@user-id:example.com',
      );
      document.performChange(importWhiteboard);

      const doc = document.getData();
      const [slide0] = getNormalizedSlideIds(doc);

      expect(getSlide(doc, slide0)?.get('selectionGroups')?.toJSON()).toEqual({
        'group-0': ['element-0', 'element-1'],
      });
    });

    it('should load nested selection groups', () => {
      const exportDocument: WhiteboardDocumentExport = {
        version: 'net.nordeck.whiteboard@v2',
        whiteboard: {
          slides: [
            {
              elements: [
                { id: 'element-0', ...mockLineElement() },
                { id: 'element-1', ...mockLineElement() },
                { id: 'element-2', ...mockLineElement() },
              ],
              selectionGroups: [
                { id: 'group-0', members: ['element-0', 'element-1'] },
                { id: 'group-1', members: ['group-0', 'element-2'] },
              ],
            },
          ],
        },
      };

      const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

      const importWhiteboard = generateLoadWhiteboardFromExport(
        exportDocument,
        '@user-id:example.com',
      );
      document.performChange(importWhiteboard);

      const doc = document.getData();
      const [slide0] = getNormalizedSlideIds(doc);

      expect(getSlide(doc, slide0)?.get('selectionGroups')?.toJSON()).toEqual({
        'group-0': ['element-0', 'element-1'],
        'group-1': ['group-0', 'element-2'],
      });
    });

    it('should filter out frames and unknown elements from selection groups', () => {
      const exportDocument: WhiteboardDocumentExport = {
        version: 'net.nordeck.whiteboard@v2',
        whiteboard: {
          slides: [
            {
              elements: [
                { id: 'frame-0', ...mockFrameElement() },
                { id: 'element-0', ...mockLineElement() },
                { id: 'element-1', ...mockLineElement() },
              ],
              selectionGroups: [
                {
                  id: 'group-0',
                  members: ['frame-0', 'element-0', 'element-1', 'not-exists'],
                },
              ],
            },
          ],
        },
      };

      const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

      const importWhiteboard = generateLoadWhiteboardFromExport(
        exportDocument,
        '@user-id:example.com',
      );
      document.performChange(importWhiteboard);

      const doc = document.getData();
      const [slide0] = getNormalizedSlideIds(doc);

      expect(getSlide(doc, slide0)?.get('selectionGroups')?.toJSON()).toEqual({
        'group-0': ['element-0', 'element-1'],
      });
    });

    it('should not load too small selection groups', () => {
      const exportDocument: WhiteboardDocumentExport = {
        version: 'net.nordeck.whiteboard@v2',
        whiteboard: {
          slides: [
            {
              elements: [{ id: 'element-0', ...mockLineElement() }],
              selectionGroups: [
                { id: 'group-0', members: ['element-0'] },
                { id: 'group-1', members: [] },
              ],
            },
          ],
        },
      };

      const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

      const importWhiteboard = generateLoadWhiteboardFromExport(
        exportDocument,
        '@user-id:example.com',
      );
      document.performChange(importWhiteboard);

      const doc = document.getData();
      const [slide0] = getNormalizedSlideIds(doc);

      expect(getSlide(doc, slide0)?.get('selectionGroups')?.toJSON()).toEqual(
        {},
      );
    });
  });
});
