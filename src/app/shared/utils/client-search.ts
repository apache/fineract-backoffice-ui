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

import { DestroyRef, Signal, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounce, of, switchMap, timer } from 'rxjs';

import { CLIENT_SEARCH_API } from '../../core/adapters/api/client-search.api';
import { SearchableSelectOption } from '../../ui/searchable-select/searchable-select.component';

export interface ClientSearch {
  readonly options: Signal<readonly SearchableSelectOption[]>;
  /** How many clients match on the server, which can be more than the options shown. */
  readonly total: Signal<number>;
  readonly loading: Signal<boolean>;
  search(officeId: string | undefined, term: string): void;
}

/**
 * Finds the clients of one office on the server, for an `app-searchable-select`.
 *
 * Fineract pages this list, so a dropdown filled once can only ever offer its first page (#956).
 * Call it in an injection context.
 */
export function createClientSearch(): ClientSearch {
  const api = inject(CLIENT_SEARCH_API);
  const requests = new Subject<{ officeId?: string; term: string }>();
  const options = signal<readonly SearchableSelectOption[]>([]);
  const total = signal(0);
  const loading = signal(false);

  requests
    .pipe(
      debounce(({ term }) => (term ? timer(300) : of(0))),
      switchMap(({ officeId, term }) =>
        api.search(officeId ? Number(officeId) : undefined, term).pipe(catchError(() => of(null))),
      ),
      takeUntilDestroyed(inject(DestroyRef)),
    )
    .subscribe((matches) => {
      options.set(
        (matches?.clients ?? []).map(({ id, name, accountNumber }) => ({
          value: String(id),
          label: accountNumber ? `${name} (${accountNumber})` : name,
        })),
      );
      total.set(matches?.total ?? 0);
      loading.set(false);
    });

  return {
    options: options.asReadonly(),
    total: total.asReadonly(),
    loading: loading.asReadonly(),
    search: (officeId, term) => {
      // An empty term means the picker was just opened, maybe for another office. The clients of
      // the previous office must not be offered while the new ones load.
      if (!term) options.set([]);
      loading.set(true);
      requests.next({ officeId, term: term.trim() });
    },
  };
}
