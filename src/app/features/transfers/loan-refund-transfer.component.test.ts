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
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import {
  ACCOUNT_TRANSFER_API,
  type LoanRefundTemplate,
} from '../../core/adapters/api/account-transfer.api';
import { NotificationService } from '../../core/services/notification.service';
import { provideFakeAdapters } from '../../testing/adapters';
import { provideIonicTesting } from '../../testing/ionic-testing';
import { LOANS_ROUTES } from '../loans/loans.routes';
import { authGuard } from '../../core/guards/auth.guard';
import { permissionGuard } from '../../core/guards/permission.guard';
import { LoanRefundTransferComponent } from './loan-refund-transfer.component';

const template: LoanRefundTemplate = {
  loanId: 7,
  accountNo: '000007',
  clientId: 3,
  clientName: 'Alice',
  officeId: 1,
  currencyCode: 'USD',
  decimalPlaces: 2,
  available: 200,
  date: '2026-12-26',
  accounts: [{ id: 8, accountNo: '000008' }],
};

describe('LoanRefundTransferComponent', () => {
  const params = new BehaviorSubject(convertToParamMap({ loanId: '7' }));
  const api = { refundTemplate: vi.fn(), refund: vi.fn() };
  beforeEach(() => {
    params.next(convertToParamMap({ loanId: '7' }));
    api.refundTemplate.mockReset().mockReturnValue(of(template));
    api.refund.mockReset().mockReturnValue(of(undefined));
    TestBed.configureTestingModule({
      imports: [LoanRefundTransferComponent],
      providers: [
        provideRouter([]),
        provideIonicTesting(),
        ...provideFakeAdapters().providers,
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        { provide: ACCOUNT_TRANSFER_API, useValue: api },
        { provide: NotificationService, useValue: { success: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  function render() {
    const f = TestBed.createComponent(LoanRefundTransferComponent);
    f.detectChanges();
    return f;
  }
  function fill(c: LoanRefundTransferComponent) {
    c.form.setValue({
      savingsId: 8,
      amount: 100,
      date: '2026-12-26',
      description: ' Advance refund ',
    });
  }
  it('uses template defaults without selecting an account', () => {
    const f = render();
    expect(api.refundTemplate).toHaveBeenCalledWith(7);
    expect(f.componentInstance.form.getRawValue()).toEqual({
      savingsId: null,
      amount: 200,
      date: '2026-12-26',
      description: '',
    });
    expect(f.nativeElement.querySelector('[data-testid="refund-available"]').textContent).toContain(
      '200.00 USD',
    );
  });
  it('requires review, sends once while pending and returns to the loan after success', () => {
    const pending = new Subject<void>();
    api.refund.mockReturnValue(pending);
    const f = render();
    const c = f.componentInstance;
    fill(c);
    c.confirm();
    expect(api.refund).not.toHaveBeenCalled();
    c.review();
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid="refund-review"]')).not.toBeNull();
    c.confirm();
    c.confirm();
    expect(api.refund).toHaveBeenCalledTimes(1);
    expect(api.refund).toHaveBeenCalledWith({
      template,
      savingsId: 8,
      amount: 100,
      date: '2026-12-26',
      description: 'Advance refund',
    });
    pending.next();
    pending.complete();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/loans/view', 7]);
  });
  it('rejects invalid amount, precision, destination, description and future date', () => {
    const c = render().componentInstance;
    for (const amount of [0, -1, 201, Number.NaN, Infinity, 1.001]) {
      fill(c);
      c.form.controls.amount.setValue(amount);
      c.review();
      expect(c.reviewing()).toBe(false);
    }
    fill(c);
    c.form.controls.savingsId.setValue(999);
    c.review();
    expect(c.reviewing()).toBe(false);
    fill(c);
    c.form.controls.description.setValue(' '.repeat(3));
    c.review();
    expect(c.reviewing()).toBe(false);
    fill(c);
    c.form.controls.date.setValue('2026-12-27');
    c.review();
    expect(c.reviewing()).toBe(false);
    fill(c);
    c.form.controls.amount.setValue(199.99);
    c.review();
    expect(c.reviewing()).toBe(true);
    expect(api.refund).not.toHaveBeenCalled();
  });
  it('renders no form for an ineligible loan, zero advance or missing savings', () => {
    for (const value of [null, { ...template, available: 0 }, { ...template, accounts: [] }]) {
      api.refundTemplate.mockReturnValue(of(value));
      const f = render();
      expect(f.nativeElement.querySelector('form')).toBeNull();
      f.destroy();
    }
  });
  it('requires refreshed balances and renewed selection after a refused or uncertain save', () => {
    api.refund.mockReturnValue(throwError(() => new Error('balance changed')));
    const f = render();
    const c = f.componentInstance;
    fill(c);
    c.review();
    c.confirm();
    f.detectChanges();
    expect(c.saveFailed()).toBe(true);
    expect(f.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
    c.review();
    c.confirm();
    expect(api.refund).toHaveBeenCalledTimes(1);
    api.refundTemplate.mockReturnValue(of({ ...template, available: 50 }));
    c.refresh();
    expect(c.saveFailed()).toBe(false);
    expect(c.form.controls.amount.value).toBe(50);
    expect(c.form.controls.savingsId.value).toBeNull();
  });
  it('recovers from a load failure without posting', () => {
    api.refundTemplate.mockReturnValue(throwError(() => new Error('offline')));
    const c = render().componentInstance;
    expect(c.loadFailed()).toBe(true);
    api.refundTemplate.mockReturnValue(of(template));
    c.refresh();
    expect(c.loadFailed()).toBe(false);
    expect(api.refund).not.toHaveBeenCalled();
  });
  it('cancels stale loads on a route change and rejects invalid deep links', () => {
    const stale = new Subject<LoanRefundTemplate>();
    api.refundTemplate.mockReturnValueOnce(stale);
    const c = render().componentInstance;
    const newer = { ...template, loanId: 9 };
    api.refundTemplate.mockReturnValue(of(newer));
    params.next(convertToParamMap({ loanId: '9' }));
    stale.next(template);
    expect(c.loanId()).toBe(9);
    expect(c.template()).toEqual(newer);
    api.refundTemplate.mockClear();
    params.next(convertToParamMap({ loanId: 'bad' }));
    expect(c.loadFailed()).toBe(true);
    expect(api.refundTemplate).not.toHaveBeenCalled();
  });
  it('guards read and refund permissions on the route', () => {
    const route = LOANS_ROUTES.find((r) => r.path === ':loanId/refund-by-transfer');
    expect(route?.canActivate).toEqual([authGuard, permissionGuard]);
    expect(route?.data).toEqual({
      permissions: ['READ_LOAN', 'READ_ACCOUNTTRANSFER', 'REFUNDBYTRANSFER_ACCOUNTTRANSFER'],
      permissionsMatchAll: true,
    });
  });
});
