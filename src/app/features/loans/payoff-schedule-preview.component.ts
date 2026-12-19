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

import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  I18N,
  PAYOFF_SCHEDULE_PREVIEW_API,
  type PayoffFrequencyUnit,
  type PayoffSchedule,
  TranslatePipe,
} from '../../core/adapters';
import { ButtonComponent } from '../../ui/button/button.component';
import { SpinnerComponent } from '../../ui/spinner/spinner.component';
import { DateFieldComponent } from '../../ui/date-field/date-field.component';
import { NumberFieldComponent } from '../../ui/number-field/number-field.component';
import {
  SelectFieldComponent,
  type SelectFieldOption,
} from '../../ui/select-field/select-field.component';
import { toIsoDate } from '../../core/utils/date-formatter';

/** Which of the two mutually exclusive inputs the officer is quoting from. */
type QuoteMode = 'term' | 'fixedPayment';

/** The units the platform accepts, in the order a branch is most likely to want them. */
const FREQUENCY_UNIT_OPTIONS: readonly SelectFieldOption[] = [
  { value: 'MONTHS', label: 'PAYOFF_PREVIEW.UNIT_MONTHS' },
  { value: 'WEEKS', label: 'PAYOFF_PREVIEW.UNIT_WEEKS' },
  { value: 'DAYS', label: 'PAYOFF_PREVIEW.UNIT_DAYS' },
];

/** `daysInMonthType` and `daysInYearType` as the platform enumerates them. */
const DAYS_IN_MONTH_OPTIONS: readonly SelectFieldOption[] = [
  { value: 1, label: 'PAYOFF_PREVIEW.DAYS_ACTUAL' },
  { value: 30, label: 'PAYOFF_PREVIEW.DAYS_30' },
];
const DAYS_IN_YEAR_OPTIONS: readonly SelectFieldOption[] = [
  { value: 1, label: 'PAYOFF_PREVIEW.DAYS_ACTUAL' },
  { value: 360, label: 'PAYOFF_PREVIEW.DAYS_360' },
  { value: 364, label: 'PAYOFF_PREVIEW.DAYS_364' },
  { value: 365, label: 'PAYOFF_PREVIEW.DAYS_365' },
];

/**
 * Quotes a repayment schedule from terms alone, with no loan, client or product behind it.
 *
 * `POST /v1/payoff-schedule-preview` is a pure calculation: it reads nothing and writes nothing,
 * so this screen is reachable with only the `LOAN` read permission and leaves no trace. The point
 * is the counter conversation that happens before an application exists, which until now had no
 * home in this UI.
 *
 * Two things the platform decides, which this screen must not paper over:
 *
 *   - Due dates are **not** moved off holidays or non-working days, so the output is a quotation
 *     and never a loan schedule. The caveat is rendered with the result rather than buried in
 *     help text.
 *   - `term` and `fixedPaymentAmount` are mutually exclusive, and sending both or neither is a
 *     400. The mode toggle makes that structural rather than a validation message: only one of
 *     the two fields exists at a time.
 */
