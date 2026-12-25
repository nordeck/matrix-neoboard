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
import { Element } from './elements';
import {
  buildSelectionGroupTree,
  cheapCompareSelectionGroupTrees,
  convertSelectionGroupTreeToSelectionGroup,
  createEmptySelectionGroupTree,
  getPurgeableSelectionGroupIds,
  getSelectionGroupSubtree,
  getTopLevelItemIds,
} from './selectionGroupTree';

const elements: Record<string, { type: Element['type'] }> = {
  e0: { type: 'path' },
  e1: { type: 'shape' },
  e2: { type: 'image' },
  e3: { type: 'path' },
  e4: { type: 'path' },
  frame0: { type: 'frame' },
};

describe('buildSelectionGroupTree', () => {
  it('should build an empty tree', () => {
    expect(buildSelectionGroupTree({}, elements)).toEqual(
      createEmptySelectionGroupTree(),
    );
  });

  it('should build a tree of nested groups', () => {
    // outer
    // ├── inner
    // │   ├── e0
    // │   └── e1
    // └── e2
    // other
    // ├── e3
    // └── e4
    const tree = buildSelectionGroupTree(
      {
        inner: ['e0', 'e1'],
        outer: ['inner', 'e2'],
        other: ['e3', 'e4'],
      },
      elements,
    );

    expect(tree).toEqual({
      children: new Map([
        ['inner', ['e0', 'e1']],
        ['outer', ['inner', 'e2']],
        ['other', ['e3', 'e4']],
      ]),
      parent: new Map([
        ['e0', 'inner'],
        ['e1', 'inner'],
        ['inner', 'outer'],
        ['e2', 'outer'],
        ['e3', 'other'],
        ['e4', 'other'],
      ]),
      roots: ['other', 'outer'],
      rootOf: new Map([
        ['e0', 'outer'],
        ['e1', 'outer'],
        ['e2', 'outer'],
        ['e3', 'other'],
        ['e4', 'other'],
      ]),
      rootElements: new Map([
        ['outer', new Set(['e0', 'e1', 'e2'])],
        ['other', new Set(['e3', 'e4'])],
      ]),
      invalidGroupIds: [],
    });
  });

  it('should ignore frames', () => {
    const tree = buildSelectionGroupTree(
      { g0: ['frame0', 'e0', 'e1'] },
      elements,
    );

    expect(tree.children).toEqual(new Map([['g0', ['e0', 'e1']]]));
    expect(tree.rootOf.has('frame0')).toBe(false);
  });

  it('should ignore ids that are neither an element nor a group', () => {
    const tree = buildSelectionGroupTree(
      { g0: ['e0', 'not-exists', 'e1'] },
      elements,
    );

    expect(tree.children).toEqual(new Map([['g0', ['e0', 'e1']]]));
    expect(tree.rootOf.has('not-exists')).toBe(false);
  });

  it('should ignore duplicate ids', () => {
    const tree = buildSelectionGroupTree({ g0: ['e0', 'e1', 'e0'] }, elements);

    expect(tree.children).toEqual(new Map([['g0', ['e0', 'e1']]]));
  });

  it('should assign an element of several groups to the group with the lowest id', () => {
    const tree = buildSelectionGroupTree(
      { g1: ['e1', 'e2'], g0: ['e0', 'e1'] },
      elements,
    );

    expect(tree.children).toEqual(
      new Map([
        ['g0', ['e0', 'e1']],
        ['g1', ['e2']],
      ]),
    );
    expect(tree.rootOf.get('e1')).toBe('g0');
  });

  it('should assign a group of several groups to the group with the lowest id', () => {
    const tree = buildSelectionGroupTree(
      { inner: ['e0', 'e1'], outer1: ['inner', 'e3'], outer0: ['inner', 'e2'] },
      elements,
    );

    expect(tree.parent.get('inner')).toBe('outer0');
    expect(tree.children.get('outer1')).toEqual(['e3']);
  });

  it.each<{
    name: string;
    groups: Record<string, string[]>;
    invalid: string[];
  }>([
    { name: 'an empty group', groups: { g1: [] }, invalid: ['g1'] },
    {
      name: 'a group with only frames and unknown ids',
      groups: { g1: ['frame0', 'not-exists'] },
      invalid: ['g1'],
    },
    {
      name: 'a group with only empty groups',
      groups: { g1: ['g2'], g2: [] },
      invalid: ['g1', 'g2'],
    },
  ])('should drop $name', ({ groups, invalid }) => {
    const tree = buildSelectionGroupTree(
      { g0: ['e0', 'e1'], ...groups },
      elements,
    );

    expect(tree.children).toEqual(new Map([['g0', ['e0', 'e1']]]));
    expect(tree.roots).toEqual(['g0']);
    expect(tree.invalidGroupIds).toEqual(invalid);
  });

  it('should drop an empty group from its parent group', () => {
    const tree = buildSelectionGroupTree(
      { g0: ['e0', 'e1', 'empty'], empty: [] },
      elements,
    );

    expect(tree.children).toEqual(new Map([['g0', ['e0', 'e1']]]));
    expect(tree.parent.has('empty')).toBe(false);
    expect(tree.invalidGroupIds).toEqual(['empty']);
  });

  it.each<{
    name: string;
    groups: Record<string, string[]>;
    invalid: string[];
  }>([
    {
      name: 'two groups',
      groups: { g0: ['g1', 'e0'], g1: ['g0', 'e1'] },
      invalid: ['g0', 'g1'],
    },
    {
      name: 'three groups',
      groups: { g0: ['g1', 'e0'], g1: ['g2', 'e1'], g2: ['g0'] },
      invalid: ['g0', 'g1', 'g2'],
    },
  ])('should ignore a cycle of $name', ({ groups, invalid }) => {
    const tree = buildSelectionGroupTree(
      { ...groups, valid: ['e2', 'e3'] },
      elements,
    );

    expect(tree.children).toEqual(new Map([['valid', ['e2', 'e3']]]));
    expect(tree.parent.has('e0')).toBe(false);
    expect(tree.rootOf.has('e0')).toBe(false);
    expect(tree.roots).toEqual(['valid']);
    expect(tree.invalidGroupIds).toEqual(invalid);
  });

  it('should ignore a reference of a group to itself', () => {
    const tree = buildSelectionGroupTree({ g0: ['g0', 'e0', 'e1'] }, elements);

    expect(tree.children).toEqual(new Map([['g0', ['e0', 'e1']]]));
    expect(tree.roots).toEqual(['g0']);
  });

  it('should ignore a reference to a parent group that already belongs to another group', () => {
    // g0
    // ├── g1
    // │   ├── g2 (also contains g1, but g0 has claimed it first)
    // │   │   └── e2
    // │   └── e1
    // └── e0
    const tree = buildSelectionGroupTree(
      { g0: ['g1', 'e0'], g1: ['g2', 'e1'], g2: ['g1', 'e2'] },
      elements,
    );

    expect(tree.children).toEqual(
      new Map([
        ['g0', ['g1', 'e0']],
        ['g1', ['g2', 'e1']],
        ['g2', ['e2']],
      ]),
    );
    expect(tree.invalidGroupIds).toEqual([]);
  });

  it('should claim an element for a single group', () => {
    // without selecting lowest groupId  e1 would belong to both groups, and
    // selecting it would be ambiguous.
    const tree = buildSelectionGroupTree(
      { g0: ['e0', 'e1'], g1: ['e1', 'e2', 'e3'] },
      elements,
    );

    expect(tree.rootElements).toEqual(
      new Map([
        ['g0', new Set(['e0', 'e1'])],
        ['g1', new Set(['e2', 'e3'])],
      ]),
    );
  });

  it('should build the same tree for any order of the groups', () => {
    // 1. Claim parents in sorted order: without it clients that store the
    // groups in a different order would see different groups

    const g0 = ['e0', 'e1'];
    const g1 = ['e1', 'e2', 'e3'];

    expect(buildSelectionGroupTree({ g1, g0 }, elements)).toEqual(
      buildSelectionGroupTree({ g0, g1 }, elements),
    );
  });

  // 2. Find roots: without it inner groups would be selectable on their own
  it('should only use the outermost group as root', () => {
    // outer
    // ├── middle
    // │   ├── inner
    // │   │   ├── e0
    // │   │   └── e1
    // │   └── e2
    // └── e3
    const tree = buildSelectionGroupTree(
      {
        inner: ['e0', 'e1'],
        middle: ['inner', 'e2'],
        outer: ['middle', 'e3'],
      },
      elements,
    );

    expect(tree.roots).toEqual(['outer']);
    expect([...tree.rootElements.keys()]).toEqual(['outer']);
  });

  it('should collect the elements of all levels for the root', () => {
    // 3. Search from every root: without it only the direct elements of the
    // root would be known, and the group would be selected partially
    // outer
    // ├── middle
    // │   ├── inner
    // │   │   ├── e0
    // │   │   └── e1
    // │   └── e2
    // └── e3
    const tree = buildSelectionGroupTree(
      {
        inner: ['e0', 'e1'],
        middle: ['inner', 'e2'],
        outer: ['middle', 'e3'],
      },
      elements,
    );

    expect(tree.rootElements.get('outer')).toEqual(
      new Set(['e0', 'e1', 'e2', 'e3']),
    );
    expect(tree.rootOf.get('e0')).toBe('outer');
  });

  it('should not find invalid groups above an element', () => {
    // Drop parent links: without it copying an element of an invalid group
    // would also copy the invalid group
    const tree = buildSelectionGroupTree(
      { g0: ['g1', 'e0'], g1: ['g0', 'e1'] },
      elements,
    );

    expect(getSelectionGroupSubtree(tree, ['e0', 'e1'])).toEqual({});
  });

  it('should make invalid groups available for the clean up', () => {
    // 4. Collect invalid groups: they are not part of the tree, without it
    // they could not be found and would stay in the document forever
    const tree = buildSelectionGroupTree(
      { empty: [], g0: ['g1', 'e0'], g1: ['g0', 'e1'], valid: ['e2', 'e3'] },
      elements,
    );

    expect([...tree.children.keys()]).toEqual(['valid']);
    expect(getPurgeableSelectionGroupIds(tree)).toEqual(['empty', 'g0', 'g1']);
  });
});

