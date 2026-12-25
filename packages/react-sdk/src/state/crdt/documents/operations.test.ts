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

import { beforeEach, describe, expect, it } from 'vitest';
import {
  mockEllipseElement,
  mockFrameElement,
  mockLineElement,
} from '../../../lib/testUtils/documentTestUtils';
import { Document } from '../types';
import { YArray } from '../y';
import {
  buildSelectionGroupTreeFromDoc,
  generate,
  generateAddElement,
  generateAddElements,
  generateAddSelectionGroup,
  generateAddSelectionGroups,
  generateAddSlide,
  generateCleanupSelectionGroups,
  generateDuplicateSlide,
  generateInitializeSelectionGroup,
  generateLockSlide,
  generateMoveDown,
  generateMoveElement,
  generateMoveElements,
  generateMoveSlide,
  generateMoveSlideFrame,
  generateMoveUp,
  generateRemoveElement,
  generateRemoveElements,
  generateRemoveSelectionGroup,
  generateRemoveSlide,
  generateSetSlideFrameElementIds,
  generateUnlockSlide,
  generateUpdateElement,
  getElement,
  getFrameElementIds,
  getNormalizedElementIds,
  getNormalizedFrameElementIds,
  getNormalizedSlideIds,
  getPurgeableSelectionGroupIdsOfSlide,
  getSlide,
  getSlideLock,
  keepFramesBelowOtherElements,
} from './operations';
import { createEmptySelectionGroupTree } from './selectionGroupTree';
import {
  createWhiteboardDocument,
  WhiteboardDocument,
  WhiteboardDocumentVersion,
} from './whiteboardDocument';

// createWhiteboardDocument() always contains a slide with this id
const slide0 = 'IN4h74suMiIAK4AVMAdl_';

describe('getSlide', () => {
  it('should return the slide', () => {
    const document = createWhiteboardDocument();

    expect(getSlide(document.getData(), slide0)?.toJSON()).toEqual({
      elementIds: [],
      elements: {},
    });
  });

  it('should return undefined if slide does not exist', () => {
    const document = createWhiteboardDocument();

    expect(getSlide(document.getData(), 'not-exists')).toBeUndefined();
  });
});

describe('getNormalizedSlideIds', () => {
  it('should skip duplicate slide ids', () => {
    const document = createWhiteboardDocument();

    document.performChange((doc) => {
      doc.get('slideIds').push([slide0]);
    });

    expect(getNormalizedSlideIds(document.getData())).toEqual([slide0]);
  });

  it('should skip deleted slides', () => {
    const document = createWhiteboardDocument();

    document.performChange((doc) => {
      doc.get('slides').delete(slide0);
    });

    expect(getNormalizedSlideIds(document.getData())).toEqual([]);
  });
});

describe('getSlideLock', () => {
  it('should return the lock state', () => {
    const document = createWhiteboardDocument();

    const lockSlide = generateLockSlide(slide0, '@user-id:example.com');
    document.performChange(lockSlide);

    expect(getSlideLock(document.getData(), slide0)).toEqual({
      userId: '@user-id:example.com',
    });
  });

  it('should return undefined if slide does not exist', () => {
    const document = createWhiteboardDocument();

    expect(getSlideLock(document.getData(), slide0)).toBeUndefined();
  });
});

describe('generateAddSlide', () => {
  it('should add slide', () => {
    const doc = createWhiteboardDocument();
    const [changeFn, slideId] = generateAddSlide();

    doc.performChange(changeFn);

    expect(slideId).toEqual(expect.any(String));
    expect(getSlide(doc.getData(), slideId)?.toJSON()).toEqual({
      elements: {},
      elementIds: [],
      selectionGroups: {},
    });
    expect(getNormalizedSlideIds(doc.getData())).toEqual([slide0, slideId]);
  });
});

describe('generateDuplicateSlide', () => {
  it('should duplicate the slide', () => {
    const doc = createWhiteboardDocument();

    const [changeFn1, slide1] = generateAddSlide();
    doc.performChange(changeFn1);

    const lineElement = mockLineElement();
    const ellipseElement = mockEllipseElement();
    const [addElement0, element0] = generateAddElement(slide0, lineElement);
    doc.performChange(addElement0);
    const [addElement1, element1] = generateAddElement(slide0, ellipseElement);
    doc.performChange(addElement1);
    const moveElement = generateMoveElement(slide0, element1, 0);
    doc.performChange(moveElement);

    const [changeFn2, slide2] = generateDuplicateSlide(slide0);
    doc.performChange(changeFn2);

    const [newElement1, newElement0] = getNormalizedElementIds(
      doc.getData(),
      slide2,
    );

    expect(slide2).toEqual(expect.any(String));
    expect(slide2).not.toEqual(slide0);

    expect(newElement0).toEqual(expect.any(String));
    expect(newElement0).not.toEqual(element0);
    expect(newElement1).toEqual(expect.any(String));
    expect(newElement1).not.toEqual(element1);

    expect(getSlide(doc.getData(), slide2)?.toJSON()).toEqual({
      elements: {
        [newElement0]: lineElement,
        [newElement1]: ellipseElement,
      },
      elementIds: [newElement1, newElement0],
      selectionGroups: {},
    });
    expect(getNormalizedSlideIds(doc.getData())).toEqual([
      slide0,
      slide2,
      slide1,
    ]);
  });

  it('should throw if the slide does not exist', () => {
    const doc = createWhiteboardDocument();

    const [changeFn] = generateDuplicateSlide('not-exists');

    expect(() => doc.performChange(changeFn)).toThrow(
      'Slide not found: not-exists',
    );
  });
});

