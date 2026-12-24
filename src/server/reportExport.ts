import PDFDocument from 'pdfkit';
import * as XLSX from 'xlsx';
import fs from 'fs';
import { BatchCostEdit, PurchaseBatch, Supplier } from '../types.ts';
import { getBatchPaidAndOutstanding, ReportsBundle } from './inventoryService.ts';

const WIN_SEGOE = 'C:/Windows/Fonts/segoeui.ttf';
const WIN_SEGOE_BOLD = 'C:/Windows/Fonts/segoeuib.ttf';
const hasUnicodeFont = fs.existsSync(WIN_SEGOE) && fs.existsSync(WIN_SEGOE_BOLD);

const CURRENCY_PREFIX = hasUnicodeFont ? '₹' : 'Rs. ';

function fmtMoney(amount: number): string {
  return `${CURRENCY_PREFIX}${Math.round(Number(amount) || 0).toLocaleString('en-IN')}`;
}

export type ReportTypeKey =
  | 'supplierWisePurchase'
  | 'productWisePurchase'
  | 'purchaseCostReport'
  | 'salesReport'
  | 'productProfitReport'
  | 'stockValuation'
  | 'monthlyPurchaseSummary'
  | 'monthlySalesSummary';

interface TableColumn<T> {
  header: string;
  width: number;
  align?: 'left' | 'right' | 'center';
  value: (row: T) => string;
}

interface ReportSpec<T = any> {
  title: string;
  subtitle: string;
  rows: T[];
  columns: TableColumn<T>[];
}