@Component({
  selector: 'app-payoff-schedule-preview',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    DecimalPipe,
    ButtonComponent,
    SpinnerComponent,
    DateFieldComponent,
    NumberFieldComponent,
    SelectFieldComponent,
  ],
  template: `
    <div class="form-container">
      <h1>{{ 'PAYOFF_PREVIEW.TITLE' | appTranslate }}</h1>
      <p class="intro">{{ 'PAYOFF_PREVIEW.INTRO' | appTranslate }}</p>

      <form #quoteForm="ngForm" (ngSubmit)="onCalculate()">
        <section class="card">
          <h2>{{ 'PAYOFF_PREVIEW.TERMS' | appTranslate }}</h2>

          <div class="modes" role="group" [attr.aria-label]="'PAYOFF_PREVIEW.MODE' | appTranslate">
            <button
              type="button"
              data-testid="payoff-mode-term"
              [attr.aria-pressed]="mode() === 'term'"
              (click)="setMode('term')"
            >
              {{ 'PAYOFF_PREVIEW.MODE_TERM' | appTranslate }}
            </button>
            <button
              type="button"
              data-testid="payoff-mode-fixed"
              [attr.aria-pressed]="mode() === 'fixedPayment'"
              (click)="setMode('fixedPayment')"
            >
              {{ 'PAYOFF_PREVIEW.MODE_FIXED' | appTranslate }}
            </button>
          </div>

          <div class="grid">
            <app-number-field
              label="PAYOFF_PREVIEW.AMOUNT"
              name="amount"
              testId="payoff-amount"
              [required]="true"
              [min]="0"
              [ngModel]="amount()"
              (ngModelChange)="amount.set($event)"
            ></app-number-field>

            <app-select-field
              label="PAYOFF_PREVIEW.CURRENCY"
              name="currencyCode"
              testId="payoff-currency"
              [required]="true"
              [options]="currencyOptions()"
              [ngModel]="currencyCode()"
              (ngModelChange)="currencyCode.set($event)"
            ></app-select-field>

            <app-number-field
              label="PAYOFF_PREVIEW.RATE"
              name="rate"
              testId="payoff-rate"
              hint="PAYOFF_PREVIEW.RATE_HINT"
              [required]="true"
              [min]="0"
              [ngModel]="annualNominalInterestRate()"
              (ngModelChange)="annualNominalInterestRate.set($event)"
            ></app-number-field>

            <app-date-field
              label="PAYOFF_PREVIEW.START_DATE"
              pickerId="payoff-start-date-picker"
              name="startDate"
              [ngModel]="startDate()"
              (ngModelChange)="startDate.set($event)"
            ></app-date-field>

            <app-number-field
              label="PAYOFF_PREVIEW.FREQUENCY_COUNT"
              name="frequencyCount"
              testId="payoff-frequency-count"
              [required]="true"
              [min]="1"
              [ngModel]="frequencyCount()"
              (ngModelChange)="frequencyCount.set($event)"
            ></app-number-field>

            <app-select-field
              label="PAYOFF_PREVIEW.FREQUENCY_UNIT"
              name="frequencyUnit"
              testId="payoff-frequency-unit"
              [required]="true"
              [labelsAreKeys]="true"
              [options]="frequencyUnitOptions"
              [ngModel]="frequencyUnit()"
              (ngModelChange)="frequencyUnit.set($event)"
            ></app-select-field>

            @if (mode() === 'term') {
              <app-number-field
                label="PAYOFF_PREVIEW.TERM_COUNT"
                name="termCount"
                testId="payoff-term-count"
                hint="PAYOFF_PREVIEW.TERM_HINT"
                [required]="true"
                [min]="1"
                [ngModel]="termCount()"
                (ngModelChange)="termCount.set($event)"
              ></app-number-field>
            } @else {
              <app-number-field
                label="PAYOFF_PREVIEW.FIXED_PAYMENT"
                name="fixedPaymentAmount"
                testId="payoff-fixed-payment"
                hint="PAYOFF_PREVIEW.FIXED_PAYMENT_HINT"
                [required]="true"
                [min]="0"
                [ngModel]="fixedPaymentAmount()"
                (ngModelChange)="fixedPaymentAmount.set($event)"
              ></app-number-field>
            }

            <app-select-field
              label="PAYOFF_PREVIEW.DAYS_IN_MONTH"
              name="daysInMonthType"
              testId="payoff-days-in-month"
              [labelsAreKeys]="true"
              [options]="daysInMonthOptions"
              [ngModel]="daysInMonthType()"
              (ngModelChange)="daysInMonthType.set($event)"
            ></app-select-field>

            <app-select-field
              label="PAYOFF_PREVIEW.DAYS_IN_YEAR"
              name="daysInYearType"
              testId="payoff-days-in-year"
              [labelsAreKeys]="true"
              [options]="daysInYearOptions"
              [ngModel]="daysInYearType()"
              (ngModelChange)="daysInYearType.set($event)"
            ></app-select-field>

            <app-number-field
              label="PAYOFF_PREVIEW.DECIMAL_PLACES"
              name="decimalPlaces"
              testId="payoff-decimal-places"
              [min]="0"
              [max]="6"
              [ngModel]="decimalPlaces()"
              (ngModelChange)="decimalPlaces.set($event)"
            ></app-number-field>
          </div>

          @if (termMultipleProblem()) {
            <!--
              Checked here because the platform's own refusal for this case reads
              "Failed data validation due to: not.a.multiple.of.frequency.", which does not say
              which two numbers disagree. The rule is arithmetic the form already knows.
            -->
            <p class="field-error" data-testid="payoff-term-multiple-error" aria-live="polite">
              {{ 'PAYOFF_PREVIEW.TERM_NOT_MULTIPLE' | appTranslate }}
            </p>
          }

          <div class="form-actions">
            <app-button
              type="submit"
              data-testid="payoff-calculate"
              [label]="
                (isCalculating() ? 'PAYOFF_PREVIEW.CALCULATING' : 'PAYOFF_PREVIEW.CALCULATE')
                  | appTranslate
              "
              [disabled]="quoteForm.invalid || termMultipleProblem() || isCalculating()"
            ></app-button>
            <app-button
              type="button"
              emphasis="quiet"
              data-testid="payoff-reset"
              [label]="'COMMON.RESET' | appTranslate"
              [disabled]="isCalculating()"
              (click)="onReset()"
            ></app-button>
          </div>

          @if (isCalculating()) {
            <app-spinner></app-spinner>
          }

          @if (error()) {
            <p class="field-error" data-testid="payoff-error" aria-live="polite">{{ error() }}</p>
          }
        </section>
      </form>

      @if (schedule(); as result) {
        <section class="card" data-testid="payoff-result">
          <h2>{{ 'PAYOFF_PREVIEW.RESULT' | appTranslate }}</h2>

          <div class="tiles">
            <div class="tile">
              <span class="k">{{ 'PAYOFF_PREVIEW.INSTALMENTS' | appTranslate }}</span>
              <span class="v" data-testid="payoff-total-instalments">{{
                result.numberOfInstallments
              }}</span>
            </div>
            <div class="tile">
              <span class="k">{{ 'PAYOFF_PREVIEW.TOTAL_PRINCIPAL' | appTranslate }}</span>
              <span class="v" data-testid="payoff-total-principal">{{
                result.totalPrincipal | number: '1.2-2'
              }}</span>
            </div>
            <div class="tile">
              <span class="k">{{ 'PAYOFF_PREVIEW.TOTAL_INTEREST' | appTranslate }}</span>
              <span class="v" data-testid="payoff-total-interest">{{
                result.totalInterest | number: '1.2-2'
              }}</span>
            </div>
            <div class="tile">
              <span class="k">{{ 'PAYOFF_PREVIEW.TOTAL_REPAYMENT' | appTranslate }}</span>
              <span class="v" data-testid="payoff-total-repayment">{{
                result.totalRepayment | number: '1.2-2'
              }}</span>
            </div>
          </div>

          <div class="table-scroll">
            <table data-testid="payoff-instalments">
              <caption class="visually-hidden">
                {{
                  'PAYOFF_PREVIEW.TABLE_CAPTION' | appTranslate
                }}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{{ 'PAYOFF_PREVIEW.COL_NUMBER' | appTranslate }}</th>
                  <th scope="col">{{ 'PAYOFF_PREVIEW.COL_DUE_DATE' | appTranslate }}</th>
                  <th scope="col">{{ 'PAYOFF_PREVIEW.COL_PRINCIPAL' | appTranslate }}</th>
                  <th scope="col">{{ 'PAYOFF_PREVIEW.COL_INTEREST' | appTranslate }}</th>
                  <th scope="col">{{ 'PAYOFF_PREVIEW.COL_TOTAL' | appTranslate }}</th>
                  <th scope="col">{{ 'PAYOFF_PREVIEW.COL_BALANCE' | appTranslate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (instalment of result.installments; track instalment.installmentNumber) {
                  <tr>
                    <td>{{ instalment.installmentNumber }}</td>
                    <td>{{ instalment.dueDate }}</td>
                    <td>{{ instalment.principalDue | number: '1.2-2' }}</td>
                    <td>{{ instalment.interestDue | number: '1.2-2' }}</td>
                    <td>{{ instalment.totalDue | number: '1.2-2' }}</td>
                    <td>{{ instalment.outstandingPrincipalBalance | number: '1.2-2' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <p class="caveat" data-testid="payoff-caveat">
            {{ 'PAYOFF_PREVIEW.CAVEAT' | appTranslate }}
          </p>
        </section>
      }
    </div>
  `,
  styles: [
    `
      .form-container {
        padding: var(--content-padding, 2rem);
        max-width: 1100px;
        margin: 0 auto;
      }
      .intro {
        color: var(--text-muted);
        margin-top: 0;
      }
      .card {
        background: var(--card-bg);
        border: 1px solid var(--border-color);
        border-radius: var(--border-radius);
        box-shadow: var(--shadow-sm);
        padding: var(--space-5);
        margin-bottom: var(--space-5);
      }
      .modes {
        display: flex;
        gap: var(--space-2);
        width: fit-content;
        background: var(--surface-sunken);
        padding: var(--space-1);
        border-radius: var(--border-radius);
        margin-bottom: var(--space-5);
      }
      .modes button {
        font: inherit;
        border: 0;
        background: transparent;
        color: var(--text-muted);
        padding: var(--space-2) var(--space-4);
        border-radius: 6px;
        cursor: pointer;
      }
      .modes button[aria-pressed='true'] {
        background: var(--card-bg);
        color: var(--primary-text);
        font-weight: 600;
        box-shadow: var(--shadow-sm);
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: var(--space-4);
      }
      .form-actions {
        display: flex;
        gap: var(--space-3);
        margin-top: var(--space-5);
      }
      .field-error {
        color: var(--error-color);
        margin: var(--space-3) 0 0;
      }
      .tiles {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
        gap: var(--space-4);
        margin-bottom: var(--space-5);
      }
      .tile {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
        background: var(--surface-sunken);
        border-radius: var(--border-radius);
        padding: var(--space-4);
      }
      .tile .k {
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--text-muted);
      }
      .tile .v {
        font-size: 1.25rem;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .table-scroll {
        overflow-x: auto;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-variant-numeric: tabular-nums;
      }
      th,
      td {
        padding: var(--space-3);
        text-align: right;
        border-bottom: 1px solid var(--border-color);
      }
      th:first-child,
      td:first-child,
      th:nth-child(2),
      td:nth-child(2) {
        text-align: left;
      }
      .caveat {
        margin: var(--space-5) 0 0;
        padding: var(--space-4);
        border-left: 3px solid var(--warning-text);
        background: var(--surface-sunken);
        border-radius: 6px;
        color: var(--text-color);
      }
      .visually-hidden {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
        white-space: nowrap;
      }
    `,
  ],
})
export class PayoffSchedulePreviewComponent implements OnInit {
  private readonly api = inject(PAYOFF_SCHEDULE_PREVIEW_API);
  private readonly i18n = inject(I18N);