describe('generateMoveSlide', () => {
  it('should reorder slides', () => {
    const doc = createWhiteboardDocument();

    const [changeFn1, slide1] = generateAddSlide();
    doc.performChange(changeFn1);
    const [changeFn2, slide2] = generateAddSlide();
    doc.performChange(changeFn2);
    const [changeFn3, slide3] = generateAddSlide();
    doc.performChange(changeFn3);

    doc.performChange(generateMoveSlide(slide1, 0));

    expect(getNormalizedSlideIds(doc.getData())).toEqual([
      slide1,
      slide0,
      slide2,
      slide3,
    ]);
  });

  it('should ignore missing element', () => {
    const doc = createWhiteboardDocument();

    const [changeFn1, slide1] = generateAddSlide();
    doc.performChange(changeFn1);
    const [changeFn2, slide2] = generateAddSlide();
    doc.performChange(changeFn2);
    const [changeFn3, slide3] = generateAddSlide();
    doc.performChange(changeFn3);

    doc.performChange(generateMoveSlide('not-exists', 0));

    expect(getNormalizedSlideIds(doc.getData())).toEqual([
      slide0,
      slide1,
      slide2,
      slide3,
    ]);
  });

  describe('should handle conflicts while reordering slides', () => {
    let aliceDoc: Document<WhiteboardDocument>;
    let bobDoc: Document<WhiteboardDocument>;
    let slide1: string;
    let slide2: string;
    let slide3: string;

    beforeEach(() => {
      aliceDoc = createWhiteboardDocument();

      const change1 = generateAddSlide();
      slide1 = change1[1];
      aliceDoc.performChange(change1[0]);
      const change2 = generateAddSlide();
      slide2 = change2[1];
      aliceDoc.performChange(change2[0]);
      const change3 = generateAddSlide();
      slide3 = change3[1];
      aliceDoc.performChange(change3[0]);

      bobDoc = createWhiteboardDocument();
      bobDoc.mergeFrom(aliceDoc.store());
    });

    it('should handle two users moving the same slide', () => {
      aliceDoc.performChange(generateMoveSlide(slide1, 0));

      expect(getNormalizedSlideIds(aliceDoc.getData())).toEqual([
        slide1,
        slide0,
        slide2,
        slide3,
      ]);

      bobDoc.performChange(generateMoveSlide(slide1, 0));
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide1,
        slide0,
        slide2,
        slide3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide1,
        slide0,
        slide2,
        slide3,
      ]);
    });

    it('should handle two users moving different slides', () => {
      aliceDoc.performChange(generateMoveSlide(slide1, 0));
      expect(getNormalizedSlideIds(aliceDoc.getData())).toEqual([
        slide1,
        slide0,
        slide2,
        slide3,
      ]);

      bobDoc.performChange(generateMoveSlide(slide3, 0));
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide3,
        slide0,
        slide1,
        slide2,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      const bobSlideIds = getNormalizedSlideIds(bobDoc.getData());
      expect(bobSlideIds.slice(0, 2)).toEqual(
        // There is no guarantee for the order of the two operations, as the
        // conflict resolution depends on the random actor ids.
        expect.arrayContaining([slide1, slide3]),
      );
      expect(bobSlideIds.slice(2)).toEqual([slide0, slide2]);
    });

    it('should handle user adding new slide while another user is moving', () => {
      aliceDoc.performChange(generateMoveSlide(slide0, 3));
      expect(getNormalizedSlideIds(aliceDoc.getData())).toEqual([
        slide1,
        slide2,
        slide3,
        slide0,
      ]);

      const [changeFn4, slide4] = generateAddSlide();
      bobDoc.performChange(changeFn4);
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide0,
        slide1,
        slide2,
        slide3,
        slide4,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());

      const bobSlideIds = getNormalizedSlideIds(bobDoc.getData());
      expect(bobSlideIds.slice(0, 3)).toEqual([slide1, slide2, slide3]);
      expect(bobSlideIds.slice(3)).toEqual(
        // There is no guarantee for the order of the two operations, as the
        // conflict resolution depends on the random actor ids.
        expect.arrayContaining([slide0, slide4]),
      );
    });

    it('should handle user removing slide while another user is moving it', () => {
      aliceDoc.performChange(generateMoveSlide(slide0, 3));
      expect(getNormalizedSlideIds(aliceDoc.getData())).toEqual([
        slide1,
        slide2,
        slide3,
        slide0,
      ]);

      bobDoc.performChange(generateRemoveSlide(slide0));
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide1,
        slide2,
        slide3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide1,
        slide2,
        slide3,
      ]);
    });

    it('should handle both users moving the same slide and then one user removing it', () => {
      aliceDoc.performChange(generateMoveSlide(slide1, 3));
      expect(getNormalizedSlideIds(aliceDoc.getData())).toEqual([
        slide0,
        slide2,
        slide3,
        slide1,
      ]);

      aliceDoc.performChange(generateMoveSlide(slide1, 0));
      bobDoc.performChange(generateRemoveSlide(slide1));
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide0,
        slide2,
        slide3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide0,
        slide2,
        slide3,
      ]);
    });

    it('should cleanup conflicts on next move', () => {
      aliceDoc.performChange(generateMoveSlide(slide1, 3));
      expect(getNormalizedSlideIds(aliceDoc.getData())).toEqual([
        slide0,
        slide2,
        slide3,
        slide1,
      ]);

      bobDoc.performChange(generateMoveSlide(slide1, 3));
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide0,
        slide2,
        slide3,
        slide1,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide0,
        slide2,
        slide3,
        slide1,
      ]);

      bobDoc.performChange(generateMoveSlide(slide1, 0));
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide1,
        slide0,
        slide2,
        slide3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide1,
        slide0,
        slide2,
        slide3,
      ]);
    });
  });
});

describe('generateRemoveSlide', () => {
  it('should remove slide', () => {
    const doc = createWhiteboardDocument();
    const [changeFn1, slide1] = generateAddSlide();
    doc.performChange(changeFn1);

    doc.performChange(generateRemoveSlide(slide0));

    expect(getNormalizedSlideIds(doc.getData())).toEqual([slide1]);
    expect(getSlide(doc.getData(), slide0)).toEqual(undefined);
  });

  describe('should handle conflicts while removing slides', () => {
    let aliceDoc: Document<WhiteboardDocument>;
    let bobDoc: Document<WhiteboardDocument>;
    let slide1: string;
    let slide2: string;
    let slide3: string;

    beforeEach(() => {
      aliceDoc = createWhiteboardDocument();

      const change1 = generateAddSlide();
      slide1 = change1[1];
      aliceDoc.performChange(change1[0]);
      const change2 = generateAddSlide();
      slide2 = change2[1];
      aliceDoc.performChange(change2[0]);
      const change3 = generateAddSlide();
      slide3 = change3[1];
      aliceDoc.performChange(change3[0]);

      bobDoc = createWhiteboardDocument();
      bobDoc.mergeFrom(aliceDoc.store());
    });

    it('should remove slide if two users remove the same slide', () => {
      aliceDoc.performChange(generateRemoveSlide(slide2));
      expect(getNormalizedSlideIds(aliceDoc.getData())).toEqual([
        slide0,
        slide1,
        slide3,
      ]);

      bobDoc.performChange(generateRemoveSlide(slide2));
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide0,
        slide1,
        slide3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide0,
        slide1,
        slide3,
      ]);
    });

    it('should remove slides if two users remove different slides', () => {
      aliceDoc.performChange(generateRemoveSlide(slide2));
      expect(getNormalizedSlideIds(aliceDoc.getData())).toEqual([
        slide0,
        slide1,
        slide3,
      ]);

      bobDoc.performChange(generateRemoveSlide(slide1));
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([
        slide0,
        slide2,
        slide3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedSlideIds(bobDoc.getData())).toEqual([slide0, slide3]);
    });
  });
});

describe('generateLockSlide', () => {
  it('should lock the slide', () => {
    const document = createWhiteboardDocument();

    const lockSlide = generateLockSlide(slide0, '@user-id:example.com');
    document.performChange(lockSlide);

    expect(getSlide(document.getData(), slide0)?.toJSON()).toEqual({
      elements: {},
      elementIds: [],
      lock: { userId: '@user-id:example.com' },
    });
  });

  it('should ignore missing slide', () => {
    const document = createWhiteboardDocument();

    const lockSlide = generateLockSlide('not-exists', '@user-id:example.com');
    document.performChange(lockSlide);

    expect(document.getData().toJSON()).toEqual({
      slideIds: [slide0],
      slides: { [slide0]: { elements: {}, elementIds: [] } },
    });
  });

  it('should handle conflicting lock states', () => {
    const aliceDoc = createWhiteboardDocument();
    const bobDoc = createWhiteboardDocument();

    const aliceLockSlide = generateLockSlide(slide0, '@user-alice:example.com');
    aliceDoc.performChange(aliceLockSlide);

    const bobLockSlide = generateLockSlide(slide0, '@user-bob:example.com');
    bobDoc.performChange(bobLockSlide);

    bobDoc.mergeFrom(aliceDoc.store());
    aliceDoc.mergeFrom(bobDoc.store());

    // both will have the same result
    expect(getSlide(aliceDoc.getData(), slide0)?.toJSON().lock).toEqual(
      getSlide(bobDoc.getData(), slide0)?.toJSON().lock,
    );

    expect(getSlide(bobDoc.getData(), slide0)?.toJSON().lock).toEqual({
      // There is no guarantee for the order of the two operations, as the
      // conflict resolution depends on the random actor ids.
      userId: expect.stringMatching(/@user-(alice|bob):example.com/),
    });
  });
});