function getReportSpec(reportType: ReportTypeKey, bundle: ReportsBundle): ReportSpec {
  switch (reportType) {
    case 'supplierWisePurchase':
      return {
        title: 'Supplier-wise Purchase Report',
        subtitle: 'Purchases aggregated by supplier & Surat/Gujarat market shop',
        rows: bundle.supplierWisePurchase,
        columns: [
          { header: 'ID', width: 62, value: (r) => r.supplierId },
          { header: 'Supplier', width: 120, value: (r) => r.supplierName },
          { header: 'Shop / Market', width: 150, value: (r) => r.shopName },
          { header: 'City', width: 75, value: (r) => r.city },
          { header: 'Mobile', width: 85, value: (r) => r.mobile },
          { header: 'Batches', width: 48, align: 'right', value: (r) => String(r.batchCount) },
          { header: 'Units', width: 48, align: 'right', value: (r) => String(r.totalUnitsPurchased) },
          { header: 'Extra Cost', width: 72, align: 'right', value: (r) => fmtMoney(r.totalAdditionalCosts) },
          { header: 'Total Spend', width: 82, align: 'right', value: (r) => fmtMoney(r.totalPurchaseSpend) },
          { header: 'Last Date', width: 68, align: 'center', value: (r) => r.lastPurchaseDate || '-' },
        ],
      };

    case 'productWisePurchase':
      return {
        title: 'Product-wise Purchase Report',
        subtitle: 'SKU-level purchase batches, supplier counts & average landed costs',
        rows: bundle.productWisePurchase,
        columns: [
          { header: 'SKU', width: 72, value: (r) => r.productCode },
          { header: 'Product Name', width: 170, value: (r) => r.productName },
          { header: 'Category', width: 80, value: (r) => r.category },
          { header: 'Suppliers', width: 52, align: 'right', value: (r) => String(r.supplierCount) },
          { header: 'Batches', width: 48, align: 'right', value: (r) => String(r.batchCount) },
          { header: 'Purchased', width: 56, align: 'right', value: (r) => String(r.unitsPurchased) },
          { header: 'Avail.', width: 48, align: 'right', value: (r) => String(r.availableStock) },
          { header: 'Avg Cost', width: 72, align: 'right', value: (r) => fmtMoney(r.avgLandedCost) },
          { header: 'Last Cost', width: 72, align: 'right', value: (r) => fmtMoney(r.latestLandedCost) },
          { header: 'Total Spend', width: 82, align: 'right', value: (r) => fmtMoney(r.totalSpend) },
          { header: 'Last Date', width: 58, align: 'center', value: (r) => r.lastPurchaseDate },
        ],
      };

    case 'purchaseCostReport':
      return {
        title: 'Purchase Cost Report (Batch Ledger)',
        subtitle: 'Every purchase batch preserved with base price, extra costs & landed cost',
        rows: bundle.purchaseCostReport,
        columns: [
          { header: 'Batch ID', width: 72, value: (r) => r.batchId },
          { header: 'Date', width: 64, value: (r) => r.purchaseDate },
          { header: 'SKU', width: 64, value: (r) => r.productCode },
          { header: 'Product', width: 120, value: (r) => r.productName },
          { header: 'Supplier', width: 95, value: (r) => r.supplierName },
          { header: 'Shop', width: 95, value: (r) => r.shopName },
          { header: 'Qty', width: 40, align: 'right', value: (r) => String(r.quantityPurchased) },
          { header: 'Rem', width: 40, align: 'right', value: (r) => String(r.remainingQuantity) },
          { header: 'Buy/Pc', width: 58, align: 'right', value: (r) => fmtMoney(r.purchasePrice) },
          { header: 'Extra', width: 54, align: 'right', value: (r) => fmtMoney(r.additionalCosts) },
          { header: 'Landed/Pc', width: 60, align: 'right', value: (r) => fmtMoney(r.landedCostPerUnit) },
          { header: 'Total Cost', width: 68, align: 'right', value: (r) => fmtMoney(r.totalLandedCost) },
        ],
      };

    case 'salesReport':
      return {
        title: 'Customer Sales Report',
        subtitle: 'Active non-cancelled orders with SKU mapping, GST & payment status',
        rows: bundle.salesReport,
        columns: [
          { header: 'Order ID', width: 96, value: (r) => r.orderId },
          { header: 'Date', width: 64, value: (r) => r.orderDate },
          { header: 'Customer', width: 105, value: (r) => r.customerName },
          { header: 'Mobile', width: 78, value: (r) => r.customerPhone },
          { header: 'SKUs', width: 95, value: (r) => r.skus },
          { header: 'Units', width: 38, align: 'right', value: (r) => String(r.units) },
          { header: 'Subtotal', width: 62, align: 'right', value: (r) => fmtMoney(r.subtotal) },
          { header: 'GST', width: 54, align: 'right', value: (r) => fmtMoney(r.taxes) },
          { header: 'Total', width: 64, align: 'right', value: (r) => fmtMoney(r.total) },
          { header: 'Pay', width: 52, align: 'center', value: (r) => r.paymentStatus },
          { header: 'Status', width: 64, align: 'center', value: (r) => r.deliveryStatus },
        ],
      };

    case 'productProfitReport':
      return {
        title: 'Product Profit Report',
        subtitle: 'Selling price vs landed cost, margin % & net profit after GST, fees, shipping & packaging',
        rows: bundle.productProfitReport,
        columns: [
          { header: 'SKU', width: 56, value: (r) => r.productCode },
          { header: 'Product Name', width: 115, value: (r) => r.productName },
          { header: 'Category', width: 58, value: (r) => r.category },
          { header: 'Sell', width: 50, align: 'right', value: (r) => fmtMoney(r.sellingPrice) },
          { header: 'Avg Cost', width: 50, align: 'right', value: (r) => fmtMoney(r.avgCostPerUnit) },
          { header: 'Profit/Pc', width: 50, align: 'right', value: (r) => fmtMoney(r.profitPerUnit) },
          { header: 'Margin%', width: 42, align: 'right', value: (r) => `${r.marginPercent}%` },
          { header: 'Net/Pc', width: 54, align: 'right', value: (r) => (r.netProfitPerUnit === null ? '-' : fmtMoney(r.netProfitPerUnit)) },
          { header: 'Net Mgn%', width: 48, align: 'right', value: (r) => (r.netMarginPercent === null ? '-' : `${r.netMarginPercent.toFixed(1)}%`) },
          { header: 'Sold', width: 34, align: 'right', value: (r) => String(r.unitsSold) },
          { header: 'Revenue', width: 54, align: 'right', value: (r) => fmtMoney(r.salesRevenue) },
          { header: 'COGS', width: 50, align: 'right', value: (r) => fmtMoney(r.totalCostOfSold) },
          { header: 'Realized', width: 54, align: 'right', value: (r) => fmtMoney(r.realizedProfit) },
          { header: 'Net (Sold)', width: 56, align: 'right', value: (r) => (r.netProfitSold === null ? '-' : fmtMoney(r.netProfitSold)) },
        ],
      };

    case 'stockValuation':
      return {
        title: 'Stock Valuation Report',
        subtitle: 'Current inventory valued at landed cost and selling price',
        rows: bundle.stockValuation,
        columns: [
          { header: 'SKU', width: 72, value: (r) => r.productCode },
          { header: 'Product Name', width: 170, value: (r) => r.productName },
          { header: 'Category', width: 85, value: (r) => r.category },
          { header: 'Avail. Stock', width: 64, align: 'right', value: (r) => String(r.availableStock) },
          { header: 'Unit Cost', width: 68, align: 'right', value: (r) => fmtMoney(r.unitCost) },
          { header: 'Sell Price', width: 68, align: 'right', value: (r) => fmtMoney(r.sellingPrice) },
          { header: 'Cost Value', width: 78, align: 'right', value: (r) => fmtMoney(r.costValuation) },
          { header: 'Retail Value', width: 78, align: 'right', value: (r) => fmtMoney(r.retailValuation) },
          { header: 'Potential Profit', width: 75, align: 'right', value: (r) => fmtMoney(r.potentialProfit) },
          { header: 'Status', width: 62, align: 'center', value: (r) => r.stockStatus },
        ],
      };

    case 'monthlyPurchaseSummary':
      return {
        title: 'Monthly Purchase Summary',
        subtitle: 'Month-by-month supplier sourcing volume & landed cost spend',
        rows: bundle.monthlyPurchaseSummary,
        columns: [
          { header: 'Month', width: 110, value: (r) => r.month },
          { header: 'Purchase Batches', width: 110, align: 'right', value: (r) => String(r.batchCount) },
          { header: 'Units Purchased', width: 110, align: 'right', value: (r) => String(r.unitsPurchased) },
          { header: 'Base Purchase Amt', width: 150, align: 'right', value: (r) => fmtMoney(r.basePurchaseAmount) },
          { header: 'Additional Costs', width: 140, align: 'right', value: (r) => fmtMoney(r.additionalCosts) },
          { header: 'Total Landed Spend', width: 160, align: 'right', value: (r) => fmtMoney(r.totalLandedSpend) },
        ],
      };

    case 'monthlySalesSummary':
      return {
        title: 'Monthly Sales Summary',
        subtitle: 'Month-by-month customer orders, discounts, GST & paid collections',
        rows: bundle.monthlySalesSummary,
        columns: [
          { header: 'Month', width: 90, value: (r) => r.month },
          { header: 'Orders', width: 70, align: 'right', value: (r) => String(r.orderCount) },
          { header: 'Units Sold', width: 75, align: 'right', value: (r) => String(r.unitsSold) },
          { header: 'Gross Subtotal', width: 110, align: 'right', value: (r) => fmtMoney(r.grossSubtotal) },
          { header: 'Discounts', width: 95, align: 'right', value: (r) => fmtMoney(r.discounts) },
          { header: 'GST Collected', width: 105, align: 'right', value: (r) => fmtMoney(r.gstCollected) },
          { header: 'Net Sales Total', width: 115, align: 'right', value: (r) => fmtMoney(r.netSalesTotal) },
          { header: 'Paid Collections', width: 120, align: 'right', value: (r) => fmtMoney(r.paidTotal) },
        ],
      };
  }
}

