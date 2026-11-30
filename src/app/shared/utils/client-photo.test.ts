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

import {
  PHOTO_MAX_BYTES,
  type DecodedPhoto,
  type PhotoCanvas,
  type PhotoType,
  preparePhoto,
  reencodePhoto,
  scaledSize,
  sniffPhotoType,
  validatePhotoFile,
} from './client-photo';

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46];
const PDF_HEAD = [...'%PDF-1.4'].map((c) => c.codePointAt(0) ?? 0);

/** A file whose bytes start with `head`, padded to `size`, under any name and declared type. */
function fileOf(head: number[], name: string, type: string, size = head.length): File {
  const bytes = new Uint8Array(Math.max(size, head.length));
  bytes.set(head);
  return new File([bytes], name, { type });
}

/** A canvas that records what it was asked to do, and decodes to the given size. */
function fakeCanvas(width: number, height: number) {
  const encoded: { width: number; height: number; type: PhotoType }[] = [];
  let closed = 0;
  const canvas: PhotoCanvas = {
    decode: async () =>
      ({
        width,
        height,
        close: () => closed++,
      }) satisfies DecodedPhoto,
    encode: async (_photo, w, h, type) => {
      encoded.push({ width: w, height: h, type });
      return new Blob([new Uint8Array([1, 2, 3])], { type });
    },
  };
  return { canvas, encoded, closed: () => closed };
}

