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

import {
  Component,
  ElementRef,
  OnInit,
  OnDestroy,
  computed,
  linkedSignal,
  signal,
  inject,
  viewChild,
  viewChildren,
} from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { CLIENT_IMAGE_API, type ClientImageSize, I18N, TranslatePipe } from '../../core/adapters';
import { DecimalPipe } from '@angular/common';
import {
  ClientService,
  NotesService,
  GetClientsClientIdResponse,
  GetClientsLoanAccounts,
  GetClientsSavingsAccounts,
  PostClientsClientIdRequest,
  ShareAccountService,
} from '../../api';
import { StatusBadgeComponent, LoadErrorComponent, IsoDatePipe } from '../../shared';
import { RequiresPermissionDirective } from '../../shared/directives/requires-permission.directive';
import { createPermissionCheck } from '../../shared/utils/permission-check';
import { skipErrorToast } from '../../core/http/http-context';
import { resolveAccountActionType } from '../../core/utils/account-type-resolver';
import { ClientActionDialogComponent } from './client-action-dialog.component';
import {
  ClientTransferDialogComponent,
  ClientTransferResult,
} from './client-transfer-dialog.component';
import {
  ClientTransferResponseDialogComponent,
  ClientTransferResponseResult,
} from './client-transfer-response-dialog.component';
import { ClientStaffDialogComponent, ClientStaffResult } from './client-staff-dialog.component';
import {
  ClientSavingsAccountDialogComponent,
  ClientSavingsAccountResult,
} from './client-savings-account-dialog.component';
import { CLIENT_STATUS, ClientServicingFields } from './client-servicing.model';
import { ClientProfileFields } from './client-profile.model';
import { AvatarComponent } from '../../shared/components/avatar/avatar.component';
import { preparePhoto } from '../../shared/utils/client-photo';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import { switchMap, tap } from 'rxjs/operators';
import { NotificationService } from '../../core/services/notification.service';
import { ViewportService } from '../../core/services/viewport.service';
import {
  formatDateToFineract,
  FINERACT_DATE_FORMAT,
  FINERACT_LOCALE,
} from '../../core/utils/date-formatter';
import { ClientIdentifiersListComponent } from './tabs/client-identifiers-list.component';
import { ClientAddressesListComponent } from './tabs/client-addresses-list.component';
import { ClientFamilyMembersListComponent } from './tabs/client-family-members-list.component';
import { ClientNotesListComponent } from './tabs/client-notes-list.component';
import { ClientDocumentsListComponent } from './tabs/client-documents-list.component';
import { ClientStandingInstructionsTabComponent } from './tabs/client-standing-instructions-tab.component';
import { EntityDatatablesComponent } from '../../shared/components/entity-datatables/entity-datatables.component';
import { CdkTableModule } from '@angular/cdk/table';
import { DialogService } from '../../core/services/dialog.service';
import { TooltipDirective } from '../../shared/directives/tooltip.directive';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPopover,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular/standalone';

/**
 * The client accounts response includes amounts omitted by the generated model: from Fineract's
 * `LoanAccountSummaryData`, `originalLoan` is the principal and `loanBalance` what is still
 * outstanding.
 */
export type ClientLoanAccountRow = GetClientsLoanAccounts & {
  originalLoan?: number;
  loanBalance?: number;
};

/** Likewise `accountBalance`, from `SavingsAccountSummaryData`. */
export type ClientSavingsAccountRow = GetClientsSavingsAccounts & { accountBalance?: number };

/** One line of the accounts overview card. */
interface AccountsOverviewRow {
  readonly tab: ClientTab;
  readonly labelKey: string;
  readonly active: number;
  readonly total: number;
  /** `null` when the accounts of this type do not share a currency — see `accountsOverview`. */
  readonly amount: number | null;
}

/**
 * Totals one account type, or `null` where the accounts do not share a currency.
 *
 * Compared by `currency.code` rather than the display symbol, which two currencies can share.
 */
function totalled<T extends { currency?: { code?: string } }>(
  accounts: readonly T[],
  amountOf: (account: T) => number | undefined,
): number | null {
  const currencies = new Set(accounts.map((account) => account.currency?.code ?? ''));
  return currencies.size > 1
    ? null
    : accounts.reduce((sum, account) => sum + (amountOf(account) ?? 0), 0);
}

/** Shape the client action dialog resolves with. */
interface ClientActionResult {
  actionDate: Date;
  reasonId?: number;
  note?: string;
}

/**
 * Menu identifier to platform command name, for the two that differ.
 *
 * `undoReject` and `undoWithdraw` are not near-misses the platform tolerates — it answers
 * `400 "The query parameter command has an unsupported value of: undoReject"` and never reaches
 * the payload, so both menu items were dead. Matching is case-insensitive, so the casing here is
 * for readability; the words are what matter. See issue #273.
 */
const CLIENT_COMMAND_NAMES: Record<string, string> = {
  undoReject: 'UndoRejection',
  undoWithdraw: 'UndoWithdrawal',
};

/**
 * `depositType.id` on a client's deposit account. Verified against a running platform by opening
 * one of each: a fixed deposit comes back as 200 and a recurring deposit as 300, both inside the
 * same `savingsAccounts` array as plain savings.
 */
const DEPOSIT_TYPE = { savings: 100, fixed: 200, recurring: 300 } as const;

/**
 * Twice the avatar's rendered 64px, so the photo stays sharp on a high-density screen without
 * transferring the full stored image (up to 1024px) for a thumbnail.
 */
const PHOTO_SIZE: ClientImageSize = { maxWidth: 128, maxHeight: 128 };

interface ShareAccountRow {
  id?: number;
  accountNo?: string;
  productName?: string;
  status?: { value?: string };
}

/**
 * The tabs on this screen, named.
 *
 * They were positional strings — '0', '7' — which say nothing at the point of use and shift
 * meaning whenever a tab is inserted in the middle. The values are still strings because
 * `ion-segment` compares them as such.
 */
export const CLIENT_TAB = {
  details: 'details',
  savings: 'savings',
  loans: 'loans',
  identifiers: 'identifiers',
  addresses: 'addresses',
  familyMembers: 'familyMembers',
  notes: 'notes',
  documents: 'documents',
  customFields: 'customFields',
  deposits: 'deposits',
  shares: 'shares',
  standingInstructions: 'standingInstructions',
} as const;

export type ClientTab = (typeof CLIENT_TAB)[keyof typeof CLIENT_TAB];