describe('generateUnlockSlide', () => {
  it('should unlock the slide', () => {
    const document = createWhiteboardDocument();

    const lockSlide = generateLockSlide(slide0, '@user-id:example.com');
    document.performChange(lockSlide);
    expect(getSlide(document.getData(), slide0)?.toJSON().lock).toBeDefined();

    const unlockSlide = generateUnlockSlide(slide0);
    document.performChange(unlockSlide);

    expect(getSlide(document.getData(), slide0)?.toJSON()).toEqual({
      elements: {},
      elementIds: [],
    });
  });

  it('should ignore missing slide', () => {
    const document = createWhiteboardDocument();

    const unlockSlide = generateUnlockSlide('not-exists');
    document.performChange(unlockSlide);

    expect(document.getData().toJSON()).toEqual({
      slideIds: [slide0],
      slides: { [slide0]: { elements: {}, elementIds: [] } },
    });
  });
});

describe('getElement', () => {
  it('should return the element', () => {
    const document = createWhiteboardDocument();

    const element = mockLineElement();
    const [addElement, elementId] = generateAddElement(slide0, element);

    document.performChange(addElement);

    expect(getElement(document.getData(), slide0, elementId)?.toJSON()).toEqual(
      element,
    );
  });

  it('should return undefined if slide does not exist', () => {
    const document = createWhiteboardDocument();

    expect(
      getElement(document.getData(), 'not-exists', 'not-relevant'),
    ).toBeUndefined();
  });

  it('should return undefined if element does not exist', () => {
    const document = createWhiteboardDocument();

    expect(
      getElement(document.getData(), slide0, 'not-exists'),
    ).toBeUndefined();
  });
});

describe('getNormalizedElementIds', () => {
  it('should skip duplicate element ids', () => {
    const document = createWhiteboardDocument();

    const element = mockLineElement();
    const [addElement, elementId] = generateAddElement(slide0, element);

    document.performChange((doc) => {
      addElement(doc);
      getSlide(doc, slide0)?.get('elementIds').push([elementId]);
    });

    expect(getNormalizedElementIds(document.getData(), slide0)).toEqual([
      elementId,
    ]);
  });

  it('should skip deleted elements', () => {
    const document = createWhiteboardDocument();

    const element = mockLineElement();
    const [addElement, elementId] = generateAddElement(slide0, element);

    document.performChange((doc) => {
      addElement(doc);
      getSlide(doc, slide0)?.get('elements').delete(elementId);
    });

    expect(getNormalizedElementIds(document.getData(), slide0)).toEqual([]);
  });

  it('should handle a missing slide', () => {
    const document = createWhiteboardDocument();

    expect(getNormalizedElementIds(document.getData(), 'not-exists')).toEqual(
      [],
    );
  });
});

describe('generateAddElement', () => {
  it('should add element', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn, elementId] = generateAddElement(slide0, element);

    doc.performChange(changeFn);

    expect(elementId).toEqual(expect.any(String));
    expect(getElement(doc.getData(), slide0, elementId)?.toJSON()).toEqual(
      element,
    );
    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([elementId]);

    expect(getFrameElementIds(doc.getData(), slide0)).toBeUndefined();
    expect(getNormalizedFrameElementIds(doc.getData(), slide0)).toEqual([]);
  });

  it('should add frame element to the v0 whiteboard document', () => {
    const doc = createWhiteboardDocument();

    const element = mockFrameElement();
    const [changeFn, elementId] = generateAddElement(slide0, element);

    doc.performChange(changeFn);

    expect(elementId).toEqual(expect.any(String));
    expect(getElement(doc.getData(), slide0, elementId)?.toJSON()).toEqual(
      element,
    );
    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([elementId]);

    expect(getFrameElementIds(doc.getData(), slide0)).toBeUndefined();
    expect(getNormalizedFrameElementIds(doc.getData(), slide0)).toEqual([]);
  });

  it('should add frame element to the v1 whiteboard document', () => {
    const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    const element = mockFrameElement();
    const [changeFn, elementId] = generateAddElement(slide0, element);

    doc.performChange(changeFn);

    expect(elementId).toEqual(expect.any(String));
    expect(getElement(doc.getData(), slide0, elementId)?.toJSON()).toEqual(
      element,
    );
    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([elementId]);

    expect(getFrameElementIds(doc.getData(), slide0)).toEqual([elementId]);
    expect(getNormalizedFrameElementIds(doc.getData(), slide0)).toEqual([
      elementId,
    ]);
  });

  it('should add element with id', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn, elementId] = generateAddElement(
      slide0,
      element,
      'element-id-0',
    );

    doc.performChange(changeFn);

    expect(elementId).toEqual('element-id-0');
    expect(getElement(doc.getData(), slide0, elementId)?.toJSON()).toEqual(
      element,
    );
    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([elementId]);
    expect(getNormalizedFrameElementIds(doc.getData(), slide0)).toEqual([]);
  });

  it('should throw if the slide does not exist', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn] = generateAddElement('not-exists', element);

    expect(() => doc.performChange(changeFn)).toThrow(
      'Slide not found: not-exists',
    );
  });
});

describe('generateAddElements', () => {
  it('should add elements', () => {
    const doc = createWhiteboardDocument();

    const element0 = mockEllipseElement();
    const element1 = mockLineElement();
    const [changeFn, elementIds] = generateAddElements(slide0, [
      element0,
      element1,
    ]);

    doc.performChange(changeFn);

    expect(elementIds).toEqual([expect.any(String), expect.any(String)]);
    expect(getElement(doc.getData(), slide0, elementIds[0])?.toJSON()).toEqual(
      element0,
    );
    expect(getElement(doc.getData(), slide0, elementIds[1])?.toJSON()).toEqual(
      element1,
    );
    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual(elementIds);
  });

  it('should throw if the slide does not exist', () => {
    const doc = createWhiteboardDocument();
    const [changeFn] = generateAddElements('not-exists', []);

    expect(() => doc.performChange(changeFn)).toThrow(
      'Slide not found: not-exists',
    );
  });
});

