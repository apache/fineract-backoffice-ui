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

import { Component, OnInit, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import {
  ACCOUNT_TRANSFER_API,
  TransferDraft,
  TransferAccount,
  TransferChoice,
  TransferTemplate,
} from '../../core/adapters/api/account-transfer.api';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../core/adapters';
import {
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardContent,
  IonGrid,
  IonRow,
  IonCol,
  IonItem,
  IonLabel,
  IonSelect,
  IonSelectOption,
  IonInput,
  IonTextarea,
  IonButton,
  IonDatetime,
  IonDatetimeButton,
  IonModal,
  IonNote,
} from '@ionic/angular/standalone';
import { OfficesService, ClientService, GetOfficesResponse } from '../../api';
import {
  formatDateToFineract,
  FINERACT_DATE_FORMAT,
  FINERACT_LOCALE,
  toIsoDate,
} from '../../core/utils/date-formatter';
import { createClientSearch } from '../../shared/utils/client-search';
import { createPickersReady } from '../../shared/utils/pickers-ready';
import { ButtonComponent } from '../../ui/button/button.component';
import { SearchableSelectComponent } from '../../ui/searchable-select/searchable-select.component';

@Component({
  selector: 'app-account-transfer-form',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    SearchableSelectComponent,
    ButtonComponent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonGrid,
    IonRow,
    IonCol,
    IonItem,
    IonLabel,
    IonSelect,
    IonSelectOption,
    IonInput,
    IonTextarea,
    IonButton,
    IonDatetime,
    IonDatetimeButton,
    IonModal,
    IonNote,
  ],
  template: `
    <div class="form-container">
      <ion-card>
        <ion-card-header>
          <ion-card-title>{{ 'ACTIONS.ACCOUNT_TRANSFER' | appTranslate }}</ion-card-title>
        </ion-card-header>

        <ion-card-content>
          <form #transferForm="ngForm" (ngSubmit)="onSubmit()" class="transfer-form">
            <ion-grid class="ion-no-padding">
              <ion-row>
                <!-- From Account Section -->
                <ion-col size="12" size-md="6">
                  <div class="section">
                    <h3>{{ 'CLIENTS.TRANSFER_FROM' | appTranslate }}</h3>
                    <ion-item fill="outline">
                      <ion-label position="stacked"
                        >{{ 'COMMON.OFFICE' | appTranslate
                        }}<span class="required-marker" aria-hidden="true">*</span></ion-label
                      >
                      <ion-select
                        [attr.aria-label]="'COMMON.OFFICE' | appTranslate"
                        interface="popover"
                        name="fromOfficeId"
                        #fromOfficeIdModel="ngModel"
                        [(ngModel)]="request.fromOfficeId"
                        (ionChange)="onOfficeChange('from')"
                        (ionBlur)="fromOfficeIdModel.control.markAsTouched()"
                        required
                        id="transfer-from-office-select"
                        data-testid="transfer-from-office-select"
                        [attr.aria-invalid]="fromOfficeIdModel.invalid && fromOfficeIdModel.touched"
                        [attr.aria-describedby]="
                          fromOfficeIdModel.invalid && fromOfficeIdModel.touched
                            ? 'transfer-from-office-error'
                            : null
                        "
                      >
                        @for (office of offices(); track office.id) {
                          <ion-select-option [value]="office.id?.toString()">{{
                            office.name
                          }}</ion-select-option>
                        }
                      </ion-select>
                    </ion-item>
                    @if (fromOfficeIdModel.invalid && fromOfficeIdModel.touched) {
                      <ion-note
                        color="danger"
                        class="field-error"
                        id="transfer-from-office-error"
                        role="alert"
                        data-testid="transfer-from-office-error"
                        >{{ 'COMMON.REQUIRED' | appTranslate }}</ion-note
                      >
                    }

                    <ion-item fill="outline">
                      <ion-label position="stacked"
                        >{{ 'COMMON.CLIENT' | appTranslate
                        }}<span class="required-marker" aria-hidden="true">*</span></ion-label
                      >
                      <app-searchable-select
                        [ariaLabel]="'COMMON.CLIENT' | appTranslate"
                        name="fromClientId"
                        #fromClientIdModel="ngModel"
                        [(ngModel)]="request.fromClientId"
                        (ngModelChange)="onClientChange('from')"
                        (ionBlur)="fromClientIdModel.control.markAsTouched()"
                        required
                        testId="transfer-from-client-select"
                        [serverSearch]="true"
                        [options]="fromClients.options()"
                        [total]="fromClients.total()"
                        [loading]="fromClients.loading()"
                        (searchChange)="fromClients.search(request.fromOfficeId, $event)"
                        [valueLabel]="fromClientName()"
                        triggerId="transfer-from-client-select"
                        [ariaInvalid]="!!(fromClientIdModel.invalid && fromClientIdModel.touched)"
                        [ariaDescribedby]="
                          fromClientIdModel.invalid && fromClientIdModel.touched
                            ? 'transfer-from-client-error'
                            : null
                        "
                      />
                    </ion-item>
                    @if (fromClientIdModel.invalid && fromClientIdModel.touched) {
                      <ion-note
                        color="danger"
                        class="field-error"
                        id="transfer-from-client-error"
                        role="alert"
                        data-testid="transfer-from-client-error"
                        >{{ 'COMMON.REQUIRED' | appTranslate }}</ion-note
                      >
                    }

                    <ion-item fill="outline">
                      <ion-label position="stacked"
                        >{{ 'CLIENTS.ACCOUNT_TYPE' | appTranslate
                        }}<span class="required-marker" aria-hidden="true">*</span></ion-label
                      >
                      <ion-select
                        [attr.aria-label]="'CLIENTS.ACCOUNT_TYPE' | appTranslate"
                        interface="popover"
                        name="fromAccountType"
                        #fromAccountTypeModel="ngModel"
                        [(ngModel)]="request.fromAccountType"
                        (ionChange)="onAccountTypeChange('from')"
                        (ionBlur)="fromAccountTypeModel.control.markAsTouched()"
                        required
                        id="transfer-from-account-type-select"
                        data-testid="transfer-from-account-type-select"
                        [attr.aria-invalid]="
                          fromAccountTypeModel.invalid && fromAccountTypeModel.touched
                        "
                        [attr.aria-describedby]="
                          fromAccountTypeModel.invalid && fromAccountTypeModel.touched
                            ? 'transfer-from-account-type-error'
                            : null
                        "
                      >
                        @for (type of fromTypes(); track type.id) {
                          <ion-select-option [value]="type.id.toString()">{{
                            type.name
                          }}</ion-select-option>
                        }
                      </ion-select>
                    </ion-item>
                    @if (fromAccountTypeModel.invalid && fromAccountTypeModel.touched) {
                      <ion-note
                        color="danger"
                        class="field-error"
                        id="transfer-from-account-type-error"
                        role="alert"
                        data-testid="transfer-from-account-type-error"
                        >{{ 'COMMON.REQUIRED' | appTranslate }}</ion-note
                      >
                    }

                    <ion-item fill="outline">
                      <ion-label position="stacked"
                        >{{ 'CLIENTS.ACCOUNT_NO' | appTranslate
                        }}<span class="required-marker" aria-hidden="true">*</span></ion-label
                      >
                      <ion-select
                        [attr.aria-label]="'CLIENTS.ACCOUNT_NO' | appTranslate"
                        interface="popover"
                        name="fromAccountId"
                        #fromAccountIdModel="ngModel"
                        [(ngModel)]="request.fromAccountId"
                        (ionChange)="onAccountChange('from')"
                        [disabled]="templateLoading() || templateError()"
                        (ionBlur)="fromAccountIdModel.control.markAsTouched()"
                        required
                        id="transfer-from-account-select"
                        data-testid="transfer-from-account-select"
                        [attr.aria-invalid]="
                          fromAccountIdModel.invalid && fromAccountIdModel.touched
                        "
                        [attr.aria-describedby]="
                          fromAccountIdModel.invalid && fromAccountIdModel.touched
                            ? 'transfer-from-account-error'
                            : null
                        "
                      >
                        @for (account of fromAccounts(); track account.id) {
                          <ion-select-option [value]="account.id.toString()"
                            >{{ account.accountNo }} ({{ account.productName }})
                            {{ account.currencyCode }}</ion-select-option
                          >
                        }
                      </ion-select>
                    </ion-item>
                    @if (fromAccountIdModel.invalid && fromAccountIdModel.touched) {
                      <ion-note
                        color="danger"
                        class="field-error"
                        id="transfer-from-account-error"
                        role="alert"
                        data-testid="transfer-from-account-error"
                        >{{ 'COMMON.REQUIRED' | appTranslate }}</ion-note
                      >
                    }
                  </div>
                </ion-col>

                <!-- To Account Section -->
                <ion-col size="12" size-md="6">
                  <div class="section">
                    <h3>{{ 'CLIENTS.TRANSFER_TO' | appTranslate }}</h3>
                    <ion-item fill="outline">
                      <ion-label position="stacked"
                        >{{ 'COMMON.OFFICE' | appTranslate
                        }}<span class="required-marker" aria-hidden="true">*</span></ion-label
                      >
                      <ion-select
                        [attr.aria-label]="'COMMON.OFFICE' | appTranslate"
                        interface="popover"
                        name="toOfficeId"
                        #toOfficeIdModel="ngModel"
                        [(ngModel)]="request.toOfficeId"
                        (ionChange)="onOfficeChange('to')"
                        (ionBlur)="toOfficeIdModel.control.markAsTouched()"
                        required
                        id="transfer-to-office-select"
                        data-testid="transfer-to-office-select"
                        [attr.aria-invalid]="toOfficeIdModel.invalid && toOfficeIdModel.touched"
                        [attr.aria-describedby]="
                          toOfficeIdModel.invalid && toOfficeIdModel.touched
                            ? 'transfer-to-office-error'
                            : null
                        "
                      >
                        @for (office of toOffices(); track office.id) {
                          <ion-select-option [value]="office.id.toString()">{{
                            office.name
                          }}</ion-select-option>
                        }
                      </ion-select>
                    </ion-item>
                    @if (toOfficeIdModel.invalid && toOfficeIdModel.touched) {
                      <ion-note
                        color="danger"
                        class="field-error"
                        id="transfer-to-office-error"
                        role="alert"
                        data-testid="transfer-to-office-error"
                        >{{ 'COMMON.REQUIRED' | appTranslate }}</ion-note
                      >
                    }

                    <ion-item fill="outline">
                      <ion-label position="stacked"
                        >{{ 'COMMON.CLIENT' | appTranslate
                        }}<span class="required-marker" aria-hidden="true">*</span></ion-label
                      >
                      <app-searchable-select
                        [ariaLabel]="'COMMON.CLIENT' | appTranslate"
                        name="toClientId"
                        #toClientIdModel="ngModel"
                        [(ngModel)]="request.toClientId"
                        (ngModelChange)="onClientChange('to')"
                        (ionBlur)="toClientIdModel.control.markAsTouched()"
                        required
                        testId="transfer-to-client-select"
                        [serverSearch]="true"
                        [options]="toClients.options()"
                        [total]="toClients.total()"
                        [loading]="toClients.loading()"
                        (searchChange)="toClients.search(request.toOfficeId, $event)"
                        triggerId="transfer-to-client-select"
                        [ariaInvalid]="!!(toClientIdModel.invalid && toClientIdModel.touched)"
                        [ariaDescribedby]="
                          toClientIdModel.invalid && toClientIdModel.touched
                            ? 'transfer-to-client-error'
                            : null
                        "
                      />
                    </ion-item>
                    @if (toClientIdModel.invalid && toClientIdModel.touched) {
                      <ion-note
                        color="danger"
                        class="field-error"
                        id="transfer-to-client-error"
                        role="alert"
                        data-testid="transfer-to-client-error"
                        >{{ 'COMMON.REQUIRED' | appTranslate }}</ion-note
                      >
                    }

                    <ion-item fill="outline">
                      <ion-label position="stacked"
                        >{{ 'CLIENTS.ACCOUNT_TYPE' | appTranslate
                        }}<span class="required-marker" aria-hidden="true">*</span></ion-label
                      >
                      <ion-select
                        [attr.aria-label]="'CLIENTS.ACCOUNT_TYPE' | appTranslate"
                        interface="popover"
                        name="toAccountType"
                        #toAccountTypeModel="ngModel"
                        [(ngModel)]="request.toAccountType"
                        (ionChange)="onAccountTypeChange('to')"
                        (ionBlur)="toAccountTypeModel.control.markAsTouched()"
                        required
                        id="transfer-to-account-type-select"
                        data-testid="transfer-to-account-type-select"
                        [attr.aria-invalid]="
                          toAccountTypeModel.invalid && toAccountTypeModel.touched
                        "
                        [attr.aria-describedby]="
                          toAccountTypeModel.invalid && toAccountTypeModel.touched
                            ? 'transfer-to-account-type-error'
                            : null
                        "
                      >
                        @for (type of toTypes(); track type.id) {
                          <ion-select-option [value]="type.id.toString()">{{
                            type.name
                          }}</ion-select-option>
                        }
                      </ion-select>
                    </ion-item>
                    @if (toAccountTypeModel.invalid && toAccountTypeModel.touched) {
                      <ion-note
                        color="danger"
                        class="field-error"
                        id="transfer-to-account-type-error"
                        role="alert"
                        data-testid="transfer-to-account-type-error"
                        >{{ 'COMMON.REQUIRED' | appTranslate }}</ion-note
                      >
                    }

                    <ion-item fill="outline">
                      <ion-label position="stacked"
                        >{{ 'CLIENTS.ACCOUNT_NO' | appTranslate
                        }}<span class="required-marker" aria-hidden="true">*</span></ion-label
                      >
                      <ion-select
                        [attr.aria-label]="'CLIENTS.ACCOUNT_NO' | appTranslate"
                        interface="popover"
                        name="toAccountId"
                        #toAccountIdModel="ngModel"
                        [(ngModel)]="request.toAccountId"
                        (ionChange)="onAccountChange('to')"
                        [disabled]="templateLoading() || templateError()"
                        (ionBlur)="toAccountIdModel.control.markAsTouched()"
                        required
                        id="transfer-to-account-select"
                        data-testid="transfer-to-account-select"
                        [attr.aria-invalid]="toAccountIdModel.invalid && toAccountIdModel.touched"
                        [attr.aria-describedby]="
                          toAccountIdModel.invalid && toAccountIdModel.touched
                            ? 'transfer-to-account-error'
                            : null
                        "
                      >
                        @for (account of toAccounts(); track account.id) {
                          <ion-select-option [value]="account.id.toString()"
                            >{{ account.accountNo }} ({{ account.productName }})
                            {{ account.currencyCode }}</ion-select-option
                          >
                        }
                      </ion-select>
                    </ion-item>
                    @if (toAccountIdModel.invalid && toAccountIdModel.touched) {
                      <ion-note
                        color="danger"
                        class="field-error"
                        id="transfer-to-account-error"
                        role="alert"
                        data-testid="transfer-to-account-error"
                        >{{ 'COMMON.REQUIRED' | appTranslate }}</ion-note
                      >
                    }
                  </div>
                </ion-col>
              </ion-row>
            </ion-grid>

            <div class="transfer-details">
              <div class="field">
                <ion-item fill="outline">
                  <ion-label position="stacked"
                    >{{ 'CLIENTS.TRANSFER_AMOUNT' | appTranslate
                    }}<span class="required-marker" aria-hidden="true">*</span></ion-label
                  >
                  <ion-input
                    [attr.aria-label]="'CLIENTS.TRANSFER_AMOUNT' | appTranslate"
                    type="number"
                    name="transferAmount"
                    #transferAmountModel="ngModel"
                    [(ngModel)]="request.transferAmount"
                    (ionBlur)="transferAmountModel.control.markAsTouched()"
                    required
                    id="transfer-amount-input"
                    data-testid="transfer-amount-input"
                    [attr.aria-invalid]="transferAmountModel.invalid && transferAmountModel.touched"
                    [attr.aria-describedby]="
                      transferAmountModel.invalid && transferAmountModel.touched
                        ? 'transfer-amount-error'
                        : null
                    "
                  ></ion-input>
                </ion-item>
                @if (transferAmountModel.invalid && transferAmountModel.touched) {
                  <ion-note
                    color="danger"
                    class="field-error"
                    id="transfer-amount-error"
                    role="alert"
                    data-testid="transfer-amount-error"
                    >{{ 'COMMON.REQUIRED' | appTranslate }}</ion-note
                  >
                }
              </div>

              <div class="field">
                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.TRANSFER_DATE' | appTranslate
                  }}</ion-label>
                  @if (pickersReady()) {
                    <ion-datetime-button datetime="transfer-date-picker"></ion-datetime-button>
                  }
                  <ion-modal [keepContentsMounted]="true">
                    <ng-template>
                      <ion-datetime
                        id="transfer-date-picker"
                        data-testid="transfer-date-picker"
                        presentation="date"
                        [value]="toIsoDate(transferDate)"
                        (ionChange)="onTransferDateChange($event)"
                      ></ion-datetime>
                    </ng-template>
                  </ion-modal>
                </ion-item>
              </div>

              <ion-item fill="outline" class="full-width">
                <ion-label position="stacked">{{ 'COMMON.DESCRIPTION' | appTranslate }}</ion-label>
                <ion-textarea
                  [attr.aria-label]="'COMMON.DESCRIPTION' | appTranslate"
                  name="transferDescription"
                  [(ngModel)]="request.transferDescription"
                  rows="2"
                  id="transfer-description-input"
                  data-testid="transfer-description-input"
                ></ion-textarea>
              </ion-item>
            </div>

            @if (templateError()) {
              <ion-note color="danger" role="alert">{{
                'COMMON.ERRORS.LOAD_FAILED' | appTranslate
              }}</ion-note>
              <app-button type="button" (click)="refreshTemplate()">{{
                'COMMON.RETRY' | appTranslate
              }}</app-button>
            }
            <div class="form-actions">
              <ion-button
                fill="clear"
                color="medium"
                type="button"
                (click)="onCancel()"
                id="transfer-cancel-btn"
                data-testid="transfer-cancel-btn"
              >
                {{ 'COMMON.CANCEL' | appTranslate }}
              </ion-button>
              <ion-button
                color="primary"
                type="submit"
                [disabled]="!transferForm.form.valid || !canSubmit()"
                id="transfer-submit-btn"
                data-testid="transfer-submit-btn"
              >
                {{ 'COMMON.CONFIRM' | appTranslate }}
              </ion-button>
            </div>
            @if (!transferForm.form.valid) {
              <ion-note
                color="medium"
                class="submit-hint"
                data-testid="transfer-submit-hint"
                aria-live="polite"
                >{{ 'COMMON.COMPLETE_REQUIRED_FIELDS' | appTranslate }}</ion-note
              >
            }
          </form>
        </ion-card-content>
      </ion-card>
    </div>
  `,
  styles: [
    `
      .form-container {
        padding: 24px;
        max-width: 1000px;
        margin: 0 auto;
      }
      .transfer-form {
        display: flex;
        flex-direction: column;
        gap: 24px;
        padding-top: 16px;
      }
      .transfer-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 32px;
      }
      .section {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .section h3 {
        margin: 0 0 8px 0;
        color: var(--primary-text);
        border-bottom: 1px solid #eee;
        padding-bottom: 4px;
      }
      .transfer-details {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 16px;
        border-top: 1px dashed #ccc;
        padding-top: 24px;
      }
      /* One grid cell per field, amount/date included, so an error message rendered
         underneath a field never shifts its neighbour into the next cell. */
      .field {
        display: flex;
        flex-direction: column;
      }
      .required-marker {
        color: var(--ion-color-danger, #eb445a);
        margin-inline-start: 2px;
      }
      .field-error {
        display: block;
        padding-inline-start: 4px;
        margin-top: -4px;
        font-size: 0.8125rem;
      }
      .submit-hint {
        display: block;
        text-align: end;
        font-size: 0.8125rem;
      }
    `,
  ],
})
export class AccountTransferFormComponent implements OnInit {
  /** See `createPickersReady` — the date buttons must not outrun their pickers. */
  readonly pickersReady = createPickersReady();
  readonly toIsoDate = toIsoDate;

