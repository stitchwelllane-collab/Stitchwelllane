import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bwipjs from 'bwip-js/node';
import type PDFDocument from 'pdfkit';
import { readImage } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function formatRs(amount: number): string {
  const clean = Math.round((Number(amount) || 0) * 100) / 100;
  return `Rs ${clean.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDocDate(isoDateString?: string): string {
  const d = isoDateString ? new Date(isoDateString) : new Date();
  const valid = isNaN(d.getTime()) ? new Date() : d;
  return valid.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsWords(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function integerToIndianWords(n: number): string {
  const num = Math.floor(Math.max(0, n));
  if (num === 0) return 'Zero';
  const parts: string[] = [];
  const crores = Math.floor(num / 10000000);
  const lakhs = Math.floor((num % 10000000) / 100000);
  const thousands = Math.floor((num % 100000) / 1000);
  const hundreds = Math.floor((num % 1000) / 100);
  const rest = num % 100;

  if (crores > 0) parts.push(`${integerToIndianWords(crores)} Crore`);
  if (lakhs > 0) parts.push(`${twoDigitsWords(lakhs)} Lakh`);
  if (thousands > 0) parts.push(`${twoDigitsWords(thousands)} Thousand`);
  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest > 0) parts.push(twoDigitsWords(rest));
  return parts.join(' ').trim();
}

export function numberToIndianRupeesWords(amount: number): string {
  const clean = Math.round(Math.max(0, Number(amount) || 0) * 100) / 100;
  const rupees = Math.floor(clean);
  const paise = Math.round((clean - rupees) * 100);
  const rupeePart = `Indian Rupees ${integerToIndianWords(rupees)}`;
  if (paise > 0) {
    return `${rupeePart} and ${twoDigitsWords(paise)} Paise Only`;
  }
  return `${rupeePart} Only`;
}

function findExistingPath(candidates: string[]): string | null {
  for (const p of candidates) {
    try {
      if (p && fs.existsSync(p)) return p;
    } catch {
      // ignore
    }
  }
  return null;
}

function resolveFontFile(filename: string): string | null {
  const rootFromFile = path.resolve(__dirname, '../../');
  const cwd = process.cwd();
  return findExistingPath([
    path.join(__dirname, 'fonts', filename),
    path.join(rootFromFile, 'src', 'server', 'fonts', filename),
    path.join(cwd, 'src', 'server', 'fonts', filename),
  ]);
}

export function registerBundledFonts(doc: InstanceType<typeof PDFDocument>) {
  const regularPath = resolveFontFile('NotoSans-Regular.ttf');
  const boldPath = resolveFontFile('NotoSans-Bold.ttf');
  const devaReg = resolveFontFile('NotoSansDevanagari-Regular.ttf');
  const devaBold = resolveFontFile('NotoSansDevanagari-Bold.ttf');
  const gujReg = resolveFontFile('NotoSansGujarati-Regular.ttf');
  const gujBold = resolveFontFile('NotoSansGujarati-Bold.ttf');

  if (regularPath && boldPath) {
    doc.registerFont('AppRegular', regularPath);
    doc.registerFont('AppBold', boldPath);
    doc.registerFont('AppSemiBold', boldPath);
  } else {
    doc.registerFont('AppRegular', 'Helvetica');
    doc.registerFont('AppBold', 'Helvetica-Bold');
    doc.registerFont('AppSemiBold', 'Helvetica-Bold');
  }

  doc.registerFont('AppDevaRegular', devaReg || regularPath || 'Helvetica');
  doc.registerFont('AppDevaBold', devaBold || boldPath || 'Helvetica-Bold');
  doc.registerFont('AppGujRegular', gujReg || regularPath || 'Helvetica');
  doc.registerFont('AppGujBold', gujBold || boldPath || 'Helvetica-Bold');
}

function scriptKindOfChar(ch: string): 'deva' | 'guj' | 'base' {
  const cp = ch.codePointAt(0) || 0;
  if (cp >= 0x0900 && cp <= 0x097f) return 'deva';
  if (cp >= 0x0a80 && cp <= 0x0aff) return 'guj';
  return 'base';
}

function fontForScript(script: 'deva' | 'guj' | 'base', bold: boolean): string {
  if (script === 'deva') return bold ? 'AppDevaBold' : 'AppDevaRegular';
  if (script === 'guj') return bold ? 'AppGujBold' : 'AppGujRegular';
  return bold ? 'AppBold' : 'AppRegular';
}

/**
 * Draws left-aligned text switching smoothly across English, Hindi (Devanagari),
 * and Gujarati fonts so non-ASCII customer names and addresses never render tofu boxes.
 */
export function drawUnicodeText(
  doc: InstanceType<typeof PDFDocument>,
  text: string,
  x: number,
  y: number,
  opts: {
    width?: number;
    fontSize?: number;
    bold?: boolean;
    color?: string;
    lineGap?: number;
  } = {}
) {
  const value = String(text ?? '') || '-';
  const fontSize = opts.fontSize ?? 8;
  const bold = Boolean(opts.bold);
  const color = opts.color ?? '#111111';

  const segments: Array<{ script: 'deva' | 'guj' | 'base'; text: string }> = [];
  for (const ch of value) {
    const kind = /\s/.test(ch) && segments.length > 0 ? segments[segments.length - 1].script : scriptKindOfChar(ch);
    if (segments.length > 0 && segments[segments.length - 1].script === kind) {
      segments[segments.length - 1].text += ch;
    } else {
      segments.push({ script: kind, text: ch });
    }
  }

  if (segments.length <= 1) {
    const fontName = fontForScript(segments[0]?.script || 'base', bold);
    doc.font(fontName).fontSize(fontSize).fillColor(color).text(value, x, y, {
      width: opts.width,
      lineGap: opts.lineGap,
    });
    return;
  }

  doc.fillColor(color).fontSize(fontSize);
  segments.forEach((seg, idx) => {
    const fontName = fontForScript(seg.script, bold);
    const isFirst = idx === 0;
    const isLast = idx === segments.length - 1;
    doc.font(fontName);
    if (isFirst) {
      doc.text(seg.text, x, y, {
        width: opts.width,
        lineGap: opts.lineGap,
        continued: !isLast,
      });
    } else {
      doc.text(seg.text, {
        width: opts.width,
        lineGap: opts.lineGap,
        continued: !isLast,
      });
    }
  });
}

export function measureUnicodeHeight(
  doc: InstanceType<typeof PDFDocument>,
  text: string,
  fontSize: number,
  width: number,
  bold = false
): number {
  const value = String(text ?? '') || '-';
  let hasNonBase = false;
  for (const ch of value) {
    const s = scriptKindOfChar(ch);
    if (s !== 'base') {
      doc.font(fontForScript(s, bold)).fontSize(fontSize);
      hasNonBase = true;
      break;
    }
  }
  if (!hasNonBase) {
    doc.font(bold ? 'AppBold' : 'AppRegular').fontSize(fontSize);
  }
  return doc.heightOfString(value, { width });
}

export function resolveAssetPath(preferredPath?: string): string | null {
  const rootFromFile = path.resolve(__dirname, '../../');
  const cwd = process.cwd();
  const candidates: string[] = [];

  if (preferredPath && !preferredPath.startsWith('data:') && !preferredPath.startsWith('/api/') && !/^https?:\/\//i.test(preferredPath)) {
    const cleanRel = preferredPath.replace(/^\/+/, '');
    if (path.isAbsolute(preferredPath)) candidates.push(preferredPath);
    candidates.push(path.join(rootFromFile, cleanRel));
    candidates.push(path.join(rootFromFile, 'public', cleanRel));
    candidates.push(path.join(cwd, cleanRel));
    candidates.push(path.join(cwd, 'public', cleanRel));
  }

  candidates.push(
    path.join(rootFromFile, 'public', 'images', 'stitchwell_lane_logo.jpg'),
    path.join(cwd, 'public', 'images', 'stitchwell_lane_logo.jpg'),
    path.join(rootFromFile, 'src', 'assets', 'images', 'stitchwell_lane_logo.jpg'),
    path.join(rootFromFile, 'dist', 'assets', 'stitchwell_lane_logo.jpg')
  );

  return findExistingPath(candidates);
}

/**
 * Loads an image from a data: URL, an uploaded /api/images/:id record, or a filesystem path.
 * Never throws; returns null when missing or invalid.
 */
export async function loadImageForPdf(ref?: string, allowLogoFallback = false): Promise<Buffer | string | null> {
  const trimmed = String(ref || '').trim();
  if (trimmed.startsWith('data:image/')) {
    const m = /^data:image\/(?:png|jpeg|jpg|webp);base64,(.+)$/i.exec(trimmed);
    if (m) {
      try {
        return Buffer.from(m[1], 'base64');
      } catch {
        return null;
      }
    }
  }

  if (trimmed.startsWith('/api/images/')) {
    const file = trimmed.slice('/api/images/'.length).replace(/[^a-zA-Z0-9._-]/g, '');
    const id = file.replace(/\.(jpg|jpeg|png|webp)$/i, '');
    if (id) {
      try {
        const dbImg = await readImage(id);
        if (dbImg?.data) return dbImg.data;
      } catch {
        // ignore DB miss
      }
      const rootFromFile = path.resolve(__dirname, '../../');
      const tmpBase = process.env.VERCEL ? '/tmp/.data' : '';
      const localFile = findExistingPath([
        path.join(process.cwd(), '.data', 'uploads', file),
        path.join(rootFromFile, '.data', 'uploads', file),
        ...(tmpBase ? [path.join(tmpBase, 'uploads', file)] : []),
      ]);
      if (localFile) return localFile;
    }
  }

  if (trimmed && !allowLogoFallback) {
    // Only return a specific asset file if one matches directly without falling back to store logo
    const rootFromFile = path.resolve(__dirname, '../../');
    const cwd = process.cwd();
    const cleanRel = trimmed.replace(/^\/+/, '');
    const exact = findExistingPath([
      ...(path.isAbsolute(trimmed) ? [trimmed] : []),
      path.join(rootFromFile, cleanRel),
      path.join(rootFromFile, 'public', cleanRel),
      path.join(cwd, cleanRel),
      path.join(cwd, 'public', cleanRel),
    ]);
    return exact;
  }

  return allowLogoFallback ? resolveAssetPath(trimmed) : null;
}

export async function generateCode128Png(text: string, heightMm = 12): Promise<Buffer> {
  const clean = String(text || '').trim() || 'NA';
  return bwipjs.toBuffer({
    bcid: 'code128',
    text: clean,
    scale: 3,
    height: heightMm,
    includetext: false,
    backgroundcolor: 'FFFFFF',
    barcolor: '000000',
  });
}

export async function generateQrPng(text: string, scale = 4): Promise<Buffer> {
  const clean = String(text || '').trim() || 'NA';
  return bwipjs.toBuffer({
    bcid: 'qrcode',
    text: clean,
    scale,
    backgroundcolor: 'FFFFFF',
    barcolor: '000000',
  });
}
