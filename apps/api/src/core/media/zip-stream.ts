import { PassThrough } from 'node:stream';
import { ZipArchive } from 'archiver';

export interface ZipEntryItem {
  filePath: string;
  archiveName: string;
}

/**
 * Menghasilkan Web ReadableStream ZIP secara streaming (tidak menumpuk seluruh foto ke RAM).
 */
export function createStreamingZipWebStream(
  entries: readonly ZipEntryItem[],
): ReadableStream<Uint8Array> {
  const passThrough = new PassThrough();
  const archive = new ZipArchive({ zlib: { level: 6 } });

  archive.on('error', (err) => {
    passThrough.destroy(err);
  });

  archive.pipe(passThrough);

  for (const entry of entries) {
    archive.file(entry.filePath, { name: entry.archiveName });
  }

  void archive.finalize();

  return new ReadableStream<Uint8Array>({
    start(controller) {
      passThrough.on('data', (chunk: Buffer) => {
        controller.enqueue(new Uint8Array(chunk));
      });
      passThrough.on('end', () => {
        controller.close();
      });
      passThrough.on('error', (err) => {
        controller.error(err);
      });
    },
    cancel() {
      archive.abort();
      passThrough.destroy();
    },
  });
}
