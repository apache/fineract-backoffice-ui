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

import { HttpClient, HttpEventType } from '@angular/common/http';
import type { HttpEvent } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { from, of } from 'rxjs';
import { catchError, filter, map, switchMap } from 'rxjs/operators';
import type { Observable } from 'rxjs';

import { BASE_PATH, DefaultService } from '../../../api';
import { skipErrorToast } from '../../http/http-context';
import type { ClientImageApi, ClientImageSize, ClientImageUploadEvent } from './client-image.api';

/** The `{entityType}` path segment. Fineract also serves staff photos here; this adapter does not. */
const CLIENTS = 'clients';

/**
 * The body of `GET /clients/{id}/images` as a displayable data URL, or `null`.
 *
 * Exported for its own test. Fineract stores whatever its upload allowlist admits — a PDF
 * included, measured — and serves it back as `data:application/pdf;…`. Only an image prefix is
 * let through, so an `<img>` is never handed something it cannot draw.
 */
export function toImageDataUrl(text: string | null): string | null {
  const trimmed = text?.trim() ?? '';
  return /^data:image\/(jpeg|png);base64,/i.test(trimmed) ? trimmed : null;
}

/**
 * Upload progress as the contract states it, or `null` for an event the contract does not name.
 *
 * Exported for its own test. `total` is absent when the browser cannot measure the body, which
 * reports as 0% rather than as a guess.
 */
export function toUploadEvent(event: HttpEvent<unknown>): ClientImageUploadEvent | null {
  switch (event.type) {
    case HttpEventType.UploadProgress: {
      const percent = event.total ? Math.round((event.loaded / event.total) * 100) : 0;
      return { type: 'progress', percent: Math.min(percent, 100) };
    }
    case HttpEventType.Response:
      return { type: 'done' };
    default:
      return null;
  }
}

/** The generated GET resolves a `Blob`; a test or an interceptor may already have made it text. */
function readText(body: unknown): Observable<string | null> {
  if (typeof body === 'string') return of(body);
  if (body instanceof Blob) return from(body.text());
  return of(null);
}

/**
 * {@link ClientImageApi} over the generated OpenAPI client, with one request through `HttpClient`.
 *
 * One of the few places allowed to import `src/app/api` — see ADR 0006 and the `files` override
 * in `eslint.config.js`.
 */
@Injectable({ providedIn: 'root' })
export class FineractClientImageApi implements ClientImageApi {
  private readonly images = inject(DefaultService);
  private readonly http = inject(HttpClient);
  /**
   * The API root, for the one request that cannot go through the generated client.
   *
   * Optional, defaulting to a relative path, so a TestBed that provides `HttpClient` can
   * exercise this adapter without also providing the generated client's configuration.
   */
  private readonly basePath = inject(BASE_PATH, { optional: true }) ?? '';

  get(clientId: number, size?: ClientImageSize): Observable<string | null> {
    return this.images
      .getEntityTypeEntityIdImages(
        CLIENTS,
        clientId,
        size?.maxWidth,
        size?.maxHeight,
        undefined,
        undefined,
        'body',
        false,
        { context: skipErrorToast() },
      )
      .pipe(
        switchMap((body: unknown) => readText(body)),
        map((text) => toImageDataUrl(text)),
        // 404 is "no photo", 403 is "may not see it", and a 500 is what Fineract answers for a
        // resized read of a stored non-image. None of them is worth more than the fallback.
        catchError(() => of(null)),
      );
  }

  /**
   * Issued through `HttpClient` rather than the generated service, which cannot send a file.
   *
   * `postEntityTypeEntityIdImages()` has the codegen defect `entity-documents.component.ts`
   * already works around for documents: it computes `canConsumeForm` and then hard-codes
   * `localVarUseForm = false`, so the "file" goes out as an `HttpParams` body and Fineract
   * answers 415. Here the `FormData` is posted directly; `authInterceptor` still adds the tenant
   * and credentials, and the browser sets the multipart boundary and `Content-Length`, which
   * Fineract's upload validator requires. Delete this once the generator emits real multipart.
   *
   * `reportProgress`, not `reportUploadProgress`: the application's `HttpClient` runs on
   * Angular's default fetch backend, which cannot measure an upload and throws NG02824 when asked
   * to. Asked this way it simply emits no upload progress, so in this application a caller sees
   * `done` alone; an XHR backend would add `progress` events before it.
   *
   * Failures are left to `errorInterceptor`, which already tells a permission 403 (answered with
   * its translated "forbidden" text, whatever the body) from a domain-rule 403, whose reason —
   * "Detected file type … Mismatch!" — is worth showing as Fineract wrote it.
   */
  upload(clientId: number, photo: File): Observable<ClientImageUploadEvent> {
    const body = new FormData();
    body.append('file', photo, photo.name);
    return this.http
      .post(`${this.basePath}/v1/${CLIENTS}/${clientId}/images`, body, {
        observe: 'events',
        reportProgress: true,
      })
      .pipe(
        map((event) => toUploadEvent(event)),
        filter((event): event is ClientImageUploadEvent => event !== null),
      );
  }

  /** Failures are reported by `errorInterceptor`, as for {@link upload}. */
  remove(clientId: number): Observable<void> {
    return this.images.deleteEntityTypeEntityIdImages(CLIENTS, clientId).pipe(map(() => undefined));
  }
}