  readonly frequencyUnitOptions = FREQUENCY_UNIT_OPTIONS;
  readonly daysInMonthOptions = DAYS_IN_MONTH_OPTIONS;
  readonly daysInYearOptions = DAYS_IN_YEAR_OPTIONS;

  readonly mode = signal<QuoteMode>('term');
  readonly amount = signal<number | null>(null);
  readonly currencyCode = signal<string | null>(null);
  readonly annualNominalInterestRate = signal<number | null>(null);
  readonly startDate = signal<string | null>(toIsoDate(new Date()));
  readonly frequencyUnit = signal<PayoffFrequencyUnit>('MONTHS');
  readonly frequencyCount = signal<number | null>(1);
  readonly termCount = signal<number | null>(null);
  readonly fixedPaymentAmount = signal<number | null>(null);
  readonly daysInMonthType = signal<number | null>(null);
  readonly daysInYearType = signal<number | null>(null);
  readonly decimalPlaces = signal<number | null>(null);

  readonly currencyOptions = signal<readonly SelectFieldOption[]>([]);
  readonly schedule = signal<PayoffSchedule | null>(null);
  readonly isCalculating = signal(false);
  readonly error = signal<string | null>(null);

  /**
   * Whether the term and the frequency disagree, which the platform refuses.
   *
   * Only meaningful in term mode and only once both numbers are present and positive: an empty
   * field is `required`'s problem, not this one.
   */
  readonly termMultipleProblem = computed(() => {
    if (this.mode() !== 'term') {
      return false;
    }
    const term = this.termCount();
    const frequency = this.frequencyCount();
    if (!term || !frequency || term <= 0 || frequency <= 0) {
      return false;
    }
    return term % frequency !== 0;
  });

