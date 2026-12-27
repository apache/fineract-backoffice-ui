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
import { ClientService } from '../../../api';
import type { ClientMatches, ClientSearchApi } from './client-search.api';

const PAGE_SIZE = 20;

@Injectable({ providedIn: 'root' })
export class FineractClientSearchApi implements ClientSearchApi {
  private readonly clients = inject(ClientService);

  search(officeId: number | undefined, term: string): Observable<ClientMatches> {
    return this.clients
      .getClients(
        officeId,
        undefined,
        term || undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        0,
        PAGE_SIZE,
      )
      .pipe(
        map((response) => {
          const clients = Array.from(response.pageItems ?? []).map((client) => ({
            id: client.id!,
            name: client.displayName ?? '',
            accountNumber: client.accountNo ?? null,
          }));
          return { clients, total: response.totalFilteredRecords ?? clients.length };
        }),
      );
  }
}
