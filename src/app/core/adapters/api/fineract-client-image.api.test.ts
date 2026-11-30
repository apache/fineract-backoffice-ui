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

import { TestBed } from '@angular/core/testing';
import { HttpEventType, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { firstValueFrom, toArray } from 'rxjs';

import { SKIP_ERROR_TOAST } from '../../http/http-context';
import { errorInterceptor } from '../../interceptors/error.interceptor';
import { AuthService } from '../../services/auth.service';
import { FakeOverlayAdapter, provideFakeAdapters } from '../../../testing/adapters';
import { createSpyObj } from '../../../testing/mocks';
import type { ClientImageUploadEvent } from './client-image.api';
import { FineractClientImageApi, toImageDataUrl, toUploadEvent } from './fineract-client-image.api';

/**
 * The client photo adapter.
 *
 * Each fixture below is the shape a running Fineract answered with: the read is `text/plain`
 * holding a data URL, a missing photo is 404, a role without `READ_DOCUMENT` is 403, and a
 * stored PDF reads back as `data:application/pdf;…`.
 */
const JPEG_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ';
const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg';

describe('toImageDataUrl', () => {
  it('passes a JPEG or PNG data URL through', () => {
    expect(toImageDataUrl(JPEG_DATA_URL)).toBe(JPEG_DATA_URL);
    expect(toImageDataUrl(PNG_DATA_URL)).toBe(PNG_DATA_URL);
  });

  it('refuses a stored non-image, which Fineract serves under the same endpoint', () => {
    expect(toImageDataUrl('data:application/pdf;base64,JVBERi0xLjQK')).toBeNull();
  });

  it('refuses anything that is not a data URL', () => {
    expect(toImageDataUrl('<!doctype html><html>')).toBeNull();
    expect(toImageDataUrl('javascript:alert(1)')).toBeNull();
    expect(toImageDataUrl('')).toBeNull();
    expect(toImageDataUrl(null)).toBeNull();
  });
});

describe('toUploadEvent', () => {
  it('reports upload progress as a whole percentage', () => {
    expect(toUploadEvent({ type: HttpEventType.UploadProgress, loaded: 1, total: 3 })).toEqual({
      type: 'progress',
      percent: 33,
    });
  });

  it('reports 0% when the body size is unknown, rather than a guess', () => {
    expect(toUploadEvent({ type: HttpEventType.UploadProgress, loaded: 500 })).toEqual({
      type: 'progress',
      percent: 0,
    });
  });

  it('ignores events the contract does not name', () => {
    expect(toUploadEvent({ type: HttpEventType.Sent })).toBeNull();
    expect(toUploadEvent({ type: HttpEventType.DownloadProgress, loaded: 1 })).toBeNull();
  });
});

describe('FineractClientImageApi', () => {
  let api: FineractClientImageApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(FineractClientImageApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const imagesOf = (clientId: number) => (candidate: { url: string; method: string }) =>
    candidate.url.endsWith(`/v1/clients/${clientId}/images`);

  describe('get', () => {
    it('resolves the data URL from the text body, asking for the size it will render', async () => {
      const photo = firstValueFrom(api.get(7, { maxWidth: 128, maxHeight: 128 }));

      const request = http.expectOne(imagesOf(7));
      expect(request.request.method).toBe('GET');
      expect(request.request.params.get('maxWidth')).toBe('128');
      expect(request.request.params.get('maxHeight')).toBe('128');
      // The screen falls back to initials itself; a toast for a missing photo would be noise.
      expect(request.request.context.get(SKIP_ERROR_TOAST)).toBe(true);
      request.flush(new Blob([JPEG_DATA_URL], { type: 'text/plain' }));

      expect(await photo).toBe(JPEG_DATA_URL);
    });

    it('sends no size when none is asked for', () => {
      api.get(7).subscribe();

      const request = http.expectOne(imagesOf(7));
      expect(request.request.params.has('maxWidth')).toBe(false);
      expect(request.request.params.has('maxHeight')).toBe(false);
      request.flush(new Blob([PNG_DATA_URL]));
    });

    it.each([
      [404, 'no photo'],
      [403, 'no READ_DOCUMENT'],
      [500, 'a resized read of a stored non-image'],
    ])('answers null for %i (%s)', async (status) => {
      const photo = firstValueFrom(api.get(7));

      http.expectOne(imagesOf(7)).flush(new Blob(['{}']), { status, statusText: 'Error' });

      expect(await photo).toBeNull();
    });

    it('answers null for a stored file that is not an image', async () => {
      const photo = firstValueFrom(api.get(7));

      http.expectOne(imagesOf(7)).flush(new Blob(['data:application/pdf;base64,JVBERi0xLjQK']));

      expect(await photo).toBeNull();
    });
  });

  describe('upload', () => {
    it('posts real multipart form data, with the file under `file`', () => {
      const photo = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'photo.png', {
        type: 'image/png',
      });

      api.upload(7, photo).subscribe();

      const request = http.expectOne(imagesOf(7));
      expect(request.request.method).toBe('POST');
      // FormData, not the HttpParams body the generated method sends (which Fineract answers
      // with 415). No Content-Type is set by hand, so the browser can add the boundary.
      expect(request.request.body).toBeInstanceOf(FormData);
      const sent = (request.request.body as FormData).get('file') as File;
      expect(sent.name).toBe('photo.png');
      expect(sent.type).toBe('image/png');
      expect(request.request.headers.has('Content-Type')).toBe(false);
      // A failure is the error interceptor's to report — see "the error toast" below.
      expect(request.request.context.get(SKIP_ERROR_TOAST)).toBe(false);
      // Upload progress is asked for in the form the fetch backend tolerates.
      expect(request.request.reportProgress).toBe(true);
      request.flush({ resourceId: 1 });
    });

    it('reports progress, then done', async () => {
      const events = firstValueFrom(
        api.upload(7, new File(['x'], 'photo.jpg', { type: 'image/jpeg' })).pipe(toArray()),
      );

      const request = http.expectOne(imagesOf(7));
      request.event({ type: HttpEventType.Sent });
      request.event({ type: HttpEventType.UploadProgress, loaded: 50, total: 100 });
      request.flush({ resourceId: 1 });

      expect(await events).toEqual<ClientImageUploadEvent[]>([
        { type: 'progress', percent: 50 },
        { type: 'done' },
      ]);
    });

    it('rethrows a failure for the caller to report', async () => {
      const outcome = firstValueFrom(
        api.upload(7, new File(['x'], 'photo.jpg', { type: 'image/jpeg' })).pipe(toArray()),
      ).catch((error: { status: number }) => error.status);

      http
        .expectOne(imagesOf(7))
        .flush('<!doctype html>', { status: 403, statusText: 'Forbidden' });

      expect(await outcome).toBe(403);
    });
  });

  describe('remove', () => {
    it('deletes the photo, leaving a failure to the error interceptor', async () => {
      const done = firstValueFrom(api.remove(7));

      const request = http.expectOne(imagesOf(7));
      expect(request.request.method).toBe('DELETE');
      expect(request.request.context.get(SKIP_ERROR_TOAST)).toBe(false);
      // The real body names the client, not the image: {"resourceId":7,"resourceIdentifier":"clients"}.
      request.flush(new Blob(['{"resourceId":7,"resourceIdentifier":"clients"}']));

      expect(await done).toBeUndefined();
    });
  });
});

/**
 * The adapter behind the real `errorInterceptor`, counting the toasts it raises.
 *
 * Upload and remove leave reporting to the interceptor, and the screen adds nothing of its own
 * (asserted in `client-view.component.test.ts`), so one failure is one toast. The read is the
 * opposite case: its failure is a silent fallback and must raise none.
 */
describe('FineractClientImageApi — the error toast', () => {
  let api: FineractClientImageApi;
  let http: HttpTestingController;
  let overlay: FakeOverlayAdapter;

  beforeEach(() => {
    const adapters = provideFakeAdapters();
    overlay = adapters.overlay;
    const auth = createSpyObj<AuthService>(['logout', 'isAuthenticated']);
    auth.isAuthenticated.mockReturnValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        ...adapters.providers,
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: createSpyObj<Router>(['navigate']) },
      ],
    });
    api = TestBed.inject(FineractClientImageApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const imagesOf = (clientId: number) => (candidate: { url: string }) =>
    candidate.url.endsWith(`/v1/clients/${clientId}/images`);

  /** Settles the next tick, so the toast `NotificationService` presents asynchronously lands. */
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('raises exactly one toast for a failed upload, in the interceptor’s words', async () => {
    api.upload(7, new File(['x'], 'photo.jpg', { type: 'image/jpeg' })).subscribe({
      error: () => undefined,
    });

    // A permission refusal on a multipart request: the servlet container's HTML page.
    http.expectOne(imagesOf(7)).flush('<!doctype html><title>HTTP Status 403</title>', {
      status: 403,
      statusText: 'Forbidden',
    });
    await settle();

    expect(overlay.toasts).toHaveLength(1);
    expect(overlay.toasts[0].message).toBe('COMMON.ERRORS.FORBIDDEN');
  });

  it('shows Fineract’s own reason when the upload breaks a rule rather than a permission', async () => {
    api.upload(7, new File(['x'], 'photo.jpg', { type: 'image/jpeg' })).subscribe({
      error: () => undefined,
    });

    http.expectOne(imagesOf(7)).flush(
      {
        httpStatusCode: '403',
        userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
        defaultUserMessage: 'Errors contain reason for domain rule violation.',
        errors: [
          {
            developerMessage:
              'Detected file type (application/pdf), but mime type (image/jpeg) was provided. Mismatch!',
            userMessageGlobalisationCode: 'error.msg.document.request.invalid',
          },
        ],
      },
      { status: 403, statusText: 'Forbidden' },
    );
    await settle();

    expect(overlay.toasts).toHaveLength(1);
    expect(overlay.toasts[0].message).toContain('Mismatch!');
  });

  it('raises exactly one toast for a failed removal', async () => {
    api.remove(7).subscribe({ error: () => undefined });

    http.expectOne(imagesOf(7)).flush(new Blob(['{}']), { status: 500, statusText: 'Error' });
    await settle();

    expect(overlay.toasts).toHaveLength(1);
  });

  it('raises none for a failed read, which falls back to the initials instead', async () => {
    const photo = firstValueFrom(api.get(7));

    http.expectOne(imagesOf(7)).flush(new Blob(['{}']), { status: 403, statusText: 'Forbidden' });

    expect(await photo).toBeNull();
    await settle();
    expect(overlay.toasts).toHaveLength(0);
  });
});