  ngOnInit(): void {
    this.api.listCurrencies().subscribe({
      next: (currencies) => {
        this.currencyOptions.set(
          currencies.map((currency) => ({ value: currency.code, label: currency.label })),
        );
        // Preselected when the organisation runs a single currency, which is the case the
        // platform itself treats as the default.
        if (currencies.length === 1) {
          this.currencyCode.set(currencies[0].code);
        }
      },
    });
  }

  setMode(mode: QuoteMode): void {
    if (mode === this.mode()) {
      return;
    }
    this.mode.set(mode);
    // The field that is leaving is cleared rather than kept, so the next calculation cannot send
    // a value the officer can no longer see.
    if (mode === 'term') {
      this.fixedPaymentAmount.set(null);
    } else {
      this.termCount.set(null);
    }
    this.schedule.set(null);
    this.error.set(null);
  }

  onReset(): void {
    this.amount.set(null);
    this.annualNominalInterestRate.set(null);
    this.termCount.set(null);
    this.fixedPaymentAmount.set(null);
    this.daysInMonthType.set(null);
    this.daysInYearType.set(null);
    this.decimalPlaces.set(null);
    this.frequencyUnit.set('MONTHS');
    this.frequencyCount.set(1);
    this.startDate.set(toIsoDate(new Date()));
    this.schedule.set(null);
    this.error.set(null);
  }

