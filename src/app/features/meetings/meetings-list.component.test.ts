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

import { createSpyObj, SpyObj } from '../../testing/mocks';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MeetingsListComponent } from './meetings-list.component';
import { MeetingsService } from '../../api';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { provideTranslateTesting } from '../../testing/i18n-testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AuthService } from '../../core/services/auth.service';
import { ConfigService } from '../../core/services/config.service';
import { DialogService } from '../../core/services/dialog.service';

describe('MeetingsListComponent', () => {
  let component: MeetingsListComponent;
  let fixture: ComponentFixture<MeetingsListComponent>;
  let serviceSpy: SpyObj<MeetingsService>;
  let routerSpy: SpyObj<Router>;
  let dialogService: SpyObj<DialogService>;

  beforeEach(async () => {
    serviceSpy = createSpyObj([
      'getEntityTypeEntityIdMeetings',
      'getEntityTypeEntityIdMeetingsMeetingId',
      'getEntityTypeEntityIdMeetingsTemplate',
      'postEntityTypeEntityIdMeetingsMeetingId',
      'deleteEntityTypeEntityIdMeetingsMeetingId',
    ]);
    routerSpy = createSpyObj(['navigate']);
    dialogService = createSpyObj(['confirm']);
    dialogService.confirm.mockResolvedValue(true);
    serviceSpy.getEntityTypeEntityIdMeetings.mockReturnValue(
      of([{ id: 1, meetingDate: '2026-01-15' }]) as unknown as ReturnType<
        MeetingsService['getEntityTypeEntityIdMeetings']
      >,
    );

    await TestBed.configureTestingModule({
      imports: [MeetingsListComponent],
      providers: [
        ...provideTranslateTesting(),
        { provide: AuthService, useValue: { currentUser: () => null, hasPermission: () => true } },
        { provide: ConfigService, useValue: { rbacEnabled: () => true } },
        { provide: MeetingsService, useValue: serviceSpy },
        { provide: Router, useValue: routerSpy },
        { provide: DialogService, useValue: dialogService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ entityType: 'groups', entityId: '1' }) },
          },
        },
        provideNoopAnimations(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MeetingsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should load meetings on init', () => {
    expect(component).toBeTruthy();
    expect(serviceSpy.getEntityTypeEntityIdMeetings).toHaveBeenCalledWith('groups', 1);
    expect(component.meetings()).toHaveLength(1);
  });

  it('should navigate to edit with the entity and meeting ids', () => {
    component.onEdit({ id: 3 });
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/meetings', 'groups', 1, 'edit', 3]);
  });

  it('should delete after confirmation and reload', async () => {
    dialogService.confirm.mockResolvedValue(true);
    serviceSpy.deleteEntityTypeEntityIdMeetingsMeetingId.mockReturnValue(
      of({}) as unknown as ReturnType<MeetingsService['deleteEntityTypeEntityIdMeetingsMeetingId']>,
    );

    component.onDelete({ id: 5 });
    await fixture.whenStable();

    expect(serviceSpy.deleteEntityTypeEntityIdMeetingsMeetingId).toHaveBeenCalledWith(
      'groups',
      1,
      5,
    );
    expect(serviceSpy.getEntityTypeEntityIdMeetings).toHaveBeenCalledTimes(2);
  });

  it('should not delete when cancelled', async () => {
    dialogService.confirm.mockResolvedValue(false);
    component.onDelete({ id: 5 });
    await fixture.whenStable();
    expect(serviceSpy.deleteEntityTypeEntityIdMeetingsMeetingId).not.toHaveBeenCalled();
  });
  it('prefills attendance and saves only changed statuses', () => {
    loadAttendance();
    serviceSpy.postEntityTypeEntityIdMeetingsMeetingId.mockReturnValue(of({}) as never);

    component.openAttendance({ id: 3 });

    expect(serviceSpy.getEntityTypeEntityIdMeetingsMeetingId).toHaveBeenCalledWith(3, 'groups', 1);
    expect(serviceSpy.getEntityTypeEntityIdMeetingsTemplate).toHaveBeenCalledWith('groups', 1);
    expect(component.attendance()?.participants).toEqual([
      { clientId: 10, name: 'Avery', statusId: 1 },
      { clientId: 11, name: 'Blair', statusId: undefined },
      { clientId: 12, name: 'Casey', statusId: undefined },
    ]);
    component.setAttendance(10, 2);
    component.setAttendance(10, 1);
    component.setAttendance(11, 2);
    component.saveAttendance();

    expect(serviceSpy.postEntityTypeEntityIdMeetingsMeetingId).toHaveBeenCalledWith(
      'groups',
      1,
      3,
      'saveOrUpdateAttendance',
      { meetingAttendance: [{ clientId: 11, attendanceType: { id: 2 } }] },
    );
    expect(component.attendanceMeetingId()).toBeUndefined();
    expect(serviceSpy.getEntityTypeEntityIdMeetings).toHaveBeenCalledTimes(2);
  });

  it('keeps unsaved changes when the attendance request fails', () => {
    loadAttendance();
    serviceSpy.postEntityTypeEntityIdMeetingsMeetingId.mockReturnValue(
      throwError(() => new Error('Save failed')),
    );

    component.openAttendance({ id: 3 });
    component.setAttendance(11, 2);
    component.saveAttendance();

    expect(component.attendanceError()).toBe('MEETINGS.ATTENDANCE_SAVE_ERROR');
    expect(component.attendanceMeetingId()).toBe(3);
    expect(component.attendanceEdits().get(11)).toBe(2);
    expect(component.attendanceSaving()).toBe(false);
  });

  function loadAttendance(): void {
    serviceSpy.getEntityTypeEntityIdMeetingsMeetingId.mockReturnValue(
      of({ clientsAttendance: [{ clientId: 10, attendanceType: { id: 1 } }] }) as never,
    );
    serviceSpy.getEntityTypeEntityIdMeetingsTemplate.mockReturnValue(
      of({
        clients: [
          { id: 10, displayName: 'Avery' },
          { id: 11, displayName: 'Blair' },
          { id: 12, displayName: 'Casey' },
        ],
        attendanceTypeOptions: [
          { id: 1, value: 'Present' },
          { id: 2, value: 'Absent' },
        ],
      }) as never,
    );
  }
});
