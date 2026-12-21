"use client";

import React from "react";
import { Banknote, CheckCircle2, CreditCard, Loader2, X } from "lucide-react";
import { getPaymentMethodLabel } from "@/lib/orders/paymentCollection";

interface PaymentCollectionModalProps {
  isOpen: boolean;
  orderNumber: string;
  customerName: string;
  amountFormatted: string;
  paymentMethod: string;
  isSubmitting?: boolean;
  variant?: "light" | "dark";
  onConfirmPaid: () => void;
  onDeliverOnly: () => void;
  onCancel: () => void;
}

export function PaymentCollectionModal({
  isOpen,
  orderNumber,
  customerName,
  amountFormatted,
  paymentMethod,
  isSubmitting = false,
  variant = "light",
  onConfirmPaid,
  onDeliverOnly,
  onCancel,
}: PaymentCollectionModalProps) {
  if (!isOpen) return null;

  const isDark = variant === "dark";
  const isCard = paymentMethod.trim().toUpperCase() === "CARD_ON_DELIVERY";
  const methodLabel = getPaymentMethodLabel(paymentMethod);

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className={`w-full max-w-md rounded-[12px] shadow-2xl border overflow-hidden ${
          isDark
            ? "bg-[#1e1e1e] border-[#333333] text-neutral-100"
            : "bg-white border-[#e5e5e5] text-[#1c1c1c]"
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between ${
            isDark
              ? "border-[#2e2e2e] bg-[#181818]"
              : "border-[#e5e5e5] bg-[#fbf9f5]"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                isDark
                  ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                  : "bg-emerald-50 text-emerald-700 border border-emerald-200"
              }`}
            >
              {isCard ? <CreditCard size={16} /> : <Banknote size={16} />}
            </div>
            <div>
              <h3 className="text-sm font-bold">Confirm Payment Collection</h3>
              <p
                className={`text-[11px] font-mono ${
                  isDark ? "text-neutral-400" : "text-neutral-500"
                }`}
              >
                Order #{orderNumber}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className={`p-1 rounded transition-colors cursor-pointer ${
              isDark
                ? "text-neutral-400 hover:text-white"
                : "text-neutral-400 hover:text-neutral-700"
            }`}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          <p className={`text-sm leading-relaxed ${isDark ? "text-neutral-200" : "text-neutral-700"}`}>
            Have you collected{" "}
            <strong className={isDark ? "text-[#faedcd]" : "text-[#1c1c1c]"}>
              {amountFormatted}
            </strong>{" "}
            from <strong>{customerName}</strong>?
          </p>

          <div
            className={`p-3 rounded-lg border flex items-center justify-between ${
              isDark
                ? "bg-[#161616] border-[#2e2e2e]"
                : "bg-neutral-50 border-neutral-200"
            }`}
          >
            <div>
              <span
                className={`text-[10px] font-bold uppercase block ${
                  isDark ? "text-neutral-500" : "text-neutral-400"
                }`}
              >
                Payment Method
              </span>
              <span className="font-semibold">{methodLabel}</span>
            </div>
            <div className="text-right">
              <span
                className={`text-[10px] font-bold uppercase block ${
                  isDark ? "text-neutral-500" : "text-neutral-400"
                }`}
              >
                Amount Due
              </span>
              <span className="font-mono font-extrabold text-sm text-emerald-600">
                {amountFormatted}
              </span>
            </div>
          </div>

          <p className={`text-[11px] ${isDark ? "text-neutral-400" : "text-neutral-500"}`}>
            Choosing <strong>Yes, Payment Collected</strong> will mark the order as{" "}
            <strong>DELIVERED</strong> and payment status as <strong>PAID</strong>.
          </p>
        </div>

        {/* Actions */}
        <div
          className={`px-5 py-3.5 border-t flex flex-col gap-2 ${
            isDark
              ? "border-[#2e2e2e] bg-[#181818]"
              : "border-[#e5e5e5] bg-[#fbf9f5]"
          }`}
        >
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirmPaid}
            className="w-full h-9 px-4 rounded-[6px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <CheckCircle2 size={14} />
            )}
            <span>Yes, Collected — Mark Paid &amp; Delivered</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onDeliverOnly}
              className={`flex-1 h-8 px-3 rounded-[6px] text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                isDark
                  ? "bg-[#252525] border-[#3a3a3a] text-neutral-200 hover:bg-[#2f2f2f]"
                  : "bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50"
              }`}
            >
              No, Deliver Only (Keep Pending)
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onCancel}
              className={`h-8 px-4 rounded-[6px] text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                isDark
                  ? "text-neutral-400 hover:text-white hover:bg-[#2a2a2a]"
                  : "text-neutral-500 hover:text-neutral-800 hover:bg-neutral-100"
              }`}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
