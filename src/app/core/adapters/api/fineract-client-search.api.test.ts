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
import { ClientService } from '../../../api';
import type { ClientMatches } from './client-search.api';
import { FineractClientSearchApi } from './fineract-client-search.api';

describe('client search adapter', () => {
  const getClients = vi.fn();
  const search = (term: string): ClientMatches | undefined => {
    let result: ClientMatches | undefined;
    TestBed.inject(FineractClientSearchApi)
      .search(3, term)
      .subscribe((matches) => (result = matches));
    return result;
  };

  beforeEach(() => {
    getClients.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: ClientService, useValue: { getClients } }],
    });
  });

  it('asks for one page of the office and reports how many clients match in all', () => {
    getClients.mockReturnValue(
      of({
        totalFilteredRecords: 57,
        pageItems: [{ id: 11, displayName: 'Asha Rao', accountNo: '000011' }],
      }),
    );

    expect(search('Asha')).toEqual({
      total: 57,
      clients: [{ id: 11, name: 'Asha Rao', accountNumber: '000011' }],
    });
    // Signature: officeId, externalId, displayName, firstName, lastName, status, underHierarchy,
    // offset, limit
    expect(getClients.mock.calls[0]).toEqual([
      3,
      undefined,
      'Asha',
      undefined,
      undefined,
      undefined,
      undefined,
      0,
      20,
    ]);
  });

  it('sends no name filter for an empty term and accepts an empty answer', () => {
    getClients.mockReturnValue(of({}));
    expect(search('')).toEqual({ total: 0, clients: [] });
    expect(getClients.mock.calls[0][2]).toBeUndefined();
  });
});
