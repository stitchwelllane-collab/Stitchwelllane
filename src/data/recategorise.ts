import { CATEGORIES, ProductCategoryKey, ProductGenderKey, isValidCategoryKey } from './categories.js';
import type { Product, RecategoriseConfidence, RecategoriseProposal } from '../types.js';

const SAREE_REGEX = /\b(?:ready[\s-]+to[\s-]+wear\s+sarees?|pre[\s-]+stitched\s+sarees?|sarees?|saris?|drape)\b/i;
const CHOLI_HIGH_REGEX = /\b(?:lehenga\s+choli|choli\s+set|choli)\b/i;
const CHOLI_MED_REGEX = /\b(?:lehenga|ghagra|chaniya)\b/i;
const WESTERN_REGEX = /\b(?:co-?ords?|jumpsuits?|crop\s+tops?|skirts?|denim|jeans|shorts|western|tops?)\b/i;
const ETHNIC_BLOCKER_FOR_WESTERN = /\b(?:palazzo|plazzo|dupatta|kurti|kurta|salwar|anarkali|lehenga|saree|sari|kaftan|ethnic)\b/i;
const ETHNIC_RULE_REGEX = /\b(?:kurti|kurta|anarkali|palazzo|plazzo|dupatta\s+set|salwar|suit|kaftan\s+set|kaftan|gown\s+with\s+dupatta|ethnic\s+gown\s+set|ethnic\s+set)\b/i;
const DRESSES_ALLOW_MOVE_REGEX = /\b(?:sarees?|saris?|choli|lehenga|ghagra|chaniya)\b/i;
const VAGUE_GARMENT_ONLY_REGEX = /\b(?:ready[\s-]+to[\s-]+wear|mirror\s+work)\b/i;

export function countProductsByCategory(products: Product[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const c of CATEGORIES) counts[c.key] = 0;
  for (const p of products) {
    counts[p.category] = (counts[p.category] || 0) + 1;
  }
  return counts;
}

