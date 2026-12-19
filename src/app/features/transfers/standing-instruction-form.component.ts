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

import { Component, OnInit, inject, signal } from '@angular/core';
import { PlatformDateService } from '../../core/services/platform-date.service';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../core/adapters';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonDatetime,
  IonDatetimeButton,
  IonInput,
  IonItem,
  IonLabel,
  IonModal,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular/standalone';
import {
  StandingInstructionsService,
  OfficesService,
  ClientService,
  StandingInstructionCreationRequest,
  GetOfficesResponse,
  GetClientsPageItemsResponse,
  GetStandingInstructionsStandingInstructionIdResponse,
} from '../../api';
import {
  formatDateToFineract,
  FINERACT_DATE_FORMAT,
  FINERACT_LOCALE,
  formatArrayDate,
} from '../../core/utils/date-formatter';
import { createPickersReady } from '../../shared/utils/pickers-ready';

export interface MiniAccount {
  id: number;
  accountNo: string;
  productName: string;
}

interface StandingInstructionFormState {
  name?: string;
  fromOfficeId?: string;
  fromClientId?: string;
  fromAccountType?: string;
  fromAccountId?: string;
  toOfficeId?: string;
  toClientId?: string;
  toAccountType?: string;
  toAccountId?: string;
  transferType?: string;
  amount?: string;
  instructionType?: string;
  priority?: string;
  recurrenceType?: string;
  recurrenceFrequency?: string;
  recurrenceInterval?: string;
  status?: string;
}

