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

/**
 * Preparing a client photo for upload.
 *
 * These checks are the real guard, not a convenience in front of one. Measured against a running
 * Fineract: its upload allowlist is shared with documents, so it stores a PDF as a client photo,
 * and it serves the photo back with a content type taken from the file name — PNG bytes uploaded
 * as `photo.jpg` come back as `data:image/jpeg`. So the type is read from the file's own bytes,
 * and the name and part type sent are derived from that, never from what the browser was told.
 * Every photo is then redrawn through a canvas, which strips its metadata — see
 * {@link reencodePhoto}.
 *
 * Nothing here creates a `blob:` URL. The deployment CSP allows `img-src 'self' data:` only, and
 * `createImageBitmap()` plus a canvas need none.
 */

/** Larger files are refused before anything is decoded. */
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
/** A longer side than this is scaled down while the photo is re-encoded. */
export const PHOTO_MAX_DIMENSION = 1024;
/** Quality for a re-encoded JPEG. A PNG is lossless and takes none. */
const JPEG_QUALITY = 0.9;

export type PhotoType = 'image/jpeg' | 'image/png';

const EXTENSION: Record<PhotoType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png' };
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

/** The photo's type from its leading bytes, or `null` for anything but JPEG and PNG. */
export function sniffPhotoType(head: Uint8Array): PhotoType | null {
  const startsWith = (signature: number[]) => signature.every((byte, i) => head[i] === byte);
  if (startsWith(PNG_SIGNATURE)) return 'image/png';
  if (startsWith(JPEG_SIGNATURE)) return 'image/jpeg';
  return null;
}

export type PhotoCheck =
  | { readonly status: 'ok'; readonly type: PhotoType }
  | { readonly status: 'type' }
  | { readonly status: 'size' };

/**
 * Whether `file` may be uploaded as a photo, and if so what it really is.
 *
 * The type is checked first: a large PDF is better described as "not a photo" than as "too big".
 */
export async function validatePhotoFile(file: Blob): Promise<PhotoCheck> {
  const head = new Uint8Array(await file.slice(0, PNG_SIGNATURE.length).arrayBuffer());
  const type = sniffPhotoType(head);
  if (!type) return { status: 'type' };
  if (file.size > PHOTO_MAX_BYTES) return { status: 'size' };
  return { status: 'ok', type };
}

/** Dimensions that fit inside `max` on the longer side, keeping the aspect ratio. */
export function scaledSize(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const scale = max / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** A decoded image. `ImageBitmap` satisfies it. */
export interface DecodedPhoto {
  readonly width: number;
  readonly height: number;
  close(): void;
}

/**
 * Decoding and re-encoding, isolated so the logic above it can be tested where neither
 * `createImageBitmap` nor a working canvas exists (jsdom has neither).
 */
export interface PhotoCanvas {
  decode(file: Blob): Promise<DecodedPhoto>;
  encode(photo: DecodedPhoto, width: number, height: number, type: PhotoType): Promise<Blob>;
}

/** The browser's own decoder and a detached canvas. */
export const browserPhotoCanvas: PhotoCanvas = {
  // `from-image` applies a phone camera's EXIF orientation, so a portrait photo is not drawn on
  // its side when it is re-encoded (which drops the EXIF block).
  decode: (file) => createImageBitmap(file, { imageOrientation: 'from-image' }),
  encode: (photo, width, height, type) =>
    new Promise<Blob>((resolve, reject) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) {
        reject(new Error('Canvas 2D context unavailable'));
        return;
      }
      context.drawImage(photo as CanvasImageSource, 0, 0, width, height);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Canvas produced no image'))),
        type,
        type === 'image/jpeg' ? JPEG_QUALITY : undefined,
      );
    }),
};

/**
 * `file` redrawn as an upload-ready `photo.jpg` or `photo.png`, scaled down if either side
 * exceeds `maxDimension`.
 *
 * Always re-encoded through the canvas, whatever its size. A canvas writes pixels and nothing
 * else, so a phone photo's EXIF block — GPS position, device, capture time — never reaches the
 * server, and the orientation it carried is applied to the pixels instead of being left for
 * Fineract's own thumbnailing to ignore. The format is never converted: a PNG stays a PNG, so
 * its transparency survives. Name and type follow `type`, because Fineract stores the part's
 * type and later serves the photo by the name's extension.
 *
 * Rejects when the browser cannot decode the file — a truncated JPEG has the right first bytes.
 */
export async function reencodePhoto(
  file: Blob,
  type: PhotoType,
  maxDimension: number = PHOTO_MAX_DIMENSION,
  canvas: PhotoCanvas = browserPhotoCanvas,
): Promise<File> {
  const decoded = await canvas.decode(file);
  try {
    const { width, height } = scaledSize(decoded.width, decoded.height, maxDimension);
    const bytes = await canvas.encode(decoded, width, height, type);
    return new File([bytes], `photo.${EXTENSION[type]}`, { type });
  } finally {
    decoded.close();
  }
}

export type PreparedPhoto =
  | { readonly status: 'ok'; readonly photo: File }
  | { readonly status: 'type' | 'size' | 'unreadable' };

/** Validates and re-encodes `file`: everything between choosing a file and uploading it. */
export async function preparePhoto(
  file: Blob,
  canvas: PhotoCanvas = browserPhotoCanvas,
): Promise<PreparedPhoto> {
  const check = await validatePhotoFile(file);
  if (check.status !== 'ok') return check;
  try {
    return {
      status: 'ok',
      photo: await reencodePhoto(file, check.type, PHOTO_MAX_DIMENSION, canvas),
    };
  } catch {
    return { status: 'unreadable' };
  }
}
