"use client";

import { create } from "zustand";
import { AutoApplyOffer } from "@/lib/coupons/autoApply";

interface AutoOfferState {
  offers: AutoApplyOffer[];
  loaded: boolean;
  lastCelebratedOfferId: string | null;
  loadOffers: () => Promise<void>;
  markCelebrated: (offerId: string | null) => void;
}

export const useAutoOfferStore = create<AutoOfferState>((set) => ({
  offers: [],
  loaded: false,
  lastCelebratedOfferId: null,

  loadOffers: async () => {
    try {
      const res = await fetch("/api/coupons/auto-apply", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.offers)) {
          set({ offers: data.offers, loaded: true });
        }
      }
    } catch {
      // silent fail
    }
  },

  markCelebrated: (offerId) => set({ lastCelebratedOfferId: offerId }),
}));