describe('cheapCompareSelectionGroupTrees', () => {
  // outer
  // ├── inner
  // │   ├── e0
  // │   └── e1
  // └── e2
  const tree = buildSelectionGroupTree(
    { inner: ['e0', 'e1'], outer: ['inner', 'e2'] },
    elements,
  );

  it.each([
    { inner: ['e0', 'e1'], outer: ['inner', 'e2'] },
    // the order doesn't matter
    { outer: ['e2', 'inner'], inner: ['e1', 'e0'] },
  ])('should be equal to %j', (groups) => {
    expect(
      cheapCompareSelectionGroupTrees(
        tree,
        buildSelectionGroupTree(groups, elements),
      ),
    ).toBe(true);
  });

  it.each<Record<string, string[]>>([
    {},
    // group removed
    { inner: ['e0', 'e1'] },
    // group added
    { inner: ['e0', 'e1'], outer: ['inner', 'e2'], other: ['e3', 'e4'] },
    // other group id
    { inner: ['e0', 'e1'], other: ['inner', 'e2'] },
    // element added
    { inner: ['e0', 'e1'], outer: ['inner', 'e2', 'e3'] },
    // element replaced
    { inner: ['e0', 'e1'], outer: ['inner', 'e3'] },
    // element moved to another group
    { inner: ['e0'], outer: ['inner', 'e1', 'e2'] },
  ])('should not be equal to %j', (groups) => {
    expect(
      cheapCompareSelectionGroupTrees(
        tree,
        buildSelectionGroupTree(groups, elements),
      ),
    ).toBe(false);
  });
});

