import PDFDocument from 'pdfkit';
import fs from 'fs';
import { ReportsBundle } from './inventoryService.ts';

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