describe('generateMoveElement', () => {
  it('should reorder elements', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);
    const [changeFn3, element3] = generateAddElement(slide0, element);
    doc.performChange(changeFn3);

    doc.performChange(generateMoveElement(slide0, element1, 0));

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      element1,
      element0,
      element2,
      element3,
    ]);
  });

  it('should with a generated index', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);
    const [changeFn3, element3] = generateAddElement(slide0, element);
    doc.performChange(changeFn3);

    doc.performChange(
      generateMoveElement(
        slide0,
        element3,
        (elementIds, currentIndex) => elementIds.length % currentIndex, // 4 % 3 = 1
      ),
    );

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      element0,
      element3,
      element1,
      element2,
    ]);
  });

  it('should ignore missing element', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);

    doc.performChange(generateMoveElement(slide0, 'not-exists', 0));

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      element0,
      element1,
    ]);
  });

  it.each([-1, () => -1])('should ignore a negative index (%p)', (index) => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);
    const [changeFn3, element3] = generateAddElement(slide0, element);
    doc.performChange(changeFn3);

    doc.performChange(generateMoveElement(slide0, element2, index));

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      element0,
      element1,
      element2,
      element3,
    ]);
  });

  describe('should handle conflicts while reordering elements', () => {
    let aliceDoc: Document<WhiteboardDocument>;
    let bobDoc: Document<WhiteboardDocument>;
    let element0: string;
    let element1: string;
    let element2: string;
    let element3: string;

    beforeEach(() => {
      aliceDoc = createWhiteboardDocument();

      const element = mockLineElement();
      const change0 = generateAddElement(slide0, element);
      element0 = change0[1];
      aliceDoc.performChange(change0[0]);
      const change1 = generateAddElement(slide0, element);
      element1 = change1[1];
      aliceDoc.performChange(change1[0]);
      const change2 = generateAddElement(slide0, element);
      element2 = change2[1];
      aliceDoc.performChange(change2[0]);
      const change3 = generateAddElement(slide0, element);
      element3 = change3[1];
      aliceDoc.performChange(change3[0]);

      bobDoc = createWhiteboardDocument();
      bobDoc.mergeFrom(aliceDoc.store());
    });

    it('should handle two users moving the same element', () => {
      aliceDoc.performChange(generateMoveElement(slide0, element1, 0));

      expect(getNormalizedElementIds(aliceDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);

      bobDoc.performChange(generateMoveElement(slide0, element1, 0));
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);
    });

    it('should handle two users moving different elements', () => {
      aliceDoc.performChange(generateMoveElement(slide0, element1, 0));
      expect(getNormalizedElementIds(aliceDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);

      bobDoc.performChange(generateMoveElement(slide0, element3, 0));
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element3,
        element0,
        element1,
        element2,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      const bobElementIds = getNormalizedElementIds(bobDoc.getData(), slide0);
      expect(bobElementIds.slice(0, 2)).toEqual(
        // There is no guarantee for the order of the two operations, as the
        // conflict resolution depends on the random actor ids.
        expect.arrayContaining([element1, element3]),
      );
      expect(bobElementIds.slice(2)).toEqual([element0, element2]);
    });

    it('should handle user adding new element while another user is moving', () => {
      aliceDoc.performChange(generateMoveElement(slide0, element0, 3));
      expect(getNormalizedElementIds(aliceDoc.getData(), slide0)).toEqual([
        element1,
        element2,
        element3,
        element0,
      ]);

      const element = mockLineElement();
      const [changeFn4, element4] = generateAddElement(slide0, element);
      bobDoc.performChange(changeFn4);
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element1,
        element2,
        element3,
        element4,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());

      const bobElementIds = getNormalizedElementIds(bobDoc.getData(), slide0);
      expect(bobElementIds.slice(0, 3)).toEqual([element1, element2, element3]);
      expect(bobElementIds.slice(3)).toEqual(
        // There is no guarantee for the order of the two operations, as the
        // conflict resolution depends on the random actor ids.
        expect.arrayContaining([element0, element4]),
      );
    });

    it('should handle user removing element while another user is moving it', () => {
      aliceDoc.performChange(generateMoveElement(slide0, element0, 3));
      expect(getNormalizedElementIds(aliceDoc.getData(), slide0)).toEqual([
        element1,
        element2,
        element3,
        element0,
      ]);

      bobDoc.performChange(generateRemoveElement(slide0, element0));
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element2,
        element3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element2,
        element3,
      ]);
    });

    it('should handle both users moving the same element and then one user removing it', () => {
      aliceDoc.performChange(generateMoveElement(slide0, element1, 3));
      expect(getNormalizedElementIds(aliceDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
        element1,
      ]);

      aliceDoc.performChange(generateMoveElement(slide0, element1, 0));
      bobDoc.performChange(generateRemoveElement(slide0, element1));
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
      ]);
    });

    it('should cleanup conflicts on next move', () => {
      aliceDoc.performChange(generateMoveElement(slide0, element1, 3));
      expect(getNormalizedElementIds(aliceDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
        element1,
      ]);

      bobDoc.performChange(generateMoveElement(slide0, element1, 3));
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
        element1,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
        element1,
      ]);

      bobDoc.performChange(generateMoveElement(slide0, element1, 0));
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);
    });
  });
});

describe('generateMoveElements', () => {
  it('should move element to the beginning of the list', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);
    const [changeFn3, element3] = generateAddElement(slide0, element);
    doc.performChange(changeFn3);

    doc.performChange(generateMoveElements(slide0, [element1], 'bottom'));

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      element1,
      element0,
      element2,
      element3,
    ]);
  });

  it('should move elements to the beginning of the list', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);
    const [changeFn3, element3] = generateAddElement(slide0, element);
    doc.performChange(changeFn3);

    doc.performChange(
      generateMoveElements(slide0, [element1, element2], 'bottom'),
    );

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      element2,
      element1,
      element0,
      element3,
    ]);
  });

  it('should move element to the end of the list', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);
    const [changeFn3, element3] = generateAddElement(slide0, element);
    doc.performChange(changeFn3);

    doc.performChange(generateMoveElements(slide0, [element1], 'top'));

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      element0,
      element2,
      element3,
      element1,
    ]);
  });

  it('should move elements to the end of the list', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);
    const [changeFn3, element3] = generateAddElement(slide0, element);
    doc.performChange(changeFn3);

    doc.performChange(
      generateMoveElements(slide0, [element1, element2], 'top'),
    );

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      element0,
      element3,
      element1,
      element2,
    ]);
  });
});

describe('generateMoveUp', () => {
  it('should move element one to the end of the list', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);
    const [changeFn3, element3] = generateAddElement(slide0, element);
    doc.performChange(changeFn3);

    doc.performChange(generateMoveUp(slide0, element1));

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      element0,
      element2,
      element1,
      element3,
    ]);
  });
});

describe('generateMoveDown', () => {
  it('should move element one to the beginning of the list', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);
    const [changeFn3, element3] = generateAddElement(slide0, element);
    doc.performChange(changeFn3);

    doc.performChange(generateMoveDown(slide0, element2));

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      element0,
      element2,
      element1,
      element3,
    ]);
  });
});

