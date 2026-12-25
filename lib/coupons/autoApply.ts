export interface AutoOfferCartItem {
  productId: string;
  quantity: number;
  unitPrice: number;
}

export interface AutoApplyOffer {
  id: string;
  code: string;
  type: "PERCENTAGE" | "FIXED_AMOUNT" | "BUY_X_GET_LOWEST_FREE" | string;
  value: number;
  minimumOrder: number | null;
  maximumDiscount?: number | null;
  requiredQuantity?: number | null;
  freeQuantity?: number;
  repeatOffer?: boolean;
  includedProductIds?: string[];
  excludedProductIds?: string[];
  description?: string;
}

export interface AutoApplyResolution {
  appliedOffer: AutoApplyOffer | null;
  discountAmount: number;
  nextOffer: AutoApplyOffer | null;
  amountNeeded: number;
  itemsNeeded: number;
  qualifyingItemCount: number;
  freeUnitsGranted: number;
}

export function formatOfferRewardLabel(
  offer: Pick<AutoApplyOffer, "type" | "value" | "requiredQuantity" | "freeQuantity">,
  currency = "QAR",
  isAr = false
): string {
  if (offer.type === "BUY_X_GET_LOWEST_FREE") {
    const req = Math.max(2, Number(offer.requiredQuantity || 5));
    const free = Math.max(1, Number(offer.freeQuantity || 1));
    const paid = Math.max(1, req - free);
    return isAr
      ? `عرض ${paid} + ${free} مجاناً`
      : `${paid} + ${free} Free`;
  }
  if (offer.type === "PERCENTAGE") {
    return isAr ? `خصم ${offer.value}%` : `${offer.value}% OFF`;
  }
  return isAr
    ? `خصم ${offer.value} ${currency}`
    : `${currency} ${offer.value} OFF`;
}

/**
 * Counts qualifying units and sorted ascending unit prices for product-scoped combo offers.
 */
export function getQualifyingComboUnits(
  offer: Pick<AutoApplyOffer, "includedProductIds" | "excludedProductIds">,
  cartItems: AutoOfferCartItem[]
): number[] {
  const includedSet =
    offer.includedProductIds && offer.includedProductIds.length > 0
      ? new Set(offer.includedProductIds)
      : null;
  const excludedSet =
    offer.excludedProductIds && offer.excludedProductIds.length > 0
      ? new Set(offer.excludedProductIds)
      : null;

  const prices: number[] = [];
  for (const item of cartItems) {
    if (!item?.productId || item.quantity <= 0 || item.unitPrice < 0) continue;
    if (includedSet && !includedSet.has(item.productId)) continue;
    if (excludedSet && excludedSet.has(item.productId)) continue;

    const qty = Math.floor(Number(item.quantity));
    const price = Number(item.unitPrice);
    if (!Number.isFinite(price) || qty <= 0) continue;

    for (let i = 0; i < qty; i++) {
      prices.push(price);
    }
  }

  prices.sort((a, b) => a - b);
  return prices;
}

export function computeOfferDiscountDetails(
  offer: Pick<
    AutoApplyOffer,
    | "type"
    | "value"
    | "maximumDiscount"
    | "minimumOrder"
    | "requiredQuantity"
    | "freeQuantity"
    | "repeatOffer"
    | "includedProductIds"
    | "excludedProductIds"
  >,
  subtotal: number,
  cartItems: AutoOfferCartItem[] = []
): { discount: number; qualifyingCount: number; freeUnits: number } {
  if (subtotal <= 0) {
    return { discount: 0, qualifyingCount: 0, freeUnits: 0 };
  }

  if (offer.type === "BUY_X_GET_LOWEST_FREE") {
    const reqQty = Math.max(2, Number(offer.requiredQuantity || 0));
    const freeQty = Math.max(1, Number(offer.freeQuantity ?? 1));
    const unitPrices = getQualifyingComboUnits(offer, cartItems);
    const qualifyingCount = unitPrices.length;

    const minOrder = offer.minimumOrder ? Number(offer.minimumOrder) : 0;
    if (minOrder > 0 && subtotal < minOrder) {
      return { discount: 0, qualifyingCount, freeUnits: 0 };
    }

    if (qualifyingCount < reqQty) {
      return { discount: 0, qualifyingCount, freeUnits: 0 };
    }

    const sets = offer.repeatOffer !== false ? Math.floor(qualifyingCount / reqQty) : 1;
    const freeUnits = Math.min(qualifyingCount, sets * freeQty);
    let rawDiscount = 0;
    for (let i = 0; i < freeUnits; i++) {
      rawDiscount += unitPrices[i];
    }

    return {
      discount: Number(Math.min(rawDiscount, subtotal).toFixed(2)),
      qualifyingCount,
      freeUnits,
    };
  }

  if (offer.type === "PERCENTAGE") {
    let discount = (subtotal * Number(offer.value)) / 100;
    if (offer.maximumDiscount && Number(offer.maximumDiscount) > 0) {
      discount = Math.min(discount, Number(offer.maximumDiscount));
    }
    return { discount: Number(discount.toFixed(2)), qualifyingCount: 0, freeUnits: 0 };
  }

  return {
    discount: Number(Math.min(Number(offer.value), subtotal).toFixed(2)),
    qualifyingCount: 0,
    freeUnits: 0,
  };
}

