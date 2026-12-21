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
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import {
  ACCOUNT_TRANSFER_API,
  type AccountTransfer,
} from '../../core/adapters/api/account-transfer.api';
import { provideFakeAdapters } from '../../testing/adapters';
import { provideIonicTesting } from '../../testing/ionic-testing';
import { AccountTransferDetailComponent } from './account-transfer-detail.component';
import { TRANSFERS_ROUTES } from './transfers.routes';
import { authGuard } from '../../core/guards/auth.guard';
import { permissionGuard } from '../../core/guards/permission.guard';

const item: AccountTransfer = {
  id: 42,
  amount: 12.345,
  currencyCode: 'KWD',
  decimalPlaces: 3,
  date: '2026-12-21',
  description: '<b>payment</b>',
  reversed: false,
  from: {
    accountNumber: '000001',
    accountType: 'Savings Account',
    clientName: 'Alice',
    officeName: 'Head Office',
  },
  to: {
    accountNumber: '000002',
    accountType: 'Loan Account',
    clientName: 'Bob',
    officeName: 'Branch',
  },
};

describe('AccountTransferDetailComponent', () => {
  const params = new BehaviorSubject(convertToParamMap({ id: '42' }));
  const get = vi.fn();
  beforeEach(() => {
    params.next(convertToParamMap({ id: '42' }));
    get.mockReset().mockReturnValue(of(item));
    TestBed.configureTestingModule({
      imports: [AccountTransferDetailComponent],
      providers: [
        provideRouter([]),
        provideIonicTesting(),
        ...provideFakeAdapters().providers,
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        { provide: ACCOUNT_TRANSFER_API, useValue: { get } },
      ],
    });
  });
  function render() {
    const fixture = TestBed.createComponent(AccountTransferDetailComponent);
    fixture.detectChanges();
    return fixture;
  }
  it('renders both parties, exact precision and escaped descriptions', () => {
    const fixture = render();
    const element = fixture.nativeElement as HTMLElement;
    expect(get).toHaveBeenCalledWith(42);
    expect(element.querySelector('[data-testid="transfer-amount"]')?.textContent).toContain(
      '12.345 KWD',
    );
    expect(element.querySelector('[data-testid="transfer-from"]')?.textContent).toContain('000001');
    expect(element.querySelector('[data-testid="transfer-to"]')?.textContent).toContain('Bob');
    expect(element.textContent).toContain('<b>payment</b>');
    expect(element.querySelector('b')).toBeNull();
  });
  it('displays zero amounts with the currency precision and missing fields as absent', () => {
    get.mockReturnValue(
      of({
        ...item,
        amount: 0,
        decimalPlaces: 0,
        currencyCode: 'JPY',
        date: null,
        reversed: null,
        description: null,
      }),
    );
    const fixture = render();
    expect(
      fixture.nativeElement.querySelector('[data-testid="transfer-amount"]').textContent.trim(),
    ).toBe('0 JPY');
    expect(fixture.nativeElement.textContent).not.toContain('Invalid Date');
    expect(fixture.componentInstance.reversedLabel(fixture.componentInstance.transfer()!)).toBe(
      'COMMON.NOT_SET',
    );
  });
  it('shows loading until the detail request completes', () => {
    const response = new Subject<AccountTransfer>();
    get.mockReturnValue(response);
    const fixture = render();
    expect(fixture.nativeElement.querySelector('[role="status"]')).not.toBeNull();
    response.next(item);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeNull();
  });
  it('shows an error without stale details and can navigate to another transfer', () => {
    const fixture = render();
    get.mockReturnValue(throwError(() => new Error('404')));
    params.next(convertToParamMap({ id: '99' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('000001');
    get.mockReturnValue(of({ ...item, id: 43 }));
    params.next(convertToParamMap({ id: '43' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.transfer()?.id).toBe(43);
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });
  it.each(['0', '-1', 'abc', '1.5', '9007199254740992', ''])(
    'rejects invalid id %s without an API request',
    (id) => {
      params.next(convertToParamMap({ id }));
      const fixture = render();
      expect(get).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
    },
  );
  it('cancels an older request when route parameters change', () => {
    const pending = new Subject<AccountTransfer>();
    get.mockReturnValueOnce(pending);
    const fixture = render();
    get.mockReturnValue(of({ ...item, id: 43 }));
    params.next(convertToParamMap({ id: '43' }));
    pending.next({ ...item, id: 99 });
    expect(fixture.componentInstance.transfer()?.id).toBe(43);
    expect(get).toHaveBeenLastCalledWith(43);
    expect(pending.observed).toBe(false);
  });
  it('protects the detail route with authentication and read permission', () => {
    const route = TRANSFERS_ROUTES.find((entry) => entry.path === 'history/:id');
    expect(route?.canActivate).toEqual([authGuard, permissionGuard]);
    expect(route?.data?.['permissions']).toBe('READ_ACCOUNTTRANSFER');
  });
});