describe('generateUpdateElement', () => {
  it('should update an element', () => {
    const doc = createWhiteboardDocument();

    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);

    doc.performChange(
      generateUpdateElement(slide0, element1, {
        strokeColor: '#000000',
      }),
    );

    expect(getSlide(doc.getData(), slide0)?.toJSON()).toEqual({
      elementIds: [element0, element1],
      elements: {
        [element0]: element,
        [element1]: {
          ...element,
          strokeColor: '#000000',
        },
      },
    });
  });

  describe('should handle conflicts while updating element', () => {
    let aliceDoc: Document<WhiteboardDocument>;
    let bobDoc: Document<WhiteboardDocument>;
    let element1: string;

    beforeEach(() => {
      aliceDoc = createWhiteboardDocument();

      const element = mockLineElement();
      const change0 = generateAddElement(slide0, element);
      aliceDoc.performChange(change0[0]);
      const change1 = generateAddElement(slide0, element);
      element1 = change1[1];
      aliceDoc.performChange(change1[0]);

      bobDoc = createWhiteboardDocument();
      bobDoc.mergeFrom(aliceDoc.store());
    });

    it('should handle two users updating the same element property', () => {
      const element = mockLineElement();

      aliceDoc.performChange(
        generateUpdateElement(slide0, element1, { strokeColor: 'red' }),
      );
      expect(
        getElement(aliceDoc.getData(), slide0, element1)?.toJSON(),
      ).toEqual({
        ...element,
        strokeColor: 'red',
      });

      bobDoc.performChange(
        generateUpdateElement(slide0, element1, { strokeColor: 'red' }),
      );
      expect(getElement(bobDoc.getData(), slide0, element1)?.toJSON()).toEqual({
        ...element,
        strokeColor: 'red',
      });

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getElement(bobDoc.getData(), slide0, element1)?.toJSON()).toEqual({
        ...element,
        strokeColor: 'red',
      });
    });

    it('should handle two users updating different element properties', () => {
      const element = mockLineElement();

      aliceDoc.performChange(
        generateUpdateElement(slide0, element1, { strokeColor: 'red' }),
      );
      expect(
        getElement(aliceDoc.getData(), slide0, element1)?.toJSON(),
      ).toEqual({
        ...element,
        strokeColor: 'red',
      });

      bobDoc.performChange(
        generateUpdateElement(slide0, element1, { position: { x: 4, y: 3 } }),
      );
      expect(getElement(bobDoc.getData(), slide0, element1)?.toJSON()).toEqual({
        ...element,
        position: { x: 4, y: 3 },
      });

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getElement(bobDoc.getData(), slide0, element1)?.toJSON()).toEqual({
        ...element,
        strokeColor: 'red',
        position: { x: 4, y: 3 },
      });
    });

    it('should handle user removing element while another user is editing it', () => {
      const element = mockLineElement();

      aliceDoc.performChange(
        generateUpdateElement(slide0, element1, { strokeColor: 'red' }),
      );
      expect(
        getElement(aliceDoc.getData(), slide0, element1)?.toJSON(),
      ).toEqual({
        ...element,
        strokeColor: 'red',
      });

      bobDoc.performChange(generateRemoveElement(slide0, element1));
      expect(
        getElement(bobDoc.getData(), slide0, element1)?.toJSON(),
      ).toBeUndefined();

      bobDoc.mergeFrom(aliceDoc.store());
      expect(
        getElement(bobDoc.getData(), slide0, element1)?.toJSON(),
      ).toBeUndefined();
    });
  });
});

describe('generateRemoveElement', () => {
  it('should remove element', () => {
    const doc = createWhiteboardDocument();
    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);

    doc.performChange(generateRemoveElement(slide0, element0));

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([element1]);
    expect(getElement(doc.getData(), slide0, element0)).toBeUndefined();
  });

  describe('should handle conflicts while removing elements', () => {
    let aliceDoc: Document<WhiteboardDocument>;
    let bobDoc: Document<WhiteboardDocument>;
    let element0: string;
    let element1: string;
    let element2: string;
    let element3: string;

    beforeEach(() => {
      aliceDoc = createWhiteboardDocument();

      const element = mockLineElement();
      const change0 = generateAddElement(slide0, element);
      element0 = change0[1];
      aliceDoc.performChange(change0[0]);
      const change1 = generateAddElement(slide0, element);
      element1 = change1[1];
      aliceDoc.performChange(change1[0]);
      const change2 = generateAddElement(slide0, element);
      element2 = change2[1];
      aliceDoc.performChange(change2[0]);
      const change3 = generateAddElement(slide0, element);
      element3 = change3[1];
      aliceDoc.performChange(change3[0]);

      bobDoc = createWhiteboardDocument();
      bobDoc.mergeFrom(aliceDoc.store());
    });

    it('should remove element if two users remove the same element', () => {
      aliceDoc.performChange(generateRemoveElement(slide0, element2));
      expect(getNormalizedElementIds(aliceDoc.getData(), slide0)).toEqual([
        element0,
        element1,
        element3,
      ]);

      bobDoc.performChange(generateRemoveElement(slide0, element2));
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element1,
        element3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element1,
        element3,
      ]);
    });

    it('should remove element if two users remove different elements', () => {
      aliceDoc.performChange(generateRemoveElement(slide0, element2));
      expect(getNormalizedElementIds(aliceDoc.getData(), slide0)).toEqual([
        element0,
        element1,
        element3,
      ]);

      bobDoc.performChange(generateRemoveElement(slide0, element1));
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element3,
      ]);
    });
  });
});

describe('generateRemoveElements', () => {
  it('should remove the elements', () => {
    const doc = createWhiteboardDocument();
    const element = mockLineElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);

    doc.performChange(generateRemoveElements(slide0, [element0, element1]));

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([element2]);
    expect(getElement(doc.getData(), slide0, element0)).toBeUndefined();
    expect(getElement(doc.getData(), slide0, element1)).toBeUndefined();
  });
});

describe('generateSetSlideFrameElementIds', () => {
  it('should set slide frame element ids', () => {
    const doc = createWhiteboardDocument();

    const lineElement = mockLineElement();
    const frameElement1 = mockFrameElement();
    const frameElement2 = mockFrameElement();
    const [addElement0, element0] = generateAddElement(slide0, lineElement);
    doc.performChange(addElement0);
    const [addElement1, element1] = generateAddElement(slide0, frameElement1);
    doc.performChange(addElement1);
    const [addElement2, element2] = generateAddElement(slide0, frameElement2);
    doc.performChange(addElement2);

    doc.performChange(generateSetSlideFrameElementIds(slide0));

    expect(getSlide(doc.getData(), slide0)?.toJSON()).toEqual({
      elements: {
        [element0]: lineElement,
        [element1]: frameElement1,
        [element2]: frameElement2,
      },
      elementIds: [element0, element1, element2],
      frameElementIds: [element1, element2],
    });
  });

  it('should set slide frame ids to empty array if no frames', () => {
    const doc = createWhiteboardDocument();

    const lineElement = mockLineElement();
    const [addElement0, element0] = generateAddElement(slide0, lineElement);
    doc.performChange(addElement0);

    doc.performChange(generateSetSlideFrameElementIds(slide0));

    expect(getSlide(doc.getData(), slide0)?.toJSON()).toEqual({
      elements: {
        [element0]: lineElement,
      },
      elementIds: [element0],
      frameElementIds: [],
    });
  });
});

describe('getFrameElementIds', () => {
  it('should return frame element ids', () => {
    const document = createWhiteboardDocument();

    document.performChange((doc) => {
      getSlide(doc, slide0)?.set('frameElementIds', YArray.from(['element-0']));
    });

    expect(getFrameElementIds(document.getData(), slide0)).toEqual([
      'element-0',
    ]);
  });

  it('should return empty array', () => {
    const document = createWhiteboardDocument();

    document.performChange((doc) => {
      getSlide(doc, slide0)?.set('frameElementIds', new YArray());
    });

    expect(getFrameElementIds(document.getData(), slide0)).toEqual([]);
  });

  it('should return undefined for empty document', () => {
    const document = createWhiteboardDocument();

    expect(getFrameElementIds(document.getData(), slide0)).toBeUndefined();
  });

  it('should return undefined if slide does not exist', () => {
    const document = createWhiteboardDocument();

    expect(getFrameElementIds(document.getData(), 'unknown')).toBeUndefined();
  });
});

