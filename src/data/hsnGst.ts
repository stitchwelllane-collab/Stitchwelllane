import type { GstRateConfig } from './tax.js';

export const GST_CLASSIFICATION_SOURCE =
  'CBIC Notification No. 9/2025-Central Tax (Rate), eff. 22 Sep 2025 (Chapters 50, 52, 54, 61, 62)';
export const GST_LAST_VERIFIED_DATE = '2026-12-22';

export interface HsnTariffEntry {
  hsnCode: string;
  description: string;
  chapter: '50' | '52' | '54' | '61' | '62';
  construction: 'woven' | 'knitted' | 'fabric_unstitched';
  /** Chapters 50-54 unstitched textiles attract flat 5% GST regardless of value; Ch. 61/62 follow ₹2,500 slab. */
  taxMode: 'flat_5_fabric' | 'apparel_threshold';
}

export const HSN_TARIFF_DB: Record<string, HsnTariffEntry> = {
  '6206': {
    hsnCode: '6206',
    description: "Women's or girls' woven blouses, shirts, kurtis & tops",
    chapter: '62',
    construction: 'woven',
    taxMode: 'apparel_threshold',
  },
  '6106': {
    hsnCode: '6106',
    description: "Women's or girls' knitted or crocheted blouses, shirts, kurtis & tops",
    chapter: '61',
    construction: 'knitted',
    taxMode: 'apparel_threshold',
  },
  '6204': {
    hsnCode: '6204',
    description:
      "Women's or girls' woven suits, ensembles, kurta sets, sharara/palazzo sets, dresses, gowns & lehenga cholis",
    chapter: '62',
    construction: 'woven',
    taxMode: 'apparel_threshold',
  },
  '6104': {
    hsnCode: '6104',
    description:
      "Women's or girls' knitted or crocheted suits, ensembles, dresses, skirts & trousers",
    chapter: '61',
    construction: 'knitted',
    taxMode: 'apparel_threshold',
  },
  '6211': {
    hsnCode: '6211',
    description:
      "Pre-stitched / ready-to-wear sarees, ethnic salwar-anarkali sets & other woven garments",
    chapter: '62',
    construction: 'woven',
    taxMode: 'apparel_threshold',
  },
  '6205': {
    hsnCode: '6205',
    description: "Men's or boys' woven shirts",
    chapter: '62',
    construction: 'woven',
    taxMode: 'apparel_threshold',
  },
  '6105': {
    hsnCode: '6105',
    description: "Men's or boys' knitted or crocheted shirts",
    chapter: '61',
    construction: 'knitted',
    taxMode: 'apparel_threshold',
  },
  '6109': {
    hsnCode: '6109',
    description: 'T-shirts, singlets and other vests, knitted or crocheted',
    chapter: '61',
    construction: 'knitted',
    taxMode: 'apparel_threshold',
  },
  '6203': {
    hsnCode: '6203',
    description: "Men's or boys' woven suits, blazers, jackets & trousers",
    chapter: '62',
    construction: 'woven',
    taxMode: 'apparel_threshold',
  },
  '6103': {
    hsnCode: '6103',
    description: "Men's or boys' knitted or crocheted suits, blazers & trousers",
    chapter: '61',
    construction: 'knitted',
    taxMode: 'apparel_threshold',
  },
  '6214': {
    hsnCode: '6214',
    description: 'Shawls, scarves, mufflers, dupattas and mantillas',
    chapter: '62',
    construction: 'woven',
    taxMode: 'apparel_threshold',
  },
  '5007': {
    hsnCode: '5007',
    description: 'Woven fabrics of natural silk or silk waste (unstitched silk saree)',
    chapter: '50',
    construction: 'fabric_unstitched',
    taxMode: 'flat_5_fabric',
  },
  '5208': {
    hsnCode: '5208',
    description: 'Woven fabrics of cotton >=85% (unstitched cotton saree)',
    chapter: '52',
    construction: 'fabric_unstitched',
    taxMode: 'flat_5_fabric',
  },
  '5407': {
    hsnCode: '5407',
    description:
      'Woven fabrics of synthetic filament yarn — georgette/chiffon/polyester (unstitched saree)',
    chapter: '54',
    construction: 'fabric_unstitched',
    taxMode: 'flat_5_fabric',
  },
  '5408': {
    hsnCode: '5408',
    description:
      'Woven fabrics of artificial filament yarn — viscose/modal/art silk (unstitched saree)',
    chapter: '54',
    construction: 'fabric_unstitched',
    taxMode: 'flat_5_fabric',
  },
};

