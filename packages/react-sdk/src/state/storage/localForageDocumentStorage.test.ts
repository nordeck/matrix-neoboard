/*
 * Copyright 2023-2026 Nordeck IT + Consulting GmbH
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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteDocumentCache,
  deleteDocumentsFromCache,
  LocalForageDocumentStorage,
  pruneDocumentCache,
} from './localForageDocumentStorage';

describe('LocalForageDocumentStorage', () => {
  let storage: LocalForageDocumentStorage;

  beforeEach(() => {
    window.localStorage.clear();

    storage = new LocalForageDocumentStorage(4);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should store a document', async () => {
    const document = new Uint8Array([0, 0, 0, 0]);

    await storage.store('document', document);

    await expect(storage.load('document')).resolves.toEqual(document);
  });

  it('should not fail storing is not possible', async () => {
    const document = new Uint8Array([0, 0, 0, 0]);

    vi.spyOn(window.localStorage.__proto__, 'setItem').mockImplementation(
      () => {
        throw new Error();
      },
    );

    await storage.store('document', document);

    await expect(storage.load('document')).resolves.toEqual(undefined);
  });

  it('should replace a document', async () => {
    const document0 = new Uint8Array([0, 0, 0, 0]);
    const document1 = new Uint8Array([1, 1, 1, 1]);

    await storage.store('document', document0);
    await storage.store('document', document1);

    await expect(storage.load('document')).resolves.toEqual(document1);
  });

  it('should return undefined if document is not in storage', async () => {
    await expect(storage.load('document0')).resolves.toEqual(undefined);
  });

  it('should return undefined if reading from storage fails', async () => {
    vi.spyOn(window.localStorage.__proto__, 'getItem').mockImplementation(
      () => {
        throw new Error();
      },
    );

    await expect(storage.load('document0')).resolves.toEqual(undefined);
  });

  it('should evict the least recently used document if size limit is reached', async () => {
    const document0 = new Uint8Array([0, 0, 0, 0]);
    const document1 = new Uint8Array([1, 1, 1, 1]);
    const document2 = new Uint8Array([2, 2, 2, 2]);
    const document3 = new Uint8Array([3, 3, 3, 3]);
    const document4 = new Uint8Array([4, 4, 4, 4]);
    const document5 = new Uint8Array([5, 5, 5, 5]);

    await storage.store('document0', document0);
    await storage.store('document1', document1);
    await storage.store('document2', document2);
    await storage.store('document3', document3);

    await storage.store('document4', document4);

    await expect(storage.load('document0')).resolves.toEqual(undefined);
    await expect(storage.load('document1')).resolves.toEqual(document1);

    await storage.store('document5', document5);

    await expect(storage.load('document2')).resolves.toEqual(undefined);
  });
});

describe('deleteDocumentCache', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should delete all cached documents', async () => {
    const storage = new LocalForageDocumentStorage();
    const document0 = new Uint8Array([0, 0, 0, 0]);
    const document1 = new Uint8Array([1, 1, 1, 1]);
    await storage.store('document0', document0);
    await storage.store('document1', document1);

    await deleteDocumentCache();

    await expect(storage.load('document0')).resolves.toEqual(undefined);
    await expect(storage.load('document1')).resolves.toEqual(undefined);
    expect(
      Object.keys(window.localStorage).filter((key) =>
        key.startsWith('documentCache/'),
      ),
    ).toEqual([]);
  });
});

describe('deleteDocumentsFromCache', () => {
  let storage: LocalForageDocumentStorage;
  const document0 = new Uint8Array([0, 0, 0, 0]);
  const document1 = new Uint8Array([1, 1, 1, 1]);
  const document2 = new Uint8Array([2, 2, 2, 2]);

  beforeEach(async () => {
    window.localStorage.clear();

    storage = new LocalForageDocumentStorage();
    await storage.store('document0', document0);
    await storage.store('document1', document1);
    await storage.store('document2', document2);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should delete some documents and keep others', async () => {
    await deleteDocumentsFromCache(['document0', 'document2']);

    await expect(storage.load('document0')).resolves.toEqual(undefined);
    await expect(storage.load('document1')).resolves.toEqual(document1);
    await expect(storage.load('document2')).resolves.toEqual(undefined);
  });

  it('should remove the deleted documents from the LRU keys', async () => {
    await deleteDocumentsFromCache(['document0', 'document2']);

    expect(
      JSON.parse(window.localStorage.getItem('documentCache/documents/lru')!),
    ).toEqual(['document1']);
  });
});

describe('pruneDocumentCache', () => {
  let storage: LocalForageDocumentStorage;
  const document0 = new Uint8Array([0, 0, 0, 0]);
  const document1 = new Uint8Array([1, 1, 1, 1]);
  const document2 = new Uint8Array([2, 2, 2, 2]);

  beforeEach(async () => {
    window.localStorage.clear();

    storage = new LocalForageDocumentStorage();
    await storage.store('document0', document0);
    await storage.store('document1', document1);
    await storage.store('document2', document2);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should delete all documents except the given ones', async () => {
    await pruneDocumentCache(['document1', 'document3']);

    await expect(storage.load('document0')).resolves.toEqual(undefined);
    await expect(storage.load('document1')).resolves.toEqual(document1);
    await expect(storage.load('document2')).resolves.toEqual(undefined);
    expect(
      JSON.parse(window.localStorage.getItem('documentCache/documents/lru')!),
    ).toEqual(['document1']);
  });

  it('should delete all documents if none are kept', async () => {
    await pruneDocumentCache([]);

    await expect(storage.load('document0')).resolves.toEqual(undefined);
    await expect(storage.load('document1')).resolves.toEqual(undefined);
    await expect(storage.load('document2')).resolves.toEqual(undefined);
    expect(
      JSON.parse(window.localStorage.getItem('documentCache/documents/lru')!),
    ).toEqual([]);
  });

  it('should remove documents from the LRU keys that are no longer stored', async () => {
    window.localStorage.setItem(
      'documentCache/documents/lru',
      JSON.stringify(['document2', 'document1', 'document0', 'document3']),
    );

    await pruneDocumentCache(['document1']);

    expect(
      JSON.parse(window.localStorage.getItem('documentCache/documents/lru')!),
    ).toEqual(['document1']);
  });

  it('should not fail if pruning is not possible', async () => {
    vi.spyOn(window.localStorage.__proto__, 'getItem').mockImplementation(
      () => {
        throw new Error();
      },
    );

    await expect(pruneDocumentCache(['document1'])).resolves.toBeUndefined();
  });
});
