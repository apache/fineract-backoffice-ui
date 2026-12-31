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
import { of } from 'rxjs';
import { GroupsService } from '../../../api';
import { FineractGroupSearchApi } from './fineract-group-search.api';
import type { GroupMatch } from './group-search.api';

describe('group search adapter', () => {
  const getGroups = vi.fn();
  const search = (term: string): readonly GroupMatch[] | undefined => {
    let result: readonly GroupMatch[] | undefined;
    TestBed.inject(FineractGroupSearchApi)
      .search(3, term)
      .subscribe((groups) => (result = groups));
    return result;
  };

  beforeEach(() => {
    getGroups.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: GroupsService, useValue: { getGroups } }],
    });
  });

  it('asks for the groups of one office by name and reads which are active', () => {
    getGroups.mockReturnValue(
      of({
        pageItems: [
          { id: 8, name: 'Riverside', accountNo: '000008', status: { id: 300 } },
          { id: 9, name: 'Riverbank', status: { id: 600 } },
        ],
      }),
    );

    expect(search('River')).toEqual([
      { id: 8, name: 'Riverside', accountNumber: '000008', active: true },
      { id: 9, name: 'Riverbank', accountNumber: null, active: false },
    ]);
    // Signature: officeId, staffId, externalId, name, underHierarchy, paged, offset, limit,
    // orderBy, sortOrder
    expect(getGroups.mock.calls[0]).toEqual([
      3,
      undefined,
      undefined,
      'River',
      undefined,
      true,
      0,
      50,
      'name',
      'ASC',
    ]);
  });

  it('sends no name filter for an empty term and accepts an empty answer', () => {
    getGroups.mockReturnValue(of({}));
    expect(search('')).toEqual([]);
    expect(getGroups.mock.calls[0][3]).toBeUndefined();
  });
});
