import type { Coupon, CouponStatus } from '../types';

export const IST_TIMEZONE = 'Asia/Kolkata';
export const IST_OFFSET = '+05:30';

// Default legacy bounds for pre-existing coupons loaded without schedule dates
export const LEGACY_DEFAULT_START_DATE = '2026-01-01T00:00:00+05:30';
export const LEGACY_DEFAULT_EXPIRY_DATE = '2030-12-31T23:59:59+05:30';

const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const HAS_TIMEZONE_RE = /(?:Z|[+-]\d{2}:\d{2})$/i;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidCalendarDateTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number
): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return false;
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day &&
    check.getUTCHours() === hour &&
    check.getUTCMinutes() === minute &&
    check.getUTCSeconds() === second
  );
}

/**
 * Parses a datetime string strictly in Indian Standard Time (Asia/Kolkata, UTC+05:30)
 * when no timezone offset is included (such as values from <input type="datetime-local">).
 * Full ISO-8601 strings with explicit timezone offsets (Z or ±HH:MM) are also accepted.
 */
export function parseISTDateTimeInput(value?: string | null): Date | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const localMatch = trimmed.match(LOCAL_DATETIME_RE);
  if (localMatch) {
    const [, yStr, moStr, dStr, hStr, miStr, sStr] = localMatch;
    const year = Number(yStr);
    const month = Number(moStr);
    const day = Number(dStr);
    const hour = Number(hStr);
    const minute = Number(miStr);
    const second = sStr ? Number(sStr) : 0;

    if (!isValidCalendarDateTime(year, month, day, hour, minute, second)) {
      return null;
    }

    const isoIST = `${yStr}-${moStr}-${dStr}T${hStr}:${miStr}:${pad2(second)}${IST_OFFSET}`;
    const parsed = new Date(isoIST);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  if (HAS_TIMEZONE_RE.test(trimmed)) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  return null;
}

/**
 * Formats a Date (or valid IST/ISO string) into a canonical ISO-8601 string in IST (+05:30),
 * e.g. "2026-12-23T18:30:00+05:30".
 */
