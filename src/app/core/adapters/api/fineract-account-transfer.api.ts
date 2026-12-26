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
import { map, of, switchMap, type Observable } from 'rxjs';
import {
  AccountTransfersService,
  LoansService,
  type GetAccountTransfersPageItems,
  type GetAccountTransfersTemplateRefundByTransferResponse,
} from '../../../api';
import type {
  AccountTransfer,
  AccountTransferApi,
  TransferParty,
  LoanRefundDraft,
  LoanRefundTemplate,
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

type RefundPayload = Omit<
  GetAccountTransfersTemplateRefundByTransferResponse,
  'transferAmount' | 'transferDate' | 'toAccountOptions' | 'fromAccount'
> & {
  readonly fromAccount?: { readonly id?: number; readonly accountNo?: string | number };
  readonly transferAmount?: number | string;
  readonly transferDate?: string | number[];
  readonly toAccountOptions?: readonly {
    readonly id?: number;
    readonly accountNo?: string;
    readonly clientId?: number;
    readonly currency?: { readonly code?: string };
  }[];
};

export function mapLoanRefund(
  payload: RefundPayload,
  loanId: number,
  clientId: number,
): LoanRefundTemplate {
  const date = toIsoFineractDate(payload.transferDate);
  const currency = payload.currency?.code;
  const available = Number(payload.transferAmount);
  if (
    payload.fromAccount?.id !== loanId ||
    payload.fromClient?.id !== clientId ||
    payload.toClient?.id !== clientId ||
    !payload.fromOffice?.id ||
    !currency ||
    !date ||
    !Number.isFinite(available) ||
    available < 0
  ) {
    throw new Error('Incomplete loan refund template');
  }
  return {
    loanId,
    clientId,
    officeId: payload.fromOffice.id,
    accountNo: String(payload.fromAccount.accountNo ?? loanId),
    clientName: payload.fromClient.displayName ?? '',
    currencyCode: currency,
    decimalPlaces: payload.currency?.decimalPlaces ?? 2,
    available,
    date,
    accounts: (payload.toAccountOptions ?? [])
      .filter(
        (account) =>
          account.id != null &&
          account.clientId === clientId &&
          account.currency?.code === currency,
      )
      .map((account) => ({ id: account.id!, accountNo: account.accountNo ?? String(account.id) })),
  };
}

@Injectable({ providedIn: 'root' })
export class FineractAccountTransferApi implements AccountTransferApi {
  private readonly transfers = inject(AccountTransfersService);
  private readonly loans = inject(LoansService);

  get(id: number): Observable<AccountTransfer> {
    return this.transfers.getAccounttransfersTransferId(id).pipe(map(mapAccountTransfer));
  }

  refundTemplate(loanId: number): Observable<LoanRefundTemplate | null> {
    return this.loans.getLoansLoanId(loanId).pipe(
      switchMap((loan) => {
        if (!loan.status?.active || loan.clientId == null) return of(null);
        const clientId = loan.clientId;
        return this.transfers
          .getAccounttransfersTemplateRefundByTransfer(
            undefined,
            clientId,
            loanId,
            1,
            undefined,
            clientId,
            undefined,
            2,
          )
          .pipe(
            map((payload) => mapLoanRefund(payload as unknown as RefundPayload, loanId, clientId)),
          );
      }),
    );
  }

  refund(draft: LoanRefundDraft): Observable<void> {
    return this.transfers
      .postAccounttransfersRefundByTransfer({
        fromAccountId: String(draft.template.loanId),
        fromAccountType: '1',
        fromClientId: String(draft.template.clientId),
        fromOfficeId: String(draft.template.officeId),
        toAccountId: String(draft.savingsId),
        toAccountType: '2',
        toClientId: String(draft.template.clientId),
        toOfficeId: String(draft.template.officeId),
        transferAmount: String(draft.amount),
        transferDate: draft.date,
        transferDescription: draft.description,
        dateFormat: 'yyyy-MM-dd',
        locale: 'en',
      })
      .pipe(map(() => undefined));
  }
}
