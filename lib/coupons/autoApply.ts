export interface AutoApplyOffer {
  id: string;
  code: string;
  type: "PERCENTAGE" | "FIXED_AMOUNT" | string;
  value: number;
  minimumOrder: number | null;
  maximumDiscount?: number | null;
  description?: string;
}

export interface AutoApplyResolution {
  appliedOffer: AutoApplyOffer | null;
  discountAmount: number;
  nextOffer: AutoApplyOffer | null;
  amountNeeded: number;
}

export function formatOfferRewardLabel(
  offer: Pick<AutoApplyOffer, "type" | "value">,
  currency = "QAR",
  isAr = false
): string {
  if (offer.type === "PERCENTAGE") {
    return isAr ? `خصم ${offer.value}%` : `${offer.value}% OFF`;
  }
  return isAr
    ? `خصم ${offer.value} ${currency}`
    : `${currency} ${offer.value} OFF`;
}

export function computeOfferDiscount(
  offer: Pick<AutoApplyOffer, "type" | "value" | "maximumDiscount">,
  subtotal: number
): number {
  if (subtotal <= 0) return 0;
  if (offer.type === "PERCENTAGE") {
    let discount = (subtotal * Number(offer.value)) / 100;
    if (offer.maximumDiscount && Number(offer.maximumDiscount) > 0) {
      discount = Math.min(discount, Number(offer.maximumDiscount));
    }
    return Number(discount.toFixed(2));
  }
  return Number(Math.min(Number(offer.value), subtotal).toFixed(2));
}

export function resolveAutoApplyOffer(
  offers: AutoApplyOffer[],
  subtotal: number
): AutoApplyResolution {
  if (!offers || offers.length === 0) {
    return {
      appliedOffer: null,
      discountAmount: 0,
      nextOffer: null,
      amountNeeded: 0,
    };
  }

  let appliedOffer: AutoApplyOffer | null = null;
  let maxDiscount = 0;

  for (const offer of offers) {
    const min = offer.minimumOrder ? Number(offer.minimumOrder) : 0;
    if (subtotal > 0 && subtotal >= min) {
      const disc = computeOfferDiscount(offer, subtotal);
      if (disc > maxDiscount) {
        maxDiscount = disc;
        appliedOffer = offer;
      }
    }
  }

  const upcomingOffers = offers
    .filter((o) => {
      const min = o.minimumOrder ? Number(o.minimumOrder) : 0;
      return min > subtotal;
    })
    .sort((a, b) => Number(a.minimumOrder || 0) - Number(b.minimumOrder || 0));

  const nextOffer = upcomingOffers[0] || null;
  const amountNeeded = nextOffer
    ? Math.max(0, Number(nextOffer.minimumOrder || 0) - subtotal)
    : 0;

  return {
    appliedOffer,
    discountAmount: maxDiscount,
    nextOffer,
    amountNeeded,
  };
}