describe('getTopLevelItemIds', () => {
  it('should replace grouped elements by their root group', () => {
    // outer (root group)
    // ├── inner
    // │   ├── e0
    // │   └── e1
    // └── e2
    const tree = buildSelectionGroupTree(
      { inner: ['e0', 'e1'], outer: ['inner', 'e2'] },
      elements,
    );

    expect(getTopLevelItemIds(tree, ['e3', 'e0', 'e2', 'e4'])).toEqual([
      'e3',
      'outer',
      'e4',
    ]);
  });
});

describe('getSelectionGroupSubtree', () => {
  // outer
  // ├── inner0
  // │   ├── e0
  // │   └── e1
  // ├── inner1
  // │   └── e2
  // └── e3
  const tree = buildSelectionGroupTree(
    {
      inner0: ['e0', 'e1'],
      inner1: ['e2'],
      outer: ['inner0', 'inner1', 'e3'],
    },
    elements,
  );

  it('should return all groups above the elements', () => {
    expect(getSelectionGroupSubtree(tree, ['e0', 'e1', 'e2', 'e3'])).toEqual({
      inner0: ['e0', 'e1'],
      inner1: ['e2'],
      outer: ['inner0', 'inner1', 'e3'],
    });
  });

  it('should filter out children that are not part of the subtree', () => {
    expect(getSelectionGroupSubtree(tree, ['e0'])).toEqual({
      inner0: ['e0'],
      outer: ['inner0'],
    });
  });

  it('should return no groups for ungrouped elements', () => {
    expect(getSelectionGroupSubtree(tree, ['e4', 'not-exists'])).toEqual({});
  });
});

