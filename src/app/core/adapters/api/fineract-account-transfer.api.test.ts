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
import { AccountTransfersService } from '../../../api';
import {
  FineractAccountTransferApi,
  mapAccountTransfer,
  mapTransferTemplate,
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
      providers: [{ provide: AccountTransfersService, useValue: service }],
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
  it('maps actual template account options, currency, types and business date', () => {
    expect(
      mapTransferTemplate({
        fromAccountOptions: [
          { id: 1, accountNo: '00001', productName: 'USD Savings', currency: { code: 'USD' } },
          { accountNo: 'missing-id' },
        ],
        toAccountOptions: new Set([{ id: 2, accountNo: 123 }]),
        fromOfficeOptions: [{ id: 1, name: 'Head Office' }],
        fromAccountTypeOptions: [{ id: 2, value: 'Savings Account' }],
        transferDate: [2026, 12, 24],
      }),
    ).toEqual({
      fromAccounts: [
        { id: 1, accountNo: '00001', productName: 'USD Savings', currencyCode: 'USD' },
      ],
      toAccounts: [{ id: 2, accountNo: '123', productName: '', currencyCode: null }],
      fromOffices: [{ id: 1, name: 'Head Office' }],
      toOffices: [],
      fromTypes: [{ id: 2, name: 'Savings Account' }],
      toTypes: [],
      date: '2026-12-24',
    });
  });

  it('passes the complete context to the template and maps submission at the boundary', () => {
    const service = {
      getAccounttransfersTemplate: vi.fn().mockReturnValue(of({})),
      postAccounttransfers: vi.fn().mockReturnValue(of({ resourceId: 42 })),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: AccountTransfersService, useValue: service }],
    });
    const api = TestBed.inject(FineractAccountTransferApi);
    api
      .template({
        fromOfficeId: '1',
        fromClientId: '2',
        fromAccountId: '3',
        fromAccountType: '2',
        toOfficeId: '4',
        toClientId: '5',
        toAccountId: '6',
        toAccountType: '1',
      })
      .subscribe();
    expect(service.getAccounttransfersTemplate).toHaveBeenCalledWith(1, 2, 3, 2, 4, 5, 6, 1);
    api.template({ fromClientId: '2', toClientId: '5', toAccountId: '6' }).subscribe();
    expect(service.getAccounttransfersTemplate).toHaveBeenLastCalledWith(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    );
    const result = vi.fn();
    api.create({ transferAmount: '100', fromAccountId: '3', toAccountId: '6' }).subscribe(result);
    expect(service.postAccounttransfers).toHaveBeenCalledWith({
      transferAmount: '100',
      fromAccountId: '3',
      toAccountId: '6',
    });
    expect(result).toHaveBeenCalledWith(undefined);
  });
});
