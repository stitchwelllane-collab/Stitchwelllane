import type { SaleAdPosition, SaleAdStatus, SaleAdvertisement } from '../types.js';
import {
  formatISTDateTime,
  parseISTDateTimeInput,
  toISTIsoString,
  validateCouponSchedule,
} from './couponUtils.js';

export const SALE_AD_POSITIONS: { value: SaleAdPosition; label: string; description: string }[] = [
  {
    value: 'announcement_bar',
    label: 'Announcement Bar',
    description: 'Slim promotional strip directly below the main navigation header.',
  },
  {
    value: 'hero_sale_banner',
    label: 'Hero Sale Banner',
    description: 'Full-width luxury champagne, gold & black editorial sale banner.',
  },
  {
    value: 'exclusive_sale_picks',
    label: 'Exclusive Sale Picks',
    description: 'Featured live sale products grid below the Sale Hero Banner.',
  },
];

export const VALID_SALE_AD_POSITIONS = new Set<SaleAdPosition>([
  'announcement_bar',
  'hero_sale_banner',
  'exclusive_sale_picks',
]);

export function getSaleAdPositionLabel(pos: SaleAdPosition): string {
  return SALE_AD_POSITIONS.find((p) => p.value === pos)?.label || pos;
}

/** Validates destination URL to prevent unsafe schemes like javascript: or data:. */
export function isSafeAdUrl(raw?: string | null): boolean {
  if (!raw || !raw.trim()) return true;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/** Computes live IST (Asia/Kolkata) status for a sale advertisement. */
export function getSaleAdStatus(
  ad: Pick<SaleAdvertisement, 'active' | 'startDate' | 'expiryDate'>,
  nowMs = Date.now()
): SaleAdStatus {
  if (!ad.active) return 'Inactive';
  const expiry = parseISTDateTimeInput(ad.expiryDate);
  if (expiry && nowMs >= expiry.getTime()) return 'Expired';
  const start = parseISTDateTimeInput(ad.startDate);
  if (start && nowMs < start.getTime()) return 'Scheduled';
  return 'Active';
}

export function withSaleAdStatus(ad: SaleAdvertisement, nowMs = Date.now()): SaleAdvertisement {
  return {
    ...ad,
    status: getSaleAdStatus(ad, nowMs),
  };
}

/** Returns the highest-priority currently Active sale advertisement for a given position. */
export function selectActiveSaleAd(
  ads: SaleAdvertisement[],
  position: SaleAdPosition,
  nowMs = Date.now()
): SaleAdvertisement | null {
  const candidates = (ads || [])
    .filter((ad) => ad && ad.position === position && getSaleAdStatus(ad, nowMs) === 'Active')
    .sort((a, b) => {
      const pDiff = (Number(b.priority) || 0) - (Number(a.priority) || 0);
      if (pDiff !== 0) return pDiff;
      const bTime = Date.parse(b.updatedAt || b.createdAt || '') || 0;
      const aTime = Date.parse(a.updatedAt || a.createdAt || '') || 0;
      return bTime - aTime;
    });
  return candidates.length > 0 ? withSaleAdStatus(candidates[0], nowMs) : null;
}

export function validateSaleAdPayload(body: any): {
  valid: boolean;
  error?: string;
  normalized?: Omit<SaleAdvertisement, 'id' | 'createdAt' | 'updatedAt' | 'status'>;
} {
  const title = String(body?.title ?? '').trim();
  if (!title) {
    return { valid: false, error: 'Advertisement Title is required.' };
  }
  if (title.length > 140) {
    return { valid: false, error: 'Advertisement Title must be 140 characters or fewer.' };
  }

  const positionRaw = String(body?.position ?? '').trim() as SaleAdPosition;
  if (!VALID_SALE_AD_POSITIONS.has(positionRaw)) {
    return { valid: false, error: 'Please select a valid Display Position.' };
  }

  const subtitle = String(body?.subtitle ?? '').trim().slice(0, 140) || undefined;
  const description = String(body?.description ?? '').trim().slice(0, 400) || undefined;
  const buttonText = String(body?.buttonText ?? '').trim().slice(0, 60) || undefined;
  const buttonUrl = String(body?.buttonUrl ?? '').trim().slice(0, 300) || undefined;

  if (buttonUrl && !isSafeAdUrl(buttonUrl)) {
    return { valid: false, error: 'Button Destination URL must start with /, https://, or http://.' };
  }

  const bannerImage = String(body?.bannerImage ?? '').trim().slice(0, 500) || undefined;
  if (bannerImage && !isSafeAdUrl(bannerImage)) {
    return { valid: false, error: 'Banner Image must be a valid uploaded image path or https:// URL.' };
  }

  let discountPercentage: number | null = null;
  if (body?.discountPercentage !== undefined && body?.discountPercentage !== null && String(body.discountPercentage).trim() !== '') {
    const num = Number(body.discountPercentage);
    if (!Number.isFinite(num) || num < 0 || num > 90) {
      return { valid: false, error: 'Discount Percentage must be between 0 and 90 (or left blank).' };
    }
    discountPercentage = num === 0 ? null : Math.round(num);
  }

  const priorityNum = body?.priority !== undefined && body?.priority !== '' ? Number(body.priority) : 10;
  if (!Number.isFinite(priorityNum) || priorityNum < 0 || priorityNum > 1000) {
    return { valid: false, error: 'Display Priority must be a number between 0 and 1000.' };
  }

  const schedule = validateCouponSchedule(body?.startDate, body?.expiryDate);
  if (!schedule.valid || !schedule.startIso || !schedule.expiryIso) {
    return { valid: false, error: schedule.error || 'Please provide valid Start Date and End Date (IST).' };
  }

  return {
    valid: true,
    normalized: {
      title,
      subtitle,
      bannerImage,
      discountPercentage,
      description,
      buttonText,
      buttonUrl: buttonUrl || '/shop?occasion=festive',
      startDate: toISTIsoString(schedule.startIso) || schedule.startIso,
      expiryDate: toISTIsoString(schedule.expiryIso) || schedule.expiryIso,
      position: positionRaw,
      priority: Math.round(priorityNum),
      active: typeof body?.active === 'boolean' ? body.active : true,
    },
  };
}

/** Formats ISO/IST string into YYYY-MM-DDTHH:mm suitable for <input type="datetime-local"> in IST. */
export function toSaleAdDateTimeInput(value?: string | null): string {
  const iso = toISTIsoString(value);
  return iso ? iso.slice(0, 16) : '';
}

export { formatISTDateTime };
