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

import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideFakeAdapters } from '../../testing/adapters';
import { provideTranslateTesting } from '../../testing/i18n-testing';
import { AccountTransfersListComponent } from './account-transfers-list.component';
import { StandingInstructionHistoryComponent } from './standing-instruction-history.component';
import { StandingInstructionsListComponent } from './standing-instructions-list.component';

const RECORDS = Array.from({ length: 15 }, (_, i) => ({ id: i + 1 }));

const LISTS: [string, Type<unknown>, string, string][] = [
  ['accounttransfers', AccountTransfersListComponent, 'id', 'DESC'],
  ['standinginstructions', StandingInstructionsListComponent, 'id', 'ASC'],
  ['standinginstructionrunhistory', StandingInstructionHistoryComponent, 'atsih.id', 'DESC'],
];

describe.each(LISTS)('%s list paging', (path, component, orderBy, sortOrder) => {
  function render() {
    TestBed.configureTestingModule({
      imports: [component],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ...provideFakeAdapters().providers,
        provideTranslateTesting(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    const request = () => http.expectOne((req) => req.url.endsWith(`/${path}`));
    return {
      request,
      /** Answers like the platform, which sends ten rows when it is given no limit. */
      answer: (req: TestRequest) => {
        const offset = Number(req.request.params.get('offset') ?? 0);
        const limit = Number(req.request.params.get('limit') ?? 10);
        req.flush({
          totalFilteredRecords: RECORDS.length,
          pageItems: RECORDS.slice(offset, offset + limit),
        });
        fixture.detectChanges();
      },
      fail: (req: TestRequest) => {
        req.flush(null, { status: 500, statusText: 'Server Error' });
        fixture.detectChanges();
      },
      press: (button: string) => {
        host.querySelector<HTMLElement>(`[data-testid="${CSS.escape(button)}"]`)!.click();
        fixture.detectChanges();
      },
      rows: () => host.querySelectorAll('tbody tr').length,
    };
  }

  it('reaches the records after the first page', () => {
    const { request, answer, press, rows } = render();
    answer(request());
    expect(rows()).toBe(10);

    press('paginator-next');
    const second = request();
    const { params } = second.request;
    expect(params.get('offset')).toBe('10');
    expect(params.get('limit')).toBe('10');
    expect(params.get('orderBy')).toBe(orderBy);
    expect(params.get('sortOrder')).toBe(sortOrder);
    answer(second);
    expect(rows()).toBe(5);
  });

  it('retries the page that failed to load', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { request, answer, fail, press, rows } = render();
    answer(request());
    press('paginator-next');
    fail(request());
    expect(rows()).toBe(0);

    press('data-table-retry');
    answer(request());
    expect(rows()).toBe(5);
  });

  it('drops the request for a page that was left before it loaded', () => {
    const { request, answer, press, rows } = render();
    answer(request());
    press('paginator-next');
    const left = request();
    press('paginator-previous');
    expect(left.cancelled).toBe(true);
    answer(request());
    expect(rows()).toBe(10);
  });
});
