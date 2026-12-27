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

import { InjectionToken, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { FineractClientSearchApi } from './fineract-client-search.api';

export interface ClientMatch {
  readonly id: number;
  readonly name: string;
  readonly accountNumber: string | null;
}

export interface ClientMatches {
  /** The first matches only. Fineract pages this list and caps a request without a limit. */
  readonly clients: readonly ClientMatch[];
  /** How many clients match in all. */
  readonly total: number;
}

export interface ClientSearchApi {
  /** Clients of one office whose name contains `term`, or all of them for an empty term. */
  search(officeId: number | undefined, term: string): Observable<ClientMatches>;
}

export const CLIENT_SEARCH_API = new InjectionToken<ClientSearchApi>('ClientSearchApi', {
  providedIn: 'root',
  factory: () => inject(FineractClientSearchApi),
});