describe('getNormalizedFrameElementIds', () => {
  it('should skip duplicate frame element ids', () => {
    const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    const element = mockFrameElement();
    const [addElement, elementId] = generateAddElement(slide0, element);

    document.performChange((doc) => {
      addElement(doc);
      getSlide(doc, slide0)?.get('frameElementIds')?.push([elementId]);
    });

    expect(getNormalizedFrameElementIds(document.getData(), slide0)).toEqual([
      elementId,
    ]);
  });

  it('should skip deleted elements', () => {
    const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    const element = mockFrameElement();
    const [addElement, elementId] = generateAddElement(slide0, element);

    document.performChange((doc) => {
      addElement(doc);
      getSlide(doc, slide0)?.get('elements').delete(elementId);
    });

    expect(getNormalizedFrameElementIds(document.getData(), slide0)).toEqual(
      [],
    );
  });

  it('should handle a missing frame', () => {
    const document = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    expect(
      getNormalizedFrameElementIds(document.getData(), 'not-exists'),
    ).toEqual([]);
  });
});

describe('generateMoveSlideFrame', () => {
  it('should reorder frames', () => {
    const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    const element = mockFrameElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);
    const [changeFn3, element3] = generateAddElement(slide0, element);
    doc.performChange(changeFn3);

    doc.performChange(generateMoveSlideFrame(slide0, element1, 0));

    expect(getNormalizedFrameElementIds(doc.getData(), slide0)).toEqual([
      element1,
      element0,
      element2,
      element3,
    ]);
  });

  it('should ignore missing frame', () => {
    const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    const element = mockFrameElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);

    doc.performChange(generateMoveElement(slide0, 'not-exists', 0));

    expect(getNormalizedFrameElementIds(doc.getData(), slide0)).toEqual([
      element0,
      element1,
    ]);
  });

  it('should ignore a negative index', () => {
    const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

    const element = mockFrameElement();
    const [changeFn0, element0] = generateAddElement(slide0, element);
    doc.performChange(changeFn0);
    const [changeFn1, element1] = generateAddElement(slide0, element);
    doc.performChange(changeFn1);
    const [changeFn2, element2] = generateAddElement(slide0, element);
    doc.performChange(changeFn2);
    const [changeFn3, element3] = generateAddElement(slide0, element);
    doc.performChange(changeFn3);

    doc.performChange(generateMoveElement(slide0, element2, -1));

    expect(getNormalizedFrameElementIds(doc.getData(), slide0)).toEqual([
      element0,
      element1,
      element2,
      element3,
    ]);
  });

  describe('should handle conflicts while reordering frames', () => {
    let aliceDoc: Document<WhiteboardDocument>;
    let bobDoc: Document<WhiteboardDocument>;
    let element0: string;
    let element1: string;
    let element2: string;
    let element3: string;

    beforeEach(() => {
      aliceDoc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

      const element = mockFrameElement();
      const change0 = generateAddElement(slide0, element);
      element0 = change0[1];
      aliceDoc.performChange(change0[0]);
      const change1 = generateAddElement(slide0, element);
      element1 = change1[1];
      aliceDoc.performChange(change1[0]);
      const change2 = generateAddElement(slide0, element);
      element2 = change2[1];
      aliceDoc.performChange(change2[0]);
      const change3 = generateAddElement(slide0, element);
      element3 = change3[1];
      aliceDoc.performChange(change3[0]);

      bobDoc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      bobDoc.mergeFrom(aliceDoc.store());
    });

    it('should handle two users moving the same frame', () => {
      aliceDoc.performChange(generateMoveSlideFrame(slide0, element1, 0));

      expect(getNormalizedFrameElementIds(aliceDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);

      bobDoc.performChange(generateMoveSlideFrame(slide0, element1, 0));
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);
    });

    it('should handle two users moving different frames', () => {
      aliceDoc.performChange(generateMoveSlideFrame(slide0, element1, 0));
      expect(getNormalizedFrameElementIds(aliceDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);

      bobDoc.performChange(generateMoveSlideFrame(slide0, element3, 0));
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element3,
        element0,
        element1,
        element2,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      const bobElementIds = getNormalizedFrameElementIds(
        bobDoc.getData(),
        slide0,
      );
      expect(bobElementIds.slice(0, 2)).toEqual(
        // There is no guarantee for the order of the two operations, as the
        // conflict resolution depends on the random actor ids.
        expect.arrayContaining([element1, element3]),
      );
      expect(bobElementIds.slice(2)).toEqual([element0, element2]);
    });

    it('should handle user adding new frame while another user is moving', () => {
      aliceDoc.performChange(generateMoveSlideFrame(slide0, element0, 3));
      expect(getNormalizedFrameElementIds(aliceDoc.getData(), slide0)).toEqual([
        element1,
        element2,
        element3,
        element0,
      ]);

      const element = mockFrameElement();
      const [changeFn4, element4] = generateAddElement(slide0, element);
      bobDoc.performChange(changeFn4);
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element1,
        element2,
        element3,
        element4,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());

      const bobElementIds = getNormalizedFrameElementIds(
        bobDoc.getData(),
        slide0,
      );
      expect(bobElementIds.slice(0, 3)).toEqual([element1, element2, element3]);
      expect(bobElementIds.slice(3)).toEqual(
        // There is no guarantee for the order of the two operations, as the
        // conflict resolution depends on the random actor ids.
        expect.arrayContaining([element0, element4]),
      );
    });

    it('should handle user removing frame while another user is moving it', () => {
      aliceDoc.performChange(generateMoveSlideFrame(slide0, element0, 3));
      expect(getNormalizedFrameElementIds(aliceDoc.getData(), slide0)).toEqual([
        element1,
        element2,
        element3,
        element0,
      ]);

      bobDoc.performChange(generateRemoveElement(slide0, element0));
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element2,
        element3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element2,
        element3,
      ]);
    });

    it('should handle both users moving the same frame and then one user removing it', () => {
      aliceDoc.performChange(generateMoveSlideFrame(slide0, element1, 3));
      expect(getNormalizedFrameElementIds(aliceDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
        element1,
      ]);

      aliceDoc.performChange(generateMoveSlideFrame(slide0, element1, 0));
      bobDoc.performChange(generateRemoveElement(slide0, element1));
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
      ]);
    });

    it('should cleanup conflicts on next move', () => {
      aliceDoc.performChange(generateMoveSlideFrame(slide0, element1, 3));
      expect(getNormalizedFrameElementIds(aliceDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
        element1,
      ]);

      bobDoc.performChange(generateMoveSlideFrame(slide0, element1, 3));
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
        element1,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element0,
        element2,
        element3,
        element1,
      ]);

      bobDoc.performChange(generateMoveSlideFrame(slide0, element1, 0));
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);

      bobDoc.mergeFrom(aliceDoc.store());
      expect(getNormalizedFrameElementIds(bobDoc.getData(), slide0)).toEqual([
        element1,
        element0,
        element2,
        element3,
      ]);
    });
  });
});

