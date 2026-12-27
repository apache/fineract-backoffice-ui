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
import { of, throwError } from 'rxjs';
import { AccountTransfersService, LoansService } from '../../../api';
import {
  FineractAccountTransferApi,
  mapAccountTransfer,
  mapLoanRefund,
} from './fineract-account-transfer.api';

const payload = {
  id: 42,
  transferAmount: 12.345,
  transferDate: [2026, 12, 21],
  currency: { code: 'KWD', decimalPlaces: 3 },
  reversed: false,
  fromAccount: { id: 1, accountNo: '000001' },
  toAccount: { id: 2, accountNo: '000002' },
  fromAccountType: { value: 'Savings Account' },
  toAccountType: { value: 'Loan Account' },
  fromClient: { displayName: 'Alice' },
  toClient: { displayName: 'Bob' },
  fromOffice: { name: 'Head Office' },
  toOffice: { name: 'Branch' },
  transferDescription: 'Loan payment',
};

describe('account transfer adapter', () => {
  it('maps dates, precision, parties and zero-prefixed account numbers', () => {
    expect(mapAccountTransfer(payload)).toEqual({
      id: 42,
      amount: 12.345,
      date: '2026-12-21',
      currencyCode: 'KWD',
      decimalPlaces: 3,
      reversed: false,
      description: 'Loan payment',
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
    });
  });
  it('preserves zero amounts, numeric account numbers, ISO dates and reversals', () => {
    const item = mapAccountTransfer({
      id: 7,
      transferAmount: 0,
      transferDate: '2026-12-21',
      reversed: true,
      fromAccount: { accountNo: 123 },
    });
    expect(item.amount).toBe(0);
    expect(item.from.accountNumber).toBe('123');
    expect(item.date).toBe('2026-12-21');
    expect(item.reversed).toBe(true);
  });
  it('keeps missing information absent instead of inventing values', () => {
    const item = mapAccountTransfer({ id: 7 });
    expect(item.amount).toBeNull();
    expect(item.date).toBeNull();
    expect(item.reversed).toBeNull();
    expect(item.from.accountNumber).toBeNull();
    expect(item.currencyCode).toBeNull();
  });
  it('rejects a response without an identity', () => {
    expect(() => mapAccountTransfer({})).toThrow('no id');
  });
  it('calls the generated detail operation and maps its response', () => {
    const service = { getAccounttransfersTransferId: vi.fn().mockReturnValue(of({ id: 42 })) };
    TestBed.configureTestingModule({
      providers: [
        { provide: AccountTransfersService, useValue: service },
        { provide: LoansService, useValue: {} },
      ],
    });
    const api = TestBed.inject(FineractAccountTransferApi);
    const received = vi.fn();
    api.get(42).subscribe(received);
    expect(service.getAccounttransfersTransferId).toHaveBeenCalledWith(42);
    expect(received).toHaveBeenCalledWith(expect.objectContaining({ id: 42 }));
    service.getAccounttransfersTransferId.mockReturnValue(throwError(() => new Error('not found')));
    const error = vi.fn();
    api.get(99).subscribe({ error });
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: 'not found' }));
  });
});

const refundPayload = {
  fromAccount: { id: 7, accountNo: '000007' },
  fromClient: { id: 3, displayName: 'Alice' },
  fromOffice: { id: 1 },
  toClient: { id: 3 },
  currency: { code: 'USD', decimalPlaces: 2 },
  transferDate: [2026, 12, 26],
  transferAmount: '200.000000',
  toAccountOptions: [
    { id: 8, accountNo: '000008', clientId: 3, currency: { code: 'USD' } },
    { id: 9, accountNo: '000009', clientId: 3, currency: { code: 'INR' } },
    { id: 10, accountNo: '000010', clientId: 4, currency: { code: 'USD' } },
  ],
};

describe('loan refund adapter', () => {
  const transfers = {
    getAccounttransfersTemplateRefundByTransfer: vi.fn(),
    postAccounttransfersRefundByTransfer: vi.fn(),
  };
  const loans = { getLoansLoanId: vi.fn() };
  beforeEach(() => {
    vi.clearAllMocks();
    loans.getLoansLoanId.mockReturnValue(of({ status: { active: true }, clientId: 3 }));
    transfers.getAccounttransfersTemplateRefundByTransfer.mockReturnValue(of(refundPayload));
    transfers.postAccounttransfersRefundByTransfer.mockReturnValue(of({ resourceId: 42 }));
    TestBed.configureTestingModule({
      providers: [
        { provide: LoansService, useValue: loans },
        { provide: AccountTransfersService, useValue: transfers },
      ],
    });
  });
  it('maps money and calendar dates and retains only this borrower’s matching savings', () => {
    expect(mapLoanRefund(refundPayload, 7, 3)).toEqual({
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
    });
  });
  it('rejects wrong identities and non-finite amounts', () => {
    expect(() => mapLoanRefund(refundPayload, 99, 3)).toThrow('Incomplete');
    expect(() => mapLoanRefund(refundPayload, 7, 4)).toThrow('Incomplete');
    expect(() => mapLoanRefund({ ...refundPayload, transferAmount: 'NaN' }, 7, 3)).toThrow(
      'Incomplete',
    );
  });
  it('uses authoritative owner and loan-to-savings types in the template request', () => {
    const received = vi.fn();
    TestBed.inject(FineractAccountTransferApi).refundTemplate(7).subscribe(received);
    expect(transfers.getAccounttransfersTemplateRefundByTransfer).toHaveBeenCalledWith(
      undefined,
      3,
      7,
      1,
      undefined,
      3,
      undefined,
      2,
    );
    expect(received).toHaveBeenCalledWith(expect.objectContaining({ available: 200 }));
  });
  it('rejects closed and group-owned loans before requesting a refund template', () => {
    for (const loan of [{ status: { active: false }, clientId: 3 }, { status: { active: true } }]) {
      loans.getLoansLoanId.mockReturnValue(of(loan));
      const received = vi.fn();
      TestBed.inject(FineractAccountTransferApi).refundTemplate(7).subscribe(received);
      expect(received).toHaveBeenCalledWith(null);
    }
    expect(transfers.getAccounttransfersTemplateRefundByTransfer).not.toHaveBeenCalled();
  });
  it('posts the refund command with the same calendar date and propagates refusal without retry', () => {
    const draft = {
      template: mapLoanRefund(refundPayload, 7, 3),
      savingsId: 8,
      amount: 100,
      date: '2026-12-25',
      description: 'refund',
    };
    const api = TestBed.inject(FineractAccountTransferApi);
    api.refund(draft).subscribe();
    expect(transfers.postAccounttransfersRefundByTransfer).toHaveBeenCalledWith({
      fromAccountId: '7',
      fromAccountType: '1',
      fromClientId: '3',
      fromOfficeId: '1',
      toAccountId: '8',
      toAccountType: '2',
      toClientId: '3',
      toOfficeId: '1',
      transferAmount: '100',
      transferDate: '2026-12-25',
      transferDescription: 'refund',
      dateFormat: 'yyyy-MM-dd',
      locale: 'en',
    });
    transfers.postAccounttransfersRefundByTransfer
      .mockClear()
      .mockReturnValue(throwError(() => new Error('balance changed')));
    const error = vi.fn();
    api.refund(draft).subscribe({ error });
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: 'balance changed' }));
    expect(transfers.postAccounttransfersRefundByTransfer).toHaveBeenCalledTimes(1);
  });
});
