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

import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonCol,
  IonGrid,
  IonInput,
  IonItem,
  IonLabel,
  IonNote,
  IonRow,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTextarea,
} from '@ionic/angular/standalone';
import {
  CashierCurrency,
  CashTransactionDraft,
  TELLER_API,
  TranslatePipe,
} from '../../../core/adapters';
import { PlatformDateService } from '../../../core/services/platform-date.service';
import { DateFieldComponent } from '../../../ui/date-field/date-field.component';

/**
 * Which side of the vault the transaction moves cash to.
 *
 * The two Fineract commands take an identical payload and differ only in direction, so they
 * share this form rather than duplicating it. The value is the last URL segment, which keeps
 * the two reachable as distinct routes — an allocation and a settlement are separate entries
 * in the cashier's ledger and each deserves its own address.
 */
export type CashierTransactionCommand = 'allocate' | 'settle';

@Component({
  selector: 'app-cashier-transaction-form',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    DateFieldComponent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonGrid,
    IonRow,
    IonCol,
    IonItem,
    IonLabel,
    IonInput,
    IonNote,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonButton,
    IonSpinner,
  ],
  template: `
    <div class="form-container">
      <ion-card>
        <ion-card-header>
          <ion-card-title data-testid="cashier-txn-title">
            {{ titleKey() | appTranslate }}
          </ion-card-title>
          @if (cashierName()) {
            <ion-note data-testid="cashier-txn-subtitle">
              {{ cashierName() }} &middot; {{ tellerName() }}
            </ion-note>
          }
        </ion-card-header>

        <ion-card-content>
          <form #txnForm="ngForm" (ngSubmit)="onSubmit()" class="cashier-txn-form">
            <ion-grid class="ion-no-padding">
              <ion-row>
                <ion-col size="12" size-md="6">
                  <ion-item fill="outline">
                    <ion-label position="stacked">{{ 'COMMON.CURRENCY' | appTranslate }}</ion-label>
                    <ion-select
                      [attr.aria-label]="'COMMON.CURRENCY' | appTranslate"
                      interface="popover"
                      name="currencyCode"
                      [(ngModel)]="currencyCode"
                      required
                      id="cashier-txn-currency-select"
                      data-testid="cashier-txn-currency-select"
                    >
                      @for (currency of currencies(); track currency.code) {
                        <ion-select-option [value]="currency.code">
                          {{ currency.label }}
                        </ion-select-option>
                      }
                    </ion-select>
                  </ion-item>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <ion-item fill="outline">
                    <ion-label position="stacked">{{ 'COMMON.AMOUNT' | appTranslate }}</ion-label>
                    <ion-input
                      [attr.aria-label]="'COMMON.AMOUNT' | appTranslate"
                      type="number"
                      name="txnAmount"
                      [(ngModel)]="txnAmount"
                      required
                      min="0"
                      id="cashier-txn-amount-input"
                      data-testid="cashier-txn-amount-input"
                    ></ion-input>
                  </ion-item>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-date-field
                    label="COMMON.DATE"
                    pickerId="cashier-txn-date-picker"
                    name="txnDate"
                    [ngModel]="txnDate()"
                    (ngModelChange)="pickedDate.set($event)"
                  ></app-date-field>
                </ion-col>

                <ion-col size="12">
                  <ion-item fill="outline" class="full-width">
                    <ion-label position="stacked">{{ 'COMMON.NOTE' | appTranslate }}</ion-label>
                    <ion-textarea
                      [attr.aria-label]="'COMMON.NOTE' | appTranslate"
                      name="txnNote"
                      [(ngModel)]="txnNote"
                      rows="2"
                      id="cashier-txn-note-textarea"
                      data-testid="cashier-txn-note-textarea"
                    ></ion-textarea>
                  </ion-item>
                </ion-col>
              </ion-row>
            </ion-grid>

            <div class="form-actions">
              <ion-button
                fill="clear"
                color="medium"
                type="button"
                (click)="onCancel()"
                [disabled]="isSaving()"
                id="cashier-txn-cancel-btn"
                data-testid="cashier-txn-cancel-btn"
              >
                {{ 'COMMON.CANCEL' | appTranslate }}
              </ion-button>
              <ion-button
                color="primary"
                type="submit"
                [disabled]="txnForm.invalid || isSaving()"
                id="cashier-txn-submit-btn"
                data-testid="cashier-txn-submit-btn"
              >
                @if (isSaving()) {
                  <ion-spinner name="crescent" slot="start"></ion-spinner>
                  {{ 'COMMON.SAVING' | appTranslate }}
                } @else {
                  {{ submitLabelKey() | appTranslate }}
                }
              </ion-button>
            </div>
          </form>
        </ion-card-content>
      </ion-card>
    </div>
  `,
})
export class CashierTransactionFormComponent {
  private readonly tellerApi = inject(TELLER_API);
  private readonly platformDate = inject(PlatformDateService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly tellerId = signal(0);
  private readonly cashierId = signal(0);
  private readonly command = signal<CashierTransactionCommand>('allocate');

  readonly isSaving = signal(false);
  readonly currencies = signal<CashierCurrency[]>([]);
  readonly cashierName = signal('');
  readonly tellerName = signal('');

  readonly titleKey = computed(() =>
    this.command() === 'settle' ? 'TELLERS.SETTLE_CASH' : 'TELLERS.ALLOCATE_CASH',
  );
  readonly submitLabelKey = computed(() =>
    this.command() === 'settle' ? 'TELLERS.SETTLE' : 'TELLERS.ALLOCATE',
  );

  currencyCode = '';
  txnAmount: number | null = null;
  txnNote = '';

  /** The day the user picked, or `null` while the default stands. */
  readonly pickedDate = signal<string | null>(null);
  /**
   * The day to record the cash movement on, as `YYYY-MM-DD`.
   *
   * Defaults to the platform's today, not the browser's. Fineract posts the journal entries on
   * whatever day it is sent, so a wrong default is not refused, it is booked.
   */
  readonly txnDate = computed(() => this.pickedDate() ?? this.platformDate.today());

  constructor() {
    // Reads the business date, if one governs; `txnDate` follows it.
    this.platformDate.resolveToday().pipe(takeUntilDestroyed()).subscribe();
    this.route.params.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.tellerId.set(+params['tellerId']);
      this.cashierId.set(+params['cashierId']);
      this.command.set(params['command'] === 'settle' ? 'settle' : 'allocate');
      this.loadTemplate();
    });
  }

  /**
   * Loads the currencies this cashier may transact in, and who they are.
   *
   * The currency list is not the organisation's full set: Fineract scopes it to the teller's
   * office, and posting a code outside it is rejected. Reading it from the template is what
   * keeps the dropdown from offering a choice the submit would refuse.
   */
  private loadTemplate(): void {
    this.tellerApi.cashierTransactionTemplate(this.tellerId(), this.cashierId()).subscribe({
      next: (template) => {
        const options = template.currencies;
        this.currencies.set(options);
        this.cashierName.set(template.cashierName);
        this.tellerName.set(template.tellerName);
        // Preselect when there is no decision to make. Leaving a single-option dropdown empty
        // makes the form invalid for a field the user cannot meaningfully change.
        if (options.length === 1) this.currencyCode = options[0].code;
      },
      error: () => this.currencies.set([]),
    });
  }

  onSubmit(): void {
    this.isSaving.set(true);

    // The contract owns the wire format: Fineract parses `txnDate` strictly against the padded
    // `dd` in its own format, so the date is only ever sent as the adapter writes it.
    const draft: CashTransactionDraft = {
      currencyCode: this.currencyCode,
      amount: Number(this.txnAmount),
      date: this.txnDate(),
      note: this.txnNote,
    };

    const request =
      this.command() === 'settle'
        ? this.tellerApi.settleCash(this.tellerId(), this.cashierId(), draft)
        : this.tellerApi.allocateCash(this.tellerId(), this.cashierId(), draft);

    request.subscribe({
      next: () => this.navigateToTransactions(),
      error: () => this.isSaving.set(false),
    });
  }

  onCancel(): void {
    this.navigateToTransactions();
  }

  private navigateToTransactions(): void {
    void this.router.navigate([
      '/tellers',
      this.tellerId(),
      'cashiers',
      this.cashierId(),
      'transactions',
    ]);
  }
}
