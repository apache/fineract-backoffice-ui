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

import { FineractClientImageApi } from './fineract-client-image.api';

/** The box Fineract should scale a photo into before sending it. Both sides are required. */
export interface ClientImageSize {
  readonly maxWidth: number;
  readonly maxHeight: number;
}

/**
 * Progress of one upload.
 *
 * `percent` is of the request body, so it reaches 100 before Fineract has answered; `done` is
 * the answer. `progress` is optional: Angular's default fetch backend cannot measure an upload,
 * so under it `done` is the only event. Render "uploading" without depending on a percentage.
 */
export type ClientImageUploadEvent =
  { readonly type: 'progress'; readonly percent: number } | { readonly type: 'done' };

/**
 * A client's photo, stated as application operations.
 *
 * Fineract serves it from `/clients/{id}/images`, a resource upstream marks `@Deprecated`
 * ("left for backward compatibility only, could be unified with documents") but which is still
 * the only one that sets the client's `imageId` — so it is the only client-photo API there is.
 * Three things about it were measured against a running instance, and each shapes this contract:
 *
 * - **Reads answer text, not an image.** `GET` returns `text/plain` holding a data URL
 *   (`data:image/png;base64,…`), and the content type in it comes from the stored file's
 *   extension. The generated method sends a wildcard `Accept`, so it hands that text back as a
 *   `Blob`.
 *   {@link get} resolves the string, which a template can bind to `[src]` as it is: the
 *   deployment CSP allows `img-src data:` and not `blob:`.
 * - **One photo per client.** `POST` replaces any existing photo; there is no separate update
 *   here because `PUT` is the same operation behind a different permission.
 * - **Permissions are URL rules** (`ApiAuthorizationRules`): reading needs `READ_DOCUMENT`,
 *   uploading `CREATE_CLIENTIMAGE`, removing `DELETE_CLIENTIMAGE`. A client a user may read is
 *   not necessarily one whose photo they may read, which is why {@link get} treats a refusal as
 *   "no photo" rather than as an error.
 *
 * Staff photos are the follow-up to #796. Fineract serves them from the same resource under
 * `/staff/{id}/images`, with `READ_DOCUMENT` and `CREATE_`/`DELETE_STAFFIMAGE`. The avatar is
 * already shared and presentational (`shared/components/avatar`), and loading the photo is the
 * screen's job, so that follow-up needs only a staff variant of this adapter — this one stays
 * client-only on purpose.
 */
export interface ClientImageApi {
  /**
   * The photo as a `data:image/…` URL, or `null` when there is none to show.
   *
   * `null` covers every failure — no photo (404), no `READ_DOCUMENT` (403), a stored file that
   * is not an image, or a server error — because a missing avatar is never worth interrupting
   * the screen for. No error toast is raised.
   *
   * @param size Ask Fineract to scale the photo down first. Its scaling can overshoot the box by
   *   a few pixels, so render with `object-fit` rather than relying on the exact dimensions.
   */
  get(clientId: number, size?: ClientImageSize): Observable<string | null>;

  /**
   * Uploads `photo` as the client's photo, replacing any existing one.
   *
   * Fineract takes the stored content type from the multipart part and later serves it back
   * by the file name's extension, so `photo.type` and the extension of `photo.name` must agree.
   * `preparePhoto()` in `shared/utils/client-photo.ts` produces a file that does.
   *
   * A failure is reported by the global error toast and then rethrown, so the caller only has
   * to restore its own state.
   */
  upload(clientId: number, photo: File): Observable<ClientImageUploadEvent>;

  /**
   * Removes the client's photo. A failure is reported as for {@link upload}.
   *
   * Removing a photo that is not there answers `403` (a domain-rule violation), not `404`.
   */
  remove(clientId: number): Observable<void>;
}

/** Injection token for the active {@link ClientImageApi}. Defaults to the Fineract implementation. */
export const CLIENT_IMAGE_API = new InjectionToken<ClientImageApi>('ClientImageApi', {
  providedIn: 'root',
  factory: () => inject(FineractClientImageApi),
});
