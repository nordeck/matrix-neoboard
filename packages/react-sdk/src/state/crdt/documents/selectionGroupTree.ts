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

import { Element } from './elements';

/**
 * Hierarchy of selection groups for fast group queries and lookups (cache).
 * A group's children are element ids and/or group ids.
 * Every item (element or group) has at most one parent.
 *
 * Example: { inner: ['e0', 'e1'], outer: ['inner', 'e2'] }
 *
 * outer
 * ├── inner
 * │   ├── e0
 * │   └── e1
 * └── e2
 *
 * children:     inner -> [e0, e1], outer -> [inner, e2]
 * parent:       e0 -> inner, e1 -> inner, inner -> outer, e2 -> outer
 * roots:        [outer]
 * rootOf:       e0 -> outer, e1 -> outer, e2 -> outer
 * rootElements: outer -> {e0, e1, e2}
 */
export type SelectionGroupTree = {
  /** Valid direct children (elements and reachable, non-empty groups). */
  children: Map<string, string[]>;
  /** Item (element or group) -> direct parent group. */
  parent: Map<string, string>;
  /** Sorted ids of root groups (groups without a parent). */
  roots: string[];
  /** Element -> root group. Hot lookup 1. */
  rootOf: Map<string, string>;
  /** Root group -> all leaf elements, flattened. Hot lookup 2. */
  rootElements: Map<string, Set<string>>;
  /** Groups that are empty, cyclic or unreachable. */
  invalidGroupIds: string[];
};

export function createEmptySelectionGroupTree(): SelectionGroupTree {
  return {
    children: new Map(),
    parent: new Map(),
    roots: [],
    rootOf: new Map(),
    rootElements: new Map(),
    invalidGroupIds: [],
  };
}

/**
 * True if both trees contain the same groups with the same direct children.
 * Everything else in the tree is derived from the children.
 */
export function cheapCompareSelectionGroupTrees(
  a: SelectionGroupTree,
  b: SelectionGroupTree,
): boolean {
  const ga = a.children;
  const gb = b.children;

  if (ga.size !== gb.size) return false;

  for (const [groupId, childrenA] of ga) {
    const childrenB = gb.get(groupId);
    if (!childrenB) return false;
    if (childrenA.length !== childrenB.length) return false;
    const childrenBSet = new Set(childrenB);
    for (const id of childrenA) {
      if (!childrenBSet.has(id)) return false;
    }
  }
  return true;
}

/**
 * Builds the lookup tree from raw document groups (groupId -> child ids).
 *
 * - Child ids are resolved by lookup: an element in `elements` (not a
 *   frame) -> element, an existing group id -> group, otherwise the id is
 *   ignored.
 * - Conflicting claims: lowest groupId wins.
 * - Groups without leaf elements are dropped.
 * - Groups in a cycle are never reachable from a root and are ignored.
 */
