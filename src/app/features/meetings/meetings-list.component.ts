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

import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ColumnDef, CellTemplateDirective } from '../../shared';
import { DataTableComponent } from '../../shared/components/data-table/data-table.component';
import { MeetingsService, MeetingData } from '../../api';
import { I18N, TranslatePipe } from '../../core/adapters';
import { formatArrayDate } from '../../core/utils/date-formatter';
import { TooltipDirective } from '../../shared/directives/tooltip.directive';
import { DialogService } from '../../core/services/dialog.service';
import { MeetingAttendanceApi } from '../../core/adapters/api/meeting-attendance.api';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { SearchableSelectComponent } from '../../ui/searchable-select/searchable-select.component';
import { ButtonComponent } from '../../ui/button/button.component';

/**
 * Lists the meetings recorded against a single group or center. The entity type
 * ('groups' / 'centers') and entity id are read from the route snapshot; create and
 * delete actions operate within that entity's meeting collection.
 */
@Component({
  selector: 'app-meetings-list',
  standalone: true,
  imports: [
    TranslatePipe,
    DataTableComponent,
    CellTemplateDirective,
    ButtonComponent,
    TooltipDirective,
    FormsModule,
    HasPermissionDirective,
    SearchableSelectComponent,
  ],
  template: `
    <app-data-table
      title="MEETINGS.TITLE"
      helpTextKey="HELP.MEETINGS_DESC"
      createButtonLabel="MEETINGS.CREATE"
      createPermission="CREATE_MEETING"
      [columns]="columns"
      [data]="meetings()"
      [totalRecords]="meetings().length"
      [localLogic]="true"
      (create)="onCreate()"
    >
      <ng-template appCellTemplate="meetingDate" let-row>
        {{ formatDate(row.meetingDate) }}
      </ng-template>
      <ng-template appCellTemplate="presentCount" let-row>
        {{ presentCount(row) }}
      </ng-template>
      <ng-template appCellTemplate="actions" let-row>
        @if (entityType === 'groups') {
          <app-button
            *appHasPermission="'SAVEORUPDATEATTENDANCE_MEETING'"
            type="button"
            emphasis="quiet"
            [disabled]="attendanceMeetingId() !== undefined"
            [label]="'MEETINGS.ATTENDANCE' | appTranslate"
            (click)="openAttendance(row)"
          />
        }
        <app-button
          type="button"
          intent="primary"
          emphasis="quiet"
          [label]="'COMMON.EDIT' | appTranslate"
          icon="create-outline"
          [appTooltip]="'COMMON.EDIT' | appTranslate"
          (click)="onEdit(row)"
        />
        <app-button
          type="button"
          intent="danger"
          emphasis="quiet"
          [label]="'COMMON.DELETE' | appTranslate"
          icon="trash-outline"
          [appTooltip]="'COMMON.DELETE' | appTranslate"
          (click)="onDelete(row)"
        />
      </ng-template>
    </app-data-table>
    @if (attendanceMeetingId() !== undefined) {
      <section aria-labelledby="meeting-attendance-heading">
        <h2 id="meeting-attendance-heading">{{ 'MEETINGS.ATTENDANCE' | appTranslate }}</h2>
        @if (attendanceError(); as error) {
          <p role="alert">{{ error | appTranslate }}</p>
        }
        @if (attendanceLoading()) {
          <p role="status">{{ 'COMMON.LOADING' | appTranslate }}</p>
        } @else if (attendance(); as form) {
          @for (participant of form.participants; track participant.clientId) {
            <p>{{ participant.name }}</p>
            <app-searchable-select
              [ariaLabel]="participant.name"
              [placeholder]="'MEETINGS.SELECT_ATTENDANCE' | appTranslate"
              [options]="form.options"
              [ngModel]="attendanceEdits().get(participant.clientId) ?? participant.statusId"
              (ngModelChange)="setAttendance(participant.clientId, $event)"
              [disabled]="attendanceSaving()"
            />
          } @empty {
            <p>{{ 'MEETINGS.NO_ATTENDANCE_PARTICIPANTS' | appTranslate }}</p>
          }
        }
        <app-button
          type="button"
          emphasis="quiet"
          [label]="'COMMON.CANCEL' | appTranslate"
          [disabled]="attendanceLoading() || attendanceSaving()"
          (click)="attendanceMeetingId.set(undefined)"
        />
        <app-button
          type="button"
          [label]="'COMMON.SAVE' | appTranslate"
          [disabled]="attendanceEdits().size === 0 || attendanceSaving()"
          (click)="saveAttendance()"
        />
      </section>
    }
  `,
})
export class MeetingsListComponent implements OnInit {
  private readonly meetingsService = inject(MeetingsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialogService = inject(DialogService);
  private readonly i18n = inject(I18N);
  private readonly attendanceApi = inject(MeetingAttendanceApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly columns: ColumnDef[] = [
    { key: 'meetingDate', label: 'MEETINGS.MEETING_DATE', sortable: false },
    { key: 'presentCount', label: 'MEETINGS.PRESENT_COUNT', sortable: false },
    { key: 'actions', label: 'COMMON.ACTIONS', sortable: false },
  ];

  entityType!: string;
  entityId!: number;
  readonly meetings = signal<MeetingData[]>([]);

  readonly attendanceMeetingId = signal<number | undefined>(undefined);
  private readonly attendanceData = signal<
    | {
        participants: { clientId: number; name: string; statusId: number | undefined }[];
        options: { value: number; label: string }[];
      }
    | undefined
  >(undefined);
  readonly attendance = this.attendanceData.asReadonly();
  readonly attendanceLoading = signal(false);
  readonly attendanceSaving = signal(false);
  readonly attendanceError = signal('');
  private readonly selectedStatuses = signal(new Map<number, number>());
  readonly attendanceEdits = computed(() => {
    const selected = this.selectedStatuses();
    const edits = new Map<number, number>();
    for (const participant of this.attendance()?.participants ?? []) {
      const statusId = selected.get(participant.clientId);
      if (statusId !== undefined && statusId !== participant.statusId) {
        edits.set(participant.clientId, statusId);
      }
    }
    return edits;
  });

  ngOnInit(): void {
    this.entityType = this.route.snapshot.paramMap.get('entityType') ?? '';
    this.entityId = Number(this.route.snapshot.paramMap.get('entityId'));
    this.load();
  }

  load(): void {
    this.meetingsService.getEntityTypeEntityIdMeetings(this.entityType, this.entityId).subscribe({
      next: (data: MeetingData[]) => {
        this.meetings.set(data || []);
      },
      error: (err: unknown) => {
        console.error('Failed to load meetings', err);
      },
    });
  }

  formatDate(value: string | undefined): string {
    return formatArrayDate(value);
  }

  presentCount(row: MeetingData): number {
    return (row.clientsAttendance ?? []).filter((a) => a.attendanceType != null).length;
  }

  openAttendance(row: MeetingData): void {
    if (
      this.entityType !== 'groups' ||
      row.id === undefined ||
      this.attendanceMeetingId() !== undefined
    )
      return;
    this.attendanceMeetingId.set(row.id);
    this.attendanceData.set(undefined);
    this.selectedStatuses.set(new Map());
    this.attendanceError.set('');
    this.attendanceLoading.set(true);
    this.attendanceApi
      .load(this.entityType, this.entityId, row.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.attendanceData.set(data);
          this.attendanceLoading.set(false);
        },
        error: () => {
          this.attendanceError.set('MEETINGS.ATTENDANCE_LOAD_ERROR');
          this.attendanceLoading.set(false);
        },
      });
  }