export function classifyProductForRecategorise(product: Product): RecategoriseProposal {
  const title = (product.name || '').trim();
  const summary = (product.shortSummary || '').trim();
  const sku = (product.sku || '').trim();
  const tags = Array.isArray((product as any).tags) ? (product as any).tags.join(' ') : '';
  const searchable = `${title} ${summary} ${sku} ${tags}`.trim();

  const base = {
    productId: product.id,
    sku: product.sku || '',
    name: product.name,
    image: Array.isArray(product.images) && product.images.length > 0 ? product.images[0] : '',
    gender: product.gender,
    currentCategory: product.category,
  };

  // NEVER touch products with gender "men"
  if (product.gender === 'men') {
    return {
      ...base,
      suggestedCategory: null,
      suggestedGender: product.gender,
      confidence: 'high',
      matchedRule: "Men's garment (excluded)",
      reason: "Gender is 'men' — untouched by Women's re-categorisation rules",
      needsDecision: false,
      eligible: false,
    };
  }

  const matchedSaree = SAREE_REGEX.exec(searchable)?.[0] || null;
  const matchedCholiHigh = CHOLI_HIGH_REGEX.exec(searchable)?.[0] || null;
  const matchedCholiMed = !matchedCholiHigh ? CHOLI_MED_REGEX.exec(searchable)?.[0] || null : null;
  const matchedEthnic = ETHNIC_RULE_REGEX.exec(searchable)?.[0] || null;
  const matchedWesternCandidate = WESTERN_REGEX.exec(searchable)?.[0] || null;
  const westernBlockedBy = ETHNIC_BLOCKER_FOR_WESTERN.exec(searchable)?.[0] || null;
  const matchedWestern = matchedWesternCandidate && !westernBlockedBy ? matchedWesternCandidate : null;

  // Determine active rule signals cleanly
  const signals: { target: ProductCategoryKey; confidence: RecategoriseConfidence; label: string }[] = [];

  if (matchedSaree) {
    signals.push({ target: 'saree', confidence: 'high', label: `Matched Saree rule ("${matchedSaree}")` });
  }
  if (matchedCholiHigh) {
    signals.push({ target: 'choli', confidence: 'high', label: `Matched Choli rule ("${matchedCholiHigh}")` });
  } else if (matchedCholiMed) {
    signals.push({ target: 'choli', confidence: 'medium', label: `Matched Lehenga/Chaniya rule without "choli" ("${matchedCholiMed}")` });
  }
  if (matchedWestern) {
    signals.push({ target: 'western', confidence: 'medium', label: `Matched Western Wear rule ("${matchedWestern}")` });
  }
  if (matchedEthnic && !matchedSaree && !matchedCholiHigh && !matchedCholiMed) {
    signals.push({ target: 'ethnic', confidence: 'high', label: `Matched Traditional Ethnic rule ("${matchedEthnic}")` });
  }

  // Rule 5: Keep 'dresses' as it is unless title clearly contains saree, choli, or lehenga
  if (product.category === 'dresses') {
    const titleAllowsMove = DRESSES_ALLOW_MOVE_REGEX.test(title);
    if (!titleAllowsMove) {
      if (matchedEthnic) {
        return {
          ...base,
          suggestedCategory: null,
          suggestedGender: product.gender,
          confidence: 'low',
          matchedRule: `Rule 5 (Keep Dresses) vs Rule 4 ("${matchedEthnic}")`,
          reason: `Currently in Dresses & Midi with no saree/choli/lehenga in title, though text mentions "${matchedEthnic}"`,
          needsDecision: true,
          eligible: true,
        };
      }
      return {
        ...base,
        suggestedCategory: null,
        suggestedGender: product.gender,
        confidence: 'high',
        matchedRule: 'Rule 5: Keep in Dresses & Midi',
        reason: 'Title does not contain saree, choli, or lehenga',
        needsDecision: false,
        eligible: true,
      };
    }
  }

  // Rule 6: Conflict between two distinct target categories -> Low / Needs my decision
  const uniqueTargets = Array.from(new Set(signals.map((s) => s.target)));
  if (uniqueTargets.length > 1) {
    return {
      ...base,
      suggestedCategory: null,
      suggestedGender: product.gender,
      confidence: 'low',
      matchedRule: signals.map((s) => s.label).join(' vs '),
      reason: `Matched multiple categories (${uniqueTargets.join(', ')}) — needs manual choice`,
      needsDecision: true,
      eligible: true,
    };
  }

  // Single clean match
  if (uniqueTargets.length === 1) {
    const chosen = signals[0];
    const noChange = chosen.target === product.category;
    const nextGender: ProductGenderKey =
      chosen.target === 'saree' || chosen.target === 'choli' || chosen.target === 'western'
        ? 'women'
        : product.gender;

    return {
      ...base,
      suggestedCategory: noChange ? null : chosen.target,
      suggestedGender: noChange ? product.gender : nextGender,
      confidence: chosen.confidence,
      matchedRule: chosen.label,
      reason: noChange
        ? `Already in ${chosen.target}`
        : `Move ${product.category} -> ${chosen.target}${nextGender !== product.gender ? ' (gender -> women)' : ''}`,
      needsDecision: false,
      eligible: true,
    };
  }

  // Generic / vague / unmatched titles -> Low / Needs my decision
  const vagueHint = VAGUE_GARMENT_ONLY_REGEX.exec(title)?.[0];
  return {
    ...base,
    suggestedCategory: null,
    suggestedGender: product.gender,
    confidence: 'low',
    matchedRule: vagueHint ? `Vague title keyword ("${vagueHint}")` : 'No category keyword matched in title',
    reason: vagueHint
      ? `Title mentions "${vagueHint}" without clearly naming the garment — needs manual decision`
      : 'Title does not explicitly name Saree, Choli, Western, or Ethnic garment keywords',
    needsDecision: true,
    eligible: true,
  };
}

export function buildRecategorisePreview(products: Product[]) {
  const proposals = products.map(classifyProductForRecategorise);
  const beforeCounts = countProductsByCategory(products);
  const simulated = products.map((p, idx) => {
    const prop = proposals[idx];
    if (prop.suggestedCategory && isValidCategoryKey(prop.suggestedCategory)) {
      return { ...p, category: prop.suggestedCategory };
    }
    return p;
  });
  const afterSuggestedCounts = countProductsByCategory(simulated);
  return { proposals, beforeCounts, afterSuggestedCounts };
}
