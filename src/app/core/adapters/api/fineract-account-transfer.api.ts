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
import type {
  AccountTransfer,
  AccountTransferApi,
  TransferParty,
  TransferSelection,
  TransferDraft,
  TransferTemplate,
  TransferChoice,
  TransferAccount,
} from './account-transfer.api';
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

interface TemplatePayload {
  readonly fromOfficeOptions?: Iterable<{ id?: number; name?: string }>;
  readonly toOfficeOptions?: Iterable<{ id?: number; name?: string }>;
  readonly fromAccountTypeOptions?: Iterable<{ id?: number; value?: string }>;
  readonly toAccountTypeOptions?: Iterable<{ id?: number; value?: string }>;
  readonly fromAccountOptions?: Iterable<AccountOptionPayload>;
  readonly toAccountOptions?: Iterable<AccountOptionPayload>;
  readonly transferDate?: string | number[];
}

interface AccountOptionPayload {
  readonly id?: number;
  readonly accountNo?: string | number;
  readonly productName?: string;
  readonly currency?: { readonly code?: string };
}

export function mapTransferTemplate(payload: TemplatePayload): TransferTemplate {
  const offices = (items: TemplatePayload['fromOfficeOptions']): TransferChoice[] =>
    Array.from(items ?? []).flatMap((item) =>
      item.id == null ? [] : [{ id: item.id, name: item.name ?? '' }],
    );
  const types = (items: TemplatePayload['fromAccountTypeOptions']): TransferChoice[] =>
    Array.from(items ?? []).flatMap((item) =>
      item.id == null ? [] : [{ id: item.id, name: item.value ?? '' }],
    );
  const accounts = (items: TemplatePayload['fromAccountOptions']): TransferAccount[] =>
    Array.from(items ?? []).flatMap((item) =>
      item.id == null
        ? []
        : [
            {
              id: item.id,
              accountNo: item.accountNo == null ? '' : String(item.accountNo),
              productName: item.productName ?? '',
              currencyCode: item.currency?.code ?? null,
            },
          ],
    );
  return {
    fromOffices: offices(payload.fromOfficeOptions),
    toOffices: offices(payload.toOfficeOptions),
    fromTypes: types(payload.fromAccountTypeOptions),
    toTypes: types(payload.toAccountTypeOptions),
    fromAccounts: accounts(payload.fromAccountOptions),
    toAccounts: accounts(payload.toAccountOptions),
    date: toIsoFineractDate(payload.transferDate),
  };
}

@Injectable({ providedIn: 'root' })
export class FineractAccountTransferApi implements AccountTransferApi {
  private readonly transfers = inject(AccountTransfersService);

  get(id: number): Observable<AccountTransfer> {
    return this.transfers.getAccounttransfersTransferId(id).pipe(map(mapAccountTransfer));
  }
  template(selection: TransferSelection): Observable<TransferTemplate> {
    const id = (value: string | undefined): number | undefined =>
      value ? Number(value) : undefined;
    return this.transfers
      .getAccounttransfersTemplate(
        id(selection.fromOfficeId),
        id(selection.fromAccountType ? selection.fromClientId : undefined),
        id(
          selection.fromClientId && selection.fromAccountType ? selection.fromAccountId : undefined,
        ),
        id(selection.fromAccountType),
        id(selection.toOfficeId),
        id(selection.toAccountType ? selection.toClientId : undefined),
        id(selection.toClientId && selection.toAccountType ? selection.toAccountId : undefined),
        id(selection.toAccountType),
      )
      .pipe(map((payload) => mapTransferTemplate(payload as TemplatePayload)));
  }

  create(draft: TransferDraft): Observable<void> {
    return this.transfers.postAccounttransfers(draft).pipe(map(() => undefined));
  }
}