  onCalculate(): void {
    const amount = this.amount();
    const currencyCode = this.currencyCode();
    const frequencyCount = this.frequencyCount();
    const startDate = this.startDate();
    if (!amount || !currencyCode || !frequencyCount || !startDate || this.termMultipleProblem()) {
      return;
    }

    const byTerm = this.mode() === 'term';
    this.isCalculating.set(true);
    this.error.set(null);

    this.api
      .calculate({
        amount,
        annualNominalInterestRate: this.annualNominalInterestRate() ?? 0,
        currencyCode,
        startDate,
        frequencyUnit: this.frequencyUnit(),
        frequencyCount,
        termCount: byTerm ? (this.termCount() ?? undefined) : undefined,
        fixedPaymentAmount: byTerm ? undefined : (this.fixedPaymentAmount() ?? undefined),
        daysInMonthType: this.daysInMonthType() ?? undefined,
        daysInYearType: this.daysInYearType() ?? undefined,
        decimalPlaces: this.decimalPlaces() ?? undefined,
      })
      .subscribe({
        next: (schedule) => {
          this.schedule.set(schedule);
          this.isCalculating.set(false);
        },
        error: (failure: unknown) => {
          this.schedule.set(null);
          this.error.set(this.describeFailure(failure));
          this.isCalculating.set(false);
        },
      });
  }

  /**
   * The platform's own words where it has any, and a generic line where it does not.
   *
   * Fineract reports these refusals as a validation envelope whose top-level message is only
   * "Validation errors exist."; the sentence worth showing is on the first entry of `errors`.
   * Some of those are good ("The fixedPaymentAmount 10.00 does not cover the interest of 2547.95
   * due in installment 1"), and some are not ("Failed data validation due to:
   * not.a.multiple.of.frequency."), which is why the form checks what it can itself.
   */
  private describeFailure(failure: unknown): string {
    const body = failure instanceof HttpErrorResponse ? failure.error : null;
    const envelope = body as
      | { errors?: { defaultUserMessage?: string }[]; defaultUserMessage?: string }
      | null
      | undefined;
    const specific = envelope?.errors?.[0]?.defaultUserMessage;
    if (specific) {
      return specific;
    }
    const general = envelope?.defaultUserMessage;
    if (general) {
      return general;
    }
    return this.i18n.translate('PAYOFF_PREVIEW.CALCULATION_FAILED');
  }
}
