import PDFDocument from 'pdfkit';
import { PDFDocument as PdfLibDocument, rgb } from 'pdf-lib';
import type { Order, SellerDetails } from '../types.js';
import { BRAND_CONFIG } from '../data/brandConfig.js';
import {
  drawUnicodeText,
  formatDocDate,
  formatRs,
  generateCode128Png,
  generateQrPng,
  loadImageForPdf,
  measureUnicodeHeight,
  registerBundledFonts,
} from './pdfAssets.js';

export class MissingAwbError extends Error {
  constructor(message = 'Add AWB number first') {
    super(message);
    this.name = 'MissingAwbError';
  }
}

// 100 x 150 mm portrait in PDF points (1 mm = 2.83464567 pt) — exact 4 x 6 in thermal label
export const LABEL_WIDTH_PT = 283.46;
export const LABEL_HEIGHT_PT = 425.20;

export interface LabelRenderOptions {
  courierName?: string;
  trackingNumber?: string;
  serviceType?: 'Normal' | 'Express';
}

/**
 * Generates a 100 x 150 mm (4 x 6 in) portrait thermal-printer-friendly Courier Shipping Label PDF
 * with enhanced high-readability typography and scannable barcode/QR quiet zones.
 */
export async function generateCourierLabelPdfBuffer(
  order: Order,
  overrides?: LabelRenderOptions
): Promise<Buffer> {
  const awb = String(overrides?.trackingNumber ?? order.trackingNumber ?? '').trim();
  const courierName = String(overrides?.courierName ?? order.courierName ?? '').trim() || '-';
  const serviceType: 'Normal' | 'Express' =
    overrides?.serviceType ||
    order.serviceType ||
    (order.deliveryMethod === 'express' ? 'Express' : 'Normal');

  const seller: SellerDetails = order.seller || BRAND_CONFIG.seller;
  const sellerName = seller.legalName || seller.tradeName || BRAND_CONFIG.brandName;
  const tradeName = seller.tradeName || BRAND_CONFIG.brandName;
  const addr = order.shippingAddress;

  const barcodeValue = awb || order.id;
  const qrPayload = awb ? `${order.id} | ${awb} | ${addr?.pincode || '-'}` : `${order.id} | ${addr?.pincode || '-'}`;

  const [barcodePng, qrPng, logoAsset] = await Promise.all([
    generateCode128Png(barcodeValue, 15),
    generateQrPng(qrPayload, 4),
    loadImageForPdf(seller.logoPath, true),
  ]);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: [LABEL_WIDTH_PT, LABEL_HEIGHT_PT],
        margin: 10,
        info: {
          Title: `Shipping Label ${awb || order.id}`,
          Author: tradeName,
          Subject: `Courier Label for Order ${order.id}`,
        },
      });

      registerBundledFonts(doc);

      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      const left = 10;
      const right = LABEL_WIDTH_PT - 10; // 273.46
      const width = right - left; // 263.46
      const black = '#000000';
      const dark = '#1A1A1A';
      const ruleCol = '#222222';

      // Outer thermal safe border (6pt inset)
      doc.strokeColor(black).lineWidth(1.0).rect(6, 6, LABEL_WIDTH_PT - 12, LABEL_HEIGHT_PT - 12).stroke();

      let curY = 11;

      // ─────────────────────────────────────────────────────────────────
      // 1. TOP-LEFT COURIER + PIN/CITY | TOP-RIGHT PAYMENT BOX
      // ─────────────────────────────────────────────────────────────────
      const payBoxW = 104;
      const payBoxX = right - payBoxW;
      const leftTopW = width - payBoxW - 6;

      const courierDisplay = courierName !== '-' ? courierName : tradeName;
      doc.font('AppBold').fontSize(12.5).fillColor(black).text(courierDisplay, left, curY, { width: leftTopW });
      let leftTopY = curY + doc.heightOfString(courierDisplay, { width: leftTopW }) + 1;
      doc.font('AppRegular').fontSize(9).fillColor(dark).text(`${serviceType} · Forward`, left, leftTopY, { width: leftTopW });
      leftTopY += 11.5;
      const destLine = `${addr?.pincode || '-'} · ${(addr?.city || '-').toUpperCase()}`;
      drawUnicodeText(doc, destLine, left, leftTopY, { width: leftTopW, fontSize: 12, bold: true, color: black });
      leftTopY += measureUnicodeHeight(doc, destLine, 12, leftTopW, true) + 2;

      // Payment Indicator Box (COD vs Prepaid)
      const isCodCollect = order.paymentMethod === 'cod' && order.paymentStatus !== 'paid';
      const payBoxH = 44;
      doc.strokeColor(black).lineWidth(1.3).rect(payBoxX, curY, payBoxW, payBoxH).stroke();
      if (isCodCollect) {
        doc.font('AppBold').fontSize(12).fillColor(black).text('COD', payBoxX + 2, curY + 4, {
          width: payBoxW - 4,
          align: 'center',
        });
        doc.font('AppBold').fontSize(10).fillColor(black).text(`Collect ${formatRs(order.total)}`, payBoxX + 2, curY + 21, {
          width: payBoxW - 4,
          align: 'center',
        });
      } else {
        doc.font('AppBold').fontSize(11).fillColor(black).text('PREPAID', payBoxX + 2, curY + 5, {
          width: payBoxW - 4,
          align: 'center',
        });
        doc.font('AppBold').fontSize(9.5).fillColor(black).text('Rs 0.00', payBoxX + 2, curY + 20, {
          width: payBoxW - 4,
          align: 'center',
        });
        doc.font('AppRegular').fontSize(7.5).fillColor(dark).text('Do not collect', payBoxX + 2, curY + 32, {
          width: payBoxW - 4,
          align: 'center',
        });
      }

      curY = Math.max(leftTopY, curY + payBoxH) + 5;

      // ─────────────────────────────────────────────────────────────────
      // 2. FULL-WIDTH CODE128 BARCODE + LARGE ORDER ID / AWB (12-13pt bold)
      // ─────────────────────────────────────────────────────────────────
      const awbBarW = width - 6;
      const awbBarH = 38;
      doc.image(barcodePng, left + 3, curY, { width: awbBarW, height: awbBarH });
      curY += awbBarH + 2;
      const barCaption = awb ? `AWB: ${awb}` : `ORDER: ${order.id}`;
      doc.font('AppBold').fontSize(13).fillColor(black).text(barCaption, left, curY, { width, align: 'center' });
      curY += 16;
      if (awb) {
        doc.font('AppBold').fontSize(12).fillColor(dark).text(`Order: ${order.id}`, left, curY, { width, align: 'center' });
        curY += 14.5;
      }

      doc.strokeColor(ruleCol).lineWidth(0.8).moveTo(left, curY).lineTo(right, curY).stroke();
      curY += 5;

      // ─────────────────────────────────────────────────────────────────
      // 3. SHIP TO (CUSTOMER NAME 16pt BOLD, ADDRESS 11pt) + QR CODE
      // ─────────────────────────────────────────────────────────────────
      const qrSize = 68;
      const qrX = right - qrSize;
      const buyerW = width - qrSize - 6;

      let by = curY;
      doc.font('AppBold').fontSize(9).fillColor(dark).text('SHIP TO:', left, by, { width: buyerW });
      by += 11;

      const buyerName = addr?.fullName || order.customer?.name || '-';
      drawUnicodeText(doc, buyerName, left, by, { width: buyerW, fontSize: 16, bold: true, color: black });
      by += measureUnicodeHeight(doc, buyerName, 16, buyerW, true) + 2;

      const buyerPhone = addr?.phone || order.customer?.phone || '-';
      doc.font('AppBold').fontSize(11).fillColor(black).text(`Ph: ${buyerPhone}`, left, by, { width: buyerW });
      by += 14;

      const streetText = String(addr?.street || '').trim() || '-';
      drawUnicodeText(doc, streetText, left, by, { width: buyerW, fontSize: 11, color: dark });
      by += measureUnicodeHeight(doc, streetText, 11, buyerW, false) + 1.5;

      if (addr?.apartment?.trim()) {
        const landmarkText = addr.apartment.trim();
        drawUnicodeText(doc, landmarkText, left, by, { width: buyerW, fontSize: 11, color: dark });
        by += measureUnicodeHeight(doc, landmarkText, 11, buyerW, false) + 1.5;
      }

      const cityState = [addr?.city, addr?.state].filter(Boolean).join(', ') || '-';
      const buyerCityLine = `${cityState}${addr?.pincode ? ` - ${addr.pincode}` : ''}`;
      drawUnicodeText(doc, buyerCityLine, left, by, { width: buyerW, fontSize: 11, bold: true, color: black });
      by += measureUnicodeHeight(doc, buyerCityLine, 11, buyerW, true) + 2;

      doc.image(qrPng, qrX, curY + 2, { width: qrSize, height: qrSize });

      curY = Math.max(by, curY + qrSize + 4) + 5;
      doc.strokeColor(ruleCol).lineWidth(0.8).moveTo(left, curY).lineTo(right, curY).stroke();
      curY += 5;

      // ─────────────────────────────────────────────────────────────────
      // 4. RETURN ADDRESS & SELLER DETAILS (9-9.5pt)
      // ─────────────────────────────────────────────────────────────────
      const sellColW = 114;
      const sellColX = right - sellColW;
      const retColW = width - sellColW - 8;

      let retY = curY;
      doc.font('AppRegular').fontSize(9).fillColor(dark).text('Return if undelivered:', left, retY, { width: retColW });
      retY += 11;
      drawUnicodeText(doc, tradeName, left, retY, { width: retColW, fontSize: 9.5, bold: true, color: black });
      retY += measureUnicodeHeight(doc, tradeName, 9.5, retColW, true) + 1;

      const retLine1 = seller.returnAddressLine1 || seller.addressLine1;
      const retLine2 = seller.returnAddressLine2 || seller.addressLine2;
      const fullRetAddr = [retLine1, retLine2].filter(Boolean).join(', ') || '-';
      drawUnicodeText(doc, fullRetAddr, left, retY, { width: retColW, fontSize: 9, color: dark });
      retY += measureUnicodeHeight(doc, fullRetAddr, 9, retColW, false) + 2;

      let selY = curY;
      doc.font('AppRegular').fontSize(9).fillColor(dark).text('Seller:', sellColX, selY, { width: sellColW });
      selY += 11;
      drawUnicodeText(doc, sellerName, sellColX, selY, { width: sellColW, fontSize: 9.5, bold: true, color: black });
      selY += measureUnicodeHeight(doc, sellerName, 9.5, sellColW, true) + 1.5;
      const gstinText = `GSTIN: ${seller.gstin?.trim() ? seller.gstin.trim() : '-'}`;
      doc.font('AppBold').fontSize(9).fillColor(black).text(gstinText, sellColX, selY, { width: sellColW });
      selY += doc.heightOfString(gstinText, { width: sellColW }) + 3;

      curY = Math.max(retY, selY) + 5;
      doc.strokeColor(ruleCol).lineWidth(0.7).moveTo(left, curY).lineTo(right, curY).stroke();
      curY += 4;

      // ─────────────────────────────────────────────────────────────────
      // 5. COMPACT ORDER / DATE / WEIGHT / ITEMS FOOTER (9pt)
      // ─────────────────────────────────────────────────────────────────
      const invNo = order.invoiceNumber || '-';
      const metaLine = `Inv: ${invNo} · ${formatDocDate(order.createdAt)}${order.packageWeightGrams ? ` · ${order.packageWeightGrams}g` : ''}`;
      doc.font('AppBold').fontSize(9).fillColor(black).text(metaLine, left, curY, { width });
      curY += doc.heightOfString(metaLine, { width }) + 1.5;

      const itemsSummary =
        (order.items || [])
          .map((it) => `${it.product?.sku || it.product?.name || '-'} (${it.size || '-'}) × ${it.quantity || 1}`)
          .join(', ') || '-';
      const footerMaxY = LABEL_HEIGHT_PT - 34;
      if (curY < footerMaxY) {
        let itemsLine = `Items: ${itemsSummary}`;
        while (itemsLine.length > 20 && curY + measureUnicodeHeight(doc, itemsLine, 9, width, false) > footerMaxY) {
          itemsLine = itemsLine.slice(0, -4).trimEnd() + '...';
        }
        drawUnicodeText(doc, itemsLine, left, curY, {
          width,
          fontSize: 9,
          color: dark,
        });
      }

      // ─────────────────────────────────────────────────────────────────
      // 6. BOTTOM LOGO / STORE NAME
      // ─────────────────────────────────────────────────────────────────
      const bottomY = LABEL_HEIGHT_PT - 28;
      doc.strokeColor('#BBBBBB').lineWidth(0.6).moveTo(left, bottomY - 3).lineTo(right, bottomY - 3).stroke();
      if (logoAsset) {
        try {
          doc.image(logoAsset, right - 24, bottomY - 1, { fit: [22, 20] });
        } catch {
          // ignore
        }
      }
      drawUnicodeText(doc, tradeName.toUpperCase(), left, bottomY + 3, {
        width: width - 30,
        fontSize: 9.5,
        bold: true,
        color: black,
      });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

