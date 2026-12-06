"use client";

import React, { useCallback, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import { ErpInvoiceTemplate, type ErpInvoiceData } from "@/components/erp/ErpInvoiceTemplate";

const emptySubscribe = () => () => {};
function useIsClient() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

interface ErpInvoiceModalProps {
  receipt: ErpInvoiceData | null;
  title: React.ReactNode;
  onClose: () => void;
  autoPrint?: boolean;
  onAutoPrintTriggered?: () => void;
}

/**
 * Displays a POS receipt preview modal and prints via a body-level portal so
 * fixed/overflow modal containers never clip the printed invoice.
 */
export function ErpInvoiceModal({
  receipt,
  title,
  onClose,
  autoPrint = false,
  onAutoPrintTriggered,
}: ErpInvoiceModalProps) {
  const isClient = useIsClient();

  const handlePrint = useCallback(() => {
    document.body.classList.add("printing-erp-invoice");
    const cleanup = () => {
      document.body.classList.remove("printing-erp-invoice");
    };
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
    setTimeout(cleanup, 60000);
  }, []);

  // Support browser shortcuts (Cmd+P / Ctrl+P) while the modal is open
  useEffect(() => {
    if (!receipt) return;
    const handleBeforePrint = () => {
      document.body.classList.add("printing-erp-invoice");
    };
    const handleAfterPrint = () => {
      document.body.classList.remove("printing-erp-invoice");
    };
    window.addEventListener("beforeprint", handleBeforePrint);
    window.addEventListener("afterprint", handleAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", handleBeforePrint);
      window.removeEventListener("afterprint", handleAfterPrint);
      document.body.classList.remove("printing-erp-invoice");
    };
  }, [receipt]);

  // Trigger print automatically after QR/logo render when opened via quick-print
  useEffect(() => {
    if (!receipt || !isClient || !autoPrint) return;
    const timer = setTimeout(() => {
      handlePrint();
      onAutoPrintTriggered?.();
    }, 180);
    return () => clearTimeout(timer);
  }, [receipt, isClient, autoPrint, handlePrint, onAutoPrintTriggered]);

  if (!receipt) return null;

  return (
    <>
      <div
        className="fixed inset-0 bg-black/85 backdrop-blur-xs flex items-center justify-center z-[200] p-3 sm:p-4 animate-in fade-in duration-150 print:hidden"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="bg-[#181818] border border-[#333333] rounded-[12px] w-full max-w-md p-4 sm:p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto relative flex flex-col">
          {/* Sticky Header with Close Button */}
          <div className="sticky top-0 bg-[#181818] z-30 -mt-1 pt-1 pb-3 border-b border-[#2e2e2e] flex justify-between items-center print:hidden">
            <div className="flex items-center gap-1.5 font-bold text-xs">
              {title}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-neutral-400 hover:text-white p-1.5 rounded-md hover:bg-neutral-800 transition-colors cursor-pointer"
              title="Close receipt"
              aria-label="Close invoice"
            >
              <X size={20} />
            </button>
          </div>

          {/* On-Screen Receipt Preview */}
          <div className="overflow-x-auto flex justify-center py-1">
            <ErpInvoiceTemplate receipt={receipt} />
          </div>

          {/* Modal Actions */}
          <div className="sticky bottom-0 bg-[#181818] z-30 -mb-1 pb-1 pt-3 border-t border-[#2e2e2e] flex gap-2 print:hidden">
            <button
              type="button"
              onClick={handlePrint}
              className="flex-1 py-2.5 rounded bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c] font-black text-xs flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-all"
            >
              <Printer size={15} />
              <span>Print Invoice</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="py-2.5 px-4 rounded bg-[#2a2a2a] hover:bg-[#333333] text-neutral-300 text-xs font-bold cursor-pointer transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {isClient &&
        createPortal(
          <div className="erp-print-portal" aria-hidden="true">
            <ErpInvoiceTemplate receipt={receipt} />
          </div>,
          document.body
        )}
    </>
  );
}