export interface HsnClassifyInput {
  name?: string;
  category?: string;
  categories?: string[];
  gender?: string;
  fabricComposition?: string;
  material?: string;
  shortSummary?: string;
  description?: string;
  price?: number | string;
}

export interface HsnClassificationResult {
  status: 'verified' | 'needs_details';
  hsnCode?: string;
  hsnDescription?: string;
  gstRatePercent?: number;
  slabRule?: string;
  construction: 'woven' | 'knitted' | 'fabric_unstitched' | 'unknown';
  source: string;
  verifiedAt: string;
  missingFields: string[];
  message: string;
}

const KNIT_REGEX = /\b(knit|knitted|crocheted|crochet|jersey|hosiery|interlock|lycra|spandex|stretchable|stretch|supima|fleece|sweatshirt|t-shirt|tshirt|tee|ribbed)\b/i;
const WOVEN_REGEX = /\b(woven|silk|cotton|mulmul|chanderi|georgette|chiffon|velvet|organza|linen|rayon|viscose|chinon|fendi|crepe|brocade|satin|modal|poplin|twill|denim|cambric|khadi|jacquard|net|banarasi|tussar|kanjeevaram)\b/i;

const PRE_STITCHED_SAREE_REGEX = /\b(pre[\s-]*stitched|ready[\s-]*to[\s-]*wear|drape|draped|stitched saree|1[\s-]*minute)\b/i;
const SILK_REGEX = /\b(pure silk|silk|banarasi|kanjeevaram|kanchipuram|tussar|muga|patola|paithani|kataan|kora)\b/i;
const COTTON_REGEX = /\b(cotton|mulmul|mul|khadi|tant|chanderi|linen|maheshwari|kota doria)\b/i;
const ARTIFICIAL_REGEX = /\b(viscose|modal|rayon|art silk|artificial silk|bemberg|cupro)\b/i;
const SYNTHETIC_REGEX = /\b(georgette|chiffon|polyester|nylon|organza|crepe|satin|fendi|chinon|net|shimmer|poly)\b/i;

function computeGstFromTariff(
  entry: HsnTariffEntry,
  price: number,
  cfg?: GstRateConfig
): { rate?: number; slabRule?: string; missingPrice?: boolean } {
  const low = cfg?.lowRate ?? 5;
  const high = cfg?.highRate ?? 18;
  const threshold = cfg?.threshold ?? 2500;

  if (entry.taxMode === 'flat_5_fabric') {
    return {
      rate: low,
      slabRule: `${low}% flat GST on unstitched textile fabric (Chapter ${entry.chapter}, all prices)`,
    };
  }
  if (!Number.isFinite(price) || price <= 0) {
    return { missingPrice: true };
  }
  const rate = price <= threshold ? low : high;
  return {
    rate,
    slabRule:
      price <= threshold
        ? `${low}% GST (Chapter ${entry.chapter}, taxable value <= ₹${threshold.toLocaleString('en-IN')}/piece)`
        : `${high}% GST (Chapter ${entry.chapter}, taxable value > ₹${threshold.toLocaleString('en-IN')}/piece)`,
  };
}