export async function generateAdminReportPdfBuffer(
  reportType: ReportTypeKey,
  bundle: ReportsBundle
): Promise<Buffer> {
  const spec = getReportSpec(reportType, bundle);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        layout: 'landscape',
        margin: 26,
      });

      if (hasUnicodeFont) {
        doc.registerFont('Sans', WIN_SEGOE);
        doc.registerFont('SansBold', WIN_SEGOE_BOLD);
      }
      const fontRegular = hasUnicodeFont ? 'Sans' : 'Helvetica';
      const fontBold = hasUnicodeFont ? 'SansBold' : 'Helvetica-Bold';

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const left = 26;
      const right = doc.page.width - 26;
      const contentWidth = right - left;

      const drawHeader = () => {
        doc.rect(left, 20, contentWidth, 48).fill('#3C121D');
        doc
          .fillColor('#F5EFEA')
          .font(fontBold)
          .fontSize(15)
          .text('STITCHWELLLANE CLOTHING  |  PERSONAL INVENTORY & ACCOUNTS', left + 14, 28);
        doc
          .fillColor('#D6AE60')
          .font(fontRegular)
          .fontSize(9.5)
          .text(`${spec.title} — ${spec.subtitle}`, left + 14, 48);
        doc
          .fillColor('#F5EFEA')
          .fontSize(8)
          .text(
            `Surat, Gujarat  |  Generated: ${new Date(bundle.generatedAt).toLocaleString('en-IN')}`,
            left + 14,
            30,
            { width: contentWidth - 28, align: 'right' }
          );

        // Table column header bar
        let y = 78;
        doc.rect(left, y, contentWidth, 22).fill('#2B332D');
        let x = left;
        doc.fillColor('#FFFFFF').font(fontBold).fontSize(8);
        for (const col of spec.columns) {
          doc.text(col.header, x + 4, y + 6, {
            width: Math.max(20, col.width - 8),
            align: col.align || 'left',
            ellipsis: true,
            lineBreak: false,
          });
          x += col.width;
        }
        return y + 22;
      };

      let y = drawHeader();
      const rowHeight = 20;
      const maxY = doc.page.height - 46;

      if (spec.rows.length === 0) {
        doc
          .fillColor('#6B645E')
          .font(fontRegular)
          .fontSize(10)
          .text('No records match the selected date range or filter.', left + 10, y + 18);
      } else {
        spec.rows.forEach((row, idx) => {
          if (y + rowHeight > maxY) {
            doc.addPage({ size: 'A4', layout: 'landscape', margin: 26 });
            y = drawHeader();
          }

          doc.rect(left, y, contentWidth, rowHeight).fill(idx % 2 === 0 ? '#FFFFFF' : '#F9F6F3');
          doc
            .moveTo(left, y + rowHeight)
            .lineTo(right, y + rowHeight)
            .lineWidth(0.5)
            .strokeColor('#E6DED8')
            .stroke();

          let x = left;
          doc.fillColor('#2C2420').font(fontRegular).fontSize(8);
          for (const col of spec.columns) {
            const raw = String(col.value(row) ?? '-');
            doc.text(raw, x + 4, y + 6, {
              width: Math.max(20, col.width - 8),
              align: col.align || 'left',
              ellipsis: true,
              lineBreak: false,
            });
            x += col.width;
          }
          y += rowHeight;
        });
      }

      // Summary footer strip
      const footerY = doc.page.height - 32;
      doc
        .fillColor('#6B645E')
        .font(fontRegular)
        .fontSize(8)
        .text(
          `Rows: ${spec.rows.length}   |   Total Purchase Spend: ${fmtMoney(bundle.summary.totalPurchaseSpend)}   |   Total Sales: ${fmtMoney(bundle.summary.totalSalesRevenue)}   |   Stock Cost Value: ${fmtMoney(bundle.summary.totalStockValuationCost)}`,
          left,
          footerY,
          { width: contentWidth, align: 'center' }
        );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

