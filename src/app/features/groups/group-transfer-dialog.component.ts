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

import { Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Subject, catchError, debounce, of, switchMap, timer } from 'rxjs';

import { GROUP_SEARCH_API, OVERLAY, TranslatePipe } from '../../core/adapters';
import { ButtonComponent } from '../../ui/button/button.component';
import {
  SearchableSelectComponent,
  SearchableSelectOption,
} from '../../ui/searchable-select/searchable-select.component';
import { GROUP_STATUS, GroupClientMember } from './group-detail.model';

export interface GroupTransferDialogData {
  /** The group the clients leave. */
  groupId: number;
  /** Fineract refuses a destination in another office. */
  officeId?: number;
  members: GroupClientMember[];
}

export interface GroupTransferResult {
  destinationGroupId: number;
  clientIds: number[];
  inheritLoanOfficer: boolean;
}

/**
 * Chooses which members of a group move to another group, and which group that is.
 *
 * Only active members are offered. Fineract refuses any other, and one refusal fails the whole
 * request, so an inactive member would also hold back the ones picked with it.
 *
 * Only active groups are offered as a destination. Fineract does not check this itself: it would
 * move the clients into a closed group.
 *
 * There is no choice to leave loans behind. The request has a `transferActiveLoans` field, but
 * Fineract never reads it: loans that are pending, approved or active always move with the client.
 * The dialog says so instead of offering a switch that does nothing.
 */
@Component({
  selector: 'app-group-transfer-dialog',
  standalone: true,
  imports: [FormsModule, TranslatePipe, ButtonComponent, SearchableSelectComponent],
  template: `
    <h2 class="dialog-title">{{ 'GROUPS.TRANSFER_CLIENTS' | appTranslate }}</h2>
    <div class="dialog-content">
      <fieldset class="members">
        <legend class="field-label">{{ 'GROUPS.TRANSFER_MEMBERS' | appTranslate }}</legend>
        <div class="member-list">
          @for (member of activeMembers(); track member.id) {
            <label class="option">
              <input
                type="checkbox"
                [attr.data-testid]="'group-transfer-member-' + member.id"
                [checked]="selected().has(member.id!)"
                (change)="toggle(member.id!)"
              />
              <span>
                {{ member.displayName }}
                @if (member.accountNo) {
                  <span class="account-no">({{ member.accountNo }})</span>
                }
              </span>
            </label>
          }
        </div>
      </fieldset>
      @if (activeMembers().length < data().members.length) {
        <p class="note" data-testid="group-transfer-inactive-note">
          {{ 'GROUPS.TRANSFER_INACTIVE_NOTE' | appTranslate }}
        </p>
      }

      <div class="destination">
        <span class="field-label" aria-hidden="true">
          {{ 'GROUPS.DESTINATION_GROUP' | appTranslate }}
          <span class="required-marker">*</span>
        </span>
        <app-searchable-select
          name="destinationGroupId"
          testId="group-transfer-destination"
          [ariaLabel]="'GROUPS.DESTINATION_GROUP' | appTranslate"
          [placeholder]="'GROUPS.SELECT_GROUP' | appTranslate"
          [serverSearch]="true"
          [options]="destinations()"
          [loading]="loading()"
          (searchChange)="search($event)"
          [ngModel]="destinationGroupId()"
          (ngModelChange)="destinationGroupId.set($event)"
        />
      </div>

      <label class="option">
        <input
          type="checkbox"
          name="inheritLoanOfficer"
          data-testid="group-transfer-inherit-officer"
          [ngModel]="inheritLoanOfficer()"
          (ngModelChange)="inheritLoanOfficer.set($event)"
        />
        <span>{{ 'GROUPS.TRANSFER_INHERIT_OFFICER' | appTranslate }}</span>
      </label>

      <p class="note" data-testid="group-transfer-loans-note">
        {{ 'GROUPS.TRANSFER_LOANS_NOTE' | appTranslate }}
      </p>
    </div>
    <div class="dialog-actions">
      <app-button type="button" emphasis="quiet" intent="neutral" (click)="onCancel()">
        {{ 'COMMON.CANCEL' | appTranslate }}
      </app-button>
      <app-button
        type="button"
        data-testid="group-transfer-confirm"
        [disabled]="!isValid()"
        (click)="onConfirm()"
      >
        {{ 'GROUPS.TRANSFER_CLIENTS' | appTranslate }}
      </app-button>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        padding: 24px;
      }
      .dialog-title {
        margin: 0 0 16px;
        font-size: 1.25rem;
      }
      .dialog-content {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
      .dialog-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 24px;
      }
      .members {
        margin: 0;
        padding: 0;
        border: 0;
      }
      .member-list,
      app-searchable-select {
        box-sizing: border-box;
        margin-top: 4px;
        padding: 4px 12px;
        border: 1px solid var(--border-color);
        border-radius: 8px;
        background: var(--card-bg);
      }
      .member-list {
        max-height: 240px;
        overflow-y: auto;
      }
      .option {
        display: flex;
        align-items: center;
        gap: 8px;
        min-height: 36px;
      }
      .option input {
        flex: 0 0 auto;
        width: auto;
        margin: 0;
      }
      .account-no,
      .note,
      .field-label {
        color: var(--text-muted);
        font-size: 0.8125rem;
      }
      .note {
        margin: 0;
      }
      .required-marker {
        color: var(--error-color);
      }
    `,
  ],
})
export class GroupTransferDialogComponent implements OnInit {
  private readonly overlay = inject(OVERLAY);
  private readonly groupSearch = inject(GROUP_SEARCH_API);
  private readonly destroyRef = inject(DestroyRef);

  readonly data = input.required<GroupTransferDialogData>();

  readonly activeMembers = computed(() =>
    this.data().members.filter((member) => member.status?.id === GROUP_STATUS.ACTIVE),
  );
  readonly selected = signal<ReadonlySet<number>>(new Set());
  readonly destinations = signal<readonly SearchableSelectOption[]>([]);
  readonly loading = signal(false);
  readonly destinationGroupId = signal<number | undefined>(undefined);
  readonly inheritLoanOfficer = signal(true);
  readonly isValid = computed(
    () => this.selected().size > 0 && this.destinationGroupId() !== undefined,
  );

  private readonly searchTerm = new Subject<string>();

  ngOnInit(): void {
    this.searchTerm
      .pipe(
        debounce((term) => (term ? timer(300) : of(0))),
        switchMap((term) =>
          this.groupSearch.search(this.data().officeId, term).pipe(catchError(() => of([]))),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((groups) => {
        this.destinations.set(
          groups
            .filter((group) => group.active && group.id !== this.data().groupId)
            .map(({ id, name, accountNumber }) => ({
              value: id,
              label: accountNumber ? `${name} (${accountNumber})` : name,
            })),
        );
        this.loading.set(false);
      });
  }

  search(term: string): void {
    this.loading.set(true);
    this.searchTerm.next(term.trim());
  }

  toggle(clientId: number): void {
    const next = new Set(this.selected());
    if (!next.delete(clientId)) next.add(clientId);
    this.selected.set(next);
  }

  onCancel(): void {
    void this.overlay.dismissModal();
  }

  onConfirm(): void {
    const destinationGroupId = this.destinationGroupId();
    if (!this.selected().size || destinationGroupId === undefined) return;
    void this.overlay.dismissModal<GroupTransferResult>({
      destinationGroupId,
      clientIds: [...this.selected()],
      inheritLoanOfficer: this.inheritLoanOfficer(),
    });
  }
}