  setAttendance(clientId: number, statusId: number): void {
    this.selectedStatuses.update((selected) => new Map(selected).set(clientId, statusId));
  }

  saveAttendance(): void {
    const meetingId = this.attendanceMeetingId();
    const edits = this.attendanceEdits();
    if (meetingId === undefined || edits.size === 0 || this.attendanceSaving()) return;

    this.attendanceError.set('');
    this.attendanceSaving.set(true);
    const entries = Array.from(edits, ([clientId, statusId]) => ({ clientId, statusId }));
    this.attendanceApi
      .save(this.entityType, this.entityId, meetingId, entries)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.attendanceSaving.set(false);
          this.attendanceMeetingId.set(undefined);
          this.load();
        },
        error: () => {
          this.attendanceError.set('MEETINGS.ATTENDANCE_SAVE_ERROR');
          this.attendanceSaving.set(false);
        },
      });
  }

  onCreate(): void {
    this.router.navigate(['/meetings', this.entityType, this.entityId, 'create']);
  }

  onEdit(row: MeetingData): void {
    this.router.navigate(['/meetings', this.entityType, this.entityId, 'edit', row.id]);
  }

  onDelete(row: MeetingData): void {
    if (!row.id) return;

    void this.dialogService
      .confirm({
        title: this.i18n.translate('MEETINGS.DELETE'),
        message: this.i18n.translate('MEETINGS.CONFIRM_DELETE', {
          name: this.formatDate(row.meetingDate),
        }),
        destructive: true,
      })
      .then((confirmed) => {
        if (!confirmed) return;
        this.meetingsService
          .deleteEntityTypeEntityIdMeetingsMeetingId(this.entityType, this.entityId, row.id!)
          .subscribe({
            next: () => this.load(),
          });
      });
  }
}