export function computeOfferDiscount(
  offer: Parameters<typeof computeOfferDiscountDetails>[0],
  subtotal: number,
  cartItems: AutoOfferCartItem[] = []
): number {
  return computeOfferDiscountDetails(offer, subtotal, cartItems).discount;
}

export function resolveAutoApplyOffer(
  offers: AutoApplyOffer[],
  subtotal: number,
  cartItems: AutoOfferCartItem[] = []
): AutoApplyResolution {
  if (!offers || offers.length === 0) {
    return {
      appliedOffer: null,
      discountAmount: 0,
      nextOffer: null,
      amountNeeded: 0,
      itemsNeeded: 0,
      qualifyingItemCount: 0,
      freeUnitsGranted: 0,
    };
  }

  let appliedOffer: AutoApplyOffer | null = null;
  let maxDiscount = 0;
  let appliedQualifyingCount = 0;
  let appliedFreeUnits = 0;

  for (const offer of offers) {
    if (offer.type === "BUY_X_GET_LOWEST_FREE") {
      const details = computeOfferDiscountDetails(offer, subtotal, cartItems);
      if (details.discount > maxDiscount) {
        maxDiscount = details.discount;
        appliedOffer = offer;
        appliedQualifyingCount = details.qualifyingCount;
        appliedFreeUnits = details.freeUnits;
      }
      continue;
    }

    const min = offer.minimumOrder ? Number(offer.minimumOrder) : 0;
    if (subtotal > 0 && subtotal >= min) {
      const disc = computeOfferDiscount(offer, subtotal, cartItems);
      if (disc > maxDiscount) {
        maxDiscount = disc;
        appliedOffer = offer;
        appliedQualifyingCount = 0;
        appliedFreeUnits = 0;
      }
    }
  }

  // Pick closest upcoming offer (either amount-based or quantity-combo based)
  type CandidateProgress = {
    offer: AutoApplyOffer;
    progress: number;
    amountNeeded: number;
    itemsNeeded: number;
    qualifyingCount: number;
  };

  const upcomingCandidates: CandidateProgress[] = [];

  for (const offer of offers) {
    if (appliedOffer && offer.id === appliedOffer.id) continue;

    if (offer.type === "BUY_X_GET_LOWEST_FREE") {
      const reqQty = Math.max(2, Number(offer.requiredQuantity || 5));
      const unitPrices = getQualifyingComboUnits(offer, cartItems);
      const qCount = unitPrices.length;
      const min = offer.minimumOrder ? Number(offer.minimumOrder) : 0;
      if (qCount < reqQty || (min > 0 && subtotal < min)) {
        const itemsNeeded = Math.max(0, reqQty - qCount);
        const amountNeeded = Math.max(0, min - subtotal);
        const progress = reqQty > 0 ? Math.min(0.99, qCount / reqQty) : 0;
        upcomingCandidates.push({
          offer,
          progress,
          amountNeeded,
          itemsNeeded,
          qualifyingCount: qCount,
        });
      }
    } else {
      const min = offer.minimumOrder ? Number(offer.minimumOrder) : 0;
      if (min > subtotal) {
        upcomingCandidates.push({
          offer,
          progress: min > 0 ? Math.min(0.99, subtotal / min) : 0,
          amountNeeded: Math.max(0, min - subtotal),
          itemsNeeded: 0,
          qualifyingCount: 0,
        });
      }
    }
  }

  // Prefer offers closest to unlocking (highest progress), breaking ties by combo or lower amountNeeded
  upcomingCandidates.sort((a, b) => {
    if (Math.abs(b.progress - a.progress) > 0.05) {
      return b.progress - a.progress;
    }
    return a.amountNeeded - b.amountNeeded;
  });

  const nextCandidate = upcomingCandidates[0] || null;

  return {
    appliedOffer,
    discountAmount: maxDiscount,
    nextOffer: nextCandidate ? nextCandidate.offer : null,
    amountNeeded: nextCandidate ? nextCandidate.amountNeeded : 0,
    itemsNeeded: nextCandidate ? nextCandidate.itemsNeeded : 0,
    qualifyingItemCount: appliedOffer
      ? appliedQualifyingCount
      : nextCandidate
      ? nextCandidate.qualifyingCount
      : 0,
    freeUnitsGranted: appliedFreeUnits,
  };
}