export function classifyHsnAndGst(
  input: HsnClassifyInput,
  cfg?: GstRateConfig
): HsnClassificationResult {
  const name = String(input.name || '').trim();
  const category = String(input.category || '').trim().toLowerCase();
  const gender = String(input.gender || 'women').trim().toLowerCase();
  const fabric = String(input.fabricComposition || '').trim();
  const material = String(input.material || '').trim();
  const summary = String(input.shortSummary || '').trim();
  const desc = String(input.description || '').trim();
  const priceNum = Number(input.price);

  const fabricCombined = `${fabric} ${material}`.trim();
  const textAll = `${name} ${summary} ${desc} ${fabricCombined}`.trim();

  const finishNeedsDetails = (
    missingFields: string[],
    message: string,
    partialHsn?: string,
    construction: HsnClassificationResult['construction'] = 'unknown'
  ): HsnClassificationResult => {
    const partialEntry = partialHsn ? HSN_TARIFF_DB[partialHsn] : undefined;
    return {
      status: 'needs_details',
      hsnCode: partialEntry?.hsnCode,
      hsnDescription: partialEntry?.description,
      construction,
      source: GST_CLASSIFICATION_SOURCE,
      verifiedAt: GST_LAST_VERIFIED_DATE,
      missingFields,
      message,
    };
  };

  if (!category) {
    return finishNeedsDetails(
      ['Product Category', 'Selling Price (₹)', 'Fabric Composition'],
      'Select a product category and enter fabric & price to detect verified HSN and GST.'
    );
  }

  const isKnitted = KNIT_REGEX.test(textAll) && !/\bnon[\s-]*knit/i.test(textAll);
  const hasFabricSignal = Boolean(fabricCombined) || WOVEN_REGEX.test(textAll) || KNIT_REGEX.test(textAll);

  // Special handling for Sarees (Chapters 50-54 unstitched vs Ch. 62 pre-stitched)
  if (category === 'saree' || (category === 'womens' && /\bsaree|\bsari\b/i.test(name))) {
    if (PRE_STITCHED_SAREE_REGEX.test(textAll)) {
      const entry = HSN_TARIFF_DB['6211'];
      const gst = computeGstFromTariff(entry, priceNum, cfg);
      if (gst.missingPrice) {
        return finishNeedsDetails(
          ['Selling Price (₹)'],
          'Pre-stitched saree classified under HSN 6211; enter selling price to verify 5% vs 18% GST slab.',
          '6211',
          'woven'
        );
      }
      return {
        status: 'verified',
        hsnCode: entry.hsnCode,
        hsnDescription: entry.description,
        gstRatePercent: gst.rate,
        slabRule: gst.slabRule,
        construction: 'woven',
        source: GST_CLASSIFICATION_SOURCE,
        verifiedAt: GST_LAST_VERIFIED_DATE,
        missingFields: [],
        message: 'Verified pre-stitched saree apparel classification.',
      };
    }

    if (!fabricCombined && !SILK_REGEX.test(textAll) && !COTTON_REGEX.test(textAll) && !SYNTHETIC_REGEX.test(textAll) && !ARTIFICIAL_REGEX.test(textAll)) {
      return finishNeedsDetails(
        ['Fabric Composition (e.g. Silk, Cotton, Georgette, Viscose)'],
        'Enter the saree fabric composition (or mark "pre-stitched" in title/summary) to verify HSN 5007/5208/5407/5408 vs 6211.'
      );
    }

    let hsn = '5407';
    if (ARTIFICIAL_REGEX.test(textAll)) hsn = '5408';
    else if (SYNTHETIC_REGEX.test(textAll)) hsn = '5407';
    else if (SILK_REGEX.test(textAll)) hsn = '5007';
    else if (COTTON_REGEX.test(textAll)) hsn = '5208';

    const entry = HSN_TARIFF_DB[hsn];
    const gst = computeGstFromTariff(entry, priceNum, cfg);
    return {
      status: 'verified',
      hsnCode: entry.hsnCode,
      hsnDescription: entry.description,
      gstRatePercent: gst.rate,
      slabRule: gst.slabRule,
      construction: 'fabric_unstitched',
      source: GST_CLASSIFICATION_SOURCE,
      verifiedAt: GST_LAST_VERIFIED_DATE,
      missingFields: [],
      message: 'Verified unstitched saree textile classification (flat 5% GST).',
    };
  }

  // Determine Chapter 61 vs 62 Tariff Entry by Category + Name/Construction
  let hsnCode: string | null = null;
  const looksLikeDupatta =
    /\b(dupatta|stole|scarf|shawl|odhni|chunni)\b/i.test(name) &&
    !/\b(kurta|kurti|suit|set|gown|lehenga|sharara|palazzo|plazzo)\b/i.test(name);
  const looksLikeEnsemble = /\b(set|suit|kurta[\s-]*set|palazzo|plazzo|sharara|lehenga|choli|co[\s-]*ord|cord|three[\s-]*piece|3[\s-]*piece|2[\s-]*piece|salwar|anarkali)\b/i.test(
    textAll
  );
  const looksLikeTopOrStandaloneKurti =
    /\b(kurti|top|tunic|blouse|shirt)\b/i.test(name) && !looksLikeEnsemble;

  switch (category) {
    case 'kurti':
      hsnCode = looksLikeEnsemble ? (isKnitted ? '6104' : '6204') : isKnitted ? '6106' : '6206';
      break;
    case 'ethnic':
    case 'sharara-plazzo':
    case 'choli':
    case 'lehenga':
    case 'cord-set':
      hsnCode = isKnitted ? '6104' : '6204';
      break;
    case 'festive-kurtas':
      if (gender === 'men') {
        hsnCode = looksLikeEnsemble ? (isKnitted ? '6103' : '6203') : isKnitted ? '6105' : '6205';
      } else {
        hsnCode = looksLikeTopOrStandaloneKurti ? (isKnitted ? '6106' : '6206') : isKnitted ? '6104' : '6204';
      }
      break;
    case 'dresses':
    case 'gown':
      hsnCode = isKnitted ? '6104' : '6204';
      break;
    case 'western':
      if (looksLikeTopOrStandaloneKurti) {
        hsnCode = isKnitted ? '6106' : '6206';
      } else {
        hsnCode = isKnitted ? '6104' : '6204';
      }
      break;
    case 'tshirts':
      hsnCode = '6109';
      break;
    case 'shirts':
      if (gender === 'women') {
        hsnCode = isKnitted ? '6106' : '6206';
      } else {
        hsnCode = isKnitted ? '6105' : '6205';
      }
      break;
    case 'trousers':
      if (gender === 'women') {
        hsnCode = isKnitted ? '6104' : '6204';
      } else {
        hsnCode = isKnitted ? '6103' : '6203';
      }
      break;
    case 'jackets':
      if (gender === 'women') {
        hsnCode = isKnitted ? '6104' : '6204';
      } else {
        hsnCode = isKnitted ? '6103' : '6203';
      }
      break;
    case 'accessories':
      if (looksLikeDupatta || /\b(dupatta|stole|scarf|shawl)\b/i.test(textAll)) {
        hsnCode = '6214';
      }
      break;
    case 'womens':
    case 'mens':
      if (looksLikeDupatta) {
        hsnCode = '6214';
      } else if (/\b(t[\s-]*shirt|tee)\b/i.test(name)) {
        hsnCode = '6109';
      } else if (/\b(trouser|pant|jean|chino|short)\b/i.test(name)) {
        hsnCode = gender === 'women' ? (isKnitted ? '6104' : '6204') : isKnitted ? '6103' : '6203';
      } else if (/\b(shirt)\b/i.test(name)) {
        hsnCode = gender === 'women' ? (isKnitted ? '6106' : '6206') : isKnitted ? '6105' : '6205';
      } else if (/\b(kurti|top|blouse)\b/i.test(name) && !looksLikeEnsemble) {
        hsnCode = isKnitted ? '6106' : '6206';
      } else if (/\b(kurta|suit|set|dress|gown|lehenga|choli|sharara|palazzo|plazzo|anarkali)\b/i.test(name)) {
        hsnCode = isKnitted ? '6104' : '6204';
      } else if (/\b(jacket|blazer|coat|shrug)\b/i.test(name)) {
        hsnCode = gender === 'women' ? (isKnitted ? '6104' : '6204') : isKnitted ? '6103' : '6203';
      }
      break;
  }

  if (!hsnCode) {
    return finishNeedsDetails(
      ['Garment Type in Product Name (e.g. Kurti, Kurta Set, Shirt, Dupatta)', 'Fabric Composition'],
      'Add specific garment type (such as Kurti, Kurta Set, Top, Shirt, Trouser, or Dupatta) and fabric details to verify HSN instead of guessing.'
    );
  }

  const entry = HSN_TARIFF_DB[hsnCode];
  if (!hasFabricSignal && (category === 'western' || category === 'dresses' || category === 'womens' || category === 'mens')) {
    return finishNeedsDetails(
      ['Fabric Composition / Material (woven vs knitted)'],
      `Enter fabric composition (e.g. Cotton, Silk, Georgette, Knit Jersey) to confirm Chapter ${entry.chapter} (HSN ${entry.hsnCode}) before applying GST.`,
      entry.hsnCode,
      entry.construction
    );
  }

  const gst = computeGstFromTariff(entry, priceNum, cfg);
  if (gst.missingPrice) {
    return finishNeedsDetails(
      ['Selling Price (₹)'],
      `HSN ${entry.hsnCode} detected — enter selling price to verify whether the 5% (<= ₹${(cfg?.threshold ?? 2500).toLocaleString('en-IN')}) or 18% (> ₹${(cfg?.threshold ?? 2500).toLocaleString('en-IN')}) GST slab applies.`,
      entry.hsnCode,
      entry.construction
    );
  }

  return {
    status: 'verified',
    hsnCode: entry.hsnCode,
    hsnDescription: entry.description,
    gstRatePercent: gst.rate,
    slabRule: gst.slabRule,
    construction: entry.construction,
    source: GST_CLASSIFICATION_SOURCE,
    verifiedAt: GST_LAST_VERIFIED_DATE,
    missingFields: [],
    message: `Verified HSN ${entry.hsnCode} (${entry.construction === 'knitted' ? 'Knitted Ch. 61' : 'Woven Ch. 62'}).`,
  };
}

