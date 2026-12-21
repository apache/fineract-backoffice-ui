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

import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, of, switchMap } from 'rxjs';
import { TranslatePipe } from '../../core/adapters';
import {
  ACCOUNT_TRANSFER_API,
  type AccountTransfer,
} from '../../core/adapters/api/account-transfer.api';
import { ButtonComponent } from '../../ui/button/button.component';
import { CardComponent } from '../../ui/card/card.component';

@Component({
  selector: 'app-account-transfer-detail',
  standalone: true,
  imports: [TranslatePipe, DatePipe, DecimalPipe, ButtonComponent, CardComponent],
  template: `
    <app-card heading="TRANSFERS.DETAILS_TITLE" data-testid="transfer-details">
      <app-button type="button" emphasis="quiet" [link]="['/transfers/history']">
        {{ 'COMMON.BACK' | appTranslate }}
      </app-button>
      @if (isLoading()) {
        <p role="status">{{ 'COMMON.LOADING' | appTranslate }}</p>
      } @else if (hasError()) {
        <p role="alert">{{ 'TRANSFERS.DETAILS_LOAD_ERROR' | appTranslate }}</p>
      } @else if (transfer(); as item) {
        <dl>
          <dt>{{ 'TRANSFERS.ID' | appTranslate }}</dt>
          <dd>{{ item.id }}</dd>
          <dt>{{ 'TRANSFERS.AMOUNT' | appTranslate }}</dt>
          <dd data-testid="transfer-amount">
            {{ item.amount === null ? '—' : (item.amount | number: amountFormat(item)) }}
            {{ item.currencyCode }}
          </dd>
          <dt>{{ 'TRANSFERS.DATE' | appTranslate }}</dt>
          <dd>{{ (item.date | date: 'mediumDate') ?? '—' }}</dd>
          <dt>{{ 'TRANSFERS.DESCRIPTION' | appTranslate }}</dt>
          <dd>{{ item.description ?? '—' }}</dd>
          <dt>{{ 'COMMON.REVERSED' | appTranslate }}</dt>
          <dd>{{ reversedLabel(item) | appTranslate }}</dd>
        </dl>
        <div class="parties">
          @for (side of sides; track side.key) {
            <section [attr.data-testid]="'transfer-' + side.key">
              <h2>{{ side.label | appTranslate }}</h2>
              <dl>
                <dt>{{ 'COMMON.ACCOUNT_NO' | appTranslate }}</dt>
                <dd>{{ item[side.key].accountNumber ?? '—' }}</dd>
                <dt>{{ 'TRANSFERS.ACCOUNT_TYPE' | appTranslate }}</dt>
                <dd>{{ item[side.key].accountType ?? '—' }}</dd>
                <dt>{{ 'COMMON.CLIENT' | appTranslate }}</dt>
                <dd>{{ item[side.key].clientName ?? '—' }}</dd>
                <dt>{{ 'COMMON.OFFICE' | appTranslate }}</dt>
                <dd>{{ item[side.key].officeName ?? '—' }}</dd>
              </dl>
            </section>
          }
        </div>
      }
    </app-card>
  `,
  styles: [
    `
      :host {
        display: block;
        padding: 1rem;
      }
      dl {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
        gap: 0.75rem 1rem;
      }
      dt {
        font-weight: 600;
      }
      dd {
        margin: 0;
        overflow-wrap: anywhere;
        white-space: pre-wrap;
      }
      .parties {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
        gap: 1rem;
      }
      h2 {
        font-size: 1.1rem;
      }
    `,
  ],
})
export class AccountTransferDetailComponent implements OnInit {
  readonly transfer = signal<AccountTransfer | null>(null);
  readonly isLoading = signal(true);
  readonly hasError = signal(false);
  readonly sides = [
    { key: 'from', label: 'TRANSFERS.FROM_ACCOUNT' },
    { key: 'to', label: 'TRANSFERS.TO_ACCOUNT' },
  ] as const;
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ACCOUNT_TRANSFER_API);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        switchMap((params) => {
          this.transfer.set(null);
          this.hasError.set(false);
          this.isLoading.set(true);
          const rawId = params.get('id');
          const id = Number(rawId);
          if (!rawId || !/^\d+$/.test(rawId) || !Number.isSafeInteger(id) || id <= 0) {
            return of(null);
          }
          return this.api.get(id).pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((transfer) => {
        this.transfer.set(transfer);
        this.hasError.set(transfer === null);
        this.isLoading.set(false);
      });
  }

  reversedLabel(transfer: AccountTransfer): string {
    if (transfer.reversed === null) return 'COMMON.NOT_SET';
    return transfer.reversed ? 'COMMON.YES' : 'COMMON.NO';
  }

  amountFormat(transfer: AccountTransfer): string {
    return `1.${transfer.decimalPlaces}-${transfer.decimalPlaces}`;
  }
}