export function buildSelectionGroupTree(
  groups: Record<string, string[]>,
  elements: Record<string, { type: Element['type'] }>,
): SelectionGroupTree {
  const isMemberElement = (id: string) =>
    Object.hasOwn(elements, id) && elements[id].type !== 'frame';
  const isGroup = (id: string) => Object.hasOwn(groups, id);
  const sortedGroupIds = Object.keys(groups).sort();

  // 1. Claim parents, lowest groupId claim wins
  const parent = new Map<string, string>();
  const claimedChildren = new Map<string, string[]>();

  for (const groupId of sortedGroupIds) {
    const claimed: string[] = [];
    claimedChildren.set(groupId, claimed);

    for (const childId of groups[groupId]) {
      if (childId === groupId) continue;
      if (parent.has(childId)) continue;
      if (!isMemberElement(childId) && !isGroup(childId)) continue;

      parent.set(childId, groupId);
      claimed.push(childId);
    }
  }

  // 2. Roots are groups without a parent
  const roots = sortedGroupIds.filter((groupId) => !parent.has(groupId));

  // 3. Depth-first search from every root, post-order, collecting elements that belong to root group
  const children = new Map<string, string[]>();
  const rootOf = new Map<string, string>();
  const rootElements = new Map<string, Set<string>>();
  const visited = new Set<string>();

  /** Returns the leaf elements of the group, registers non-empty groups. */
  const visit = (groupId: string): string[] => {
    visited.add(groupId);

    const validChildren: string[] = [];
    const leaves: string[] = [];

    for (const childId of claimedChildren.get(groupId) ?? []) {
      if (isGroup(childId)) {
        // Guard against cycles.
        if (visited.has(childId)) continue;
        const childLeaves = visit(childId);
        if (childLeaves.length === 0) continue;
        validChildren.push(childId);
        leaves.push(...childLeaves);
      } else {
        validChildren.push(childId);
        leaves.push(childId);
      }
    }

    if (leaves.length > 0) {
      children.set(groupId, validChildren);
    }

    return leaves;
  };

  const validRoots: string[] = [];
  for (const rootId of roots) {
    const leaves = visit(rootId);
    if (leaves.length === 0) continue;

    validRoots.push(rootId);
    rootElements.set(rootId, new Set(leaves));
    leaves.forEach((elementId) => rootOf.set(elementId, rootId));
  }

  // Drop parent links that point to or from groups not in the tree
  for (const [childId, parentId] of parent) {
    if (
      !children.has(parentId) ||
      (isGroup(childId) && !children.has(childId))
    ) {
      parent.delete(childId);
    }
  }

  // 4. Empty, cyclic or unreachable groups
  const invalidGroupIds = sortedGroupIds.filter(
    (groupId) => !children.has(groupId),
  );

  return {
    children,
    parent,
    roots: validRoots,
    rootOf,
    rootElements,
    invalidGroupIds,
  };
}

/**
 * Maps every element id to its top-level item (its root group, or the element
 * itself if it is not grouped). Unique, keeps the order.
 */
export function getTopLevelItemIds(
  tree: SelectionGroupTree,
  elementIds: Iterable<string>,
): string[] {
  const result = new Set<string>();
  for (const elementId of elementIds) {
    result.add(tree.rootOf.get(elementId) ?? elementId);
  }
  return [...result];
}

/**
 * Every group reachable upward from the given elements, with children
 * filtered to items that are part of the result. Used for copy, duplicate
 * and export.
 */
export function getSelectionGroupSubtree(
  tree: SelectionGroupTree,
  elementIds: Iterable<string>,
): Record<string, string[]> {
  const elementIdSet = new Set(elementIds);
  const groupIds = new Set<string>();

  for (const elementId of elementIdSet) {
    let parentId = tree.parent.get(elementId);
    while (parentId !== undefined && !groupIds.has(parentId)) {
      groupIds.add(parentId);
      parentId = tree.parent.get(parentId);
    }
  }

  const result: Record<string, string[]> = {};
  for (const groupId of groupIds) {
    result[groupId] = (tree.children.get(groupId) ?? []).filter(
      (childId) => elementIdSet.has(childId) || groupIds.has(childId),
    );
  }
  return result;
}

/**
 * Groups that should be removed on load: invalid groups, and for each root
 * the chain of roots with fewer than 2 children. Removing such a root just
 * promotes its only child. Inner groups with 1 child are kept, removing them
 * would detach their child from the parent.
 */
export function getPurgeableSelectionGroupIds(
  tree: SelectionGroupTree,
): string[] {
  const result = [...tree.invalidGroupIds];

  for (const rootId of tree.roots) {
    let groupId: string | undefined = rootId;
    while (groupId !== undefined) {
      const childIds: string[] = tree.children.get(groupId) ?? [];
      if (childIds.length >= 2) break;

      result.push(groupId);
      const onlyChild: string | undefined = childIds[0];
      groupId =
        onlyChild !== undefined && tree.children.has(onlyChild)
          ? onlyChild
          : undefined;
    }
  }

  return result;
}

/**
 * Takes a tree that's already been built and returns it as a plain Record<groupId, childIds[]>,
 * without the groups that getPurgeableSelectionGroupIds would delete on load.
 */
export function convertSelectionGroupTreeToSelectionGroup(
  tree: SelectionGroupTree,
): Record<string, string[]> {
  const purged = new Set(getPurgeableSelectionGroupIds(tree));
  const result: Record<string, string[]> = {};

  for (const [groupId, childIds] of tree.children) {
    if (purged.has(groupId)) continue;
    result[groupId] = childIds.filter((childId) => !purged.has(childId));
  }
  return result;
}