/** Merges multiple PDF buffers page-by-page in order into a single PDF document. */
export async function mergePdfBuffers(buffers: Buffer[]): Promise<Buffer> {
  const outDoc = await PdfLibDocument.create();
  for (const buf of buffers) {
    const src = await PdfLibDocument.load(buf);
    const copied = await outDoc.copyPages(src, src.getPageIndices());
    for (const page of copied) {
      outDoc.addPage(page);
    }
  }
  return Buffer.from(await outDoc.save());
}

/** Tiles 100 x 150 mm shipping label PDFs into 2 x 2 grids on A4 portrait pages for bulk printing. */
export async function tileLabelsOnA4Pdf(labelBuffers: Buffer[]): Promise<Buffer> {
  const outDoc = await PdfLibDocument.create();
  const a4W = 595.28;
  const a4H = 841.89;
  const outerMargin = 14;
  const gap = 8;
  const cellW = (a4W - outerMargin * 2 - gap) / 2;
  const cellH = (a4H - outerMargin * 2 - gap) / 2;
  const scale = Math.min(cellW / LABEL_WIDTH_PT, cellH / LABEL_HEIGHT_PT);
  const drawW = LABEL_WIDTH_PT * scale;
  const drawH = LABEL_HEIGHT_PT * scale;

  let currentPage = outDoc.addPage([a4W, a4H]);
  for (let i = 0; i < labelBuffers.length; i++) {
    const slot = i % 4;
    if (i > 0 && slot === 0) {
      currentPage = outDoc.addPage([a4W, a4H]);
    }
    const src = await PdfLibDocument.load(labelBuffers[i]);
    const [embedded] = await outDoc.embedPdf(src, [0]);

    const col = slot % 2;
    const rowFromTop = Math.floor(slot / 2);
    const x = outerMargin + col * (cellW + gap) + (cellW - drawW) / 2;
    const y = a4H - outerMargin - (rowFromTop + 1) * cellH - rowFromTop * gap + (cellH - drawH) / 2;

    currentPage.drawPage(embedded, { x, y, width: drawW, height: drawH });
    currentPage.drawRectangle({
      x,
      y,
      width: drawW,
      height: drawH,
      borderColor: rgb(0.8, 0.8, 0.8),
      borderWidth: 0.4,
    });
  }

  return Buffer.from(await outDoc.save());
}