  private readonly transfers = inject(ACCOUNT_TRANSFER_API);
  private readonly destroyRef = inject(DestroyRef);
  private templateRequest?: Subscription;
  private linkedAccountId?: string;
  private dateInitialized = false;
  readonly templateLoading = signal(false);
  readonly templateError = signal(false);
  readonly fromTypes = signal<readonly TransferChoice[]>([]);
  readonly toTypes = signal<readonly TransferChoice[]>([]);
  readonly toOffices = signal<readonly TransferChoice[]>([]);
  private readonly officesService = inject(OfficesService);
  private readonly clientService = inject(ClientService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly offices = signal<GetOfficesResponse[]>([]);
  readonly fromClients = createClientSearch();
  readonly toClients = createClientSearch();
  /** Name of the client passed in the link. */
  readonly fromClientName = signal('');
  readonly fromAccounts = signal<readonly TransferAccount[]>([]);
  readonly toAccounts = signal<readonly TransferAccount[]>([]);

  transferDate = new Date();
  request: TransferDraft = {
    fromOfficeId: undefined,
    fromClientId: undefined,
    fromAccountType: '2',
    fromAccountId: undefined,
    toOfficeId: undefined,
    toClientId: undefined,
    toAccountType: '2',
    toAccountId: undefined,
    transferAmount: '',
    transferDescription: '',
  };

  ngOnInit(): void {
    const params = this.route.snapshot.queryParams;
    for (const key of ['fromOfficeId', 'fromClientId', 'fromAccountType'] as const) {
      if (params[key]) this.request[key] = String(params[key]);
    }
    this.linkedAccountId = params['fromAccountId']?.toString();
    if (this.request.fromClientId) {
      this.clientService
        .getClientsClientId(Number(this.request.fromClientId))
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((client) => this.fromClientName.set(client.displayName ?? ''));
    }
    this.loadOffices();
  }

  loadOffices(): void {
    this.officesService
      .getOffices()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data) => {
        this.offices.set(data);
        this.request.fromOfficeId ??= data[0]?.id?.toString();
        this.request.toOfficeId ??= data[0]?.id?.toString();
        this.refreshTemplate();
      });
  }

  onOfficeChange(side: 'from' | 'to'): void {
    this.request[`${side}ClientId`] = undefined;
    if (side === 'from') this.fromClientName.set('');
    this.onClientChange(side);
  }

  onClientChange(side: 'from' | 'to'): void {
    this.onAccountTypeChange(side);
  }

  onAccountTypeChange(side: 'from' | 'to'): void {
    this.clearAccount(side);
    if (side === 'from') this.clearAccount('to');
    this.refreshTemplate();
  }

  onAccountChange(side: 'from' | 'to'): void {
    if (side === 'from') this.clearAccount('to');
    this.refreshTemplate();
  }

  refreshTemplate(): void {
    this.templateRequest?.unsubscribe();
    this.templateLoading.set(true);
    this.templateError.set(false);
    this.fromAccounts.set([]);
    this.toAccounts.set([]);
    this.templateRequest = this.transfers
      .template({ ...this.request })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (template) => {
          if (!this.dateInitialized && template.date) {
            this.transferDate = new Date(`${template.date}T00:00:00`);
            this.dateInitialized = true;
          }
          this.offices.set([...template.fromOffices]);
          this.toOffices.set(template.toOffices);
          this.fromTypes.set(template.fromTypes);
          this.toTypes.set(template.toTypes);
          const fromTypeChanged = this.applyAccounts('from', template);
          const toTypeChanged = this.applyAccounts('to', template);
          let refreshNeeded = fromTypeChanged || toTypeChanged;
          if (this.linkedAccountId) {
            const linkedAccount = this.linkedAccountId;
            this.linkedAccountId = undefined;
            if (template.fromAccounts.some((account) => String(account.id) === linkedAccount)) {
              this.request.fromAccountId = linkedAccount;
              refreshNeeded = true;
            }
          }
          this.templateLoading.set(false);
          if (refreshNeeded) this.refreshTemplate();
        },
        error: () => {
          this.clearAccount('from');
          this.clearAccount('to');
          this.templateLoading.set(false);
          this.templateError.set(true);
        },
      });
  }

  private applyAccounts(side: 'from' | 'to', template: TransferTemplate): boolean {
    const types = side === 'from' ? template.fromTypes : template.toTypes;
    const accounts = side === 'from' ? template.fromAccounts : template.toAccounts;
    if (!types.some((type) => String(type.id) === String(this.request[`${side}AccountType`]))) {
      const changed = !!this.request[`${side}AccountType`];
      this.request[`${side}AccountType`] = undefined;
      this.clearAccount(side);
      return changed;
    }
    (side === 'from' ? this.fromAccounts : this.toAccounts).set(accounts);
    if (
      !accounts.some((account) => String(account.id) === String(this.request[`${side}AccountId`]))
    ) {
      this.request[`${side}AccountId`] = undefined;
    }
    return false;
  }

  private clearAccount(side: 'from' | 'to'): void {
    this.request[`${side}AccountId`] = undefined;
    (side === 'from' ? this.fromAccounts : this.toAccounts).set([]);
  }

  onTransferDateChange(event: CustomEvent): void {
    if (event.detail.value) {
      this.transferDate = new Date(`${toIsoDate(event.detail.value as string)}T00:00:00`);
    }
  }

  canSubmit(): boolean {
    return (
      !this.templateLoading() &&
      !this.templateError() &&
      this.fromAccounts().some(
        (account) => String(account.id) === String(this.request.fromAccountId),
      ) &&
      this.toAccounts().some((account) => String(account.id) === String(this.request.toAccountId))
    );
  }

  onSubmit(): void {
    if (!this.canSubmit()) return;
    const payload: TransferDraft = {
      fromOfficeId: this.request.fromOfficeId ? String(this.request.fromOfficeId) : undefined,
      fromClientId: this.request.fromClientId ? String(this.request.fromClientId) : undefined,
      fromAccountType: this.request.fromAccountType
        ? String(this.request.fromAccountType)
        : undefined,
      fromAccountId: this.request.fromAccountId ? String(this.request.fromAccountId) : undefined,
      toOfficeId: this.request.toOfficeId ? String(this.request.toOfficeId) : undefined,
      toClientId: this.request.toClientId ? String(this.request.toClientId) : undefined,
      toAccountType: this.request.toAccountType ? String(this.request.toAccountType) : undefined,
      toAccountId: this.request.toAccountId ? String(this.request.toAccountId) : undefined,
      transferAmount: this.request.transferAmount ? String(this.request.transferAmount) : undefined,
      transferDescription: this.request.transferDescription,
      transferDate: formatDateToFineract(this.transferDate),
      dateFormat: FINERACT_DATE_FORMAT,
      locale: FINERACT_LOCALE,
    };

    this.transfers.create(payload).subscribe({
      next: () => {
        this.router.navigate(['/clients/view', this.request.fromClientId]);
      },
      error: (err) => console.error('Transfer failed', err),
    });
  }

  onCancel(): void {
    if (this.request.fromClientId) {
      this.router.navigate(['/clients/view', this.request.fromClientId]);
    } else {
      this.router.navigate(['/clients']);
    }
  }
}
