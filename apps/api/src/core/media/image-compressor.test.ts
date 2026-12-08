import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  compressImageToWebpLadder,
  shouldCompressImageAsync,
  SYNC_COMPRESS_THRESHOLD_BYTES,
  TARGET_MAX_OUTPUT_BYTES,
  THUMBNAIL_WIDTH,
  validateImageBuffer,
} from './image-compressor.js';

describe('Smart Hybrid Image Compression Engine (sharp)', () => {
  it('menentukan jalur sinkron (<= 1 MB) vs asinkron (> 1 MB)', () => {
    expect(shouldCompressImageAsync(500_000)).toBe(false);
    expect(shouldCompressImageAsync(SYNC_COMPRESS_THRESHOLD_BYTES)).toBe(false);
    expect(shouldCompressImageAsync(SYNC_COMPRESS_THRESHOLD_BYTES + 1)).toBe(true);
  });

  it('menolak ekstensi HEIC, RAW, dan SVG', async () => {
    const dummy = Buffer.from('not-an-image');
    await expect(validateImageBuffer(dummy, 'foto.heic')).rejects.toThrow(/HEIC\/RAW\/SVG/);
    await expect(validateImageBuffer(dummy, 'kamera.cr2')).rejects.toThrow(/HEIC\/RAW\/SVG/);
    await expect(validateImageBuffer(dummy, 'vector.svg')).rejects.toThrow(/HEIC\/RAW\/SVG/);
  });

  it('mengompresi PNG asli menjadi WebP <= 980 KB beserta thumbnail 480px', async () => {
    const samplePng = await sharp({
      create: {
        width: 1200,
        height: 800,
        channels: 3,
        background: { r: 24, g: 82, b: 164 },
      },
    })
      .png()
      .toBuffer();

    const meta = await validateImageBuffer(samplePng, 'kegiatan.png');
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(800);

    const compressed = await compressImageToWebpLadder(samplePng);
    expect(compressed.extension).toBe('webp');
    expect(compressed.size).toBeLessThanOrEqual(TARGET_MAX_OUTPUT_BYTES);
    expect(compressed.width).toBe(1200);

    const thumbMeta = await sharp(compressed.thumbBuffer).metadata();
    expect(thumbMeta.format).toBe('webp');
    expect(thumbMeta.width).toBe(THUMBNAIL_WIDTH);
  });
});
