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

import { Injectable, inject } from '@angular/core';
import { forkJoin, map } from 'rxjs';
import { MeetingsService } from '../../../api';

export interface AttendanceEntry {
  readonly clientId: number;
  readonly statusId: number;
}

@Injectable({ providedIn: 'root' })
export class MeetingAttendanceApi {
  private readonly meetings = inject(MeetingsService);

  load(entityType: string, entityId: number, meetingId: number) {
    return forkJoin({
      meeting: this.meetings.getEntityTypeEntityIdMeetingsMeetingId(
        meetingId,
        entityType,
        entityId,
      ),
      template: this.meetings.getEntityTypeEntityIdMeetingsTemplate(entityType, entityId),
    }).pipe(
      map(({ meeting, template }) => {
        const recorded = new Map(
          (meeting.clientsAttendance ?? []).map(({ clientId, attendanceType }) => [
            clientId,
            attendanceType?.id,
          ]),
        );
        return {
          participants: (template.clients ?? []).flatMap(({ id, displayName }) =>
            id != null && displayName
              ? [{ clientId: id, name: displayName, statusId: recorded.get(id) }]
              : [],
          ),
          options: (template.attendanceTypeOptions ?? []).flatMap(({ id, value }) =>
            id != null && value ? [{ value: id, label: value }] : [],
          ),
        };
      }),
    );
  }

  save(
    entityType: string,
    entityId: number,
    meetingId: number,
    entries: readonly AttendanceEntry[],
  ) {
    return this.meetings.postEntityTypeEntityIdMeetingsMeetingId(
      entityType,
      entityId,
      meetingId,
      'saveOrUpdateAttendance',
      {
        meetingAttendance: entries.map(({ clientId, statusId }) => ({
          clientId,
          attendanceType: { id: statusId },
        })),
      },
    );
  }
}
