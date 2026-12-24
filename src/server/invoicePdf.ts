import PDFDocument from 'pdfkit';
import type { Invoice } from '../types.js';
import { BRAND_CONFIG } from '../data/brandConfig.js';
import {
  drawUnicodeText,
  formatDocDate,
  formatRs,
  generateCode128Png,
  generateQrPng,
  loadImageForPdf,
  measureUnicodeHeight,
  numberToIndianRupeesWords,
  registerBundledFonts,
} from './pdfAssets.js';

export function formatCurrency(amount: number): string {
  return formatRs(amount);
}

export function formatInvoiceDate(isoDateString?: string): string {
  return formatDocDate(isoDateString);
}

/** Compact cell number without currency prefix so 10-column A4 GST table stays crisp at 10.5pt with zero clipping. */
function fmtCell(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Generates a black-and-white ruled A4 (210 x 297 mm) GST Tax Invoice PDF
 * with enhanced high-readability typography. Physical page size and tax calculations unchanged.
 */
export async function generateInvoicePdfBuffer(invoice: Invoice): Promise<Buffer> {
  const seller = invoice.seller || BRAND_CONFIG.seller;
  const sellerName = seller.legalName || seller.tradeName || BRAND_CONFIG.brandName;
  const barcodeText = invoice.invoiceNumber || invoice.orderId;
  const qrPayload = `${invoice.invoiceNumber} | ${invoice.orderId}`;

  const [barcodePng, qrPng, logoAsset, sigAsset] = await Promise.all([
    generateCode128Png(barcodeText, 12),
    generateQrPng(qrPayload, 4),
    loadImageForPdf(seller.logoPath, true),
    loadImageForPdf(seller.signatureImage, false),
  ]);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4', // Exact 210 x 297 mm portrait (595.28 x 841.89 pt)
        margin: 20,
        info: {
          Title: `Tax Invoice ${invoice.invoiceNumber}`,
          Author: sellerName,
          Subject: `Tax Invoice for Order ${invoice.orderId}`,
          Keywords: 'StitchwellLane, Tax Invoice, GST',
        },
      });

      registerBundledFonts(doc);

      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      const pageWidth = 595.28;
      const pageHeight = 841.89;
      const leftMargin = 20;
      const rightMargin = pageWidth - 20; // 575.28
      const contentWidth = rightMargin - leftMargin; // 555.28

      const black = '#000000';
      const darkGray = '#222222';
      const ruleColor = '#333333';
      const faintRule = '#B8B8B8';

      const drawRule = (y: number, width = 0.7, color = ruleColor) => {
        doc.strokeColor(color).lineWidth(width).moveTo(leftMargin, y).lineTo(rightMargin, y).stroke();
      };

      // ─────────────────────────────────────────────────────────────────
      // 1. TOP TITLE (24pt) + CODE128 INVOICE BARCODE
      // ─────────────────────────────────────────────────────────────────
      let curY = 20;
      doc.font('AppBold').fontSize(24).fillColor(black).text('Tax Invoice', leftMargin, curY + 4);

      const barcodeW = 195;
      const barcodeH = 34;
      const barcodeX = rightMargin - barcodeW;
      doc.image(barcodePng, barcodeX, curY, { width: barcodeW, height: barcodeH });
      doc.font('AppRegular').fontSize(9.5).fillColor(black).text(barcodeText, barcodeX, curY + barcodeH + 2, {
        width: barcodeW,
        align: 'center',
      });

      curY += barcodeH + 17;
      drawRule(curY, 0.9, black);
      curY += 8;

      // ─────────────────────────────────────────────────────────────────
      // 2. TWO-COLUMN HEADER METADATA (11pt)
      // ─────────────────────────────────────────────────────────────────
      const halfW = (contentWidth - 14) / 2;
      const rightMetaX = leftMargin + halfW + 14;

      const leftMeta = [
        ['Invoice No:', invoice.invoiceNumber || '-'],
        ['Order No:', invoice.orderId || '-'],
        ['Transaction:', invoice.transactionType || 'Inter-State'],
        ['Place of Supply:', invoice.placeOfSupply || (invoice.shippingAddress?.state || '-').toUpperCase()],
      ];
      const rightMeta = [
        ['Packet ID:', invoice.packetId || invoice.trackingNumber || '-'],
        ['Invoice Date:', formatDocDate(invoice.issueDate)],
        ['Order Date:', formatDocDate(invoice.orderDate)],
        ['Supply Type:', 'Goods'],
      ];

      let ly = curY;
      for (const [k, v] of leftMeta) {
        doc.font('AppRegular').fontSize(11).fillColor(darkGray).text(`${k} `, leftMargin, ly, { continued: true, width: halfW });
        doc.font('AppBold').fontSize(11).fillColor(black).text(v || '-');
        ly += 15.5;
      }

      let ry = curY;
      for (const [k, v] of rightMeta) {
        doc.font('AppRegular').fontSize(11).fillColor(darkGray).text(k, rightMetaX, ry, { width: 92 });
        doc.font('AppBold').fontSize(11).fillColor(black).text(v || '-', rightMetaX + 94, ry, {
          width: rightMargin - (rightMetaX + 94),
          align: 'right',
        });
        ry += 15.5;
      }

      curY = Math.max(ly, ry) + 4;
      drawRule(curY, 0.6);
      curY += 7;

      // ─────────────────────────────────────────────────────────────────
      // 3. BILL TO / SHIP TO + CUSTOMER TYPE (11-12pt)
      // ─────────────────────────────────────────────────────────────────
      const addr = invoice.shippingAddress;
      const streetFull = [addr?.street, addr?.apartment].filter(Boolean).join(', ');
      const cityStateParts = [addr?.city, addr?.state].filter(Boolean).join(', ');
      const pinText = addr?.pincode ? ` - ${addr.pincode}` : '';
      const addrCityPin = cityStateParts || pinText ? `${cityStateParts}${pinText}, India` : '-';
      const billLeftW = contentWidth * 0.66;
      const billRightX = leftMargin + billLeftW + 10;
      const billRightW = rightMargin - billRightX;

      let bty = curY;
      doc.font('AppBold').fontSize(11).fillColor(black).text('Bill to / Ship to:', leftMargin, bty);
      bty += 14.5;

      const buyerDisplayName = invoice.customer?.name || addr?.fullName || '-';
      drawUnicodeText(doc, buyerDisplayName, leftMargin, bty, { width: billLeftW, fontSize: 12, bold: true, color: black });
      bty += measureUnicodeHeight(doc, buyerDisplayName, 12, billLeftW, true) + 2;

      if (streetFull) {
        drawUnicodeText(doc, streetFull, leftMargin, bty, { width: billLeftW, fontSize: 11, color: darkGray });
        bty += measureUnicodeHeight(doc, streetFull, 11, billLeftW, false) + 1.5;
      }
      drawUnicodeText(doc, addrCityPin, leftMargin, bty, { width: billLeftW, fontSize: 11, color: darkGray });
      bty += measureUnicodeHeight(doc, addrCityPin, 11, billLeftW, false) + 1.5;

      const buyerPhone = addr?.phone || invoice.customer?.phone || '-';
      doc.font('AppRegular').fontSize(11).fillColor(darkGray).text(`Phone: `, leftMargin, bty, { continued: true });
      doc.font('AppBold').fontSize(11).fillColor(black).text(buyerPhone);
      bty += 14.5;

      const custTypeText = invoice.buyerGstin ? 'Registered' : 'Unregistered';
      doc.font('AppRegular').fontSize(11).fillColor(darkGray).text('Customer Type:', billRightX, curY + 14, { width: billRightW, align: 'right' });
      doc.font('AppBold').fontSize(11).fillColor(black).text(custTypeText, billRightX, curY + 28, { width: billRightW, align: 'right' });
      if (invoice.buyerGstin) {
        doc.font('AppRegular').fontSize(10).fillColor(darkGray).text(`GSTIN: ${invoice.buyerGstin}`, billRightX, curY + 44, {
          width: billRightW,
          align: 'right',
        });
      }

      curY = Math.max(bty, curY + (invoice.buyerGstin ? 58 : 44)) + 5;
      drawRule(curY, 0.6);
      curY += 7;

      // ─────────────────────────────────────────────────────────────────
      // 4. BILL FROM & SHIP FROM + SELLER GSTIN (11-11.5pt)
      // ─────────────────────────────────────────────────────────────────
      const sellerAddrFull = [seller.addressLine1, seller.addressLine2].filter(Boolean).join(', ') || '-';
      const drawSellerCol = (heading: string, x: number, yStart: number, width: number): number => {
        let y = yStart;
        doc.font('AppBold').fontSize(11).fillColor(black).text(heading, x, y, { width });
        y += 14;
        drawUnicodeText(doc, sellerName, x, y, { width, fontSize: 11.5, bold: true, color: black });
        y += measureUnicodeHeight(doc, sellerName, 11.5, width, true) + 1.5;
        drawUnicodeText(doc, sellerAddrFull, x, y, { width, fontSize: 10.5, color: darkGray });
        y += measureUnicodeHeight(doc, sellerAddrFull, 10.5, width, false) + 2;
        return y;
      };

      const sfLeftBottom = drawSellerCol('Bill From:', leftMargin, curY, halfW);
      const sfRightBottom = drawSellerCol('Ship From:', rightMetaX, curY, halfW);
      curY = Math.max(sfLeftBottom, sfRightBottom) + 3;

      doc.font('AppBold').fontSize(11).fillColor(black).text(
        `Seller GSTIN: ${seller.gstin?.trim() ? seller.gstin.trim() : '-'}${seller.stateCode ? `  |  State Code: ${seller.stateCode}` : ''}`,
        leftMargin,
        curY
      );
      curY += 16;

      // ─────────────────────────────────────────────────────────────────
      // 5. 10-COLUMN RULED GST TABLE (10.5pt, amounts in ₹ noted in header)
      // Total width = 555.28 pt
      // ─────────────────────────────────────────────────────────────────
      const cols = [
        { label: 'Qty', width: 26, align: 'center' as const },
        { label: 'Gross\n(₹)', width: 62, align: 'right' as const },
        { label: 'Disc\n(₹)', width: 52, align: 'right' as const },
        { label: 'Other\n(₹)', width: 46, align: 'right' as const },
        { label: 'Taxable\n(₹)', width: 64, align: 'right' as const },
        { label: 'CGST\n(₹)', width: 56, align: 'right' as const },
        { label: 'SGST\n(₹)', width: 56, align: 'right' as const },
        { label: 'IGST\n(₹)', width: 56, align: 'right' as const },
        { label: 'Cess\n(₹)', width: 42, align: 'right' as const },
        { label: 'Total\n(₹)', width: 95.28, align: 'right' as const },
      ];
      const colXs: number[] = [];
      {
        let runningX = leftMargin;
        for (const c of cols) {
          colXs.push(runningX);
          runningX += c.width;
        }
      }

      const drawTableHeader = (y: number): number => {
        drawRule(y, 1, black);
        doc.font('AppBold').fontSize(10.5).fillColor(black);
        cols.forEach((c, idx) => {
          doc.text(c.label, colXs[idx] + 1, y + 4, {
            width: c.width - 2,
            align: c.align,
            lineGap: 0.5,
          });
        });
        const nextY = y + 32;
        drawRule(nextY, 1, black);
        return nextY + 5;
      };

      curY = drawTableHeader(curY);

      const drawNumericCells = (y: number, values: string[], bold = false, size = 10.5) => {
        doc.font(bold ? 'AppBold' : 'AppRegular').fontSize(size).fillColor(black);
        values.forEach((val, idx) => {
          doc.text(val, colXs[idx] + 1, y, {
            width: cols[idx].width - 2,
            align: cols[idx].align,
            lineBreak: false,
          });
        });
      };

      const isIntra = invoice.transactionType === 'Intra-State';
      const maxTableY = pageHeight - 40;

      for (let i = 0; i < invoice.items.length; i++) {
        const it = invoice.items[i];
        const titleLine = `${it.sku || '-'} (${it.color || '-'}, ${it.size || '-'}) - ${it.productName || '-'}`;
        const taxSplitDesc = isIntra
          ? `${(it.taxRatePercent / 2).toFixed(1)}% CGST + ${(it.taxRatePercent / 2).toFixed(1)}% SGST`
          : `${it.taxRatePercent.toFixed(1)}% IGST`;
        const hsnLabel = it.hsnCode?.trim() ? it.hsnCode.trim() : '-';
        const metaLine = `HSN: ${hsnLabel}  |  ${taxSplitDesc}`;

        const titleH = measureUnicodeHeight(doc, titleLine, 11, contentWidth, true);
        const rowH = titleH + 14 + 16 + 7;

        if (curY + rowH > maxTableY) {
          doc.addPage();
          curY = drawTableHeader(20);
        }

        drawUnicodeText(doc, titleLine, leftMargin, curY, {
          width: contentWidth,
          fontSize: 11,
          bold: true,
          color: black,
        });
        curY += titleH + 1.5;

        doc.font('AppRegular').fontSize(10).fillColor(darkGray).text(metaLine, leftMargin, curY, {
          width: contentWidth,
        });
        curY += 14;

        drawNumericCells(curY, [
          String(it.quantity),
          fmtCell(it.grossAmount),
          fmtCell(it.discountAmount),
          fmtCell(it.otherCharges),
          fmtCell(it.taxableAmount),
          fmtCell(it.cgstAmount),
          fmtCell(it.sgstAmount),
          fmtCell(it.igstAmount),
          fmtCell(it.cessAmount),
          fmtCell(it.lineTotal),
        ], false, 10.5);
        curY += 15;
        drawRule(curY, 0.5, faintRule);
        curY += 5;
      }

      // Shipping Charges Row (if present)
      const shipRow = invoice.shippingChargesRow;
      if (shipRow && shipRow.totalAmount > 0) {
        if (curY + 34 > maxTableY) {
          doc.addPage();
          curY = drawTableHeader(20);
        }
        doc.font('AppBold').fontSize(11).fillColor(black).text('Shipping Charges', leftMargin, curY);
        curY += 14;
        drawNumericCells(curY, [
          '1',
          fmtCell(shipRow.grossAmount),
          fmtCell(shipRow.discountAmount),
          fmtCell(shipRow.otherCharges),
          fmtCell(shipRow.taxableAmount),
          fmtCell(shipRow.cgstAmount),
          fmtCell(shipRow.sgstAmount),
          fmtCell(shipRow.igstAmount),
          fmtCell(shipRow.cessAmount),
          fmtCell(shipRow.totalAmount),
        ], false, 10.5);
        curY += 15;
        drawRule(curY, 0.5, faintRule);
        curY += 5;
      }

      // Keep TOTAL + Grand Total bar + Amount in Words + Signatory/QR + Footer together
      const footerBlockNeeded = 235;
      if (curY + footerBlockNeeded > pageHeight - 20) {
        doc.addPage();
        curY = 20;
      }

      const sumCol = (getter: (it: (typeof invoice.items)[number]) => number, extra = 0) =>
        Math.round((invoice.items.reduce((acc, it) => acc + getter(it), 0) + extra) * 100) / 100;

      const shipGross = shipRow?.grossAmount || 0;
      const shipOther = shipRow?.otherCharges || 0;
      const shipTaxable = shipRow?.taxableAmount || 0;
      const shipCgst = shipRow?.cgstAmount || 0;
      const shipSgst = shipRow?.sgstAmount || 0;
      const shipIgst = shipRow?.igstAmount || 0;
      const shipTotal = shipRow?.totalAmount || 0;
      const grandTotalVal = invoice.total || sumCol((it) => it.lineTotal, shipTotal);

      // Column subtotal row (10.5pt bold)
      drawRule(curY, 0.9, black);
      curY += 5;
      drawNumericCells(
        curY,
        [
          String(invoice.items.reduce((a, it) => a + (Number(it.quantity) || 0), 0)),
          fmtCell(sumCol((it) => it.grossAmount, shipGross)),
          fmtCell(sumCol((it) => it.discountAmount)),
          fmtCell(sumCol((it) => it.otherCharges, shipOther)),
          fmtCell(sumCol((it) => it.taxableAmount, shipTaxable)),
          fmtCell(sumCol((it) => it.cgstAmount, shipCgst)),
          fmtCell(sumCol((it) => it.sgstAmount, shipSgst)),
          fmtCell(sumCol((it) => it.igstAmount, shipIgst)),
          fmtCell(sumCol((it) => it.cessAmount)),
          fmtCell(grandTotalVal),
        ],
        true,
        10.5
      );
      curY += 16;
      drawRule(curY, 1.0, black);
      curY += 7;

      // Dedicated Grand Total Banner (13.5pt bold)
      doc.rect(leftMargin, curY, contentWidth, 24).fill('#F4F4F4');
      doc.strokeColor(black).lineWidth(0.8).rect(leftMargin, curY, contentWidth, 24).stroke();
      doc.font('AppBold').fontSize(13.5).fillColor(black).text('GRAND TOTAL', leftMargin + 8, curY + 4.5, {
        width: contentWidth * 0.5,
        align: 'left',
      });
      doc.font('AppBold').fontSize(13.5).fillColor(black).text(formatRs(grandTotalVal), leftMargin, curY + 4.5, {
        width: contentWidth - 8,
        align: 'right',
      });
      curY += 32;

      // Amount in Words (11pt bold)
      const wordsText = `Amount in Words: ${invoice.amountInWords || numberToIndianRupeesWords(grandTotalVal)}`;
      doc.font('AppBold').fontSize(11).fillColor(black).text(wordsText, leftMargin, curY, {
        width: contentWidth,
      });
      curY += doc.heightOfString(wordsText, { width: contentWidth }) + 12;

      // ─────────────────────────────────────────────────────────────────
      // 6. AUTHORIZED SIGNATORY + QR CODE
      // ─────────────────────────────────────────────────────────────────
      const qrSize = 76;
      const sigBlockTop = curY;

      drawUnicodeText(doc, sellerName.toUpperCase(), leftMargin, sigBlockTop, {
        width: contentWidth - qrSize - 16,
        fontSize: 11,
        bold: true,
        color: black,
      });
      if (sigAsset) {
        try {
          doc.image(sigAsset, leftMargin, sigBlockTop + 16, { fit: [130, 40] });
        } catch {
          // Leave clean blank space if signature fails to decode
        }
      }
      doc.font('AppRegular').fontSize(10).fillColor(darkGray).text('Authorized Signatory', leftMargin, sigBlockTop + 61);

      doc.image(qrPng, rightMargin - qrSize, sigBlockTop, { width: qrSize, height: qrSize });

      curY = sigBlockTop + qrSize + 10;
      drawRule(curY, 0.7, ruleColor);
      curY += 8;

      // ─────────────────────────────────────────────────────────────────
      // 7. REG ADDRESS + CUSTOMER CARE FOOTER (9.5pt) + LOGO
      // ─────────────────────────────────────────────────────────────────
      const regText = `Reg Address: ${sellerName}, ${sellerAddrFull}`;
      drawUnicodeText(doc, regText, leftMargin, curY, {
        width: contentWidth,
        fontSize: 9.5,
        bold: true,
        color: black,
      });
      curY += measureUnicodeHeight(doc, regText, 9.5, contentWidth, true) + 6;

      const supportPhoneText = seller.supportPhone || BRAND_CONFIG.store.phone || '-';
      const careWidth = contentWidth - 58;
      doc
        .font('AppRegular')
        .fontSize(9.5)
        .fillColor(darkGray)
        .text(
          `This is a computer-generated invoice. For assistance, call customer care at ${supportPhoneText} or use the Contact Us section on our website/app.`,
          leftMargin,
          curY,
          { width: careWidth }
        );

      if (logoAsset) {
        try {
          doc.image(logoAsset, rightMargin - 44, curY - 4, { fit: [42, 36] });
        } catch {
          doc.font('AppBold').fontSize(9.5).fillColor(black).text(seller.tradeName || 'Stitchwell Lane', rightMargin - 86, curY + 4, { width: 86, align: 'right' });
        }
      } else {
        doc.font('AppBold').fontSize(9.5).fillColor(black).text(seller.tradeName || 'Stitchwell Lane', rightMargin - 86, curY + 4, { width: 86, align: 'right' });
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
