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
import { Subject, of, throwError } from 'rxjs';

import { CLIENT_SEARCH_API } from '../../core/adapters/api/client-search.api';
import { ClientSearch, createClientSearch } from './client-search';

describe('createClientSearch', () => {
  const search = vi.fn();
  let clients: ClientSearch;
  const answer = (value: unknown) => search.mockReturnValue(value);
  const labels = () => clients.options().map((option) => option.label);

  beforeEach(() => {
    vi.useFakeTimers();
    search.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: CLIENT_SEARCH_API, useValue: { search } }],
    });
    clients = TestBed.runInInjectionContext(() => createClientSearch());
  });

  afterEach(() => vi.useRealTimers());

  it('offers the clients of the office at once and reports how many match', () => {
    answer(of({ total: 57, clients: [{ id: 11, name: 'Asha Rao', accountNumber: '000011' }] }));
    clients.search('3', '');

    expect(search).toHaveBeenCalledWith(3, '');
    expect(clients.options()).toEqual([{ value: '11', label: 'Asha Rao (000011)' }]);
    expect(clients.total()).toBe(57);
    expect(clients.loading()).toBe(false);
  });

  it('sends one search once typing pauses', () => {
    answer(of({ total: 0, clients: [] }));
    clients.search('3', 'As');
    clients.search('3', ' Asha ');
    expect(clients.loading()).toBe(true);
    vi.advanceTimersByTime(300);

    expect(search.mock.calls).toEqual([[3, 'Asha']]);
  });

  it('never offers the clients of the previous office', () => {
    const first = new Subject<unknown>();
    const second = new Subject<unknown>();
    answer(of({ total: 1, clients: [{ id: 1, name: 'Old office', accountNumber: null }] }));
    clients.search('1', '');
    answer(first);
    clients.search('1', '');
    answer(second);
    clients.search('2', '');
    first.next({ total: 1, clients: [{ id: 1, name: 'Old office', accountNumber: null }] });
    expect(labels()).toEqual([]);

    second.next({ total: 1, clients: [{ id: 2, name: 'New office', accountNumber: null }] });
    expect(labels()).toEqual(['New office']);
  });

  it('keeps working after a search fails', () => {
    answer(throwError(() => new Error('500')));
    clients.search('3', '');
    expect(clients.loading()).toBe(false);

    answer(of({ total: 1, clients: [{ id: 2, name: 'Ravi', accountNumber: null }] }));
    clients.search('3', '');
    expect(labels()).toEqual(['Ravi']);
  });
});
