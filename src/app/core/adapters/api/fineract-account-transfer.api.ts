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

import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { AccountTransfersService, type GetAccountTransfersPageItems } from '../../../api';
import type { AccountTransfer, AccountTransferApi, TransferParty } from './account-transfer.api';
import { toIsoFineractDate } from './fineract-date';

// Fineract sends array dates, string account numbers and enum values omitted by the spec.
type TransferPayload = Omit<
  GetAccountTransfersPageItems,
  'transferDate' | 'fromAccount' | 'toAccount' | 'fromAccountType' | 'toAccountType'
> & {
  readonly fromAccountType?: { readonly value?: string; readonly description?: string };
  readonly toAccountType?: { readonly value?: string; readonly description?: string };
  readonly transferDate?: string | number[];
  readonly fromAccount?: { readonly id?: number; readonly accountNo?: string | number };
  readonly toAccount?: { readonly id?: number; readonly accountNo?: string | number };
};

export function mapAccountTransfer(payload: TransferPayload): AccountTransfer {
  if (payload.id == null) throw new Error('Fineract returned an account transfer with no id');
  return {
    id: payload.id,
    amount: payload.transferAmount ?? null,
    currencyCode: payload.currency?.code ?? null,
    decimalPlaces: payload.currency?.decimalPlaces ?? 2,
    date: toIsoFineractDate(payload.transferDate),
    description: payload.transferDescription ?? null,
    reversed: payload.reversed ?? null,
    from: mapParty(
      payload.fromAccount,
      payload.fromAccountType,
      payload.fromClient,
      payload.fromOffice,
    ),
    to: mapParty(payload.toAccount, payload.toAccountType, payload.toClient, payload.toOffice),
  };
}

function mapParty(
  account: TransferPayload['fromAccount'],
  accountType: TransferPayload['fromAccountType'],
  client: { readonly displayName?: string } | undefined,
  office: { readonly name?: string } | undefined,
): TransferParty {
  return {
    accountNumber: account?.accountNo == null ? null : String(account.accountNo),
    accountType: accountType?.value ?? accountType?.description ?? null,
    clientName: client?.displayName ?? null,
    officeName: office?.name ?? null,
  };
}

@Injectable({ providedIn: 'root' })
export class FineractAccountTransferApi implements AccountTransferApi {
  private readonly transfers = inject(AccountTransfersService);

  get(id: number): Observable<AccountTransfer> {
    return this.transfers.getAccounttransfersTransferId(id).pipe(map(mapAccountTransfer));
  }
}
