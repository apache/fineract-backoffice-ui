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
import { map, type Observable } from 'rxjs';
import { GroupsService } from '../../../api';
import type { GroupMatch, GroupSearchApi } from './group-search.api';

const PAGE_SIZE = 50;
/** Fineract's id for an active group. The status text changes with the server's language. */
const ACTIVE_STATUS_ID = 300;

@Injectable({ providedIn: 'root' })
export class FineractGroupSearchApi implements GroupSearchApi {
  private readonly groups = inject(GroupsService);

  search(officeId: number | undefined, term: string): Observable<readonly GroupMatch[]> {
    // Signature: officeId, staffId, externalId, name, underHierarchy, paged, offset, limit,
    // orderBy, sortOrder
    return this.groups
      .getGroups(
        officeId,
        undefined,
        undefined,
        term || undefined,
        undefined,
        true,
        0,
        PAGE_SIZE,
        'name',
        'ASC',
      )
      .pipe(
        map((response) =>
          Array.from(response.pageItems ?? []).map((group) => ({
            id: group.id!,
            name: group.name ?? '',
            accountNumber: group.accountNo ?? null,
            active: group.status?.id === ACTIVE_STATUS_ID,
          })),
        ),
      );
  }
}
