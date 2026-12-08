import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import QRCode from 'qrcode';
import type { StampingPosition } from '@dms/shared';
import { computeSha256 } from '../files/storage.js';

export interface StampPdfOptions {
  pdfBuffer: Buffer | Uint8Array;
  documentNumber: string;
  verifyUrl: string;
  subtitle?: string;
  position?: StampingPosition;
  xOffset?: number;
  yOffset?: number;
  includeQr?: boolean;
}

export interface StampPdfResult {
  buffer: Buffer;
  pageCount: number;
  sha256: string;
}

/**
 * Menghasilkan buffer PNG QR Code (Error Correction Level M) untuk verifikasi dokumen/surat.
 */
export async function generateVerifyQrPng(verifyUrl: string): Promise<Buffer> {
  return QRCode.toBuffer(verifyUrl, {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 180,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

/**
 * Membubuhkan kotak informasi nomor resmi + QR Code verifikasi pada setiap halaman PDF
 * dengan mempertahankan dimensi & orientasi asli setiap halaman (`page.getSize()`).
 */
export async function stampPdfWithQr(options: StampPdfOptions): Promise<StampPdfResult> {
  const {
    pdfBuffer,
    documentNumber,
    verifyUrl,
    subtitle = 'e-Arsip UNIVBI',
    position = 'footer',
    xOffset = 0,
    yOffset = 0,
    includeQr = true,
  } = options;

  const pdfDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: false });
  const pages = pdfDoc.getPages();

  if (position === 'none' || pages.length === 0) {
    const untouched = Buffer.from(await pdfDoc.save());
    return {
      buffer: untouched,
      pageCount: pages.length,
      sha256: computeSha256(untouched),
    };
  }

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const qrImage = includeQr ? await pdfDoc.embedPng(await generateVerifyQrPng(verifyUrl)) : null;

  const line1 = `No. ${documentNumber}`;
  const line2 = subtitle;
  const fontSize1 = 7.5;
  const fontSize2 = 6.5;

  const textWidth1 = fontBold.widthOfTextAtSize(line1, fontSize1);
  const textWidth2 = fontRegular.widthOfTextAtSize(line2, fontSize2);
  const maxTextWidth = Math.max(textWidth1, textWidth2);

  const paddingX = 6;
  const paddingY = 5;
  const qrSize = qrImage ? 34 : 0;
  const gap = qrImage ? 6 : 0;

  const boxWidth = paddingX * 2 + maxTextWidth + gap + qrSize;
  const boxHeight = Math.max(qrSize + paddingY * 2, 26 + paddingY * 2);
  const margin = 14;

  for (const page of pages) {
    const { width, height } = page.getSize();

    let boxX = width - margin - boxWidth;
    let boxY = margin;

    if (position === 'top_right') {
      boxX = width - margin - boxWidth;
      boxY = height - margin - boxHeight;
    } else if (position === 'top_left') {
      boxX = margin;
      boxY = height - margin - boxHeight;
    } else if (position === 'bottom_center') {
      boxX = (width - boxWidth) / 2;
      boxY = margin;
    }

    boxX = Math.max(4, Math.min(width - boxWidth - 4, boxX + xOffset));
    boxY = Math.max(4, Math.min(height - boxHeight - 4, boxY + yOffset));

    // Kotak putih berbingkai tipis agar terbaca bersih di atas konten apa pun
    page.drawRectangle({
      x: boxX,
      y: boxY,
      width: boxWidth,
      height: boxHeight,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.75, 0.8, 0.86),
      borderWidth: 0.75,
      opacity: 0.96,
    });

    const textRightEdge = qrImage
      ? boxX + boxWidth - paddingX - qrSize - gap
      : boxX + boxWidth - paddingX;
    const textCenterY = boxY + boxHeight / 2;

    page.drawText(line1, {
      x: textRightEdge - textWidth1,
      y: textCenterY + 2,
      size: fontSize1,
      font: fontBold,
      color: rgb(0.06, 0.1, 0.17),
    });

    page.drawText(line2, {
      x: textRightEdge - textWidth2,
      y: textCenterY - 8,
      size: fontSize2,
      font: fontRegular,
      color: rgb(0.28, 0.34, 0.42),
    });

    if (qrImage) {
      page.drawImage(qrImage, {
        x: boxX + boxWidth - paddingX - qrSize,
        y: boxY + (boxHeight - qrSize) / 2,
        width: qrSize,
        height: qrSize,
      });
    }
  }

  const savedBytes = await pdfDoc.save();
  const outputBuffer = Buffer.from(savedBytes);

  return {
    buffer: outputBuffer,
    pageCount: pages.length,
    sha256: computeSha256(outputBuffer),
  };
}
