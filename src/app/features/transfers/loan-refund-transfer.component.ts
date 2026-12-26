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

import { DecimalPipe } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
  type ValidatorFn,
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, catchError, combineLatest, of, startWith, switchMap } from 'rxjs';
import { I18N, TranslatePipe } from '../../core/adapters';
import {
  ACCOUNT_TRANSFER_API,
  type LoanRefundTemplate,
} from '../../core/adapters/api/account-transfer.api';
import { NotificationService } from '../../core/services/notification.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { CardComponent } from '../../ui/card/card.component';
import { DateFieldComponent } from '../../ui/date-field/date-field.component';
import { NumberFieldComponent } from '../../ui/number-field/number-field.component';
import { SelectFieldComponent } from '../../ui/select-field/select-field.component';

export const refundAmountValidator =
  (template: LoanRefundTemplate): ValidatorFn =>
  (control) => {
    const amount: unknown = control.value;
    if (
      typeof amount !== 'number' ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > template.available
    ) {
      return { refundAmount: true };
    }
    const units = amount * 10 ** template.decimalPlaces;
    return Math.abs(units - Math.round(units)) < 0.000001 ? null : { refundAmount: true };
  };

@Component({
  selector: 'app-loan-refund-transfer',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    DecimalPipe,
    ButtonComponent,
    CardComponent,
    DateFieldComponent,
    NumberFieldComponent,
    SelectFieldComponent,
  ],
  template: `
    <app-card heading="TRANSFERS.REFUND.TITLE" data-testid="loan-refund-transfer">
      <app-button
        type="button"
        emphasis="quiet"
        [link]="['/loans/view', loanId()]"
        [disabled]="saving()"
      >
        {{ 'COMMON.CANCEL' | appTranslate }}
      </app-button>
      @if (loading()) {
        <p role="status">{{ 'COMMON.LOADING' | appTranslate }}</p>
      } @else if (loadFailed()) {
        <p role="alert">{{ 'TRANSFERS.REFUND.LOAD_ERROR' | appTranslate }}</p>
        <app-button type="button" (click)="refresh()">{{
          'COMMON.RETRY' | appTranslate
        }}</app-button>
      } @else if (template(); as item) {
        <p>{{ 'TRANSFERS.REFUND.INTRO' | appTranslate }}</p>
        <dl>
          <dt>{{ 'COMMON.CLIENT' | appTranslate }}</dt>
          <dd>{{ item.clientName }}</dd>
          <dt>{{ 'TRANSFERS.FROM_ACCOUNT' | appTranslate }}</dt>
          <dd>{{ item.accountNo }}</dd>
          <dt>{{ 'TRANSFERS.REFUND.AVAILABLE' | appTranslate }}</dt>
          <dd data-testid="refund-available">
            {{ item.available | number: amountFormat() }} {{ item.currencyCode }}
          </dd>
        </dl>
        @if (item.available <= 0 || item.accounts.length === 0) {
          <p role="status">{{ 'TRANSFERS.REFUND.UNAVAILABLE' | appTranslate }}</p>
        } @else if (saveFailed()) {
          <p role="alert">{{ 'TRANSFERS.REFUND.SAVE_ERROR' | appTranslate }}</p>
          <app-button type="button" (click)="refresh()">{{
            'COMMON.RETRY' | appTranslate
          }}</app-button>
        } @else if (reviewing()) {
          <section data-testid="refund-review" aria-live="polite">
            <h2>{{ 'TRANSFERS.REFUND.REVIEW' | appTranslate }}</h2>
            <dl>
              <dt>{{ 'TRANSFERS.TO_ACCOUNT' | appTranslate }}</dt>
              <dd>{{ selectedAccount() }}</dd>
              <dt>{{ 'TRANSFERS.AMOUNT' | appTranslate }}</dt>
              <dd>
                {{ form.controls.amount.value | number: amountFormat() }} {{ item.currencyCode }}
              </dd>
              <dt>{{ 'TRANSFERS.DATE' | appTranslate }}</dt>
              <dd>{{ form.controls.date.value }}</dd>
              <dt>{{ 'TRANSFERS.DESCRIPTION' | appTranslate }}</dt>
              <dd>{{ form.controls.description.value }}</dd>
            </dl>
            <app-button
              type="button"
              emphasis="quiet"
              [disabled]="saving()"
              (click)="reviewing.set(false)"
            >
              {{ 'COMMON.EDIT' | appTranslate }}
            </app-button>
            <app-button
              type="button"
              [busy]="saving()"
              (click)="confirm()"
              data-testid="refund-confirm"
            >
              {{ 'TRANSFERS.REFUND.CONFIRM' | appTranslate }}
            </app-button>
          </section>
        } @else {
          <form [formGroup]="form" (ngSubmit)="review()">
            <app-select-field
              label="TRANSFERS.TO_ACCOUNT"
              testId="refund-savings"
              [options]="accountOptions()"
              formControlName="savingsId"
              [required]="true"
              [showError]="form.controls.savingsId.touched && form.controls.savingsId.invalid"
            />
            <app-number-field
              label="TRANSFERS.AMOUNT"
              testId="refund-amount"
              formControlName="amount"
              [required]="true"
              [min]="step()"
              [max]="item.available"
              [step]="step()"
              [showError]="form.controls.amount.touched && form.controls.amount.invalid"
              errorKey="TRANSFERS.REFUND.INVALID_AMOUNT"
            />
            <app-date-field
              label="TRANSFERS.DATE"
              testId="refund-date"
              pickerId="loan-refund-date-picker"
              formControlName="date"
              [required]="true"
              [max]="item.date"
              [showError]="form.controls.date.touched && form.controls.date.invalid"
            />
            <label for="refund-description">{{ 'TRANSFERS.DESCRIPTION' | appTranslate }}</label>
            <textarea
              id="refund-description"
              formControlName="description"
              rows="3"
              required
            ></textarea>
            <app-button type="submit" [disabled]="form.invalid" data-testid="refund-review-button">
              {{ 'TRANSFERS.REFUND.REVIEW' | appTranslate }}
            </app-button>
          </form>
        }
      } @else {
        <p role="status">{{ 'TRANSFERS.REFUND.UNAVAILABLE' | appTranslate }}</p>
      }
    </app-card>
  `,
  styles: [
    `
      :host {
        display: block;
        max-width: 48rem;
        margin: 0 auto;
        padding: 1rem;
      }
      dl {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
        gap: 0.5rem 1rem;
      }
      dd {
        margin: 0;
        overflow-wrap: anywhere;
      }
      form {
        display: grid;
        gap: 1rem;
      }
      textarea {
        width: 100%;
        box-sizing: border-box;
        padding: 0.5rem;
        color: inherit;
        background: transparent;
        font: inherit;
        border: 1px solid var(--ion-color-medium);
        border-radius: 0.25rem;
      }
    `,
  ],
})
export class LoanRefundTransferComponent implements OnInit {
  private readonly api = inject(ACCOUNT_TRANSFER_API);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notifications = inject(NotificationService);
  private readonly i18n = inject(I18N);
  private readonly reload = new Subject<void>();
  readonly loanId = signal(0);
  readonly template = signal<LoanRefundTemplate | null>(null);
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly saveFailed = signal(false);
  readonly reviewing = signal(false);
  readonly saving = signal(false);
  readonly accountOptions = computed(
    () =>
      this.template()?.accounts.map((account) => ({
        value: account.id,
        label: account.accountNo,
      })) ?? [],
  );
  readonly amountFormat = computed(
    () => `1.${this.template()?.decimalPlaces ?? 2}-${this.template()?.decimalPlaces ?? 2}`,
  );
  readonly step = computed(() => 10 ** -(this.template()?.decimalPlaces ?? 2));
  readonly form = new FormGroup({
    savingsId: new FormControl<number | null>(null, Validators.required),
    amount: new FormControl<number | null>(null, Validators.required),
    date: new FormControl('', { nonNullable: true, validators: Validators.required }),
    description: new FormControl('', {
      nonNullable: true,
      validators: (control) => (control.value?.trim() ? null : { required: true }),
    }),
  });