/** Generates a clean A4 Purchase Invoice / Batch Voucher PDF for an individual purchase batch. */
export function generatePurchaseBatchInvoicePdfBuffer(
  batch: PurchaseBatch,
  supplier?: Supplier | null
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 36 });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const fontRegular = hasUnicodeFont ? WIN_SEGOE : 'Helvetica';
      const fontBold = hasUnicodeFont ? WIN_SEGOE_BOLD : 'Helvetica-Bold';
      const left = 36;
      const width = doc.page.width - 72;
      const right = left + width;

      // Top dark brand bar
      doc.rect(0, 0, doc.page.width, 72).fill('#181818');
      doc.fillColor('#D5B778').font(fontBold).fontSize(18).text('STITCHWELL LANE CLOTHING SL', left, 18);
      doc.fillColor('#E8E2D6').font(fontRegular).fontSize(10).text('INTERNAL PURCHASE INVOICE / BATCH VOUCHER', left, 42);
      doc
        .fillColor('#FFFFFF')
        .font(fontBold)
        .fontSize(11)
        .text(`BATCH: ${batch.id}`, left, 22, { width, align: 'right' });
      doc
        .fillColor(batch.status === 'cancelled' ? '#FCA5A5' : '#86EFAC')
        .font(fontBold)
        .fontSize(9)
        .text(batch.status === 'cancelled' ? 'STATUS: CANCELLED' : 'STATUS: ACTIVE', left, 40, { width, align: 'right' });

      let y = 92;
      // Supplier & Batch Metadata Box
      doc.roundedRect(left, y, width, 96, 6).fillAndStroke('#FAF8F5', '#DDD4C5');
      doc.fillColor('#736E66').font(fontBold).fontSize(8).text('SUPPLIER DETAILS', left + 12, y + 10);
      doc.fillColor('#181818').font(fontBold).fontSize(11).text(batch.supplierName || supplier?.name || '-', left + 12, y + 24);
      doc.fillColor('#524E47').font(fontRegular).fontSize(9.5).text(batch.shopName || supplier?.shopName || '-', left + 12, y + 40);
      doc.text(`${batch.marketLocation || supplier?.marketLocation || ''}, ${batch.supplierCity || supplier?.city || ''}`, left + 12, y + 54, { width: 270 });
      doc.text(`Mobile: ${batch.supplierMobile || supplier?.mobile || '-'}`, left + 12, y + 68);
      if (supplier?.gstNumber) doc.text(`GSTIN: ${supplier.gstNumber}`, left + 12, y + 80);

      doc.fillColor('#736E66').font(fontBold).fontSize(8).text('BATCH DETAILS', left + 310, y + 10);
      doc.fillColor('#181818').font(fontRegular).fontSize(9.5);
      doc.text(`Purchase Date: ${batch.purchaseDate}`, left + 310, y + 24);
      doc.text(`Supplier Bill #: ${batch.invoiceNumber || '-'}`, left + 310, y + 38);
      doc.text(`Supplier Code: ${batch.supplierProductCode || '-'}`, left + 310, y + 52);
      const payInfo = getBatchPaidAndOutstanding(batch);
      doc.text(`Payment Status: ${payInfo.status.toUpperCase()}`, left + 310, y + 66);
      doc.text(`Generated: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`, left + 310, y + 80);

      y += 116;
      // Line Items Table
      const cols = [
        { label: 'SKU / Code', x: left, w: 92, align: 'left' as const },
        { label: 'Product Name', x: left + 92, w: 170, align: 'left' as const },
        { label: 'Qty', x: left + 262, w: 40, align: 'right' as const },
        { label: 'Buy / Pc', x: left + 302, w: 58, align: 'right' as const },
        { label: 'Extra', x: left + 360, w: 52, align: 'right' as const },
        { label: 'GST', x: left + 412, w: 45, align: 'right' as const },
        { label: 'Total', x: left + 457, w: width - 457, align: 'right' as const },
      ];

      doc.rect(left, y, width, 24).fill('#2C2420');
      doc.fillColor('#FFFFFF').font(fontBold).fontSize(8.5);
      for (const c of cols) {
        doc.text(c.label, c.x + 5, y + 7, { width: c.w - 10, align: c.align });
      }
      y += 24;

      const lines = [
        {
          sku: batch.productCode,
          supCode: batch.supplierProductCode,
          name: batch.productName,
          qty: batch.quantityPurchased,
          buy: batch.purchasePrice,
          extra: batch.additionalCosts,
          gst: `${batch.gstRate}%`,
          total: Math.round(batch.purchasePrice * batch.quantityPurchased + batch.additionalCosts),
        },
        ...(batch.items || []).map((it) => ({
          sku: it.productCode,
          supCode: it.supplierProductCode,
          name: it.productName,
          qty: it.quantityPurchased,
          buy: it.purchasePrice,
          extra: it.additionalCosts,
          gst: `${it.gstRate}%`,
          total: Math.round(it.totalLandedCost),
        })),
      ];

      lines.forEach((ln, idx) => {
        doc.rect(left, y, width, 28).fill(idx % 2 === 0 ? '#FFFFFF' : '#FAF8F5');
        doc.moveTo(left, y + 28).lineTo(right, y + 28).lineWidth(0.5).strokeColor('#E6DED8').stroke();
        doc.fillColor('#181818').font(fontRegular).fontSize(8.5);
        doc.text(ln.supCode ? `${ln.sku}\n(${ln.supCode})` : ln.sku, cols[0].x + 5, y + 5, { width: cols[0].w - 10 });
        doc.text(ln.name, cols[1].x + 5, y + 8, { width: cols[1].w - 10, ellipsis: true, lineBreak: false });
        doc.text(String(ln.qty), cols[2].x + 5, y + 8, { width: cols[2].w - 10, align: 'right' });
        doc.text(fmtMoney(ln.buy), cols[3].x + 5, y + 8, { width: cols[3].w - 10, align: 'right' });
        doc.text(fmtMoney(ln.extra), cols[4].x + 5, y + 8, { width: cols[4].w - 10, align: 'right' });
        doc.text(ln.gst, cols[5].x + 5, y + 8, { width: cols[5].w - 10, align: 'right' });
        doc.font(fontBold).text(fmtMoney(ln.total), cols[6].x + 5, y + 8, { width: cols[6].w - 10, align: 'right' });
        y += 28;
      });

      y += 18;
      // Totals Box
      const boxW = 230;
      const boxX = right - boxW;
      doc.roundedRect(boxX, y, boxW, batch.gstAmount ? 102 : 84, 6).fillAndStroke('#F5EFE2', '#D5B778');
      doc.fillColor('#181818').font(fontBold).fontSize(11).text('Total Landed Cost:', boxX + 12, y + 12);
      doc.text(fmtMoney(batch.totalLandedCost), boxX + 12, y + 12, { width: boxW - 24, align: 'right' });
      doc.font(fontRegular).fontSize(9.5).fillColor('#524E47');
      let ty = y + 32;
      if (batch.gstAmount) {
        doc.text('Recorded GST Amount:', boxX + 12, ty);
        doc.text(fmtMoney(batch.gstAmount), boxX + 12, ty, { width: boxW - 24, align: 'right' });
        ty += 16;
      }
      doc.text('Landed Cost / Pc (Primary):', boxX + 12, ty);
      doc.text(fmtMoney(batch.landedCostPerUnit), boxX + 12, ty, { width: boxW - 24, align: 'right' });
      doc.text('Paid to Supplier:', boxX + 12, ty + 16);
      doc.text(fmtMoney(payInfo.paidAmount), boxX + 12, ty + 16, { width: boxW - 24, align: 'right' });
      doc.font(fontBold).fillColor(payInfo.outstanding > 0 ? '#991B1B' : '#166534');
      doc.text('Balance Due:', boxX + 12, ty + 32);
      doc.text(fmtMoney(payInfo.outstanding), boxX + 12, ty + 32, { width: boxW - 24, align: 'right' });

      // Notes & Cancellation info
      if (batch.notes || batch.cancelledReason) {
        doc.fillColor('#524E47').font(fontBold).fontSize(9).text('Notes:', left, y + 6);
        doc.font(fontRegular).fontSize(9).text(batch.notes || '-', left, y + 20, { width: 270 });
        if (batch.cancelledReason) {
          doc.fillColor('#991B1B').font(fontBold).text(`Cancelled: ${batch.cancelledReason}`, left, y + 48, { width: 270 });
        }
      }

      // Audit History Summary
      const history = batch.costEditHistory || [];
      if (history.length > 0) {
        y += 128;
        doc.fillColor('#181818').font(fontBold).fontSize(10).text(`Audit Log (${history.length} change${history.length === 1 ? '' : 's'})`, left, y);
        y += 16;
        doc.font(fontRegular).fontSize(8).fillColor('#524E47');
        for (const ev of history.slice(0, 12)) {
          if (y > doc.page.height - 60) break;
          doc.text(
            `${ev.editedAt.slice(0, 19).replace('T', ' ')}  |  ${ev.field}: ${ev.oldValue} -> ${ev.newValue}  (${ev.editedBy})`,
            left,
            y,
            { width }
          );
          y += 13;
        }
      }

      doc
        .fillColor('#888073')
        .font(fontRegular)
        .fontSize(8)
        .text('Internal Admin Purchase Record — Confidential — Stitchwell Lane Clothing SL', left, doc.page.height - 34, {
          width,
          align: 'center',
        });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