@Component({
  selector: 'app-standing-instruction-form',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    IonButton,
    IonInput,
    IonItem,
    IonLabel,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonCard,
    IonSelectOption,
    IonSelect,
    IonDatetime,
    IonDatetimeButton,
    IonModal,
  ],
  template: `
    <div class="form-container">
      <ion-card>
        <ion-card-header>
          <ion-card-title>
            {{
              isEditMode
                ? ('CLIENTS.EDIT_STANDING_INSTRUCTION' | appTranslate)
                : ('CLIENTS.CREATE_STANDING_INSTRUCTION' | appTranslate)
            }}
          </ion-card-title>
        </ion-card-header>

        <ion-card-content>
          <form #instructionForm="ngForm" (ngSubmit)="onSubmit()" class="instruction-form">
            <div class="form-grid">
              <!-- Header Info -->
              <ion-item fill="outline" class="full-width">
                <ion-label position="stacked">{{ 'COMMON.NAME' | appTranslate }}</ion-label>
                <ion-input
                  [attr.aria-label]="'COMMON.NAME' | appTranslate"
                  name="name"
                  [(ngModel)]="request.name"
                  required
                ></ion-input>
              </ion-item>

              <!-- From Account Section -->
              <div class="section-group">
                <h3>{{ 'CLIENTS.TRANSFER_FROM' | appTranslate }}</h3>
                <ion-item fill="outline">
                  <ion-label position="stacked">{{ 'COMMON.OFFICE' | appTranslate }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'COMMON.OFFICE' | appTranslate"
                    interface="popover"
                    name="fromOfficeId"
                    [(ngModel)]="request.fromOfficeId"
                    (ionChange)="onOfficeChange('from')"
                    required
                  >
                    @for (office of offices(); track office.id) {
                      <ion-select-option [value]="office.id">{{ office.name }}</ion-select-option>
                    }
                  </ion-select>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{ 'COMMON.CLIENT' | appTranslate }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'COMMON.CLIENT' | appTranslate"
                    interface="popover"
                    name="fromClientId"
                    [(ngModel)]="request.fromClientId"
                    (ionChange)="onClientChange('from')"
                    required
                  >
                    @for (client of fromClients(); track client.id) {
                      <ion-select-option [value]="client.id">{{
                        client.displayName
                      }}</ion-select-option>
                    }
                  </ion-select>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.ACCOUNT_TYPE' | appTranslate
                  }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'CLIENTS.ACCOUNT_TYPE' | appTranslate"
                    interface="popover"
                    name="fromAccountType"
                    [(ngModel)]="request.fromAccountType"
                    (ionChange)="onAccountTypeChange('from')"
                    required
                  >
                    <ion-select-option [value]="'2'">{{
                      'nav.savingsAccounts' | appTranslate
                    }}</ion-select-option>
                    <ion-select-option [value]="'1'">{{
                      'nav.loanAccounts' | appTranslate
                    }}</ion-select-option>
                  </ion-select>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.ACCOUNT_NO' | appTranslate
                  }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'CLIENTS.ACCOUNT_NO' | appTranslate"
                    interface="popover"
                    name="fromAccountId"
                    [(ngModel)]="request.fromAccountId"
                    required
                  >
                    @for (account of fromAccounts(); track account.id) {
                      <ion-select-option [value]="account.id"
                        >{{ account.accountNo }} ({{ account.productName }})</ion-select-option
                      >
                    }
                  </ion-select>
                </ion-item>
              </div>

              <!-- To Account Section -->
              <div class="section-group">
                <h3>{{ 'CLIENTS.TRANSFER_TO' | appTranslate }}</h3>
                <ion-item fill="outline">
                  <ion-label position="stacked">{{ 'COMMON.OFFICE' | appTranslate }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'COMMON.OFFICE' | appTranslate"
                    interface="popover"
                    name="toOfficeId"
                    [(ngModel)]="request.toOfficeId"
                    (ionChange)="onOfficeChange('to')"
                    required
                  >
                    @for (office of offices(); track office.id) {
                      <ion-select-option [value]="office.id">{{ office.name }}</ion-select-option>
                    }
                  </ion-select>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{ 'COMMON.CLIENT' | appTranslate }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'COMMON.CLIENT' | appTranslate"
                    interface="popover"
                    name="toClientId"
                    [(ngModel)]="request.toClientId"
                    (ionChange)="onClientChange('to')"
                    required
                  >
                    @for (client of toClients(); track client.id) {
                      <ion-select-option [value]="client.id">{{
                        client.displayName
                      }}</ion-select-option>
                    }
                  </ion-select>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.ACCOUNT_TYPE' | appTranslate
                  }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'CLIENTS.ACCOUNT_TYPE' | appTranslate"
                    interface="popover"
                    name="toAccountType"
                    [(ngModel)]="request.toAccountType"
                    (ionChange)="onAccountTypeChange('to')"
                    required
                  >
                    <ion-select-option [value]="'2'">{{
                      'nav.savingsAccounts' | appTranslate
                    }}</ion-select-option>
                    <ion-select-option [value]="'1'">{{
                      'nav.loanAccounts' | appTranslate
                    }}</ion-select-option>
                  </ion-select>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.ACCOUNT_NO' | appTranslate
                  }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'CLIENTS.ACCOUNT_NO' | appTranslate"
                    interface="popover"
                    name="toAccountId"
                    [(ngModel)]="request.toAccountId"
                    required
                  >
                    @for (account of toAccounts(); track account.id) {
                      <ion-select-option [value]="account.id"
                        >{{ account.accountNo }} ({{ account.productName }})</ion-select-option
                      >
                    }
                  </ion-select>
                </ion-item>
              </div>

              <!-- Transfer Details -->
              <div class="section-group full-width details-row">
                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.TRANSFER_TYPE' | appTranslate
                  }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'CLIENTS.TRANSFER_TYPE' | appTranslate"
                    interface="popover"
                    name="transferType"
                    [(ngModel)]="request.transferType"
                    required
                  >
                    <ion-select-option [value]="'1'">{{
                      'CLIENTS.TRANSFER_TYPE_ACCOUNT_TRANSFER' | appTranslate
                    }}</ion-select-option>
                    <ion-select-option [value]="'2'">{{
                      'CLIENTS.TRANSFER_TYPE_LOAN_REPAYMENT' | appTranslate
                    }}</ion-select-option>
                  </ion-select>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{ 'COMMON.AMOUNT' | appTranslate }}</ion-label>
                  <ion-input
                    [attr.aria-label]="'COMMON.AMOUNT' | appTranslate"
                    type="number"
                    name="amount"
                    [(ngModel)]="request.amount"
                    required
                  ></ion-input>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.INSTRUCTION_TYPE' | appTranslate
                  }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'CLIENTS.INSTRUCTION_TYPE' | appTranslate"
                    interface="popover"
                    name="instructionType"
                    [(ngModel)]="request.instructionType"
                    required
                  >
                    <ion-select-option [value]="'1'">Fixed</ion-select-option>
                    <ion-select-option [value]="'2'">Dues</ion-select-option>
                  </ion-select>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{ 'COMMON.PRIORITY' | appTranslate }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'COMMON.PRIORITY' | appTranslate"
                    interface="popover"
                    name="priority"
                    [(ngModel)]="request.priority"
                    required
                  >
                    <ion-select-option [value]="'1'">High</ion-select-option>
                    <ion-select-option [value]="'2'">Medium</ion-select-option>
                    <ion-select-option [value]="'3'">Low</ion-select-option>
                  </ion-select>
                </ion-item>
              </div>

              <!-- Recurrence -->
              <div class="section-group full-width recurrence-row">
                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.RECURRENCE_TYPE' | appTranslate
                  }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'CLIENTS.RECURRENCE_TYPE' | appTranslate"
                    interface="popover"
                    name="recurrenceType"
                    [(ngModel)]="request.recurrenceType"
                    required
                  >
                    <ion-select-option [value]="'1'">Periodic</ion-select-option>
                  </ion-select>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.RECURRENCE_FREQUENCY' | appTranslate
                  }}</ion-label>
                  <ion-select
                    [attr.aria-label]="'CLIENTS.RECURRENCE_FREQUENCY' | appTranslate"
                    interface="popover"
                    name="recurrenceFrequency"
                    [(ngModel)]="request.recurrenceFrequency"
                    required
                  >
                    <ion-select-option [value]="'1'">Days</ion-select-option>
                    <ion-select-option [value]="'2'">Weeks</ion-select-option>
                    <ion-select-option [value]="'3'">Months</ion-select-option>
                    <ion-select-option [value]="'4'">Years</ion-select-option>
                  </ion-select>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.RECURRENCE_INTERVAL' | appTranslate
                  }}</ion-label>
                  <ion-input
                    [attr.aria-label]="'CLIENTS.RECURRENCE_INTERVAL' | appTranslate"
                    type="number"
                    name="recurrenceInterval"
                    [(ngModel)]="request.recurrenceInterval"
                    required
                  ></ion-input>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.VALID_FROM' | appTranslate
                  }}</ion-label>
                  @if (pickersReady()) {
                    <ion-datetime-button datetime="validFrom-picker"></ion-datetime-button>
                  }
                  <ion-modal [keepContentsMounted]="true">
                    <ng-template>
                      <ion-datetime
                        id="validFrom-picker"
                        data-testid="validFrom-picker"
                        presentation="date"
                        name="validFrom"
                        [(ngModel)]="validFrom"
                        required
                      ></ion-datetime>
                    </ng-template>
                  </ion-modal>
                </ion-item>

                <ion-item fill="outline">
                  <ion-label position="stacked">{{
                    'CLIENTS.VALID_TILL' | appTranslate
                  }}</ion-label>
                  @if (pickersReady()) {
                    <ion-datetime-button datetime="validTill-picker"></ion-datetime-button>
                  }
                  <ion-modal [keepContentsMounted]="true">
                    <ng-template>
                      <ion-datetime
                        id="validTill-picker"
                        data-testid="validTill-picker"
                        presentation="date"
                        name="validTill"
                        [(ngModel)]="validTill"
                      ></ion-datetime>
                    </ng-template>
                  </ion-modal>
                </ion-item>
              </div>
            </div>

            <div class="form-actions">
              <ion-button fill="clear" type="button" (click)="onCancel()">
                {{ 'COMMON.CANCEL' | appTranslate }}
              </ion-button>
              <ion-button color="primary" type="submit" [disabled]="!instructionForm.form.valid">
                {{ 'COMMON.SAVE' | appTranslate }}
              </ion-button>
            </div>
          </form>
        </ion-card-content>
      </ion-card>
    </div>
  `,
  styles: [
    `
      .form-container {
        padding: 24px;
        max-width: 1200px;
        margin: 0 auto;
      }
      .instruction-form {
        display: flex;
        flex-direction: column;
        gap: 24px;
        padding-top: 16px;
      }
      .form-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
        gap: 32px;
      }
      .section-group {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .section-group h3 {
        margin: 0 0 8px 0;
        color: var(--primary-text);
        border-bottom: 1px solid #eee;
        padding-bottom: 4px;
      }
      .details-row,
      .recurrence-row {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 16px;
        border-top: 1px dashed #ccc;
        padding-top: 24px;
      }
      .recurrence-row {
        grid-template-columns: repeat(5, 1fr);
      }
    `,
  ],
})
export class StandingInstructionFormComponent implements OnInit {
  /** See `createPickersReady` — the date buttons must not outrun their pickers. */
  readonly pickersReady = createPickersReady();