export function toISTIsoString(value?: string | Date | null): string | null {
  const date = value instanceof Date ? value : parseISTDateTimeInput(value);
  if (!date || Number.isNaN(date.getTime())) return null;

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}:${map.second}${IST_OFFSET}`;
}

/**
 * Formats a Date or ISO/IST string for display in Indian Standard Time (Asia/Kolkata).
 */
export function formatISTDateTime(value?: string | Date | null): string {
  const date = value instanceof Date ? value : parseISTDateTimeInput(value);
  if (!date || Number.isNaN(date.getTime())) return '—';

  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);

  return `${formatted} IST`;
}

/**
 * Returns a YYYY-MM-DDTHH:mm string representing the current time (plus optional offsetMinutes)
 * in Indian Standard Time (Asia/Kolkata), suitable for <input type="datetime-local">.
 */
export function getISTDateTimeInputValue(offsetMinutes = 0): string {
  const target = new Date(Date.now() + offsetMinutes * 60 * 1000);
  const iso = toISTIsoString(target);
  return iso ? iso.slice(0, 16) : '';
}

/**
 * Validates that both startDate and expiryDate are provided, valid in IST,
 * and that expiryDate is strictly later than startDate.
 */
export function validateCouponSchedule(
  startDateInput?: string | null,
  expiryDateInput?: string | null
): {
  valid: boolean;
  error?: string;
  startIso?: string;
  expiryIso?: string;
  startMs?: number;
  expiryMs?: number;
} {
  if (!startDateInput || !startDateInput.trim()) {
    return { valid: false, error: 'Start Date & Time (IST) is required.' };
  }
  if (!expiryDateInput || !expiryDateInput.trim()) {
    return { valid: false, error: 'Expiry Date & Time (IST) is required.' };
  }

  const startDate = parseISTDateTimeInput(startDateInput);
  if (!startDate) {
    return { valid: false, error: 'Please enter a valid Start Date & Time (IST).' };
  }

  const expiryDate = parseISTDateTimeInput(expiryDateInput);
  if (!expiryDate) {
    return { valid: false, error: 'Please enter a valid Expiry Date & Time (IST).' };
  }

  if (expiryDate.getTime() <= startDate.getTime()) {
    return {
      valid: false,
      error: 'Expiry Date & Time must be later than Start Date & Time.',
    };
  }

  return {
    valid: true,
    startIso: toISTIsoString(startDate)!,
    expiryIso: toISTIsoString(expiryDate)!,
    startMs: startDate.getTime(),
    expiryMs: expiryDate.getTime(),
  };
}

/**
 * Computes the live coupon status using Indian Standard Time (Asia/Kolkata).
 * Valid window is [startDate, expiryDate).
 * Manual disable (active === false) always takes precedence.
 */
export function getCouponStatus(
  coupon: Pick<Coupon, 'active' | 'startDate' | 'expiryDate'>,
  nowMs = Date.now()
): CouponStatus {
  if (!coupon.active) {
    return 'Disabled';
  }

  const expiryDate = parseISTDateTimeInput(coupon.expiryDate);
  if (expiryDate && nowMs >= expiryDate.getTime()) {
    return 'Expired';
  }

  const startDate = parseISTDateTimeInput(coupon.startDate);
  if (startDate && nowMs < startDate.getTime()) {
    return 'Scheduled';
  }

  return 'Active';
}

/**
 * Attaches the freshly computed IST status to a coupon object.
 */
export function withCouponStatus(coupon: Coupon, nowMs = Date.now()): Coupon {
  return {
    ...coupon,
    status: getCouponStatus(coupon, nowMs),
  };
}

/**
 * Calculates discount amount for a given coupon and subtotal.
 */
export function calculateCouponDiscount(
  coupon: Pick<Coupon, 'discountType' | 'discountValue'>,
  subtotal: number
): number {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const raw =
    coupon.discountType === 'percentage'
      ? Math.round((safeSubtotal * coupon.discountValue) / 100)
      : coupon.discountValue;
  return Math.max(0, Math.min(raw, safeSubtotal));
}

/**
 * Validates whether a coupon can currently be applied/used for a given order subtotal.
 */
export function validateCouponForUse(
  coupon: Coupon | undefined,
  subtotal: number,
  nowMs = Date.now()
): {
  valid: boolean;
  status?: CouponStatus;
  error?: string;
  discountAmount?: number;
  coupon?: Coupon;
} {
  if (!coupon) {
    return { valid: false, error: 'Invalid coupon code' };
  }

  const status = getCouponStatus(coupon, nowMs);
  if (status === 'Disabled') {
    return {
      valid: false,
      status,
      error: `Coupon ${coupon.code} is currently disabled`,
    };
  }
  if (status === 'Scheduled') {
    return {
      valid: false,
      status,
      error: `Coupon ${coupon.code} is not active yet. Valid from ${formatISTDateTime(coupon.startDate)}`,
    };
  }
  if (status === 'Expired') {
    return {
      valid: false,
      status,
      error: `Coupon ${coupon.code} expired on ${formatISTDateTime(coupon.expiryDate)}`,
    };
  }

  const numericSubtotal = Number(subtotal) || 0;
  if (numericSubtotal < coupon.minOrderValue) {
    return {
      valid: false,
      status,
      error: `Minimum order value of ₹${coupon.minOrderValue.toLocaleString('en-IN')} required for ${coupon.code}`,
    };
  }

  return {
    valid: true,
    status,
    coupon: withCouponStatus(coupon, nowMs),
    discountAmount: calculateCouponDiscount(coupon, numericSubtotal),
  };
}

export interface EvaluatedCouponOffer {
  coupon: Coupon;
  eligible: boolean;
  discountAmount: number;
  amountNeeded: number;
  isBest: boolean;
}

/**
 * Evaluates live Active coupons (in IST Asia/Kolkata) against a bag subtotal.
 * - Excludes Disabled, Expired, and Scheduled coupons so customers only see live offers.
 * - Supports optional maxDiscount defensively if present on a coupon object.
 * - Returns eligible offers (highest savings first), locked active offers (closest minOrder first),
 *   and the single best eligible coupon for "Apply Best Coupon".
 */
export function evaluateBagCoupons(
  coupons: Coupon[],
  subtotal: number,
  nowMs = Date.now()
): {
  active: EvaluatedCouponOffer[];
  eligible: EvaluatedCouponOffer[];
  locked: EvaluatedCouponOffer[];
  best: EvaluatedCouponOffer | null;
} {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const eligible: EvaluatedCouponOffer[] = [];
  const locked: EvaluatedCouponOffer[] = [];

  for (const raw of coupons || []) {
    if (!raw || !raw.code) continue;
    const status = getCouponStatus(raw, nowMs);
    if (status !== 'Active') continue;

    const normalized = withCouponStatus(raw, nowMs);
    const minOrder = Math.max(0, Number(normalized.minOrderValue) || 0);
    const amountNeeded = Math.max(0, minOrder - safeSubtotal);
    const isEligible = safeSubtotal >= minOrder;
    const rawDiscount = calculateCouponDiscount(normalized, safeSubtotal);
    const maxCap = Number((normalized as Coupon & { maxDiscount?: number }).maxDiscount);
    const discountAmount =
      isEligible && Number.isFinite(maxCap) && maxCap > 0
        ? Math.min(rawDiscount, maxCap)
        : isEligible
        ? rawDiscount
        : 0;

    const entry: EvaluatedCouponOffer = {
      coupon: normalized,
      eligible: isEligible,
      discountAmount,
      amountNeeded,
      isBest: false,
    };

    if (isEligible) {
      eligible.push(entry);
    } else {
      locked.push(entry);
    }
  }

  eligible.sort((a, b) => {
    if (b.discountAmount !== a.discountAmount) return b.discountAmount - a.discountAmount;
    return (Number(a.coupon.minOrderValue) || 0) - (Number(b.coupon.minOrderValue) || 0);
  });

  locked.sort((a, b) => {
    if (a.amountNeeded !== b.amountNeeded) return a.amountNeeded - b.amountNeeded;
    return (Number(b.coupon.discountValue) || 0) - (Number(a.coupon.discountValue) || 0);
  });

  const best = eligible.length > 0 && eligible[0].discountAmount > 0 ? eligible[0] : null;
  if (best) best.isBest = true;

  return {
    active: [...eligible, ...locked],
    eligible,
    locked,
    best,
  };
}
