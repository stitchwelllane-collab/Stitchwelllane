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

/**
 * Generates a black-and-white ruled A4 GST Tax Invoice PDF matching the two-column
 * header, 10-column GST breakdown table, Amount in Words, signatory + QR block, and Reg Address footer.
 */
export async function generateInvoicePdfBuffer(invoice: Invoice): Promise<Buffer> {
  const seller = invoice.seller || BRAND_CONFIG.seller;
  const sellerName = seller.legalName || seller.tradeName || BRAND_CONFIG.brandName;
  const barcodeText = invoice.invoiceNumber || invoice.orderId;
  const qrPayload = `${invoice.invoiceNumber} | ${invoice.orderId}`;

  const [barcodePng, qrPng, logoAsset, sigAsset] = await Promise.all([
    generateCode128Png(barcodeText, 11),
    generateQrPng(qrPayload, 4),
    loadImageForPdf(seller.logoPath, true),
    loadImageForPdf(seller.signatureImage, false),
  ]);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 28,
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
      const leftMargin = 28;
      const rightMargin = pageWidth - 28; // 567.28
      const contentWidth = rightMargin - leftMargin; // 539.28

      const black = '#111111';
      const darkGray = '#2D2D2D';
      const ruleColor = '#444444';
      const faintRule = '#B8B8B8';

      const drawRule = (y: number, width = 0.6, color = ruleColor) => {
        doc.strokeColor(color).lineWidth(width).moveTo(leftMargin, y).lineTo(rightMargin, y).stroke();
      };

      // ─────────────────────────────────────────────────────────────────
      // 1. TOP TITLE + CODE128 INVOICE BARCODE
      // ─────────────────────────────────────────────────────────────────
      let curY = 28;
      doc.font('AppBold').fontSize(17).fillColor(black).text('Tax Invoice', leftMargin, curY + 6);

      const barcodeW = 190;
      const barcodeH = 34;
      const barcodeX = rightMargin - barcodeW;
      doc.image(barcodePng, barcodeX, curY, { width: barcodeW, height: barcodeH });
      doc.font('AppRegular').fontSize(8.5).fillColor(black).text(barcodeText, barcodeX, curY + barcodeH + 3, {
        width: barcodeW,
        align: 'center',
      });

      curY += barcodeH + 18;
      drawRule(curY, 0.7);
      curY += 8;

      // ─────────────────────────────────────────────────────────────────
      // 2. TWO-COLUMN HEADER METADATA
      // ─────────────────────────────────────────────────────────────────
      const halfW = (contentWidth - 16) / 2;
      const rightMetaX = leftMargin + halfW + 16;

      const leftMeta = [
        ['Invoice Number:', invoice.invoiceNumber || '-'],
        ['Order Number:', invoice.orderId || '-'],
        ['Nature of Transaction:', invoice.transactionType || 'Inter-State'],
        ['Place of Supply:', invoice.placeOfSupply || (invoice.shippingAddress?.state || '-').toUpperCase()],
      ];
      const rightMeta = [
        ['PacketID:', invoice.packetId || invoice.trackingNumber || '-'],
        ['Invoice Date:', formatDocDate(invoice.issueDate)],
        ['Order Date:', formatDocDate(invoice.orderDate)],
        ['Nature of Supply:', 'Goods'],
      ];

      let ly = curY;
      for (const [k, v] of leftMeta) {
        doc.font('AppRegular').fontSize(8).fillColor(darkGray).text(`${k} `, leftMargin, ly, { continued: true });
        doc.font('AppBold').fillColor(black).text(v || '-');
        ly += 12;
      }

      let ry = curY;
      const rightLabelX = rightMetaX + 50;
      const rightValX = rightLabelX + 85;
      const rightValW = rightMargin - rightValX;
      for (const [k, v] of rightMeta) {
        doc.font('AppRegular').fontSize(8).fillColor(darkGray).text(k, rightLabelX, ry, { width: 82 });
        doc.font('AppBold').fontSize(8).fillColor(black).text(v || '-', rightValX, ry, {
          width: rightValW,
          align: 'right',
        });
        ry += 12;
      }

      curY = Math.max(ly, ry) + 4;
      drawRule(curY, 0.6);
      curY += 8;

      // ─────────────────────────────────────────────────────────────────
      // 3. BILL TO / SHIP TO + CUSTOMER TYPE
      // ─────────────────────────────────────────────────────────────────
      const addr = invoice.shippingAddress;
      const streetFull = [addr?.street, addr?.apartment].filter(Boolean).join(', ');
      const cityStateParts = [addr?.city, addr?.state].filter(Boolean).join(', ');
      const pinText = addr?.pincode ? ` - ${addr.pincode}` : '';
      const addrCityPin = cityStateParts || pinText ? `${cityStateParts}${pinText}, India` : '-';
      const billLeftW = contentWidth * 0.62;
      const billRightX = leftMargin + billLeftW + 12;
      const billRightW = rightMargin - billRightX;

      let bty = curY;
      doc.font('AppBold').fontSize(8).fillColor(black).text('Bill to / Ship to:', leftMargin, bty);
      bty += 11;

      const buyerDisplayName = invoice.customer?.name || addr?.fullName || '-';
      drawUnicodeText(doc, buyerDisplayName, leftMargin, bty, { width: billLeftW, fontSize: 9, bold: true, color: black });
      bty += measureUnicodeHeight(doc, buyerDisplayName, 9, billLeftW, true) + 2;

      if (streetFull) {
        drawUnicodeText(doc, streetFull, leftMargin, bty, { width: billLeftW, fontSize: 8, color: darkGray });
        bty += measureUnicodeHeight(doc, streetFull, 8, billLeftW, false) + 1;
      }
      drawUnicodeText(doc, addrCityPin, leftMargin, bty, { width: billLeftW, fontSize: 8, color: darkGray });
      bty += measureUnicodeHeight(doc, addrCityPin, 8, billLeftW, false) + 1;

      const buyerPhone = addr?.phone || invoice.customer?.phone || '-';
      doc.font('AppRegular').fontSize(8).fillColor(darkGray).text(`Phone: ${buyerPhone}`, leftMargin, bty, { width: billLeftW });
      bty += 11;

      const custTypeText = invoice.buyerGstin ? 'Registered' : 'Unregistered';
      doc.font('AppRegular').fontSize(8).fillColor(darkGray).text('Customer Type: ', billRightX, curY + 12, {
        width: billRightW,
        continued: true,
      });
      doc.font('AppBold').fillColor(black).text(custTypeText);
      if (invoice.buyerGstin) {
        doc.font('AppRegular').fontSize(8).fillColor(darkGray).text(`Buyer GSTIN: ${invoice.buyerGstin}`, billRightX, curY + 24, {
          width: billRightW,
        });
      }

      curY = Math.max(bty, curY + 34) + 6;

      // ─────────────────────────────────────────────────────────────────
      // 4. BILL FROM & SHIP FROM + SELLER GSTIN
      // ─────────────────────────────────────────────────────────────────
      const sellerAddrFull = [seller.addressLine1, seller.addressLine2].filter(Boolean).join(', ') || '-';
      const drawSellerCol = (heading: string, x: number, yStart: number, width: number): number => {
        let y = yStart;
        doc.font('AppBold').fontSize(8).fillColor(black).text(heading, x, y, { width });
        y += 11;
        drawUnicodeText(doc, sellerName, x, y, { width, fontSize: 8.5, bold: true, color: black });
        y += measureUnicodeHeight(doc, sellerName, 8.5, width, true) + 1;
        drawUnicodeText(doc, sellerAddrFull, x, y, { width, fontSize: 7.8, color: darkGray });
        y += measureUnicodeHeight(doc, sellerAddrFull, 7.8, width, false) + 2;
        return y;
      };

      const sfLeftBottom = drawSellerCol('Bill From:', leftMargin, curY, halfW);
      const sfRightBottom = drawSellerCol('Ship From:', rightMetaX, curY, halfW);
      curY = Math.max(sfLeftBottom, sfRightBottom) + 3;

      doc.font('AppBold').fontSize(8).fillColor(black).text(
        `GSTIN Number: ${seller.gstin?.trim() ? seller.gstin.trim() : '-'}${seller.stateCode ? `  |  State Code: ${seller.stateCode}` : ''}`,
        leftMargin,
        curY
      );
      curY += 13;

      // ─────────────────────────────────────────────────────────────────
      // 5. 10-COLUMN RULED GST LINE-ITEMS TABLE (multi-page aware)
      // ─────────────────────────────────────────────────────────────────
      const cols = [
        { label: 'Qty', width: 24, align: 'center' as const },
        { label: 'Gross\nAmount', width: 58, align: 'right' as const },
        { label: 'Discount', width: 54, align: 'right' as const },
        { label: 'Other\nCharges', width: 52, align: 'right' as const },
        { label: 'Taxable\nAmount', width: 60, align: 'right' as const },
        { label: 'CGST', width: 53, align: 'right' as const },
        { label: 'SGST /\nUGST', width: 55, align: 'right' as const },
        { label: 'IGST', width: 53, align: 'right' as const },
        { label: 'Cess', width: 42, align: 'right' as const },
        { label: 'Total\nAmount', width: 88.28, align: 'right' as const },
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
        drawRule(y, 0.8, black);
        doc.font('AppBold').fontSize(7.2).fillColor(black);
        cols.forEach((c, idx) => {
          doc.text(c.label, colXs[idx] + 1, y + 4, {
            width: c.width - 2,
            align: c.align,
            lineGap: 1,
          });
        });
        const nextY = y + 25;
        drawRule(nextY, 0.8, black);
        return nextY + 5;
      };

      curY = drawTableHeader(curY);

      const drawNumericCells = (y: number, values: string[], bold = false) => {
        doc.font(bold ? 'AppBold' : 'AppRegular').fontSize(7.4).fillColor(black);
        values.forEach((val, idx) => {
          doc.text(val, colXs[idx] + 1, y, {
            width: cols[idx].width - 2,
            align: cols[idx].align,
            lineBreak: false,
          });
        });
      };

      const isIntra = invoice.transactionType === 'Intra-State';
      const maxTableY = pageHeight - 48;

      for (let i = 0; i < invoice.items.length; i++) {
        const it = invoice.items[i];
        const titleLine = `${it.sku || '-'} (${it.color || '-'}, ${it.size || '-'}) - ${it.productName || '-'}`;
        const taxSplitDesc = isIntra
          ? `${(it.taxRatePercent / 2).toFixed(1)}% CGST + ${(it.taxRatePercent / 2).toFixed(1)}% SGST`
          : `${it.taxRatePercent.toFixed(1)}% IGST`;
        const hsnLabel = it.hsnCode?.trim() ? it.hsnCode.trim() : '-';
        const metaLine = `HSN: ${hsnLabel}, ${taxSplitDesc}`;

        const titleH = measureUnicodeHeight(doc, titleLine, 7.8, contentWidth, true);
        const rowH = titleH + 11 + 14 + 6;

        if (curY + rowH > maxTableY) {
          doc.addPage();
          curY = drawTableHeader(28);
        }

        drawUnicodeText(doc, titleLine, leftMargin, curY, {
          width: contentWidth,
          fontSize: 7.8,
          bold: true,
          color: black,
        });
        curY += titleH + 1;

        doc.font('AppRegular').fontSize(7.3).fillColor(darkGray).text(metaLine, leftMargin, curY, {
          width: contentWidth,
        });
        curY += 11;

        drawNumericCells(curY, [
          String(it.quantity),
          formatRs(it.grossAmount),
          formatRs(it.discountAmount),
          formatRs(it.otherCharges),
          formatRs(it.taxableAmount),
          formatRs(it.cgstAmount),
          formatRs(it.sgstAmount),
          formatRs(it.igstAmount),
          formatRs(it.cessAmount),
          formatRs(it.lineTotal),
        ]);
        curY += 13;
        drawRule(curY, 0.4, faintRule);
        curY += 4;
      }

      // Shipping Charges Row (if present)
      const shipRow = invoice.shippingChargesRow;
      if (shipRow && shipRow.totalAmount > 0) {
        if (curY + 28 > maxTableY) {
          doc.addPage();
          curY = drawTableHeader(28);
        }
        doc.font('AppBold').fontSize(7.6).fillColor(black).text('Shipping Charges', leftMargin, curY);
        curY += 11;
        drawNumericCells(curY, [
          '1',
          formatRs(shipRow.grossAmount),
          formatRs(shipRow.discountAmount),
          formatRs(shipRow.otherCharges),
          formatRs(shipRow.taxableAmount),
          formatRs(shipRow.cgstAmount),
          formatRs(shipRow.sgstAmount),
          formatRs(shipRow.igstAmount),
          formatRs(shipRow.cessAmount),
          formatRs(shipRow.totalAmount),
        ]);
        curY += 13;
        drawRule(curY, 0.4, faintRule);
        curY += 4;
      }

      // Ensure TOTAL + Amount in words + Signature/QR + Footer fit cleanly on the last page
      const footerBlockNeeded = 215;
      if (curY + footerBlockNeeded > pageHeight - 28) {
        doc.addPage();
        curY = 28;
      }

      // TOTAL ROW
      drawRule(curY, 0.8, black);
      curY += 4;
      const sumCol = (getter: (it: (typeof invoice.items)[number]) => number, extra = 0) =>
        Math.round((invoice.items.reduce((acc, it) => acc + getter(it), 0) + extra) * 100) / 100;

      const shipGross = shipRow?.grossAmount || 0;
      const shipOther = shipRow?.otherCharges || 0;
      const shipTaxable = shipRow?.taxableAmount || 0;
      const shipCgst = shipRow?.cgstAmount || 0;
      const shipSgst = shipRow?.sgstAmount || 0;
      const shipIgst = shipRow?.igstAmount || 0;
      const shipTotal = shipRow?.totalAmount || 0;

      doc.font('AppBold').fontSize(7.8).fillColor(black).text('TOTAL', leftMargin, curY);
      drawNumericCells(
        curY,
        [
          '',
          formatRs(sumCol((it) => it.grossAmount, shipGross)),
          formatRs(sumCol((it) => it.discountAmount)),
          formatRs(sumCol((it) => it.otherCharges, shipOther)),
          formatRs(sumCol((it) => it.taxableAmount, shipTaxable)),
          formatRs(sumCol((it) => it.cgstAmount, shipCgst)),
          formatRs(sumCol((it) => it.sgstAmount, shipSgst)),
          formatRs(sumCol((it) => it.igstAmount, shipIgst)),
          formatRs(sumCol((it) => it.cessAmount)),
          formatRs(invoice.total || sumCol((it) => it.lineTotal, shipTotal)),
        ],
        true
      );
      curY += 14;
      drawRule(curY, 0.9, black);
      curY += 7;

      const wordsText = `Amount in Words: ${invoice.amountInWords || numberToIndianRupeesWords(invoice.total || 0)}`;
      doc.font('AppBold').fontSize(8).fillColor(black).text(wordsText, leftMargin, curY, {
        width: contentWidth,
      });
      curY += doc.heightOfString(wordsText, { width: contentWidth }) + 10;

      // ─────────────────────────────────────────────────────────────────
      // 6. AUTHORIZED SIGNATORY + QR CODE
      // ─────────────────────────────────────────────────────────────────
      const qrSize = 72;
      const sigBlockTop = curY;

      drawUnicodeText(doc, sellerName.toUpperCase(), leftMargin, sigBlockTop, {
        width: contentWidth - qrSize - 16,
        fontSize: 9,
        bold: true,
        color: black,
      });
      if (sigAsset) {
        try {
          doc.image(sigAsset, leftMargin, sigBlockTop + 14, { fit: [120, 38] });
        } catch {
          // Leave clean blank space if signature fails to decode
        }
      }
      doc.font('AppRegular').fontSize(8).fillColor(darkGray).text('Authorized Signatory', leftMargin, sigBlockTop + 58);

      doc.image(qrPng, rightMargin - qrSize, sigBlockTop, { width: qrSize, height: qrSize });

      curY = sigBlockTop + qrSize + 10;
      drawRule(curY, 0.6, ruleColor);
      curY += 8;

      // ─────────────────────────────────────────────────────────────────
      // 7. REG ADDRESS + CUSTOMER CARE FOOTER + SMALL LOGO
      // ─────────────────────────────────────────────────────────────────
      const regText = `Reg Address: ${sellerName}, ${sellerAddrFull}`;
      drawUnicodeText(doc, regText, leftMargin, curY, {
        width: contentWidth,
        fontSize: 7.5,
        bold: true,
        color: black,
      });
      curY += measureUnicodeHeight(doc, regText, 7.5, contentWidth, true) + 8;

      const supportPhoneText = seller.supportPhone || BRAND_CONFIG.store.phone || '-';
      const careWidth = contentWidth - 60;
      doc
        .font('AppRegular')
        .fontSize(7.5)
        .fillColor(darkGray)
        .text(
          `This is a computer-generated invoice. If you have any questions, call customer care at ${supportPhoneText} or use the Contact Us section on our website/app.`,
          leftMargin,
          curY + 2,
          { width: careWidth }
        );

      if (logoAsset) {
        try {
          doc.image(logoAsset, rightMargin - 42, curY - 2, { fit: [40, 34] });
        } catch {
          doc.font('AppBold').fontSize(8).fillColor(black).text(seller.tradeName || 'Stitchwell Lane', rightMargin - 80, curY + 6, { width: 80, align: 'right' });
        }
      } else {
        doc.font('AppBold').fontSize(8).fillColor(black).text(seller.tradeName || 'Stitchwell Lane', rightMargin - 80, curY + 6, { width: 80, align: 'right' });
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