@Component({
  selector: 'app-client-view',
  standalone: true,
  imports: [
    RouterModule,
    TranslatePipe,
    CdkTableModule,
    StatusBadgeComponent,
    LoadErrorComponent,
    RequiresPermissionDirective,
    AvatarComponent,
    ClientIdentifiersListComponent,
    ClientAddressesListComponent,
    ClientFamilyMembersListComponent,
    ClientNotesListComponent,
    ClientDocumentsListComponent,
    EntityDatatablesComponent,
    ClientStandingInstructionsTabComponent,
    DecimalPipe,
    IonIcon,
    IonButton,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonCard,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonPopover,
    IonList,
    IonItem,
    TooltipDirective,
    IsoDatePipe,
  ],
  template: `
    <div class="view-container">
      @if (loadError() === 'not-found') {
        <app-load-error
          testId="client-load-error"
          icon="person-remove-outline"
          [message]="'CLIENTS.ERRORS.NOT_FOUND' | appTranslate"
          [actionLabel]="'CLIENTS.BACK_TO_CLIENTS' | appTranslate"
          (action)="onBackToClients()"
        ></app-load-error>
      } @else if (loadError() === 'failed') {
        <app-load-error
          testId="client-load-error"
          [message]="'CLIENTS.LOAD_FAILED' | appTranslate"
          [actionLabel]="'COMMON.RETRY' | appTranslate"
          (action)="loadClientData()"
        ></app-load-error>
      } @else if (client()) {
        <ion-card class="header-card">
          <ion-card-content class="header-content">
            <div class="client-title-area">
              <app-avatar
                testIdPrefix="client-avatar"
                [src]="photo()"
                [name]="client()?.displayName"
                [alt]="'CLIENTS.PHOTO.ALT' | appTranslate: { name: client()?.displayName ?? '' }"
                [busy]="photoUploading()"
                [busyLabel]="'CLIENTS.PHOTO.UPLOADING' | appTranslate"
                (imageError)="photo.set(null)"
              />
              <!-- Opened from the Actions menu. Outside the popover, which is torn down on select. -->
              <input
                #photoInput
                type="file"
                accept="image/jpeg,image/png"
                hidden
                data-testid="client-photo-input"
                [attr.aria-label]="'CLIENTS.PHOTO.CHOOSE_FILE' | appTranslate"
                (change)="onPhotoSelected($event)"
              />
              <!--
                The camera's own input. Android 14+ answers an image-only "accept" with its photo
                picker, which offers no camera; "capture" asks for the camera directly. Same pipeline.
              -->
              @if (viewport.isCoarsePointer()) {
                <input
                  #cameraInput
                  type="file"
                  accept="image/jpeg,image/png"
                  capture="environment"
                  hidden
                  data-testid="client-camera-input"
                  [attr.aria-label]="'CLIENTS.PHOTO.CAMERA_INPUT' | appTranslate"
                  (change)="onPhotoSelected($event)"
                />
              }
              <div class="title-details">
                <h2>{{ client()?.displayName }}</h2>
                <div class="subtitle-row">
                  <span class="account-no">#{{ client()?.accountNo }}</span>
                  <span class="divider">|</span>
                  <span class="office-name">{{ client()?.officeName }}</span>
                  <app-status-badge [status]="client()?.status"></app-status-badge>
                  @if (assignedStaffName()) {
                    <span class="divider">|</span>
                    <span class="staff-name" data-testid="client-staff-name">
                      {{ assignedStaffName() }}
                    </span>
                  }
                </div>
              </div>
            </div>

            <div class="actions-area">
              <ion-button
                fill="outline"
                color="primary"
                (click)="onEditClient()"
                appRequiresPermission="UPDATE_CLIENT"
              >
                <ion-icon name="create-outline"></ion-icon>
                {{ 'COMMON.EDIT' | appTranslate }}
              </ion-button>

              <ion-button
                fill="outline"
                color="secondary"
                id="clientActionsMenu-trigger"
                [appRequiresPermission]="[
                  'ACTIVATE_CLIENT',
                  'CLOSE_CLIENT',
                  'REJECT_CLIENT',
                  'WITHDRAW_CLIENT',
                  'DELETE_CLIENT',
                  'REACTIVATE_CLIENT',
                  'UNDOREJECT_CLIENT',
                  'UNDOWITHDRAWAL_CLIENT',
                  'PROPOSETRANSFER_CLIENT',
                  'PROPOSEANDACCEPTTRANSFER_CLIENT',
                  'ACCEPTTRANSFER_CLIENT',
                  'REJECTTRANSFER_CLIENT',
                  'WITHDRAWTRANSFER_CLIENT',
                  'ASSIGNSTAFF_CLIENT',
                  'UNASSIGNSTAFF_CLIENT',
                  'UPDATESAVINGSACCOUNT_CLIENT',
                  'READ_CLIENTCHARGE',
                  'ALL_FUNCTIONS_READ',
                  'CREATE_CLIENTIMAGE',
                  'DELETE_CLIENTIMAGE',
                ]"
              >
                <ion-icon name="settings-outline"></ion-icon>
                {{ 'COMMON.ACTIONS' | appTranslate }}
              </ion-button>

              <ion-popover trigger="clientActionsMenu-trigger" [dismissOnSelect]="true">
                <ng-template>
                  <ion-list>
                    @if (client()?.status?.id === CLIENT_STATUS.PENDING) {
                      <ion-item
                        button
                        (click)="onClientAction('activate')"
                        appRequiresPermission="ACTIVATE_CLIENT"
                      >
                        <ion-icon slot="start" name="play-circle-outline"></ion-icon>
                        <ion-label>{{ 'ACTIONS.ACTIVATE_CLIENT' | appTranslate }}</ion-label>
                      </ion-item>
                      <ion-item
                        button
                        (click)="onClientAction('reject')"
                        appRequiresPermission="REJECT_CLIENT"
                      >
                        <ion-icon slot="start" name="alert-circle-outline"></ion-icon>
                        <ion-label>{{ 'ACTIONS.REJECT_CLIENT' | appTranslate }}</ion-label>
                      </ion-item>
                      <ion-item
                        button
                        (click)="onClientAction('withdraw')"
                        appRequiresPermission="WITHDRAW_CLIENT"
                      >
                        <ion-icon slot="start" name="close-circle-outline"></ion-icon>
                        <ion-label>{{ 'ACTIONS.WITHDRAW_CLIENT' | appTranslate }}</ion-label>
                      </ion-item>
                      <ion-item
                        button
                        (click)="onDeleteClient()"
                        appRequiresPermission="DELETE_CLIENT"
                      >
                        <ion-icon slot="start" name="trash-outline"></ion-icon>
                        <ion-label>{{ 'COMMON.DELETE' | appTranslate }}</ion-label>
                      </ion-item>
                    }
                    @if (client()?.status?.id === CLIENT_STATUS.ACTIVE) {
                      <ion-item
                        button
                        (click)="onClientAction('close')"
                        appRequiresPermission="CLOSE_CLIENT"
                      >
                        <ion-icon slot="start" name="close-outline"></ion-icon>
                        <ion-label>{{ 'ACTIONS.CLOSE_CLIENT' | appTranslate }}</ion-label>
                      </ion-item>
                      <ion-item
                        button
                        (click)="onProposeTransfer()"
                        data-testid="client-propose-transfer-action"
                        appRequiresPermission="PROPOSETRANSFER_CLIENT"
                      >
                        <ion-icon slot="start" name="swap-horizontal-outline"></ion-icon>
                        <ion-label>{{
                          'CLIENTS.ACTIONS.PROPOSE_TRANSFER' | appTranslate
                        }}</ion-label>
                      </ion-item>
                      <ion-item
                        button
                        (click)="onProposeAndAcceptTransfer()"
                        data-testid="client-propose-and-accept-transfer-action"
                        appRequiresPermission="PROPOSEANDACCEPTTRANSFER_CLIENT"
                      >
                        <ion-icon slot="start" name="git-compare-outline"></ion-icon>
                        <ion-label>
                          {{ 'CLIENTS.ACTIONS.PROPOSE_AND_ACCEPT_TRANSFER' | appTranslate }}
                        </ion-label>
                      </ion-item>
                    }

                    @if (client()?.status?.id === CLIENT_STATUS.TRANSFER_IN_PROGRESS) {
                      <ion-item
                        button
                        (click)="onAcceptTransfer()"
                        data-testid="client-accept-transfer-action"
                        appRequiresPermission="ACCEPTTRANSFER_CLIENT"
                      >
                        <ion-icon slot="start" name="checkmark-circle-outline"></ion-icon>
                        <ion-label>{{
                          'CLIENTS.ACTIONS.ACCEPT_TRANSFER' | appTranslate
                        }}</ion-label>
                      </ion-item>
                      <ion-item
                        button
                        (click)="onRejectTransfer()"
                        data-testid="client-reject-transfer-action"
                        appRequiresPermission="REJECTTRANSFER_CLIENT"
                      >
                        <ion-icon slot="start" name="close-circle-outline"></ion-icon>
                        <ion-label>{{
                          'CLIENTS.ACTIONS.REJECT_TRANSFER' | appTranslate
                        }}</ion-label>
                      </ion-item>
                    }

                    <!--
                      Withdrawing is offered from "on hold" as well as "in progress". A rejected
                      transfer leaves the client on hold at the source office, and this command is
                      the only way back to Active from there.
                    -->
                    @if (isTransferPending()) {
                      <ion-item
                        button
                        (click)="onWithdrawTransfer()"
                        data-testid="client-withdraw-transfer-action"
                        appRequiresPermission="WITHDRAWTRANSFER_CLIENT"
                      >
                        <ion-icon slot="start" name="arrow-undo-outline"></ion-icon>
                        <ion-label>{{
                          'CLIENTS.ACTIONS.WITHDRAW_TRANSFER' | appTranslate
                        }}</ion-label>
                      </ion-item>
                    }

                    @if (canServiceClient()) {
                      <ion-item
                        button
                        (click)="onAssignStaff()"
                        data-testid="client-assign-staff-action"
                        appRequiresPermission="ASSIGNSTAFF_CLIENT"
                      >
                        <ion-icon slot="start" name="person-add-outline"></ion-icon>
                        <ion-label>{{ 'CLIENTS.ACTIONS.ASSIGN_STAFF' | appTranslate }}</ion-label>
                      </ion-item>
                      @if (assignedStaffId() !== undefined) {
                        <ion-item
                          button
                          (click)="onUnassignStaff()"
                          data-testid="client-unassign-staff-action"
                          appRequiresPermission="UNASSIGNSTAFF_CLIENT"
                        >
                          <ion-icon slot="start" name="person-remove-outline"></ion-icon>
                          <ion-label>{{
                            'CLIENTS.ACTIONS.UNASSIGN_STAFF' | appTranslate
                          }}</ion-label>
                        </ion-item>
                      }
                      <ion-item
                        button
                        (click)="onUpdateSavingsAccount()"
                        data-testid="client-update-savings-account-action"
                        appRequiresPermission="UPDATESAVINGSACCOUNT_CLIENT"
                      >
                        <ion-icon slot="start" name="wallet-outline"></ion-icon>
                        <ion-label>
                          {{ 'CLIENTS.ACTIONS.UPDATE_SAVINGS_ACCOUNT' | appTranslate }}
                        </ion-label>
                      </ion-item>
                    }
                    @if (client()?.status?.id === CLIENT_STATUS.CLOSED) {
                      <ion-item
                        button
                        (click)="onClientAction('reactivate')"
                        appRequiresPermission="REACTIVATE_CLIENT"
                      >
                        <ion-icon slot="start" name="refresh-outline"></ion-icon>
                        <ion-label>{{ 'ACTIONS.REACTIVATE_CLIENT' | appTranslate }}</ion-label>
                      </ion-item>
                    }
                    @if (client()?.status?.id === CLIENT_STATUS.REJECTED) {
                      <ion-item
                        button
                        (click)="onClientAction('undoReject')"
                        appRequiresPermission="UNDOREJECT_CLIENT"
                      >
                        <ion-icon slot="start" name="arrow-undo-outline"></ion-icon>
                        <ion-label>{{ 'ACTIONS.UNDO_REJECT_CLIENT' | appTranslate }}</ion-label>
                      </ion-item>
                    }
                    @if (client()?.status?.id === CLIENT_STATUS.WITHDRAWN) {
                      <ion-item
                        button
                        (click)="onClientAction('undoWithdraw')"
                        appRequiresPermission="UNDOWITHDRAWAL_CLIENT"
                      >
                        <ion-icon slot="start" name="arrow-undo-outline"></ion-icon>
                        <ion-label>{{ 'ACTIONS.UNDO_WITHDRAW_CLIENT' | appTranslate }}</ion-label>
                      </ion-item>
                    }
                    <ion-item
                      button
                      (click)="onViewCharges()"
                      data-testid="client-charges-action"
                      appRequiresPermission="READ_CLIENTCHARGE"
                    >
                      <ion-icon slot="start" name="receipt-outline"></ion-icon>
                      <ion-label>{{ 'CLIENT_CHARGES.TITLE' | appTranslate }}</ion-label>
                    </ion-item>
                    <ion-item
                      button
                      (click)="onViewCollateral()"
                      data-testid="client-collateral-action"
                      appRequiresPermission="ALL_FUNCTIONS_READ"
                    >
                      <ion-icon slot="start" name="shield-checkmark-outline"></ion-icon>
                      <ion-label>{{ 'CLIENT_COLLATERAL.TITLE' | appTranslate }}</ion-label>
                    </ion-item>
                    <!-- Offered in every client status: Fineract accepts a photo on closed and
                         rejected clients too. Replacing is a POST, so it needs CREATE, not UPDATE. -->
                    <ion-item
                      button
                      (click)="onChoosePhoto()"
                      data-testid="client-upload-photo-action"
                      appRequiresPermission="CREATE_CLIENTIMAGE"
                    >
                      <ion-icon slot="start" name="camera-outline"></ion-icon>
                      <ion-label>{{
                        photoPresent()
                          ? ('CLIENTS.PHOTO.REPLACE' | appTranslate)
                          : ('CLIENTS.PHOTO.UPLOAD' | appTranslate)
                      }}</ion-label>
                    </ion-item>
                    <!-- Touch devices only: a desktop has no camera to point at a client. -->
                    @if (viewport.isCoarsePointer()) {
                      <ion-item
                        button
                        (click)="onTakePhoto()"
                        data-testid="client-take-photo-action"
                        appRequiresPermission="CREATE_CLIENTIMAGE"
                      >
                        <ion-icon slot="start" name="aperture-outline"></ion-icon>
                        <ion-label>{{ 'CLIENTS.PHOTO.TAKE' | appTranslate }}</ion-label>
                      </ion-item>
                    }
                    @if (photoPresent()) {
                      <ion-item
                        button
                        (click)="onRemovePhoto()"
                        data-testid="client-remove-photo-action"
                        appRequiresPermission="DELETE_CLIENTIMAGE"
                      >
                        <ion-icon slot="start" name="trash-outline"></ion-icon>
                        <ion-label>{{ 'CLIENTS.PHOTO.REMOVE' | appTranslate }}</ion-label>
                      </ion-item>
                    }
                  </ion-list>
                </ng-template>
              </ion-popover>

              <ion-button color="primary" id="createMenu-trigger">
                <ion-icon name="add-outline"></ion-icon>
                {{ 'ACTIONS.NEW_ACCOUNT' | appTranslate }}
              </ion-button>

              <ion-popover trigger="createMenu-trigger" [dismissOnSelect]="true">
                <ng-template>
                  <ion-list>
                    <ion-item button (click)="onCreateLoan()" appRequiresPermission="CREATE_LOAN">
                      <ion-icon slot="start" name="business-outline"></ion-icon>
                      <ion-label>{{ 'ACTIONS.LOAN_ACCOUNT' | appTranslate }}</ion-label>
                    </ion-item>
                    <ion-item
                      button
                      (click)="onCreateSavings()"
                      appRequiresPermission="CREATE_SAVINGSACCOUNT"
                    >
                      <ion-icon slot="start" name="wallet-outline"></ion-icon>
                      <ion-label>{{ 'ACTIONS.SAVINGS_ACCOUNT' | appTranslate }}</ion-label>
                    </ion-item>
                    <ion-item
                      button
                      (click)="onCreateFixed()"
                      appRequiresPermission="CREATE_FIXEDDEPOSITACCOUNT"
                    >
                      <ion-icon slot="start" name="lock-closed-outline"></ion-icon>
                      <ion-label>{{ 'ACTIONS.FIXED_DEPOSIT' | appTranslate }}</ion-label>
                    </ion-item>
                    <ion-item
                      button
                      (click)="onCreateRecurring()"
                      appRequiresPermission="CREATE_RECURRINGDEPOSITACCOUNT"
                    >
                      <ion-icon slot="start" name="refresh-circle-outline"></ion-icon>
                      <ion-label>{{ 'ACTIONS.RECURRING_DEPOSIT' | appTranslate }}</ion-label>
                    </ion-item>
                    <ion-item
                      button
                      (click)="onCreateShare()"
                      data-testid="client-new-share-account-action"
                      appRequiresPermission="CREATE_SHAREACCOUNT"
                    >
                      <ion-icon slot="start" name="pie-chart-outline"></ion-icon>
                      <ion-label>{{ 'ACTIONS.SHARE_ACCOUNT' | appTranslate }}</ion-label>
                    </ion-item>
                  </ion-list>
                </ng-template>
              </ion-popover>

              <ion-button fill="clear" (click)="onBack()">
                <ion-icon name="arrow-back-outline"></ion-icon>
                {{ 'COMMON.BACK' | appTranslate }}
              </ion-button>
            </div>
          </ion-card-content>
        </ion-card>

        <div class="content-body">
          <ion-segment [value]="activeTab()" (ionChange)="onTabChange($any($event).detail.value)">
            <ion-segment-button [value]="TAB.details">
              <ion-label>{{ 'CLIENTS.DETAILS' | appTranslate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button [value]="TAB.savings">
              <ion-label>{{ 'CLIENTS.SAVINGS_ACCOUNTS' | appTranslate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button [value]="TAB.loans">
              <ion-label>{{ 'CLIENTS.LOAN_ACCOUNTS' | appTranslate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button [value]="TAB.identifiers">
              <ion-label>{{ 'CLIENTS.IDENTIFIERS' | appTranslate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button [value]="TAB.addresses">
              <ion-label>{{ 'CLIENTS.ADDRESSES' | appTranslate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button [value]="TAB.familyMembers">
              <ion-label>{{ 'CLIENTS.FAMILY_MEMBERS' | appTranslate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button [value]="TAB.notes">
              <ion-label>{{ 'CLIENTS.NOTES' | appTranslate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button [value]="TAB.documents">
              <ion-label>{{ 'CLIENTS.DOCUMENTS' | appTranslate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button [value]="TAB.customFields">
              <ion-label>{{ 'SYSTEM.CUSTOM_FIELDS' | appTranslate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button [value]="TAB.deposits" data-testid="client-tab-deposits">
              <ion-label>{{ 'CLIENTS.DEPOSIT_ACCOUNTS' | appTranslate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button [value]="TAB.shares" data-testid="client-tab-shares">
              <ion-label>{{ 'CLIENTS.SHARE_ACCOUNTS' | appTranslate }}</ion-label>
            </ion-segment-button>
            <ion-segment-button
              [value]="TAB.standingInstructions"
              data-testid="client-tab-standing-instructions"
            >
              <ion-label>{{ 'SAVINGS.STANDING_INSTRUCTIONS' | appTranslate }}</ion-label>
            </ion-segment-button>
          </ion-segment>

          @if (activeTab() === TAB.details) {
            <div class="tab-content">
              <div class="info-grid">
                <ion-card class="info-card">
                  <ion-card-header>
                    <ion-card-title>
                      <ion-icon name="id-card-outline"></ion-icon>
                      {{ 'CLIENTS.GENERAL_PROFILE' | appTranslate }}
                    </ion-card-title>
                  </ion-card-header>
                  <ion-card-content class="details-list">
                    <div class="detail-item">
                      <span class="label">{{ 'CLIENTS.FIRST_NAME' | appTranslate }}</span>
                      <span class="value">{{ client()?.firstname || '-' }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="label">{{ 'CLIENTS.LAST_NAME' | appTranslate }}</span>
                      <span class="value">{{ client()?.lastname || '-' }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="label">{{ 'CLIENTS.DATE_OF_BIRTH' | appTranslate }}</span>
                      <span class="value" data-testid="client-date-of-birth">{{
                        profile().dateOfBirth | appIsoDate
                      }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="label">{{ 'COMMON.EXTERNAL_ID' | appTranslate }}</span>
                      <span class="value">{{ client()?.externalId || '-' }}</span>
                    </div>
                    <!--
                      Was the literal word "Person", whatever the client is. Fineract sends
                      legalForm as an EnumOptionData, so an Entity client was labelled a
                      person on its own details page.
                    -->
                    <div class="detail-item">
                      <span class="label">{{ 'CLIENTS.LEGAL_FORM' | appTranslate }}</span>
                      <span class="value" data-testid="client-legal-form">{{
                        profile().legalForm?.value || '—'
                      }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="label">{{ 'CLIENTS.GENDER' | appTranslate }}</span>
                      <span class="value" data-testid="client-gender">{{
                        profile().gender?.name || '—'
                      }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="label">{{ 'CLIENTS.CLIENT_TYPE' | appTranslate }}</span>
                      <span class="value" data-testid="client-type">{{
                        profile().clientType?.name || '—'
                      }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="label">{{ 'CLIENTS.CLASSIFICATION' | appTranslate }}</span>
                      <span class="value" data-testid="client-classification">{{
                        profile().clientClassification?.name || '—'
                      }}</span>
                    </div>
                  </ion-card-content>
                </ion-card>

                <ion-card class="info-card">
                  <ion-card-header>
                    <ion-card-title>
                      <ion-icon name="mail-open-outline"></ion-icon>
                      {{ 'CLIENTS.CONTACT_STATUS' | appTranslate }}
                    </ion-card-title>
                  </ion-card-header>
                  <ion-card-content class="details-list">
                    <div class="detail-item">
                      <span class="label">{{ 'COMMON.EMAIL' | appTranslate }}</span>
                      <span class="value">{{ client()?.emailAddress || '-' }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="label">{{ 'CLIENTS.MOBILE_NO' | appTranslate }}</span>
                      <span class="value" data-testid="client-mobile-number">{{
                        profile().mobileNo || '—'
                      }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="label">{{ 'COMMON.ACTIVATION_DATE' | appTranslate }}</span>
                      <span class="value">{{ this.client()?.activationDate | appIsoDate }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="label">{{ 'CLIENTS.TIMELINE_SUBMITTED' | appTranslate }}</span>
                      <span class="value">{{
                        this.client()?.timeline?.submittedOnDate | appIsoDate
                      }}</span>
                    </div>
                    <!--
                      Group membership, which this page did not mention at all. Staff need it
                      before opening an individual account for someone who is in a
                      joint-liability group.
                    -->
                    <div class="detail-item">
                      <span class="label">{{ 'CLIENTS.GROUPS' | appTranslate }}</span>
                      <span class="value" data-testid="client-groups">
                        @if (clientGroups().length === 0) {
                          {{ 'CLIENTS.NO_GROUPS' | appTranslate }}
                        } @else {
                          @for (group of clientGroups(); track group.id) {
                            @if (canViewGroups()) {
                              <a
                                class="clickable-link"
                                [routerLink]="['/groups/view', group.id]"
                                [attr.data-testid]="'client-group-' + group.id"
                                >{{ group.name }}</a
                              >
                            } @else {
                              <span [attr.data-testid]="'client-group-' + group.id">{{
                                group.name
                              }}</span>
                            }
                            @if (!$last) {
                              <span class="group-separator">, </span>
                            }
                          }
                        }
                      </span>
                    </div>
                  </ion-card-content>
                </ion-card>

                <!--
                  What the client owes and holds, in one place. Answering that used to mean
                  opening up to four tabs and adding the rows up by eye.

                  Shares are absent on purpose: they are not in GET /clients/{id}/accounts
                  and are fetched only when their tab is opened, so a count here would either
                  cost every client view an extra request or report a zero that is not one.
                -->
                <ion-card class="info-card accounts-overview">
                  <ion-card-header>
                    <ion-card-title>
                      <ion-icon name="wallet-outline"></ion-icon>
                      {{ 'CLIENTS.ACCOUNTS_OVERVIEW' | appTranslate }}
                    </ion-card-title>
                  </ion-card-header>
                  <ion-card-content>
                    <table class="overview-table" data-testid="client-accounts-overview">
                      <thead>
                        <tr>
                          <th scope="col">{{ 'COMMON.TYPE' | appTranslate }}</th>
                          <th scope="col" class="numeric">
                            {{ 'CLIENTS.ACTIVE_COUNT' | appTranslate }}
                          </th>
                          <th scope="col" class="numeric">{{ 'COMMON.TOTAL' | appTranslate }}</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (row of accountsOverview(); track row.tab) {
                          <tr>
                            <!--
                              A label, not a control. It was an ion-button that switched to the
                              matching tab, which duplicated the tab sitting directly above it
                              and gave the page a second button accessibly named "Loan Accounts"
                              beside the New Account menu's "Loan Account" — two controls one
                              word apart, which is ambiguous to read out and was ambiguous to
                              address: it broke the New Account locator in
                              functional-coverage.spec.ts.
                            -->
                            <th scope="row">{{ row.labelKey | appTranslate }}</th>
                            <td class="numeric" [attr.data-testid]="'overview-count-' + row.tab">
                              {{ row.active }} / {{ row.total }}
                            </td>
                            <td class="numeric" [attr.data-testid]="'overview-amount-' + row.tab">
                              @if (row.amount === null) {
                                —
                              } @else {
                                {{ row.amount | number: '1.2-2' }}
                              }
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </ion-card-content>
                </ion-card>
              </div>
            </div>
          }
          @if (activeTab() === TAB.savings) {
            <div class="tab-content">
              <ion-card class="table-card">
                <ion-card-content>
                  @if (plainSavingsAccounts().length > 0) {
                    <table cdk-table [dataSource]="plainSavingsAccounts()" class="full-width-table">
                      <ng-container cdkColumnDef="accountNo">
                        <th cdk-header-cell *cdkHeaderCellDef>
                          {{ 'COMMON.ACCOUNT_NO' | appTranslate }}
                        </th>
                        <td cdk-cell *cdkCellDef="let account">
                          @if (canViewSavings()) {
                            <a
                              class="clickable-link"
                              [routerLink]="['/products/savings-accounts/view', account.id]"
                            >
                              {{ account.accountNo }}
                            </a>
                          } @else {
                            {{ account.accountNo }}
                          }
                        </td>
                      </ng-container>

                      <ng-container cdkColumnDef="productName">
                        <th cdk-header-cell *cdkHeaderCellDef>
                          {{ 'COMMON.PRODUCT' | appTranslate }}
                        </th>
                        <td cdk-cell *cdkCellDef="let account">{{ account.productName }}</td>
                      </ng-container>

                      <ng-container cdkColumnDef="balance">
                        <th cdk-header-cell *cdkHeaderCellDef>
                          {{ 'COMMON.BALANCE' | appTranslate }}
                        </th>
                        <td cdk-cell *cdkCellDef="let account">
                          {{ account.currency?.displaySymbol }}
                          {{ account.accountBalance || 0 | number: '1.2-2' }}
                        </td>
                      </ng-container>

                      <ng-container cdkColumnDef="status">
                        <th cdk-header-cell *cdkHeaderCellDef>
                          {{ 'COMMON.STATUS' | appTranslate }}
                        </th>
                        <td cdk-cell *cdkCellDef="let account">
                          <app-status-badge [status]="account.status"></app-status-badge>
                        </td>
                      </ng-container>

                      <ng-container cdkColumnDef="actions">
                        <th cdk-header-cell *cdkHeaderCellDef>
                          {{ 'COMMON.ACTIONS' | appTranslate }}
                        </th>
                        <td cdk-cell *cdkCellDef="let account">
                          <ion-button
                            fill="clear"
                            color="primary"
                            (click)="onSavingsTransaction(account.id, 'deposit')"
                            appRequiresPermission="DEPOSIT_SAVINGSACCOUNT"
                            [attr.aria-label]="'SAVINGS.DEPOSIT' | appTranslate"
                            [appTooltip]="'SAVINGS.DEPOSIT' | appTranslate"
                          >
                            <ion-icon name="add-circle-outline"></ion-icon>
                          </ion-button>

                          @if (account.status?.value === 'Submitted and pending approval') {
                            <ion-button
                              fill="clear"
                              color="secondary"
                              (click)="onSavingsAction(account.id, 'approve', account)"
                              appRequiresPermission="APPROVE_SAVINGSACCOUNT"
                              [attr.aria-label]="'LOANS.APPROVE' | appTranslate"
                              [appTooltip]="'LOANS.APPROVE' | appTranslate"
                            >
                              <ion-icon name="checkmark-circle-outline"></ion-icon>
                            </ion-button>
                          }

                          @if (account.status?.value === 'Approved') {
                            <ion-button
                              fill="clear"
                              color="primary"
                              (click)="onSavingsAction(account.id, 'activate', account)"
                              appRequiresPermission="ACTIVATE_SAVINGSACCOUNT"
                              [attr.aria-label]="'LOANS.ACTIVATE' | appTranslate"
                              [appTooltip]="'LOANS.ACTIVATE' | appTranslate"
                            >
                              <ion-icon name="play-circle-outline"></ion-icon>
                            </ion-button>
                          }

                          @if (account.status?.value === 'Active') {
                            <ion-button
                              fill="clear"
                              color="danger"
                              (click)="onSavingsAction(account.id, 'close', account)"
                              appRequiresPermission="CLOSE_SAVINGSACCOUNT"
                              [attr.aria-label]="'LOANS.CLOSE' | appTranslate"
                              [appTooltip]="'LOANS.CLOSE' | appTranslate"
                            >
                              <ion-icon name="close-circle-outline"></ion-icon>
                            </ion-button>
                          }

                          <ion-button
                            fill="clear"
                            color="danger"
                            (click)="onSavingsTransaction(account.id, 'withdrawal')"
                            appRequiresPermission="WITHDRAW_SAVINGSACCOUNT"
                            [attr.aria-label]="'SAVINGS.WITHDRAWAL' | appTranslate"
                            [appTooltip]="'SAVINGS.WITHDRAWAL' | appTranslate"
                          >
                            <ion-icon name="remove-circle-outline"></ion-icon>
                          </ion-button>
                        </td>
                      </ng-container>

                      <tr cdk-header-row *cdkHeaderRowDef="savingsColumns"></tr>
                      <tr cdk-row *cdkRowDef="let row; columns: savingsColumns"></tr>
                    </table>
                  } @else {
                    <div class="empty-state">
                      <ion-icon name="wallet-outline"></ion-icon>
                      <p>{{ 'CLIENTS.NO_SAVINGS_ACCOUNTS' | appTranslate }}</p>
                      <ion-button
                        color="primary"
                        data-testid="client-create-savings-account"
                        (click)="onCreateSavings()"
                        appRequiresPermission="CREATE_SAVINGSACCOUNT"
                      >
                        <ion-icon slot="start" name="add-outline"></ion-icon>
                        {{ 'ACTIONS.CREATE_SAVINGS_ACCOUNT' | appTranslate }}
                      </ion-button>
                    </div>
                  }
                </ion-card-content>
              </ion-card>
            </div>
          }
          @if (activeTab() === TAB.loans) {
            <div class="tab-content">
              <ion-card class="table-card">
                <ion-card-content>
                  @if (loanAccounts().length > 0) {
                    <table
                      cdk-table
                      [dataSource]="loanAccounts()"
                      class="full-width-table"
                      data-testid="client-loan-accounts"
                    >
                      <ng-container cdkColumnDef="accountNo">
                        <th cdk-header-cell *cdkHeaderCellDef>
                          {{ 'COMMON.ACCOUNT_NO' | appTranslate }}
                        </th>
                        <td cdk-cell *cdkCellDef="let account">
                          @if (canViewLoan()) {
                            <a class="clickable-link" [routerLink]="['/loans/view', account.id]">
                              {{ account.accountNo }}
                            </a>
                          } @else {
                            {{ account.accountNo }}
                          }
                        </td>
                      </ng-container>

                      <ng-container cdkColumnDef="productName">
                        <th cdk-header-cell *cdkHeaderCellDef>
                          {{ 'COMMON.PRODUCT' | appTranslate }}
                        </th>
                        <td cdk-cell *cdkCellDef="let account">{{ account.productName }}</td>
                      </ng-container>

                      <ng-container cdkColumnDef="principal">
                        <th cdk-header-cell *cdkHeaderCellDef>
                          {{ 'LOANS.PRINCIPAL' | appTranslate }}
                        </th>
                        <td cdk-cell *cdkCellDef="let account">
                          @if (
                            account.originalLoan !== undefined && account.originalLoan !== null
                          ) {
                            {{ account.currency?.displaySymbol }}
                            {{ account.originalLoan | number: '1.2-2' }}
                          } @else {
                            —
                          }
                        </td>
                      </ng-container>

                      <ng-container cdkColumnDef="status">
                        <th cdk-header-cell *cdkHeaderCellDef>
                          {{ 'COMMON.STATUS' | appTranslate }}
                        </th>
                        <td cdk-cell *cdkCellDef="let account">
                          <app-status-badge [status]="account.status"></app-status-badge>
                        </td>
                      </ng-container>

                      <ng-container cdkColumnDef="actions">
                        <th cdk-header-cell *cdkHeaderCellDef>
                          {{ 'COMMON.ACTIONS' | appTranslate }}
                        </th>
                        <td cdk-cell *cdkCellDef="let account">
                          <ion-button
                            fill="clear"
                            color="primary"
                            (click)="onLoanTransaction(account.id, 'repayment')"
                            appRequiresPermission="REPAYMENT_LOAN"
                            [attr.aria-label]="'LOANS.REPAYMENT' | appTranslate"
                            [appTooltip]="'LOANS.REPAYMENT' | appTranslate"
                          >
                            <ion-icon name="card-outline"></ion-icon>
                          </ion-button>

                          @if (account.status?.value === 'Submitted and pending approval') {
                            <ion-button
                              fill="clear"
                              color="secondary"
                              (click)="onLoanAction(account.id, 'approve')"
                              [attr.aria-label]="'LOANS.APPROVE' | appTranslate"
                              [appTooltip]="'LOANS.APPROVE' | appTranslate"
                            >
                              <ion-icon name="checkmark-circle-outline"></ion-icon>
                            </ion-button>
                          }

                          @if (account.status?.value === 'Approved') {
                            <ion-button
                              fill="clear"
                              color="secondary"
                              (click)="onLoanAction(account.id, 'disburse')"
                              [attr.aria-label]="'LOANS.DISBURSE' | appTranslate"
                              [appTooltip]="'LOANS.DISBURSE' | appTranslate"
                            >
                              <ion-icon name="open-outline"></ion-icon>
                            </ion-button>
                          }

                          @if (account.status?.active) {
                            <ion-button
                              fill="clear"
                              color="danger"
                              (click)="onLoanAction(account.id, 'close')"
                              appRequiresPermission="CLOSE_LOAN"
                              [attr.aria-label]="'LOANS.CLOSE' | appTranslate"
                              [appTooltip]="'LOANS.CLOSE' | appTranslate"
                            >
                              <ion-icon name="close-circle-outline"></ion-icon>
                            </ion-button>
                          }
                        </td>
                      </ng-container>

                      <tr cdk-header-row *cdkHeaderRowDef="loanColumns"></tr>
                      <tr cdk-row *cdkRowDef="let row; columns: loanColumns"></tr>
                    </table>
                  } @else {
                    <div class="empty-state">
                      <ion-icon name="card-outline"></ion-icon>
                      <p>{{ 'CLIENTS.NO_LOAN_ACCOUNTS' | appTranslate }}</p>
                      <ion-button
                        color="primary"
                        data-testid="client-create-loan-account"
                        (click)="onCreateLoan()"
                        appRequiresPermission="CREATE_LOAN"
                      >
                        <ion-icon slot="start" name="add-outline"></ion-icon>
                        {{ 'LOANS.CREATE_LOAN' | appTranslate }}
                      </ion-button>
                    </div>
                  }
                </ion-card-content>
              </ion-card>
            </div>
          }
          @if (activeTab() === TAB.identifiers) {
            <div class="tab-content">
              <app-client-identifiers-list [clientId]="clientId()"></app-client-identifiers-list>
            </div>
          }
          @if (activeTab() === TAB.addresses) {
            <div class="tab-content">
              <app-client-addresses-list [clientId]="clientId()"></app-client-addresses-list>
            </div>
          }
          @if (activeTab() === TAB.familyMembers) {
            <div class="tab-content">
              <app-client-family-members-list
                [clientId]="clientId()"
              ></app-client-family-members-list>
            </div>
          }
          @if (activeTab() === TAB.notes) {
            <div class="tab-content">
              <app-client-notes-list [clientId]="clientId()"></app-client-notes-list>
            </div>
          }
          @if (activeTab() === TAB.documents) {
            <div class="tab-content">
              <app-client-documents-list [clientId]="clientId()"></app-client-documents-list>
            </div>
          }
          @if (activeTab() === TAB.customFields) {
            <div class="tab-content">
              <app-entity-datatables
                apptableName="m_client"
                [entityId]="clientId()"
              ></app-entity-datatables>
            </div>
          }

          @if (activeTab() === TAB.deposits) {
            <div class="tab-content">
              <h2>{{ 'CLIENTS.FIXED_DEPOSITS' | appTranslate }}</h2>
              @if (fixedDepositAccounts().length === 0) {
                <p class="empty-state" data-testid="client-fixed-deposits-empty">
                  {{ 'CLIENTS.NO_FIXED_DEPOSITS' | appTranslate }}
                </p>
              } @else {
                <table class="accounts-table" data-testid="client-fixed-deposits">
                  <tbody>
                    @for (account of fixedDepositAccounts(); track account.id) {
                      <tr>
                        <td>
                          @if (canViewFixedDeposit()) {
                            <a
                              class="clickable-link"
                              [routerLink]="['/products/fixed-deposits/view', account.id]"
                              >{{ account.accountNo }}</a
                            >
                          } @else {
                            {{ account.accountNo }}
                          }
                        </td>
                        <td>{{ account.productName }}</td>
                        <td>{{ account.status?.value }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              }

              <h2>{{ 'CLIENTS.RECURRING_DEPOSITS' | appTranslate }}</h2>
              @if (recurringDepositAccounts().length === 0) {
                <p class="empty-state" data-testid="client-recurring-deposits-empty">
                  {{ 'CLIENTS.NO_RECURRING_DEPOSITS' | appTranslate }}
                </p>
              } @else {
                <table class="accounts-table" data-testid="client-recurring-deposits">
                  <tbody>
                    @for (account of recurringDepositAccounts(); track account.id) {
                      <tr>
                        <td>
                          @if (canViewRecurringDeposit()) {
                            <a
                              class="clickable-link"
                              [routerLink]="['/products/recurring-deposits/view', account.id]"
                              >{{ account.accountNo }}</a
                            >
                          } @else {
                            {{ account.accountNo }}
                          }
                        </td>
                        <td>{{ account.productName }}</td>
                        <td>{{ account.status?.value }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              }
            </div>
          }

          @if (activeTab() === TAB.shares) {
            <div class="tab-content">
              @if (shareAccounts().length === 0) {
                <div class="empty-state" data-testid="client-share-accounts-empty">
                  <ion-icon name="pie-chart-outline"></ion-icon>
                  <p>{{ 'CLIENTS.NO_SHARE_ACCOUNTS' | appTranslate }}</p>
                  <ion-button
                    color="primary"
                    data-testid="client-create-share-account"
                    (click)="onCreateShare()"
                    appRequiresPermission="CREATE_SHAREACCOUNT"
                  >
                    <ion-icon slot="start" name="add-outline"></ion-icon>
                    {{ 'SHARE_ACCOUNTS.CREATE' | appTranslate }}
                  </ion-button>
                </div>
              } @else {
                <table class="accounts-table" data-testid="client-share-accounts">
                  <tbody>
                    @for (account of shareAccounts(); track account.id) {
                      <tr>
                        <td>
                          <a
                            class="clickable-link"
                            [routerLink]="['/products/shares/view', account.id]"
                            >{{ account.accountNo }}</a
                          >
                        </td>
                        <td>{{ account.productName }}</td>
                        <td>{{ account.status?.value }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              }
            </div>
          }

          @if (activeTab() === TAB.standingInstructions) {
            <div class="tab-content">
              <app-client-standing-instructions-tab
                [clientId]="clientId()"
              ></app-client-standing-instructions-tab>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .accounts-overview .overview-table {
        width: 100%;
        border-collapse: collapse;
      }
      .overview-table th,
      .overview-table td {
        padding: 8px 0;
        border-bottom: 1px solid var(--ion-color-step-150, #e0e0e0);
        text-align: left;
      }
      .overview-table .numeric {
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      .overview-table th[scope='row'] {
        font-weight: 400;
      }
      .group-separator {
        color: var(--text-muted);
      }
      .view-container {
        padding: 24px;
        max-width: 1200px;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        gap: 24px;
      }
      .header-card {
        border-radius: 12px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
      }
      .header-content {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 16px;
      }
      .client-title-area {
        display: flex;
        align-items: center;
        gap: 16px;
      }
      .title-details h2 {
        margin: 0 0 4px 0;
        font-size: 24px;
        font-weight: 600;
        color: var(--text-color);
      }
      .subtitle-row {
        display: flex;
        align-items: center;
        gap: 8px;
        color: var(--text-muted);
        font-size: 14px;
      }
      .divider {
        color: var(--border-color);
      }
      .actions-area {
        display: flex;
        gap: 12px;
        align-items: center;
      }
      .tab-group {
        background-color: var(--card-bg);
        border-radius: 12px;
        box-shadow: var(--shadow-sm);
      }
      .tab-content {
        padding: 24px;
      }
      .info-grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 24px;
      }
      .info-card {
        border-radius: 8px;
        border: 1px solid var(--border-color);
      }
      .info-card mat-card-header {
        margin-bottom: 12px;
      }
      .info-card mat-card-title {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 16px;
        font-weight: 600;
        color: var(--secondary-color);
      }
      .details-list {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .detail-item {
        display: flex;
        justify-content: space-between;
        padding-bottom: 8px;
        border-bottom: 1px solid var(--border-color);
      }
      .detail-item .label {
        color: var(--text-muted);
        font-size: 14px;
        font-weight: 500;
      }
      .detail-item .value {
        color: var(--text-color);
        font-size: 14px;
        font-weight: 600;
      }
      .table-card {
        border: 1px solid #eaedf1;
        box-shadow: none;
      }
      .full-width-table {
        width: 100%;
      }
      .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 48px;
        color: var(--text-muted);
      }
      .empty-state mat-icon {
        font-size: 48px;
        width: 48px;
        height: 48px;
        margin-bottom: 12px;
      }
      .empty-state p {
        margin: 0;
        font-size: 16px;
      }
      .empty-state ion-button {
        margin-top: 16px;
      }
      .clickable-link {
        color: var(--primary-text);
        text-decoration: none;
        font-weight: 500;
        cursor: pointer;
      }
      .clickable-link:hover {
        text-decoration: underline;
      }
    `,
  ],
})
export class ClientViewComponent implements OnInit, OnDestroy {
  /** Selected tab; mat-tab-group tracked this internally, ion-segment does not. */
  /** Exposed so the template names its tabs instead of numbering them. */
  protected readonly TAB = CLIENT_TAB;