describe('generate', () => {
  it('should generate change to apply several changes', () => {
    const document = createWhiteboardDocument();

    const element = mockLineElement();
    const [addElement, elementId] = generateAddElement(slide0, element);
    const updateElement = generateUpdateElement(slide0, elementId, {
      strokeColor: '#000000',
    });

    document.performChange(generate([addElement, updateElement]));

    expect(getElement(document.getData(), slide0, elementId)?.toJSON()).toEqual(
      {
        ...element,
        strokeColor: '#000000',
      },
    );
  });
});

describe('keepFramesBelowOtherElements', () => {
  let doc: Document<WhiteboardDocument>;

  beforeEach(() => {
    doc = createWhiteboardDocument();
  });

  it('should return the change unchanged if no frames are added', () => {
    const newElements = [mockLineElement(), mockEllipseElement()];
    const [addChangeFn, newElementIds] = generateAddElements(
      slide0,
      newElements,
    );

    expect(
      keepFramesBelowOtherElements(
        slide0,
        addChangeFn,
        newElementIds,
        newElements,
      ),
    ).toBe(addChangeFn);
  });

  it('should add a frame above the last frame and below other elements', () => {
    const [addExistingChangeFn, [frame0, frame1, line0]] = generateAddElements(
      slide0,
      [mockFrameElement(), mockFrameElement(), mockLineElement()],
    );
    doc.performChange(addExistingChangeFn);

    const newElements = [mockFrameElement()];
    const [addChangeFn, [newFrame]] = generateAddElements(slide0, newElements);
    doc.performChange(
      keepFramesBelowOtherElements(
        slide0,
        addChangeFn,
        [newFrame],
        newElements,
      ),
    );

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      frame0,
      frame1,
      newFrame,
      line0,
    ]);
  });

  it('should add a frame at the bottom if the slide has no frames', () => {
    const [addExistingChangeFn, [line0, line1]] = generateAddElements(slide0, [
      mockLineElement(),
      mockLineElement(),
    ]);
    doc.performChange(addExistingChangeFn);

    const newElements = [mockFrameElement()];
    const [addChangeFn, [newFrame]] = generateAddElements(slide0, newElements);
    doc.performChange(
      keepFramesBelowOtherElements(
        slide0,
        addChangeFn,
        [newFrame],
        newElements,
      ),
    );

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      newFrame,
      line0,
      line1,
    ]);
  });

  it('should keep the order of multiple new frames and move only frames', () => {
    const [addExistingChangeFn, [frame0, line0]] = generateAddElements(slide0, [
      mockFrameElement(),
      mockLineElement(),
    ]);
    doc.performChange(addExistingChangeFn);

    const newElements = [
      mockFrameElement(),
      mockLineElement(),
      mockFrameElement(),
    ];
    const [addChangeFn, [newFrame0, newLine, newFrame1]] = generateAddElements(
      slide0,
      newElements,
    );
    doc.performChange(
      keepFramesBelowOtherElements(
        slide0,
        addChangeFn,
        [newFrame0, newLine, newFrame1],
        newElements,
      ),
    );

    expect(getNormalizedElementIds(doc.getData(), slide0)).toEqual([
      frame0,
      newFrame0,
      newFrame1,
      line0,
      newLine,
    ]);
  });

  it('should throw if the slide does not exist', () => {
    const newElements = [mockFrameElement()];
    const [addChangeFn, newElementIds] = generateAddElements(
      'not-exists',
      newElements,
    );

    expect(() =>
      doc.performChange(
        keepFramesBelowOtherElements(
          'not-exists',
          addChangeFn,
          newElementIds,
          newElements,
        ),
      ),
    ).toThrow('Slide not found: not-exists');
  });
});

