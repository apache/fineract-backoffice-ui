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

import { InjectionToken, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { FineractAccountTransferApi } from './fineract-account-transfer.api';

export interface TransferParty {
  readonly accountNumber: string | null;
  readonly accountType: string | null;
  readonly clientName: string | null;
  readonly officeName: string | null;
}

export interface AccountTransfer {
  readonly id: number;
  readonly amount: number | null;
  readonly currencyCode: string | null;
  readonly decimalPlaces: number;
  readonly date: string | null;
  readonly description: string | null;
  readonly reversed: boolean | null;
  readonly from: TransferParty;
  readonly to: TransferParty;
}

export interface LoanRefundTemplate {
  readonly loanId: number;
  readonly accountNo: string;
  readonly clientId: number;
  readonly clientName: string;
  readonly officeId: number;
  readonly currencyCode: string;
  readonly decimalPlaces: number;
  readonly available: number;
  readonly date: string;
  readonly accounts: readonly { readonly id: number; readonly accountNo: string }[];
}

export interface LoanRefundDraft {
  readonly template: LoanRefundTemplate;
  readonly savingsId: number;
  readonly amount: number;
  readonly date: string;
  readonly description: string;
}

export interface AccountTransferApi {
  get(id: number): Observable<AccountTransfer>;
  refundTemplate(loanId: number): Observable<LoanRefundTemplate | null>;
  refund(draft: LoanRefundDraft): Observable<void>;
}

export const ACCOUNT_TRANSFER_API = new InjectionToken<AccountTransferApi>('AccountTransferApi', {
  providedIn: 'root',
  factory: () => inject(FineractAccountTransferApi),
});