/** Generates a multi-sheet Excel (.xlsx) workbook for Suppliers, Purchase Batches, KPIs & Audit Log. */
export function generateSuppliersExcelBuffer(
  suppliers: Supplier[],
  batches: PurchaseBatch[],
  auditLog: BatchCostEdit[] = []
): Buffer {
  const wb = XLSX.utils.book_new();
  const activeBatches = batches.filter((b) => b.status !== 'cancelled');
  const cancelledBatches = batches.filter((b) => b.status === 'cancelled');
  const totalPurchaseAmount = Math.round(activeBatches.reduce((a, b) => a + (Number(b.totalLandedCost) || 0), 0));
  const totalPaid = Math.round(activeBatches.reduce((a, b) => a + getBatchPaidAndOutstanding(b).paidAmount, 0));
  const totalOutstanding = Math.round(activeBatches.reduce((a, b) => a + getBatchPaidAndOutstanding(b).outstanding, 0));
  const latestDate = activeBatches.map((b) => b.purchaseDate).sort().reverse()[0] || '-';

  const summaryRows = [
    { Metric: 'Total Suppliers', Value: suppliers.length },
    { Metric: 'Active Purchase Batches', Value: activeBatches.length },
    { Metric: 'Cancelled Purchase Batches', Value: cancelledBatches.length },
    { Metric: 'Total Purchase Amount (INR)', Value: totalPurchaseAmount },
    { Metric: 'Total Paid to Suppliers (INR)', Value: totalPaid },
    { Metric: 'Outstanding Supplier Payments (INR)', Value: totalOutstanding },
    { Metric: 'Latest Purchase Date', Value: latestDate },
    { Metric: 'Report Generated (IST)', Value: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');

  const supplierRows = suppliers.map((s) => {
    const sBatches = activeBatches.filter((b) => b.supplierId === s.id);
    const spend = Math.round(sBatches.reduce((a, b) => a + (Number(b.totalLandedCost) || 0), 0));
    const paid = Math.round(sBatches.reduce((a, b) => a + getBatchPaidAndOutstanding(b).paidAmount, 0));
    const due = Math.round(sBatches.reduce((a, b) => a + getBatchPaidAndOutstanding(b).outstanding, 0));
    const units = sBatches.reduce((a, b) => a + (Number(b.quantityPurchased) || 0), 0);
    const last = sBatches.map((b) => b.purchaseDate).sort().reverse()[0] || '-';
    return {
      'Supplier ID': s.id,
      Name: s.name,
      'Shop / Firm': s.shopName,
      Market: s.marketLocation,
      City: s.city,
      State: s.state,
      Mobile: s.mobile,
      WhatsApp: s.whatsapp || s.mobile,
      GSTIN: s.gstNumber || '',
      'Active Batches': sBatches.length,
      'Units Purchased': units,
      'Total Spend (INR)': spend,
      'Paid (INR)': paid,
      'Outstanding (INR)': due,
      'Latest Purchase': last,
      Notes: s.notes || '',
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(supplierRows), 'Suppliers');

  const batchRows = batches.map((b) => {
    const pay = getBatchPaidAndOutstanding(b);
    return {
      'Batch ID': b.id,
      Status: b.status || 'active',
      Date: b.purchaseDate,
      'Invoice #': b.invoiceNumber || '',
      'Your SKU': b.productCode,
      'Supplier Code': b.supplierProductCode || '',
      Product: b.productName,
      Supplier: b.supplierName,
      Shop: b.shopName,
      City: b.supplierCity,
      'Qty Purchased': b.quantityPurchased,
      'Remaining Qty': b.remainingQuantity,
      'Buy / Pc (INR)': b.purchasePrice,
      'Extra Cost (INR)': b.additionalCosts,
      'GST %': b.gstRate,
      'GST Amount (INR)': b.gstAmount ?? '',
      'Landed / Pc (INR)': Math.round(b.landedCostPerUnit * 100) / 100,
      'Total Landed Cost (INR)': Math.round(b.totalLandedCost * 100) / 100,
      'Payment Status': pay.status,
      'Paid (INR)': Math.round(pay.paidAmount * 100) / 100,
      'Outstanding (INR)': Math.round(pay.outstanding * 100) / 100,
      Notes: b.notes || '',
      'Cancel Reason': b.cancelledReason || '',
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(batchRows), 'Purchase Batches');

  const auditRows = auditLog.map((e) => ({
    'Edit ID': e.id,
    'Batch ID': e.batchId,
    Field: e.field,
    'Old Value': String(e.oldValue),
    'New Value': String(e.newValue),
    'Edited At': e.editedAt,
    'Edited By': e.editedBy,
    Note: e.note || '',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(auditRows), 'Audit Log');

  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}