export interface HsnSuggestionResult {
  status: 'suggested' | 'manual_verification_required';
  hsnCode?: string;
  hsnDescription?: string;
  chapter?: string;
  construction: 'woven' | 'knitted' | 'fabric_unstitched' | 'unknown';
  confidence: 'high' | 'medium' | 'low' | 'none';
  requiresManualVerification: boolean;
  source: string;
  verifiedAt: string;
  missingFields: string[];
  message: string;
}

/**
 * Pure HSN-ONLY suggestion helper built on CBIC Tariff Chapters 50, 52, 54, 61, 62.
 * IMPORTANT: Intentionally NEVER returns or modifies GST rate, GST slabs, or pricing.
 * When fabric/construction details are missing or ambiguous, clearly flags manual verification
 * instead of guessing or silently applying an HSN code.
 */
export function suggestHsnCode(input: Omit<HsnClassifyInput, 'price'>): HsnSuggestionResult {
  // Use a neutral internal value strictly to evaluate HSN tariff lookup without touching GST pricing
  const base = classifyHsnAndGst({ ...input, price: 1000 });
  const fabricCombined = `${String(input.fabricComposition || '').trim()} ${String(input.material || '').trim()}`.trim();
  const textAll = `${String(input.name || '')} ${String(input.shortSummary || '')} ${String(input.description || '')} ${fabricCombined}`.trim();
  const hasExplicitFabric =
    Boolean(fabricCombined) ||
    WOVEN_REGEX.test(textAll) ||
    KNIT_REGEX.test(textAll);

  const entry = base.hsnCode ? HSN_TARIFF_DB[base.hsnCode] : undefined;

  if (base.status === 'needs_details') {
    const hasCandidate = Boolean(entry?.hsnCode);
    return {
      status: 'manual_verification_required',
      hsnCode: hasCandidate ? entry!.hsnCode : undefined,
      hsnDescription: hasCandidate ? entry!.description : undefined,
      chapter: hasCandidate ? entry!.chapter : undefined,
      construction: base.construction,
      confidence: hasCandidate ? 'low' : 'none',
      requiresManualVerification: true,
      source: base.source,
      verifiedAt: base.verifiedAt,
      missingFields: base.missingFields,
      message: hasCandidate
        ? `Manual Verification Required: ${base.message}`
        : `Manual Verification Required: ${base.message}`,
    };
  }

  const confidence: 'high' | 'medium' = hasExplicitFabric ? 'high' : 'medium';
  const requiresManualVerification = confidence !== 'high';

  return {
    status: requiresManualVerification ? 'manual_verification_required' : 'suggested',
    hsnCode: entry?.hsnCode || base.hsnCode,
    hsnDescription: entry?.description || base.hsnDescription,
    chapter: entry?.chapter,
    construction: base.construction,
    confidence,
    requiresManualVerification,
    source: base.source,
    verifiedAt: base.verifiedAt,
    missingFields: hasExplicitFabric ? [] : ['Fabric Composition / Construction (woven vs knitted)'],
    message: requiresManualVerification
      ? `Suggested HSN ${entry?.hsnCode || base.hsnCode} (${entry?.description || ''}). Manual Verification Required — add fabric composition to confirm knitted (Ch. 61) vs woven (Ch. 62).`
      : `Suggested HSN ${entry?.hsnCode || base.hsnCode} from ${base.construction === 'fabric_unstitched' ? 'Unstitched Textile' : base.construction === 'knitted' ? 'Knitted Ch. 61' : 'Woven Ch. 62'} tariff entry. Review and accept to apply.`,
  };
}