  ngOnInit(): void {
    combineLatest([this.route.paramMap, this.reload.pipe(startWith(undefined))])
      .pipe(
        switchMap(([params]) => {
          const id = Number(params.get('loanId'));
          this.loanId.set(id);
          this.loading.set(true);
          this.loadFailed.set(false);
          this.saveFailed.set(false);
          this.reviewing.set(false);
          this.template.set(null);
          this.form.reset();
          if (!Number.isSafeInteger(id) || id <= 0) {
            this.loadFailed.set(true);
            return of(null);
          }
          return this.api.refundTemplate(id).pipe(
            catchError(() => {
              this.loadFailed.set(true);
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((template) => {
        this.template.set(template);
        this.loading.set(false);
        if (!template) return;
        this.form.controls.amount.setValidators([
          Validators.required,
          refundAmountValidator(template),
        ]);
        this.form.controls.date.setValidators([
          Validators.required,
          (control) =>
            /^\d{4}-\d{2}-\d{2}$/.test(control.value) && control.value <= template.date
              ? null
              : { date: true },
        ]);
        this.form.reset({
          savingsId: null,
          amount: template.available,
          date: template.date,
          description: '',
        });
      });
  }

  refresh(): void {
    this.reload.next();
  }

  selectedAccount(): string {
    return (
      this.template()?.accounts.find((account) => account.id === this.form.controls.savingsId.value)
        ?.accountNo ?? ''
    );
  }

  review(): void {
    this.form.markAllAsTouched();
    if (this.canSubmit()) this.reviewing.set(true);
  }

  private canSubmit(): boolean {
    return (
      this.form.valid &&
      !!this.selectedAccount() &&
      !this.loading() &&
      !this.saveFailed() &&
      !this.saving()
    );
  }

  confirm(): void {
    const template = this.template();
    const value = this.form.getRawValue();
    if (
      !template ||
      !this.reviewing() ||
      !this.canSubmit() ||
      value.amount == null ||
      value.savingsId == null
    )
      return;
    this.saving.set(true);
    this.api
      .refund({
        template,
        savingsId: value.savingsId,
        amount: value.amount,
        date: value.date,
        description: value.description.trim(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          void this.notifications.success(this.i18n.translate('TRANSFERS.REFUND.SUCCESS'));
          void this.router.navigate(['/loans/view', template.loanId]);
        },
        error: () => {
          this.saving.set(false);
          this.saveFailed.set(true);
          this.reviewing.set(false);
        },
      });
  }
}
