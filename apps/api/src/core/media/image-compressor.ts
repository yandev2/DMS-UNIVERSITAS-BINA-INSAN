import path from 'node:path';
import sharp, { type Metadata } from 'sharp';
import { BadRequestError } from '../errors/app-error.js';

export const SYNC_COMPRESS_THRESHOLD_BYTES = 1 * 1024 * 1024; // 1 MB
export const MAX_IMAGE_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB
export const TARGET_MAX_OUTPUT_BYTES = 980 * 1024; // 980 KB
export const THUMBNAIL_WIDTH = 480;
export const MAX_IMAGE_PIXELS = 80_000_000; // 80 MP

const REJECTED_EXTENSIONS = new Set([
  '.heic',
  '.heif',
  '.raw',
  '.cr2',
  '.cr3',
  '.nef',
  '.arw',
  '.dng',
  '.orf',
  '.rw2',
  '.svg',
]);

const ALLOWED_SHARP_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'tiff']);

export interface ValidatedImageMeta {
  width: number;
  height: number;
  format: string;
  size: number;
}

export interface CompressedImageResult {
  mainBuffer: Buffer;
  thumbBuffer: Buffer;
  width: number;
  height: number;
  size: number;
  mimeType: 'image/webp';
  extension: 'webp';
}

export function shouldCompressImageAsync(byteLength: number): boolean {
  return byteLength > SYNC_COMPRESS_THRESHOLD_BYTES;
}

/**
 * Validasi gambar foto kegiatan/berita:
 * - Menolak HEIC/HEIF/RAW/SVG
 * - Batas maksimal ukuran 50 MB
 * - Batas maksimal resolusi 80 MP (anti decompression bomb)
 */
export async function validateImageBuffer(
  buffer: Buffer,
  fileName: string,
): Promise<ValidatedImageMeta> {
  const ext = path.extname(fileName).toLowerCase();
  if (REJECTED_EXTENSIONS.has(ext)) {
    throw new BadRequestError(
      `Format gambar '${ext}' (HEIC/RAW/SVG) tidak didukung. Gunakan JPG, PNG, atau WebP.`,
    );
  }
  if (buffer.byteLength === 0) {
    throw new BadRequestError('Berkas gambar kosong (0 byte).');
  }
  if (buffer.byteLength > MAX_IMAGE_UPLOAD_BYTES) {
    throw new BadRequestError('Ukuran gambar melebihi batas maksimal 50 MB.');
  }

  let meta: Metadata;
  try {
    meta = await sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS }).metadata();
  } catch {
    throw new BadRequestError(
      'Berkas gambar tidak valid, rusak, atau melebihi batas resolusi maksimal 80 Megapiksel.',
    );
  }

  if (!meta.format || !ALLOWED_SHARP_FORMATS.has(meta.format)) {
    throw new BadRequestError(
      `Format gambar '${meta.format ?? 'unknown'}' ditolak. Hanya menerima JPG, PNG, WebP, atau GIF.`,
    );
  }

  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (width <= 0 || height <= 0) {
    throw new BadRequestError('Dimensi gambar tidak valid.');
  }
  if (width * height > MAX_IMAGE_PIXELS) {
    throw new BadRequestError('Resolusi gambar melebihi batas maksimal 80 Megapiksel.');
  }

  return {
    width,
    height,
    format: meta.format,
    size: buffer.byteLength,
  };
}

const COMPRESSION_LADDER: ReadonlyArray<{ maxDim: number; quality: number }> = [
  { maxDim: 2048, quality: 82 },
  { maxDim: 1920, quality: 76 },
  { maxDim: 1600, quality: 70 },
  { maxDim: 1280, quality: 62 },
  { maxDim: 1024, quality: 52 },
  { maxDim: 900, quality: 44 },
];

/**
 * Smart Hybrid WebP Compression Ladder:
 * Menurunkan dimensi & kualitas bertahap hingga ukuran hasil <= 980 KB
 * sekaligus membuat thumbnail 480px WebP.
 */
export async function compressImageToWebpLadder(buffer: Buffer): Promise<CompressedImageResult> {
  let mainBuffer: Buffer | null = null;
  let finalWidth = 0;
  let finalHeight = 0;

  for (const step of COMPRESSION_LADDER) {
    const { data, info } = await sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS })
      .rotate()
      .resize({
        width: step.maxDim,
        height: step.maxDim,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: step.quality, effort: 4 })
      .toBuffer({ resolveWithObject: true });

    mainBuffer = data;
    finalWidth = info.width;
    finalHeight = info.height;

    if (data.byteLength <= TARGET_MAX_OUTPUT_BYTES) {
      break;
    }
  }

  if (!mainBuffer) {
    throw new Error('Gagal mengompresi gambar ke format WebP.');
  }

  const thumbBuffer = await sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS })
    .rotate()
    .resize({
      width: THUMBNAIL_WIDTH,
      withoutEnlargement: true,
    })
    .webp({ quality: 74, effort: 4 })
    .toBuffer();

  return {
    mainBuffer,
    thumbBuffer,
    width: finalWidth,
    height: finalHeight,
    size: mainBuffer.byteLength,
    mimeType: 'image/webp',
    extension: 'webp',
  };
}