describe('selectionGroups', () => {
  describe('generateInitializeSelectionGroup', () => {
    it('should initialize empty selection groups field', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

      doc.performChange(generateInitializeSelectionGroup(slide0));

      expect(getSlide(doc.getData(), slide0)?.toJSON()).toEqual({
        elements: {},
        elementIds: [],
        frameElementIds: [],
        selectionGroups: {},
      });
    });

    it('should keep existing selection groups when initializing 2nd time', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));
      const [addGroup, group0] = generateAddSelectionGroup(slide0, [
        'element-0',
        'element-1',
      ]);
      doc.performChange(addGroup);

      doc.performChange(generateInitializeSelectionGroup(slide0));

      expect(
        getSlide(doc.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ [group0]: ['element-0', 'element-1'] });
    });

    it('should throw if the slide does not exist', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      const changeFn = generateInitializeSelectionGroup('not-exists');

      expect(() => doc.performChange(changeFn)).toThrow(
        'Slide not found: not-exists',
      );
    });
  });

  describe('generateCleanupSelectionGroups', () => {
    it('should remove the selection groups', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));
      doc.performChange(
        generateAddSelectionGroups(slide0, {
          'group-0': ['element-0'],
          'group-1': ['element-1', 'element-2'],
          'group-2': [],
        }),
      );

      doc.performChange(
        generateCleanupSelectionGroups(slide0, ['group-0', 'group-2']),
      );

      expect(
        getSlide(doc.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ 'group-1': ['element-1', 'element-2'] });
    });

    it('should ignore missing selection group', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));
      const [addGroup, group0] = generateAddSelectionGroup(slide0, [
        'element-0',
        'element-1',
      ]);
      doc.performChange(addGroup);

      doc.performChange(generateCleanupSelectionGroups(slide0, ['not-exists']));

      expect(
        getSlide(doc.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ [group0]: ['element-0', 'element-1'] });
    });

    it('should throw if the slide does not exist', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      const changeFn = generateCleanupSelectionGroups('not-exists', [
        'group-0',
      ]);

      expect(() => doc.performChange(changeFn)).toThrow(
        'Slide not found: not-exists',
      );
    });

    it('should ignore cleanup on a slide without selection groups', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

      doc.performChange(generateCleanupSelectionGroups(slide0, ['group-0']));

      expect(getSlide(doc.getData(), slide0)?.has('selectionGroups')).toBe(
        false,
      );
    });
  });

  describe('generateAddSelectionGroup', () => {
    it('should add selection group', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));

      const [changeFn, groupId] = generateAddSelectionGroup(slide0, [
        'element-0',
        'element-1',
      ]);
      doc.performChange(changeFn);

      expect(groupId).toEqual(expect.any(String));
      expect(
        getSlide(doc.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ [groupId]: ['element-0', 'element-1'] });
    });

    it('should add selection group containing another selection group', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));
      const [addGroup0, group0] = generateAddSelectionGroup(slide0, [
        'element-0',
        'element-1',
      ]);
      doc.performChange(addGroup0);

      const [addGroup1, group1] = generateAddSelectionGroup(slide0, [
        group0,
        'element-2',
      ]);
      doc.performChange(addGroup1);

      expect(
        getSlide(doc.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({
        [group0]: ['element-0', 'element-1'],
        [group1]: [group0, 'element-2'],
      });
    });

    it('should skip duplicate ids', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));

      const [changeFn, groupId] = generateAddSelectionGroup(slide0, [
        'element-0',
        'element-1',
        'element-0',
      ]);
      doc.performChange(changeFn);

      expect(
        getSlide(doc.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ [groupId]: ['element-0', 'element-1'] });
    });

    it('should throw if the slide does not exist', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      const [changeFn] = generateAddSelectionGroup('not-exists', [
        'element-0',
        'element-1',
      ]);

      expect(() => doc.performChange(changeFn)).toThrow(
        'Slide not found: not-exists',
      );
    });

    it('should throw if the slide has no selection groups field', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      const [changeFn] = generateAddSelectionGroup(slide0, [
        'element-0',
        'element-1',
      ]);

      expect(() => doc.performChange(changeFn)).toThrow(
        `No selection groups in slide ${slide0}`,
      );
    });
  });

  describe('generateAddSelectionGroups', () => {
    it('should add selection groups', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));

      doc.performChange(
        generateAddSelectionGroups(slide0, {
          'group-0': ['element-0', 'element-1'],
          'group-1': ['group-0', 'element-2'],
        }),
      );

      expect(
        getSlide(doc.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({
        'group-0': ['element-0', 'element-1'],
        'group-1': ['group-0', 'element-2'],
      });
    });

    it('should skip duplicate ids', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));

      doc.performChange(
        generateAddSelectionGroups(slide0, {
          'group-0': ['element-0', 'element-1', 'element-0'],
        }),
      );

      expect(
        getSlide(doc.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ 'group-0': ['element-0', 'element-1'] });
    });

    it('should throw if the slide does not exist', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      const changeFn = generateAddSelectionGroups('not-exists', {
        'group-0': ['element-0', 'element-1'],
      });

      expect(() => doc.performChange(changeFn)).toThrow(
        'Slide not found: not-exists',
      );
    });

    it('should throw if the slide has no selection groups', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      const changeFn = generateAddSelectionGroups(slide0, {
        'group-0': ['element-0', 'element-1'],
      });

      expect(() => doc.performChange(changeFn)).toThrow(
        `No selection groups in slide ${slide0}`,
      );
    });
  });

  describe('generateRemoveSelectionGroup', () => {
    it('should remove selection group and keep the inner one', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));
      doc.performChange(
        generateAddSelectionGroups(slide0, {
          'group-0': ['element-0', 'element-1'],
          'group-1': ['group-0', 'element-2'],
        }),
      );

      doc.performChange(generateRemoveSelectionGroup(slide0, 'group-1'));

      expect(
        getSlide(doc.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({ 'group-0': ['element-0', 'element-1'] });
    });

    it('should ignore missing selection group', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));

      doc.performChange(generateRemoveSelectionGroup(slide0, 'not-exists'));

      expect(
        getSlide(doc.getData(), slide0)?.get('selectionGroups')?.toJSON(),
      ).toEqual({});
    });

    it('should throw if the slide does not exist', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      const changeFn = generateRemoveSelectionGroup('not-exists', 'group-0');

      expect(() => doc.performChange(changeFn)).toThrow(
        'Slide not found: not-exists',
      );
    });

    it('should throw if the slide has no selection groups', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      const changeFn = generateRemoveSelectionGroup(slide0, 'group-0');

      expect(() => doc.performChange(changeFn)).toThrow(
        `No selection groups in slide ${slide0}`,
      );
    });
  });

  describe('getPurgeableSelectionGroupIdsOfSlide', () => {
    it('should return empty and too small selection groups', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));
      const [addElements, [element0, element1, element2]] = generateAddElements(
        slide0,
        [mockLineElement(), mockLineElement(), mockLineElement()],
      );
      doc.performChange(addElements);
      doc.performChange(
        generateAddSelectionGroups(slide0, {
          'group-0': [element0, element1],
          'group-1': [element2],
          'group-2': [],
        }),
      );

      expect(
        getPurgeableSelectionGroupIdsOfSlide(doc.getData(), slide0),
      ).toEqual(['group-2', 'group-1']);
    });

    it('should return selection group that is too small after its elements were deleted', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));
      const [addElements, [element0, element1]] = generateAddElements(slide0, [
        mockLineElement(),
        mockLineElement(),
      ]);
      doc.performChange(addElements);
      const [addGroup, group0] = generateAddSelectionGroup(slide0, [
        element0,
        element1,
      ]);
      doc.performChange(addGroup);

      expect(
        getPurgeableSelectionGroupIdsOfSlide(doc.getData(), slide0),
      ).toEqual([]);

      doc.performChange(generateRemoveElement(slide0, element1));

      expect(
        getPurgeableSelectionGroupIdsOfSlide(doc.getData(), slide0),
      ).toEqual([group0]);
    });

    it('should return empty array if slide does not exist', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

      expect(
        getPurgeableSelectionGroupIdsOfSlide(doc.getData(), 'not-exists'),
      ).toEqual([]);
    });
  });

  describe('buildSelectionGroupTreeFromDoc', () => {
    it('should build the tree from elements and selection groups of the slide', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));
      const [addElements, [element0, element1, element2]] = generateAddElements(
        slide0,
        [mockLineElement(), mockEllipseElement(), mockLineElement()],
      );
      doc.performChange(addElements);
      doc.performChange(
        generateAddSelectionGroups(slide0, {
          inner: [element0, element1],
          outer: ['inner', element2],
        }),
      );

      // outer
      // ├── inner
      // │   ├── element0
      // │   └── element1
      // └── element2
      expect(buildSelectionGroupTreeFromDoc(doc.getData(), slide0)).toEqual({
        children: new Map([
          ['inner', [element0, element1]],
          ['outer', ['inner', element2]],
        ]),
        parent: new Map([
          [element0, 'inner'],
          [element1, 'inner'],
          ['inner', 'outer'],
          [element2, 'outer'],
        ]),
        roots: ['outer'],
        rootOf: new Map([
          [element0, 'outer'],
          [element1, 'outer'],
          [element2, 'outer'],
        ]),
        rootElements: new Map([
          ['outer', new Set([element0, element1, element2])],
        ]),
        invalidGroupIds: [],
      });
    });

    it('should skip frames and deleted elements', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);
      doc.performChange(generateInitializeSelectionGroup(slide0));
      const [addElements, [frame0, element0, element1, element2]] =
        generateAddElements(slide0, [
          mockFrameElement(),
          mockLineElement(),
          mockLineElement(),
          mockLineElement(),
        ]);
      doc.performChange(addElements);
      const [addGroup, group0] = generateAddSelectionGroup(slide0, [
        frame0,
        element0,
        element1,
        element2,
      ]);
      doc.performChange(addGroup);
      doc.performChange(generateRemoveElement(slide0, element2));

      expect(buildSelectionGroupTreeFromDoc(doc.getData(), slide0)).toEqual({
        children: new Map([[group0, [element0, element1]]]),
        parent: new Map([
          [element0, group0],
          [element1, group0],
        ]),
        roots: [group0],
        rootOf: new Map([
          [element0, group0],
          [element1, group0],
        ]),
        rootElements: new Map([[group0, new Set([element0, element1])]]),
        invalidGroupIds: [],
      });
    });

    it('should return an empty tree if the slide has no selection groups', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

      expect(buildSelectionGroupTreeFromDoc(doc.getData(), slide0)).toEqual(
        createEmptySelectionGroupTree(),
      );
    });

    it('should return an empty tree if slide does not exist', () => {
      const doc = createWhiteboardDocument(WhiteboardDocumentVersion.v1);

      expect(
        buildSelectionGroupTreeFromDoc(doc.getData(), 'not-exists'),
      ).toEqual(createEmptySelectionGroupTree());
    });
  });
});