  private readonly instructionsService = inject(StandingInstructionsService);
  private readonly officesService = inject(OfficesService);
  private readonly clientService = inject(ClientService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  /**
   * Today, as the platform reckons it: the business date when one governs, and the platform's
   * own clock otherwise. Fineract judges "the future" by that reckoning, so a date seeded from
   * `new Date()` is refused whenever the browser runs ahead of it (#758).
   */
  private readonly platformDate = inject(PlatformDateService);

  private readonly instructionsPath = '/transfers/standing-instructions';

  isEditMode = false;
  instructionId?: number;
  readonly offices = signal<GetOfficesResponse[]>([]);
  readonly fromClients = signal<GetClientsPageItemsResponse[]>([]);
  readonly toClients = signal<GetClientsPageItemsResponse[]>([]);
  readonly fromAccounts = signal<MiniAccount[]>([]);
  readonly toAccounts = signal<MiniAccount[]>([]);

  validFrom = this.platformDate.today();
  validTill?: Date;

  request: StandingInstructionFormState = {
    name: '',
    fromOfficeId: undefined,
    fromClientId: undefined,
    fromAccountType: '2',
    fromAccountId: undefined,
    toOfficeId: undefined,
    toClientId: undefined,
    toAccountType: '2',
    toAccountId: undefined,
    transferType: '1',
    amount: '',
    instructionType: '1',
    priority: '2',
    recurrenceType: '1',
    recurrenceFrequency: '3',
    recurrenceInterval: '1',
    status: '1',
  };

  ngOnInit(): void {
    this.loadOffices();
    this.instructionId = Number(this.route.snapshot.paramMap.get('id'));
    if (this.instructionId) {
      this.isEditMode = true;
      this.loadInstructionData();
    }
  }

  loadOffices(): void {
    this.officesService.getOffices().subscribe((data) => {
      this.offices.set(data);
      if (!this.isEditMode && data.length > 0) {
        this.request.fromOfficeId = data[0].id?.toString();
        this.request.toOfficeId = data[0].id?.toString();
        this.loadClients('from');
        this.loadClients('to');
      }
    });
  }

  loadInstructionData(): void {
    this.instructionsService
      .getStandinginstructionsStandingInstructionId(this.instructionId!)
      .subscribe((data: GetStandingInstructionsStandingInstructionIdResponse) => {
        this.populateRequest(data);
        this.populateDates(data);
        this.loadClients('from');
        this.loadClients('to');
      });
  }

  private populateRequest(data: GetStandingInstructionsStandingInstructionIdResponse): void {
    this.request = {
      name: data.name,
      fromOfficeId: data.fromOffice?.id?.toString(),
      fromClientId: data.fromClient?.id?.toString(),
      fromAccountType: data.fromAccountType?.id?.toString(),
      fromAccountId: data.fromAccount?.id?.toString(),
      toOfficeId: data.toOffice?.id?.toString(),
      toClientId: data.toClient?.id?.toString(),
      toAccountType: data.toAccountType?.id?.toString(),
      toAccountId: data.toAccount?.id?.toString(),
      transferType: data.transferType?.id?.toString(),
      amount: data.amount?.toString(),
      instructionType: data.instructionType?.id?.toString(),
      priority: data.priority?.id?.toString(),
      recurrenceType: data.recurrenceType?.id?.toString(),
      recurrenceFrequency: data.recurrenceFrequency?.id?.toString(),
      recurrenceInterval: data.recurrenceInterval?.toString(),
      status: data.status?.id?.toString(),
    };
  }

  private populateDates(data: GetStandingInstructionsStandingInstructionIdResponse): void {
    if (data.validFrom) {
      this.validFrom = formatArrayDate(data.validFrom);
    }
    const rawData = data as unknown as Record<string, unknown>;
    if (rawData['validTill']) {
      const vt = rawData['validTill'] as unknown as number[];
      this.validTill = new Date(vt[0], vt[1] - 1, vt[2]);
    }
  }

  onOfficeChange(type: 'from' | 'to'): void {
    if (type === 'from') this.request.fromClientId = undefined;
    else this.request.toClientId = undefined;
    this.clearAccount(type);
    this.loadClients(type);
  }

  private loadClients(type: 'from' | 'to'): void {
    const officeIdStr = type === 'from' ? this.request.fromOfficeId : this.request.toOfficeId;
    const officeId = officeIdStr ? Number(officeIdStr) : undefined;
    if (!officeId) return;
    this.clientService
      .getClients(
        officeId,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      )
      .subscribe((data) => {
        if (type === 'from') {
          this.fromClients.set(Array.from(data.pageItems || []));
        } else {
          this.toClients.set(Array.from(data.pageItems || []));
        }
      });
  }

  onClientChange(type: 'from' | 'to'): void {
    this.onAccountTypeChange(type);
  }

  onAccountTypeChange(type: 'from' | 'to'): void {
    const clientId =
      type === 'from' ? Number(this.request.fromClientId) : Number(this.request.toClientId);
    const accountType = type === 'from' ? this.request.fromAccountType : this.request.toAccountType;

    this.clearAccount(type);
    if (!clientId) return;

    this.clientService.getClientsClientIdAccounts(clientId).subscribe((data) => {
      // A late answer for a client or type that is no longer selected must not fill the list.
      const current = type === 'from' ? this.request.fromClientId : this.request.toClientId;
      const currentType =
        type === 'from' ? this.request.fromAccountType : this.request.toAccountType;
      if (Number(current) !== clientId || currentType !== accountType) return;

      if (accountType === '2') {
        const savings = Array.from(data.savingsAccounts || []) as unknown as MiniAccount[];
        if (type === 'from') this.fromAccounts.set(savings);
        else this.toAccounts.set(savings);
      } else {
        const loans = Array.from(data.loanAccounts || []) as unknown as MiniAccount[];
        if (type === 'from') this.fromAccounts.set(loans);
        else this.toAccounts.set(loans);
      }
    });
  }

  /**
   * Drops the chosen account and its options.
   *
   * Fineract moves the money of the account id it is given and does not check that the account
   * belongs to the client sent with it, so an id left over from another client is not refused.
   */
  private clearAccount(type: 'from' | 'to'): void {
    if (type === 'from') {
      this.request.fromAccountId = undefined;
      this.fromAccounts.set([]);
    } else {
      this.request.toAccountId = undefined;
      this.toAccounts.set([]);
    }
  }

  onSubmit(): void {
    const payload = this.buildPayload();

    if (this.isEditMode) {
      this.updateInstruction(payload);
    } else {
      this.createInstruction(payload);
    }
  }

  private buildPayload(): StandingInstructionCreationRequest {
    const payload = this.mapBasicFields();
    return {
      ...payload,
      validFrom: formatDateToFineract(this.validFrom),
      validTill: this.validTill ? formatDateToFineract(this.validTill) : undefined,
      dateFormat: FINERACT_DATE_FORMAT,
      locale: FINERACT_LOCALE,
      monthDayFormat: 'dd MMMM',
    } as StandingInstructionCreationRequest;
  }

  private mapBasicFields(): Partial<StandingInstructionCreationRequest> {
    return {
      ...this.mapAccountFields(),
      ...this.mapRuleFields(),
    };
  }

  private toOptionalNumber(value?: string): number | undefined {
    return value ? Number(value) : undefined;
  }

  private mapAccountFields(): Partial<StandingInstructionCreationRequest> {
    return {
      fromOfficeId: this.toOptionalNumber(this.request.fromOfficeId),
      fromClientId: this.toOptionalNumber(this.request.fromClientId),
      fromAccountType: this.toOptionalNumber(this.request.fromAccountType),
      fromAccountId: this.toOptionalNumber(this.request.fromAccountId),
      toOfficeId: this.toOptionalNumber(this.request.toOfficeId),
      toClientId: this.toOptionalNumber(this.request.toClientId),
      toAccountType: this.toOptionalNumber(this.request.toAccountType),
      toAccountId: this.toOptionalNumber(this.request.toAccountId),
    };
  }

  private mapRuleFields(): Partial<StandingInstructionCreationRequest> {
    return {
      name: this.request.name,
      transferType: this.toOptionalNumber(this.request.transferType),
      amount: this.toOptionalNumber(this.request.amount),
      instructionType: this.toOptionalNumber(this.request.instructionType),
      priority: this.toOptionalNumber(this.request.priority),
      recurrenceType: this.toOptionalNumber(this.request.recurrenceType),
      recurrenceFrequency: this.toOptionalNumber(this.request.recurrenceFrequency),
      recurrenceInterval: this.toOptionalNumber(this.request.recurrenceInterval),
      status: this.toOptionalNumber(this.request.status),
    };
  }

  private updateInstruction(payload: StandingInstructionCreationRequest): void {
    this.instructionsService
      .putStandinginstructionsStandingInstructionId(this.instructionId!, undefined, payload)
      .subscribe({
        next: () => this.router.navigate([this.instructionsPath]),
        error: (err) => console.error('Update failed', err),
      });
  }

  private createInstruction(payload: StandingInstructionCreationRequest): void {
    this.instructionsService.postStandinginstructions(payload).subscribe({
      next: () => this.router.navigate([this.instructionsPath]),
      error: (err) => console.error('Creation failed', err),
    });
  }

  onCancel(): void {
    this.router.navigate([this.instructionsPath]);
  }
}