describe('sniffPhotoType', () => {
  it('recognises PNG and JPEG by their signatures', () => {
    expect(sniffPhotoType(new Uint8Array(PNG_HEAD))).toBe('image/png');
    expect(sniffPhotoType(new Uint8Array(JPEG_HEAD))).toBe('image/jpeg');
  });

  it('refuses everything else, including a truncated header', () => {
    expect(sniffPhotoType(new Uint8Array(PDF_HEAD))).toBeNull();
    expect(sniffPhotoType(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBeNull(); // GIF8
    expect(sniffPhotoType(new Uint8Array([0x89, 0x50]))).toBeNull();
    expect(sniffPhotoType(new Uint8Array())).toBeNull();
  });
});

describe('validatePhotoFile', () => {
  it('reads the type from the bytes, not from the name or declared type', async () => {
    // A PNG named and declared as a JPEG: Fineract would store it and serve it as image/jpeg.
    const mislabelled = fileOf(PNG_HEAD, 'holiday.jpg', 'image/jpeg');

    expect(await validatePhotoFile(mislabelled)).toEqual({ status: 'ok', type: 'image/png' });
  });

  it('refuses a PDF even when it claims to be a JPEG', async () => {
    expect(await validatePhotoFile(fileOf(PDF_HEAD, 'scan.jpg', 'image/jpeg'))).toEqual({
      status: 'type',
    });
  });

  it('refuses a file over 5 MB', async () => {
    const large = fileOf(JPEG_HEAD, 'big.jpg', 'image/jpeg', PHOTO_MAX_BYTES + 1);

    expect(await validatePhotoFile(large)).toEqual({ status: 'size' });
  });

  it('accepts a file of exactly 5 MB', async () => {
    const limit = fileOf(JPEG_HEAD, 'limit.jpg', 'image/jpeg', PHOTO_MAX_BYTES);

    expect(await validatePhotoFile(limit)).toEqual({ status: 'ok', type: 'image/jpeg' });
  });

  it('reports a large non-image as the wrong type rather than as too big', async () => {
    const largePdf = fileOf(PDF_HEAD, 'scan.pdf', 'application/pdf', PHOTO_MAX_BYTES + 1);

    expect(await validatePhotoFile(largePdf)).toEqual({ status: 'type' });
  });
});

describe('scaledSize', () => {
  it('leaves an image within the limit alone', () => {
    expect(scaledSize(800, 600, 1024)).toEqual({ width: 800, height: 600 });
    expect(scaledSize(1024, 1024, 1024)).toEqual({ width: 1024, height: 1024 });
  });

  it('scales the longer side to the limit and keeps the aspect ratio', () => {
    expect(scaledSize(4032, 3024, 1024)).toEqual({ width: 1024, height: 768 });
    expect(scaledSize(3024, 4032, 1024)).toEqual({ width: 768, height: 1024 });
  });

  it('never produces a zero-pixel side', () => {
    expect(scaledSize(10_000, 1, 1024)).toEqual({ width: 1024, height: 1 });
  });
});

describe('reencodePhoto', () => {
  it('re-encodes a small photo at its own size, so none of the original bytes are sent', async () => {
    const { canvas, encoded, closed } = fakeCanvas(800, 600);
    // Padded well past the fake encoder's 3 bytes, so passing the original through would show.
    const original = fileOf(PNG_HEAD, 'IMG_0001.JPG', 'image/jpeg', 64);

    const result = await reencodePhoto(original, 'image/png', 1024, canvas);

    expect(encoded).toEqual([{ width: 800, height: 600, type: 'image/png' }]);
    expect(result.name).toBe('photo.png');
    expect(result.type).toBe('image/png');
    expect(result.size).toBe(3);
    expect(closed()).toBe(1);
  });

  it('re-encodes a small JPEG too, which is where a phone puts the EXIF location', async () => {
    const { canvas, encoded } = fakeCanvas(640, 480);

    const result = await reencodePhoto(
      fileOf(JPEG_HEAD, 'IMG_0002.jpg', 'image/jpeg', 64),
      'image/jpeg',
      1024,
      canvas,
    );

    expect(encoded).toEqual([{ width: 640, height: 480, type: 'image/jpeg' }]);
    expect(result.name).toBe('photo.jpg');
    expect(result.size).toBe(3);
  });

  it('scales a large JPEG down and keeps it a JPEG', async () => {
    const { canvas, encoded } = fakeCanvas(4032, 3024);

    const result = await reencodePhoto(
      fileOf(JPEG_HEAD, 'camera.jpeg', 'image/jpeg'),
      'image/jpeg',
      1024,
      canvas,
    );

    expect(encoded).toEqual([{ width: 1024, height: 768, type: 'image/jpeg' }]);
    expect(result.name).toBe('photo.jpg');
    expect(result.type).toBe('image/jpeg');
  });

  it('keeps a large PNG a PNG, so its transparency survives', async () => {
    const { canvas, encoded } = fakeCanvas(2048, 1024);

    const result = await reencodePhoto(
      fileOf(PNG_HEAD, 'logo.png', 'image/png'),
      'image/png',
      1024,
      canvas,
    );

    expect(encoded).toEqual([{ width: 1024, height: 512, type: 'image/png' }]);
    expect(result.name).toBe('photo.png');
    expect(result.type).toBe('image/png');
  });

  it('releases the decoded image even when encoding fails', async () => {
    const { canvas, closed } = fakeCanvas(4000, 3000);
    canvas.encode = () => Promise.reject(new Error('no canvas'));

    await expect(
      reencodePhoto(fileOf(JPEG_HEAD, 'a.jpg', 'image/jpeg'), 'image/jpeg', 1024, canvas),
    ).rejects.toThrow('no canvas');
    expect(closed()).toBe(1);
  });
});

describe('preparePhoto', () => {
  it('turns a mislabelled PNG into photo.png with image/png', async () => {
    const { canvas } = fakeCanvas(300, 300);

    const prepared = await preparePhoto(fileOf(PNG_HEAD, 'me.jpg', 'image/jpeg'), canvas);

    expect(prepared.status).toBe('ok');
    if (prepared.status !== 'ok') return;
    expect(prepared.photo.name).toBe('photo.png');
    expect(prepared.photo.type).toBe('image/png');
  });

  it('stops at validation without decoding anything', async () => {
    const { canvas } = fakeCanvas(300, 300);
    const decode = vi.spyOn(canvas, 'decode');

    expect(await preparePhoto(fileOf(PDF_HEAD, 'a.pdf', 'application/pdf'), canvas)).toEqual({
      status: 'type',
    });
    expect(decode).not.toHaveBeenCalled();
  });

  it('reports a file the browser cannot decode as unreadable', async () => {
    const { canvas } = fakeCanvas(300, 300);
    canvas.decode = () => Promise.reject(new DOMException('bad image', 'InvalidStateError'));

    expect(await preparePhoto(fileOf(JPEG_HEAD, 'cut.jpg', 'image/jpeg'), canvas)).toEqual({
      status: 'unreadable',
    });
  });
});
