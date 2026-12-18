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

import { getEnvironment } from '@matrix-widget-toolkit/mui';
import { describe, expect, it, vi } from 'vitest';
import { isDocumentCacheEnabled } from './isDocumentCacheEnabled';

vi.mock('@matrix-widget-toolkit/mui', async () => ({
  ...(await vi.importActual<typeof import('@matrix-widget-toolkit/mui')>(
    '@matrix-widget-toolkit/mui',
  )),
  getEnvironment: vi.fn(),
}));

function mockDocumentCacheEnvironment(value: string | undefined) {
  vi.mocked(getEnvironment).mockImplementation((name, defaultValue) =>
    name === 'REACT_APP_DOCUMENT_CACHE' && value !== undefined
      ? value
      : defaultValue,
  );
}

describe('isDocumentCacheEnabled', () => {
  it('should enable the document cache by default', () => {
    mockDocumentCacheEnvironment(undefined);

    expect(isDocumentCacheEnabled()).toBe(true);
  });

  it('should enable the document cache if set to true', () => {
    mockDocumentCacheEnvironment('true');

    expect(isDocumentCacheEnabled()).toBe(true);
  });

  it('should disable the document cache if set to false', () => {
    mockDocumentCacheEnvironment('false');

    expect(isDocumentCacheEnabled()).toBe(false);
  });
});