  private readonly popovers = viewChildren(IonPopover);

  readonly activeTab = signal<ClientTab>(CLIENT_TAB.details);
  private readonly clientService = inject(ClientService);
  private readonly notesService = inject(NotesService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialogService = inject(DialogService);
  private readonly shareAccountService = inject(ShareAccountService);
  private readonly i18n = inject(I18N);
  private readonly clientImages = inject(CLIENT_IMAGE_API);
  private readonly notifications = inject(NotificationService);
  private readonly photoInput = viewChild<ElementRef<HTMLInputElement>>('photoInput');
  private readonly cameraInput = viewChild<ElementRef<HTMLInputElement>>('cameraInput');
  /** Decides whether "Take Photo" is offered: only where the pointer is a finger. */
  protected readonly viewport = inject(ViewportService);

  /**
   * Whether the account screens this client's tables link to can actually be opened.
   *
   * A client's accounts come back with READ_CLIENT alone, but each account screen is gated on its
   * own code, so a reader was shown account numbers as links whose only destination was
   * `/forbidden`. The number still renders; only the link is withheld.
   */
  protected readonly canViewLoan = createPermissionCheck('READ_LOAN');
  protected readonly canViewSavings = createPermissionCheck('READ_SAVINGSACCOUNT');
  protected readonly canViewFixedDeposit = createPermissionCheck('READ_FIXEDDEPOSITACCOUNT');
  protected readonly canViewRecurringDeposit = createPermissionCheck(
    'READ_RECURRINGDEPOSITACCOUNT',
  );
  protected readonly canViewGroups = createPermissionCheck('READ_GROUP');

  readonly clientId = signal(0);
  readonly client = signal<GetClientsClientIdResponse | null>(null);
  /** Read-only identification fields omitted by the generated response model. */
  readonly profile = computed<ClientProfileFields>(
    () => (this.client() as unknown as ClientProfileFields | null) ?? {},
  );
  /**
   * Whether the client has a photo. Seeded from each load of the client, and set directly after
   * an upload or a removal so the header and the menu follow without reloading the client.
   */
  readonly photoPresent = linkedSignal(() => this.profile().imagePresent === true);
  /** Bumped after an upload, so the photo is read again. */
  readonly photoVersion = signal(0);
  /**
   * A spinner rather than a percentage: the application's `HttpClient` runs on the fetch backend,
   * which cannot report upload progress. See `ClientImageUploadEvent`.
   */
  readonly photoUploading = signal(false);
  /** The photo as a `data:` URL, or `null` while there is none to show. */
  readonly photo = signal<string | null>(null);
  /**
   * What to read, keyed on the client that is **loaded** rather than on the route's id, so the id
   * and its `imagePresent` always belong to the same client while a new one is loading.
   */
  private readonly photoRequest = computed(
    () => ({
      clientId: this.client()?.id,
      present: this.photoPresent(),
      version: this.photoVersion(),
    }),
    // Reloading the same client after a command is not a reason to read its photo again.
    {
      equal: (a, b) =>
        a.clientId === b.clientId && a.present === b.present && a.version === b.version,
    },
  );
  /**
   * `'not-found'` covers both a missing client and one the caller lacks permission to see —
   * Fineract's 404 and 403 read the same to the user, and distinguishing them here would leak
   * which is true, telling an unauthorized caller a client id is valid. `'failed'` is anything
   * else (a 500, a dropped connection), where retrying the same request can succeed.
   */
  readonly loadError = signal<'not-found' | 'failed' | null>(null);
  readonly loanAccounts = signal<ClientLoanAccountRow[]>([]);
  readonly savingsAccounts = signal<ClientSavingsAccountRow[]>([]);
  readonly shareAccounts = signal<ShareAccountRow[]>([]);

  /**
   * Fineract returns savings, fixed deposits and recurring deposits in one `savingsAccounts`
   * array, told apart only by `depositType.id` — 100, 200 and 300, confirmed against a running
   * platform. They are three different products with three different screens, so listing them
   * together sent a fixed deposit to the savings account view.
   */
  readonly plainSavingsAccounts = computed(() => this.depositAccountsOfType(DEPOSIT_TYPE.savings));
  readonly fixedDepositAccounts = computed(() => this.depositAccountsOfType(DEPOSIT_TYPE.fixed));
  readonly recurringDepositAccounts = computed(() =>
    this.depositAccountsOfType(DEPOSIT_TYPE.recurring),
  );

  private depositAccountsOfType(typeId: number): ClientSavingsAccountRow[] {
    return this.savingsAccounts().filter(
      (account) => (account.depositType?.id ?? DEPOSIT_TYPE.savings) === typeId,
    );
  }

  /** The groups this client belongs to, as `GET /clients/{id}` lists them. */
  readonly clientGroups = computed(() =>
    (this.client()?.groups ?? []).filter((group) => group.id !== undefined),
  );

  /**
   * One row per account type: how many are active out of how many exist, and what they come to.
   *
   * The amounts are the platform's own per-account figures, `loanBalance` and `accountBalance`,
   * both of which `GET /clients/{id}/accounts` returns and the generated models omit (#653).
   * A type holding more than one currency reports no amount: 500 USD plus 500 INR is 1000 of
   * nothing, and the per-account tables below still show each balance with its own symbol.
   */
  readonly accountsOverview = computed<AccountsOverviewRow[]>(() => {
    const loans = this.loanAccounts();
    return [
      {
        tab: CLIENT_TAB.loans,
        labelKey: 'CLIENTS.LOAN_ACCOUNTS',
        active: loans.filter((loan) => loan.status?.active === true).length,
        total: loans.length,
        amount: totalled(loans, (loan) => loan.loanBalance),
      },
      this.depositRow(CLIENT_TAB.savings, 'CLIENTS.SAVINGS_ACCOUNTS', this.plainSavingsAccounts()),
      this.depositRow(CLIENT_TAB.deposits, 'CLIENTS.DEPOSIT_ACCOUNTS', [
        ...this.fixedDepositAccounts(),
        ...this.recurringDepositAccounts(),
      ]),
    ];
  });

  private depositRow(
    tab: ClientTab,
    labelKey: string,
    accounts: readonly ClientSavingsAccountRow[],
  ): AccountsOverviewRow {
    return {
      tab,
      labelKey,
      active: accounts.filter((account) => account.status?.active === true).length,
      total: accounts.length,
      amount: totalled(accounts, (account) => account.accountBalance),
    };
  }

  savingsColumns = ['accountNo', 'productName', 'balance', 'status', 'actions'];
  loanColumns = ['accountNo', 'productName', 'principal', 'status', 'actions'];

  /** Exposed so the template can name the statuses it gates on rather than spell out ids. */
  protected readonly CLIENT_STATUS = CLIENT_STATUS;

  /**
   * The fields `GetClientsClientIdResponse` does not describe but the endpoint returns.
   * See {@link ClientServicingFields} for why this cast is here rather than a spec change.
   */
  private readonly servicing = computed<ClientServicingFields>(
    () => (this.client() as unknown as ClientServicingFields | null) ?? {},
  );
  readonly assignedStaffId = computed(() => this.servicing().staffId);
  readonly assignedStaffName = computed(() => this.servicing().staffName);
  readonly defaultSavingsAccountId = computed(() => this.servicing().savingsAccountId);

  /** True while a transfer is awaiting an answer, and while a rejected one is on hold. */
  readonly isTransferPending = computed(() => {
    const status = this.client()?.status?.id;
    return (
      status === CLIENT_STATUS.TRANSFER_IN_PROGRESS || status === CLIENT_STATUS.TRANSFER_ON_HOLD
    );
  });

  /**
   * Whether the day-to-day servicing actions apply. Staff assignment and the default savings
   * account are settings on a live record; a client who has been rejected, withdrawn or closed
   * has nobody to service and no account to disburse into.
   */
  readonly canServiceClient = computed(() => {
    const status = this.client()?.status?.id;
    return status === CLIENT_STATUS.PENDING || status === CLIENT_STATUS.ACTIVE;
  });

  /**
   * Reads the photo whenever the client, its `imagePresent` or `photoVersion` changes. Only when
   * `imagePresent` says there is one, so a client without a photo costs no request and no 404.
   * Any failed read leaves the initials; see `ClientImageApi.get`.
   */
  constructor() {
    let shownFor: number | undefined;
    toObservable(this.photoRequest)
      .pipe(
        tap(({ clientId }) => {
          // Another client's photo must not stay on screen while this one's is read.
          if (clientId !== shownFor) {
            this.photo.set(null);
            shownFor = clientId;
          }
        }),
        // `switchMap`, so a slow read for the previous client can never land on this one.
        switchMap(({ clientId, present }) =>
          clientId !== undefined && present
            ? this.clientImages.get(clientId, PHOTO_SIZE)
            : of(null),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((photo) => this.photo.set(photo));
  }

  ngOnInit() {
    this.route.paramMap.subscribe((params) => {
      const id = params.get('id');
      if (id) {
        this.clientId.set(+id);
        this.loadClientData();
      }
    });
  }

  ngOnDestroy(): void {
    for (const popover of this.popovers()) {
      void popover.dismiss().catch(() => false);
    }
  }

  /**
   * `skipErrorToast()` because this screen renders the failure itself — the global toast
   * otherwise prints Fineract's raw `defaultUserMessage`/parameter name (e.g. "[id] Client not
   * found with valuer 99999") over a blank page.
   *
   * The accounts are fetched from here rather than beside this call for the same reason. They
   * are derived from the client, so when the client cannot be read — a different office's
   * record, or a role without READ_CLIENT — the accounts request is refused identically, and it
   * does *not* skip the toast. Firing the two in parallel therefore put exactly the toast this
   * method suppresses back on the screen, beside the page's own "this client doesn't exist, or
   * you don't have permission to view it". Ordering them removes the duplicate and the
   * request that could never have succeeded.
   */
  loadClientData() {
    this.clientService
      .getClientsClientId(this.clientId(), undefined, 'body', false, {
        context: skipErrorToast(),
      })
      .subscribe({
        next: (data) => {
          this.client.set(data);
          this.loadError.set(null);
          this.loadClientAccounts();
        },
        error: (err: HttpErrorResponse) => {
          this.loadError.set(err.status === 404 || err.status === 403 ? 'not-found' : 'failed');
        },
      });
  }

  onBackToClients(): void {
    this.router.navigate(['/clients']);
  }

  loadClientAccounts() {
    this.clientService.getClientsClientIdAccounts(this.clientId()).subscribe({
      next: (accounts) => {
        this.loanAccounts.set(Array.from(accounts.loanAccounts || []));
        this.savingsAccounts.set(Array.from(accounts.savingsAccounts || []));
      },
      error: (err) => console.error('Failed to load client accounts', err),
    });
  }

  /**
   * Share accounts, fetched when the tab is opened rather than with the client.
   *
   * They do not come back with the client's other accounts, so they need a request of their own —
   * and most visits to a client never open this tab, so making it eager would add a request to
   * every one of them. `skipErrorToast` because a tenant that does not use the shares module
   * should not be told about it in a toast every time a client is opened.
   *
   * Worth knowing when reading this tab: the list returns only approved and active accounts. A
   * share application still pending approval is readable by id but absent from the list, so it
   * will not appear here — the platform omits it, this screen does not filter it out.
   */
  private loadShareAccounts(): void {
    if (this.shareAccountsLoaded) {
      return;
    }
    this.shareAccountsLoaded = true;
    this.shareAccountService
      .getAccountsType('share', 0, 200, 'body', false, { context: skipErrorToast() })
      .subscribe({
        next: (response) => {
          const rows = [
            ...((response.pageItems as Iterable<ShareAccountRow & { clientId?: number }>) ?? []),
          ];
          this.shareAccounts.set(rows.filter((row) => row.clientId === this.clientId()));
        },
        error: () => this.shareAccounts.set([]),
      });
  }

  /** Set on the first visit to the shares tab, so re-selecting it does not refetch. */
  private shareAccountsLoaded = false;

  /** Loads what a tab needs the first time it is opened. */
  onTabChange(tab: ClientTab): void {
    this.activeTab.set(tab);
    if (tab === CLIENT_TAB.shares) {
      this.loadShareAccounts();
    }
  }

  onEditClient() {
    this.router.navigate(['/clients/edit', this.clientId()]);
  }

  private buildClientActionPayload(
    command: string,
    result: { actionDate: Date; reasonId?: number; note?: string },
    formattedDate: string,
  ): Record<string, unknown> {
    const payload: Record<string, unknown> = {
      locale: FINERACT_LOCALE,
      dateFormat: FINERACT_DATE_FORMAT,
    };

    switch (command) {
      case 'activate':
        payload['activationDate'] = formattedDate;
        break;
      case 'close':
        payload['closedOnDate'] = formattedDate;
        payload['closureReasonId'] = result.reasonId;
        if (result.note) payload['comments'] = result.note;
        break;
      case 'reject':
        payload['rejectionDate'] = formattedDate;
        payload['rejectionReasonId'] = result.reasonId;
        if (result.note) payload['comments'] = result.note;
        break;
      case 'withdraw':
        payload['withdrawalDate'] = formattedDate;
        payload['withdrawalReasonId'] = result.reasonId;
        if (result.note) payload['comments'] = result.note;
        break;
      case 'reactivate':
        payload['reactivationDate'] = formattedDate;
        break;
      case 'undoReject':
      case 'undoWithdraw':
        payload['reopenedDate'] = formattedDate;
        break;
    }
    return payload;
  }

  onClientAction(command: string): Promise<void> {
    return this.dialogService
      .open<ClientActionResult>(ClientActionDialogComponent, {
        data: {
          // `undoReject` has to become UNDO_REJECT_CLIENT, not UNDOREJECT_CLIENT: the
          // catalogue words the key as the action reads, and a bare toUpperCase() welds the
          // camel hump shut. The miss was silent — the dialog titled itself
          // `ACTIONS.UNDOREJECT_CLIENT` — until the e2e translation gate caught it. Same
          // transformation savings-account-view uses for its confirm keys.
          title: `ACTIONS.${command.replaceAll(/([A-Z])/g, '_$1').toUpperCase()}_CLIENT`,
          command: command,
          clientId: this.clientId(),
        },
      })
      .then((result) => {
        if (!result) return;

        const formattedDate = formatDateToFineract(result.actionDate);
        const payload = this.buildClientActionPayload(command, result, formattedDate);

        this.clientService
          .postClientsClientId(
            this.clientId(),
            payload as PostClientsClientIdRequest,
            CLIENT_COMMAND_NAMES[command] ?? command,
          )
          .subscribe({
            next: () => {
              const isNoteOnlyCommand =
                command === 'activate' ||
                command === 'reactivate' ||
                command === 'undoReject' ||
                command === 'undoWithdraw';

              if (result.note && isNoteOnlyCommand) {
                this.notesService
                  .postResourceTypeResourceIdNotes('clients', this.clientId(), {
                    note: result.note,
                  })
                  .subscribe({
                    next: () => this.loadClientData(),
                    error: (err) => {
                      console.error('Failed to save activation note', err);
                      this.loadClientData();
                    },
                  });
              } else {
                this.loadClientData();
              }
            },
            error: (err) => console.error(`Failed to execute ${command}`, err),
          });
      });
  }

  /**
   * Posts a client command and reloads.
   *
   * Every body here is cast: `PostClientsClientIdRequest` describes only the
   * activate/reject/withdraw/close family, so `destinationOfficeId`, `staffId` and
   * `savingsAccountId` have no declared home. See {@link ClientServicingFields}.
   *
   * No error toast is raised — `errorInterceptor` already shows one carrying the platform's own
   * message, which for these commands is the useful part ("The Client with id `18` is not
   * awaiting transfer" says more than anything this component could add).
   */
  private runClientCommand(command: string, body: Record<string, unknown>): void {
    this.clientService
      .postClientsClientId(this.clientId(), body as PostClientsClientIdRequest, command)
      .subscribe({
        next: () => this.loadClientData(),
        error: () => undefined,
      });
  }

  onProposeTransfer(): Promise<void> {
    return this.openTransferDialog('propose');
  }

  onProposeAndAcceptTransfer(): Promise<void> {
    return this.openTransferDialog('proposeAndAccept');
  }

  private async openTransferDialog(mode: 'propose' | 'proposeAndAccept'): Promise<void> {
    const result = await this.dialogService.open<ClientTransferResult>(
      ClientTransferDialogComponent,
      { data: { mode, officeId: this.client()?.officeId } },
    );
    if (!result) return;

    const body: Record<string, unknown> = {
      destinationOfficeId: result.destinationOfficeId,
    };
    // `proposeTransfer` requires a date and the locale/format that make it parseable;
    // `proposeAndAcceptTransfer` rejects `transferDate` outright, so neither is sent for it.
    if (mode === 'propose' && result.transferDate) {
      body['transferDate'] = formatDateToFineract(result.transferDate);
      body['locale'] = FINERACT_LOCALE;
      body['dateFormat'] = FINERACT_DATE_FORMAT;
    }
    if (result.note) body['note'] = result.note;

    this.runClientCommand(
      mode === 'propose' ? 'proposeTransfer' : 'proposeAndAcceptTransfer',
      body,
    );
  }

  onAcceptTransfer(): Promise<void> {
    return this.respondToTransfer('acceptTransfer', {
      titleKey: 'CLIENTS.ACTIONS.ACCEPT_TRANSFER',
      messageKey: 'CLIENTS.CONFIRM_ACCEPT_TRANSFER',
    });
  }

  onRejectTransfer(): Promise<void> {
    return this.respondToTransfer('rejectTransfer', {
      titleKey: 'CLIENTS.ACTIONS.REJECT_TRANSFER',
      messageKey: 'CLIENTS.CONFIRM_REJECT_TRANSFER',
      destructive: true,
    });
  }

  onWithdrawTransfer(): Promise<void> {
    return this.respondToTransfer('withdrawTransfer', {
      titleKey: 'CLIENTS.ACTIONS.WITHDRAW_TRANSFER',
      messageKey: 'CLIENTS.CONFIRM_WITHDRAW_TRANSFER',
      destructive: true,
    });
  }

  /**
   * The three answers to a pending transfer. All take an optional note and nothing else — a date
   * or a `locale` is refused with "The parameter … is not supported", so the body is built here
   * rather than shared with {@link buildClientActionPayload}.
   */
  private async respondToTransfer(
    command: string,
    data: {
      titleKey: string;
      messageKey: string;
      destructive?: boolean;
    },
  ): Promise<void> {
    const result = await this.dialogService.open<ClientTransferResponseResult>(
      ClientTransferResponseDialogComponent,
      { data },
    );
    if (!result) return;

    this.runClientCommand(command, result.note ? { note: result.note } : {});
  }

  async onAssignStaff(): Promise<void> {
    const result = await this.dialogService.open<ClientStaffResult>(ClientStaffDialogComponent, {
      data: { officeId: this.client()?.officeId, staffId: this.assignedStaffId() },
    });
    if (!result) return;

    this.runClientCommand('assignStaff', { staffId: result.staffId });
  }

  async onUnassignStaff(): Promise<void> {
    const staffId = this.assignedStaffId();
    if (staffId === undefined) return;

    const confirmed = await this.dialogService.confirm({
      title: this.i18n.translate('CLIENTS.ACTIONS.UNASSIGN_STAFF'),
      message: this.i18n.translate('CLIENTS.CONFIRM_UNASSIGN_STAFF'),
      destructive: true,
    });
    if (!confirmed) return;

    // `staffId` is mandatory even to unassign — an empty body answers
    // "The parameter `staffId` is mandatory." So the current holder is echoed back.
    this.runClientCommand('unassignStaff', { staffId });
  }

  async onUpdateSavingsAccount(): Promise<void> {
    const result = await this.dialogService.open<ClientSavingsAccountResult>(
      ClientSavingsAccountDialogComponent,
      { data: { clientId: this.clientId(), savingsAccountId: this.defaultSavingsAccountId() } },
    );
    if (!result) return;

    this.runClientCommand('updateSavingsAccount', { savingsAccountId: result.savingsAccountId });
  }

  /** Opens the file chooser, which on a phone also offers the camera. */
  /**
   * Opens the camera. Its input carries `capture`, because Android 14+ answers an image-only
   * file input with the photo picker alone. The photo goes through {@link onPhotoSelected} like
   * any other, so it is validated, re-encoded (dropping its location) and uploaded the same way.
   */
  onTakePhoto(): void {
    if (this.photoUploading()) return;
    this.cameraInput()?.nativeElement.click();
  }

  onChoosePhoto(): void {
    if (this.photoUploading()) return;
    this.photoInput()?.nativeElement.click();
  }

  /**
   * Checks, re-encodes and uploads the chosen photo, then shows it without reloading the client.
   *
   * A file refused here is reported here, because nothing was sent. A failed upload is reported
   * by `errorInterceptor`, which separates a permission refusal from Fineract's rule violations.
   */
  async onPhotoSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Cleared now, so choosing the same file again still fires `change`.
    input.value = '';
    if (!file || this.photoUploading()) return;

    const prepared = await preparePhoto(file);
    if (prepared.status !== 'ok') {
      const message =
        prepared.status === 'size'
          ? this.i18n.translate('CLIENTS.PHOTO.TOO_LARGE')
          : prepared.status === 'unreadable'
            ? this.i18n.translate('CLIENTS.PHOTO.UNREADABLE')
            : this.i18n.translate('CLIENTS.PHOTO.INVALID_TYPE');
      void this.notifications.error(message);
      return;
    }

    const clientId = this.clientId();
    this.photoUploading.set(true);
    this.clientImages.upload(clientId, prepared.photo).subscribe({
      next: (event) => {
        // Only `done` matters to a spinner; see `photoUploading`.
        if (event.type !== 'done') return;
        // The user may have moved to another client while this was in flight.
        if (this.clientId() === clientId) {
          this.photoPresent.set(true);
          this.photoVersion.update((version) => version + 1);
        }
        void this.notifications.success(this.i18n.translate('CLIENTS.PHOTO.UPLOADED'));
      },
      // The global error toast has reported it; only the spinner is ours to clear.
      error: () => this.photoUploading.set(false),
      complete: () => this.photoUploading.set(false),
    });
  }

  async onRemovePhoto(): Promise<void> {
    const confirmed = await this.dialogService.confirm({
      title: this.i18n.translate('CLIENTS.PHOTO.REMOVE'),
      message: this.i18n.translate('CLIENTS.PHOTO.CONFIRM_REMOVE'),
      confirmText: this.i18n.translate('CLIENTS.PHOTO.REMOVE'),
      destructive: true,
    });
    if (!confirmed) return;

    const clientId = this.clientId();
    // A failure is reported by the global error toast, and the photo is left as it was.
    this.clientImages.remove(clientId).subscribe({
      next: () => {
        if (this.clientId() === clientId) this.photoPresent.set(false);
        void this.notifications.success(this.i18n.translate('CLIENTS.PHOTO.REMOVED'));
      },
      error: () => undefined,
    });
  }

  onDeleteClient() {
    if (confirm('Are you sure you want to delete this client? This action cannot be undone.')) {
      this.clientService.deleteClientsClientId(this.clientId()).subscribe({
        next: () => {
          this.router.navigate(['/clients']);
        },
        error: (err) => console.error('Failed to delete client', err),
      });
    }
  }

  onCreateLoan() {
    this.router.navigate(['/loans/create'], {
      queryParams: { clientId: this.clientId() },
    });
  }

  onCreateSavings() {
    this.router.navigate(['/products/savings-accounts/create'], {
      queryParams: { clientId: this.clientId() },
    });
  }

  onCreateFixed() {
    this.router.navigate(['/products/fixed-deposits/create'], {
      queryParams: { clientId: this.clientId() },
    });
  }

  onCreateRecurring() {
    this.router.navigate(['/products/recurring-deposits/create'], {
      queryParams: { clientId: this.clientId() },
    });
  }

  onCreateShare() {
    this.router.navigate(['/products/shares/create'], {
      queryParams: { clientId: this.clientId() },
    });
  }

  onViewCharges() {
    this.router.navigate(['/clients', this.clientId(), 'charges']);
  }

  onViewCollateral() {
    this.router.navigate(['/clients', this.clientId(), 'collaterals']);
  }

  onSavingsTransaction(accountId: number, command: string) {
    this.router.navigate([`/products/savings-accounts/${accountId}/transactions/${command}`]);
  }

  onSavingsAction(accountId: number, command: string, account: Record<string, unknown>) {
    const type = resolveAccountActionType(account);
    this.router.navigate([`/products/${type}/${accountId}/action/${command}`]);
  }

  onLoanAction(loanId: number, command: string) {
    this.router.navigate([`/products/loan/${loanId}/action/${command}`]);
  }

  onLoanTransaction(loanId: number, type: string) {
    this.router.navigate([`/loans/${loanId}/transactions/${type}`]);
  }

  onBack() {
    this.router.navigate(['/clients']);
  }
}
