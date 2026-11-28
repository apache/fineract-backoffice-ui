/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { TestBed } from '@angular/core/testing';

import { COARSE_POINTER_QUERY, MOBILE_MEDIA_QUERY, ViewportService } from './viewport.service';

/** A `matchMedia` answering from a table, whose queries can be flipped later. */
function fakeMatchMedia(initial: Record<string, boolean>) {
  const lists = new Map<
    string,
    { matches: boolean; listeners: ((e: { matches: boolean }) => void)[] }
  >();
  const matchMedia = vi.fn((media: string) => {
    const list = {
      matches: initial[media] ?? false,
      listeners: [] as ((e: { matches: boolean }) => void)[],
    };
    lists.set(media, list);
    return {
      get matches() {
        return list.matches;
      },
      addEventListener: (_: string, fn: (e: { matches: boolean }) => void) =>
        list.listeners.push(fn),
      removeEventListener: () => undefined,
    };
  });
  const change = (media: string, matches: boolean) => {
    const list = lists.get(media)!;
    list.matches = matches;
    list.listeners.forEach((fn) => fn({ matches }));
  };
  return { matchMedia, change };
}

describe('ViewportService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reports a touch-first device as a coarse pointer', () => {
    vi.stubGlobal('matchMedia', fakeMatchMedia({ [COARSE_POINTER_QUERY]: true }).matchMedia);

    expect(TestBed.inject(ViewportService).isCoarsePointer()).toBe(true);
  });

  it('reports a mouse as a fine pointer', () => {
    vi.stubGlobal('matchMedia', fakeMatchMedia({ [COARSE_POINTER_QUERY]: false }).matchMedia);

    expect(TestBed.inject(ViewportService).isCoarsePointer()).toBe(false);
  });

  it('follows the pointer when it changes, as on a convertible laptop', () => {
    const media = fakeMatchMedia({ [COARSE_POINTER_QUERY]: false });
    vi.stubGlobal('matchMedia', media.matchMedia);
    const viewport = TestBed.inject(ViewportService);

    media.change(COARSE_POINTER_QUERY, true);

    expect(viewport.isCoarsePointer()).toBe(true);
  });

  it('answers pointer and width separately: a wide tablet is coarse but not narrow', () => {
    vi.stubGlobal(
      'matchMedia',
      fakeMatchMedia({ [COARSE_POINTER_QUERY]: true, [MOBILE_MEDIA_QUERY]: false }).matchMedia,
    );
    const viewport = TestBed.inject(ViewportService);

    expect(viewport.isCoarsePointer()).toBe(true);
    expect(viewport.isMobile()).toBe(false);
  });

  it('reads false for both when matchMedia is unavailable, rather than throwing', () => {
    vi.stubGlobal('matchMedia', undefined);
    const viewport = TestBed.inject(ViewportService);

    expect(viewport.isCoarsePointer()).toBe(false);
    expect(viewport.isMobile()).toBe(false);
  });
});