describe('getPurgeableSelectionGroupIds', () => {
  it.each<{
    name: string;
    groups: Record<string, string[]>;
    purgeable: string[];
  }>([
    {
      name: 'keep valid nested groups',
      groups: { inner: ['e0', 'e1'], outer: ['inner', 'e2'] },
      purgeable: [],
    },
    {
      name: 'purge empty groups and groups that contain each other',
      groups: { empty: [], g0: ['g1', 'e0'], g1: ['g0', 'e1'] },
      purgeable: ['empty', 'g0', 'g1'],
    },
    {
      name: 'purge a root group with a single element',
      groups: { g0: ['e0'], g1: ['e1', 'e2'] },
      purgeable: ['g0'],
    },
    {
      name: 'purge root groups until one has several children',
      groups: { inner: ['e0', 'e1'], middle: ['inner'], outer: ['middle'] },
      purgeable: ['outer', 'middle'],
    },
    {
      name: 'purge all nested groups that only contain a single element',
      groups: { inner: ['e0'], outer: ['inner'] },
      purgeable: ['outer', 'inner'],
    },
    {
      name: 'keep an inner group with a single element',
      groups: { inner: ['e0'], outer: ['inner', 'e1'] },
      purgeable: [],
    },
  ])('should $name', ({ groups, purgeable }) => {
    const tree = buildSelectionGroupTree(groups, elements);

    expect(getPurgeableSelectionGroupIds(tree)).toEqual(purgeable);
  });
});

describe('convertSelectionGroupTreeToSelectionGroup', () => {
  it('should convert an empty tree', () => {
    expect(
      convertSelectionGroupTreeToSelectionGroup(
        createEmptySelectionGroupTree(),
      ),
    ).toEqual({});
  });

  it('should convert nested groups', () => {
    // outer
    // ├── inner
    // │   ├── e0
    // │   └── e1
    // └── e2
    const tree = buildSelectionGroupTree(
      { inner: ['e0', 'e1'], outer: ['inner', 'e2'] },
      elements,
    );

    expect(convertSelectionGroupTreeToSelectionGroup(tree)).toEqual({
      inner: ['e0', 'e1'],
      outer: ['inner', 'e2'],
    });
  });

  it('should leave out invalid groups', () => {
    // empty
    // g0 (cycle with g1)
    // g1 (cycle with g0)
    // valid
    // ├── e2
    // └── e3
    const tree = buildSelectionGroupTree(
      { empty: [], g0: ['g1', 'e0'], g1: ['g0', 'e1'], valid: ['e2', 'e3'] },
      elements,
    );

    expect(convertSelectionGroupTreeToSelectionGroup(tree)).toEqual({
      valid: ['e2', 'e3'],
    });
  });

  it('should leave out root groups with a single element', () => {
    // g0
    // └── e0
    // g1
    // ├── e1
    // └── e2
    const tree = buildSelectionGroupTree(
      { g0: ['e0'], g1: ['e1', 'e2'] },
      elements,
    );

    expect(convertSelectionGroupTreeToSelectionGroup(tree)).toEqual({
      g1: ['e1', 'e2'],
    });
  });

  it('should leave out outer groups that only contain a single group', () => {
    // outer
    // └── middle
    //     └── inner
    //         ├── e0
    //         └── e1
    const tree = buildSelectionGroupTree(
      { inner: ['e0', 'e1'], middle: ['inner'], outer: ['middle'] },
      elements,
    );

    expect(convertSelectionGroupTreeToSelectionGroup(tree)).toEqual({
      inner: ['e0', 'e1'],
    });
  });

  it('should keep an inner group with a single element', () => {
    // outer
    // ├── inner
    // │   └── e0
    // └── e1
    const tree = buildSelectionGroupTree(
      { inner: ['e0'], outer: ['inner', 'e1'] },
      elements,
    );

    expect(convertSelectionGroupTreeToSelectionGroup(tree)).toEqual({
      inner: ['e0'],
      outer: ['inner', 'e1'],
    });
  });

  it('should leave out frames and unknown ids', () => {
    // g0
    // ├── e0
    // └── e1
    const tree = buildSelectionGroupTree(
      { g0: ['frame0', 'e0', 'not-exists', 'e1'] },
      elements,
    );

    expect(convertSelectionGroupTreeToSelectionGroup(tree)).toEqual({
      g0: ['e0', 'e1'],
    });
  });
});
