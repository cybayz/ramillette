"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Image from "next/image";
import {
  Search,
  Barcode,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  Banknote,
  Smartphone,
  Split,
  CheckCircle2,
  RotateCcw,
  X,
  Sparkles,
  History,
  MessageCircle,
  Globe,
  Store,
  Loader2,
  UserCheck,
  UserPlus,
  Phone,
} from "lucide-react";
import { type ErpInvoiceData } from "@/components/erp/ErpInvoiceTemplate";
import { ErpInvoiceModal } from "@/components/erp/ErpInvoiceModal";
import { PosSalesHistoryView } from "@/components/erp/PosSalesHistoryView";

interface SplitSubPayment {
  id: string;
  method: "CASH" | "CARD" | "BENEFIT_PAY";
  amount: number;
  reference?: string;
  timestamp: string;
}

interface PosItem {
  id: string;
  productId: string;
  variantId?: string | null;
  name: string;
  displayName: string;
  variantName?: string | null;
  sku: string;
  barcode?: string | null;
  price: number;
  currency: string;
  stock: number;
  availableStock: number;
  imageUrl?: string | null;
  categoryName?: string | null;
}

interface CartLineItem {
  item: PosItem;
  quantity: number;
  unitPrice: number;
}

interface LookedUpCustomer {
  userId?: string | null;
  name: string;
  phone: string;
  email?: string | null;
  city?: string | null;
  ordersCount: number;
  posOrdersCount: number;
  onlineOrdersCount: number;
  totalSpent: number;
  currency: string;
  rewardPoints: number;
  lastOrder?: {
    orderNumber: string;
    total: number;
    currency: string;
    channel: string;
    createdAt: string;
    itemsSummary: string;
  } | null;
}

interface PosTerminalProps {
  storeContext: {
    storeId: string;
    storeCode: string;
    storeName: string;
    regionName: string;
    countryCode: string;
    countryName: string;
    currency: string;
    taxRate: number;
  };
  cashierName: string;
}

export function PosTerminal({ storeContext, cashierName }: PosTerminalProps) {
  const [catalog, setCatalog] = useState<PosItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [cart, setCart] = useState<CartLineItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Customer & Order Channel state
  type OrderChannel = "Walk-in Customer" | "Online Order" | "WhatsApp Order";
  const [orderChannel, setOrderChannel] = useState<OrderChannel>("Walk-in Customer");
  const [customerName, setCustomerName] = useState("Walk-in Customer");
  const [customerPhone, setCustomerPhone] = useState("");
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerPhoneError, setCustomerPhoneError] = useState<string | null>(null);
  const [customerLookupLoading, setCustomerLookupLoading] = useState(false);
  const [lookedUpCustomer, setLookedUpCustomer] = useState<LookedUpCustomer | null>(null);
  const [customerLookupChecked, setCustomerLookupChecked] = useState(false);
  const nameEditedManuallyRef = useRef(false);

  // Payment & Discount state (Amount or Percentage)
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [discountType, setDiscountType] = useState<"FIXED" | "PERCENT">("FIXED");
  const [discountValue, setDiscountValue] = useState<string>("");
  const [cashTendered, setCashTendered] = useState<number>(0);
  const [primaryPaymentMethod, setPrimaryPaymentMethod] = useState<"CASH" | "CARD" | "BENEFIT_PAY">("CASH");
  const [cardRef, setCardRef] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

  // Split / Multiple Means payment state
  const [isSplitPaymentModalOpen, setIsSplitPaymentModalOpen] = useState(false);
  const [splitPayments, setSplitPayments] = useState<SplitSubPayment[]>([]);
  const [partialAmount, setPartialAmount] = useState<string>("");
  const [partialMethod, setPartialMethod] = useState<"CASH" | "CARD" | "BENEFIT_PAY">("CASH");
  const [partialRef, setPartialRef] = useState<string>("");
  const [splitFeedback, setSplitFeedback] = useState<string | null>(null);

  // Receipt state
  const [completedReceipt, setCompletedReceipt] = useState<ErpInvoiceData | null>(null);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const barcodeBufferRef = useRef<string>("");
  const barcodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fetch store catalog
  const loadCatalog = useCallback(async (q = "") => {
    try {
      const res = await fetch(`/api/erp/pos/products?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const data = await res.json();
        setCatalog(data.items || []);
      }
    } catch (err) {
      console.error("Failed to load POS catalog:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Cart operations
  const addToCart = useCallback((item: PosItem) => {
    if (item.availableStock <= 0) {
      alert(`"${item.displayName}" is currently out of stock in this branch.`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((line) => line.item.id === item.id);
      if (existing) {
        if (existing.quantity >= item.availableStock) {
          alert(`Cannot exceed available store stock (${item.availableStock} units).`);
          return prev;
        }
        return prev.map((line) =>
          line.item.id === item.id
            ? { ...line, quantity: line.quantity + 1 }
            : line
        );
      }
      return [...prev, { item, quantity: 1, unitPrice: item.price }];
    });
  }, []);

  const handleBarcodeScanned = useCallback((code: string) => {
    const match = catalog.find(
      (item) =>
        (item.barcode && item.barcode.trim() === code) ||
        (item.sku && item.sku.toLowerCase() === code.toLowerCase())
    );

    if (match) {
      addToCart(match);
      // Brief visual or sound feedback
    } else {
      // Re-query API if item wasn't in top catalog
      loadCatalog(code).then(() => {
        setSearchQuery(code);
      });
    }
  }, [catalog, addToCart, loadCatalog]);

  useEffect(() => {
    let ignore = false;
    fetch("/api/erp/pos/products")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!ignore && data?.items) {
          setCatalog(data.items);
        }
      })
      .catch((err) => {
        console.error("Failed to load POS catalog:", err);
      })
      .finally(() => {
        if (!ignore) {
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [storeContext.storeId]);

  // Open / Close Customer Selector Modal (F4)
  const openCustomerModal = useCallback((errorMessage?: string) => {
    nameEditedManuallyRef.current = false;
    setCustomerName((curr) => {
      if (
        curr === "Walk-in Customer" ||
        curr === "Online Order" ||
        curr === "WhatsApp Order"
      ) {
        return "";
      }
      return curr;
    });
    setCustomerPhoneError(typeof errorMessage === "string" ? errorMessage : null);
    setIsCustomerModalOpen(true);
  }, []);

  const dismissCustomerModal = useCallback(() => {
    setCustomerPhoneError(null);
    setCustomerName((curr) => (!curr.trim() ? (lookedUpCustomer?.name || orderChannel) : curr));
    setIsCustomerModalOpen(false);
  }, [lookedUpCustomer?.name, orderChannel]);

  const saveCustomerModal = useCallback(() => {
    const trimmedPhone = customerPhone.trim();
    const digits = trimmedPhone.replace(/\D/g, "");
    if (!trimmedPhone || digits.length < 4) {
      setCustomerPhoneError("Mobile number is compulsory. Please enter at least 4 digits.");
      return;
    }
    setCustomerPhoneError(null);
    setCustomerName((curr) => (!curr.trim() ? (lookedUpCustomer?.name || orderChannel) : curr));
    setIsCustomerModalOpen(false);
  }, [customerPhone, lookedUpCustomer?.name, orderChannel]);

  const ensureCustomerPhoneForCheckout = useCallback(() => {
    const trimmedPhone = customerPhone.trim();
    const digits = trimmedPhone.replace(/\D/g, "");
    if (!trimmedPhone || digits.length < 4) {
      openCustomerModal("Customer mobile number is compulsory before billing.");
      return false;
    }
    return true;
  }, [customerPhone, openCustomerModal]);

  // Debounced auto-lookup of returning customer by mobile number
  useEffect(() => {
    if (!isCustomerModalOpen) return;
    const digits = customerPhone.replace(/\D/g, "");
    if (digits.length < 4) {
      setLookedUpCustomer(null);
      setCustomerLookupChecked(false);
      setCustomerLookupLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCustomerLookupLoading(true);
      try {
        const res = await fetch(
          `/api/erp/customers/lookup?phone=${encodeURIComponent(customerPhone.trim())}`,
          { signal: controller.signal }
        );
        if (res.ok) {
          const data = await res.json();
          setCustomerLookupChecked(true);
          if (data?.found && data.customer) {
            setLookedUpCustomer(data.customer);
            if (data.customer.name && !nameEditedManuallyRef.current) {
              setCustomerName(data.customer.name);
            }
          } else {
            setLookedUpCustomer(null);
          }
        }
      } catch (err: unknown) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          console.error("POS customer lookup failed:", err);
        }
      } finally {
        setCustomerLookupLoading(false);
      }
    }, 280);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [isCustomerModalOpen, customerPhone]);

  // Global Barcode Scanner Listener & Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Hotkey F2: Focus Search
      if (e.key === "F2") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      // Hotkey F4: Customer Select
      if (e.key === "F4") {
        e.preventDefault();
        openCustomerModal();
        return;
      }

      // Hotkey F8: Open Payment
      if (e.key === "F8") {
        e.preventDefault();
        if (cart.length > 0 && !isPaymentModalOpen && ensureCustomerPhoneForCheckout()) {
          setIsPaymentModalOpen(true);
        }
        return;
      }

      // Hotkey F9: Order History & Invoices
      if (e.key === "F9") {
        e.preventDefault();
        setIsHistoryModalOpen((prev) => !prev);
        return;
      }

      // Hotkey Escape: Close active modals
      if (e.key === "Escape") {
        setIsPaymentModalOpen(false);
        setIsSplitPaymentModalOpen(false);
        setIsHistoryModalOpen(false);
        setIsCustomerModalOpen((isOpen) => {
          if (isOpen) {
            setCustomerPhoneError(null);
            setCustomerName((curr) => (!curr.trim() ? (lookedUpCustomer?.name || orderChannel) : curr));
          }
          return false;
        });
        if (completedReceipt) setCompletedReceipt(null);
        return;
      }

      // Barcode Scanner Keystroke Interceptor
      // Scanners typically send keystrokes rapidly within 50ms per key, ending with Enter
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        // If typing inside an input, don't hijack unless it's an Enter key with a buffered code
        if (e.key === "Enter" && barcodeBufferRef.current.length >= 8) {
          const scannedCode = barcodeBufferRef.current.trim();
          handleBarcodeScanned(scannedCode);
          barcodeBufferRef.current = "";
          return;
        }
      } else {
        // Not in input: capture keystrokes into barcode buffer
        if (e.key === "Enter") {
          if (barcodeBufferRef.current.length >= 6) {
            handleBarcodeScanned(barcodeBufferRef.current.trim());
          }
          barcodeBufferRef.current = "";
        } else if (e.key.length === 1) {
          barcodeBufferRef.current += e.key;
          if (barcodeTimerRef.current) clearTimeout(barcodeTimerRef.current);
          barcodeTimerRef.current = setTimeout(() => {
            barcodeBufferRef.current = "";
          }, 300);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [catalog, cart, isPaymentModalOpen, completedReceipt, handleBarcodeScanned, openCustomerModal, orderChannel]);

  const updateQuantity = (itemId: string, delta: number) => {
    setCart((prev) => {
      return prev
        .map((line) => {
          if (line.item.id === itemId) {
            const newQty = line.quantity + delta;
            if (newQty > line.item.availableStock) {
              alert(`Cannot exceed available store stock (${line.item.availableStock} units).`);
              return line;
            }
            return newQty > 0 ? { ...line, quantity: newQty } : null;
          }
          return line;
        })
        .filter(Boolean) as CartLineItem[];
    });
  };

  const removeFromCart = (itemId: string) => {
    setCart((prev) => prev.filter((line) => line.item.id !== itemId));
  };

  const clearCart = () => {
    if (cart.length === 0) return;
    if (confirm("Are you sure you want to clear the current cart?")) {
      setCart([]);
      setDiscountValue("");
      setDiscountType("FIXED");
    }
  };

  // Totals calculation
  const subtotal = useMemo(() => {
    return cart.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  }, [cart]);

  const discountAmount = useMemo(() => {
    const num = parseFloat(discountValue);
    if (isNaN(num) || num <= 0) return 0;
    if (discountType === "PERCENT") {
      const calculated = (subtotal * num) / 100;
      return Number(Math.min(subtotal, Math.max(0, calculated)).toFixed(2));
    }
    return Number(Math.min(subtotal, Math.max(0, num)).toFixed(2));
  }, [discountType, discountValue, subtotal]);

  const discountPercentLabel = useMemo(() => {
    if (discountType === "PERCENT" && discountValue && Number(discountValue) > 0) {
      return `${discountValue}%`;
    }
    if (discountAmount > 0 && subtotal > 0) {
      return `${Math.round((discountAmount / subtotal) * 100)}%`;
    }
    return null;
  }, [discountType, discountValue, discountAmount, subtotal]);

  const taxAmount = useMemo(() => {
    const taxable = Math.max(0, subtotal - discountAmount);
    return Number(((taxable * storeContext.taxRate) / 100).toFixed(2));
  }, [subtotal, discountAmount, storeContext.taxRate]);

  const totalAmount = useMemo(() => {
    return Math.max(0, subtotal - discountAmount + taxAmount);
  }, [subtotal, discountAmount, taxAmount]);

  const changeDue = useMemo(() => {
    if (primaryPaymentMethod === "CASH" && cashTendered > totalAmount) {
      return cashTendered - totalAmount;
    }
    return 0;
  }, [primaryPaymentMethod, cashTendered, totalAmount]);

  // Split / Multiple Means calculations
  const totalSplitPaid = useMemo(() => {
    return splitPayments.reduce((sum, p) => sum + p.amount, 0);
  }, [splitPayments]);

  const splitRemainingBalance = useMemo(() => {
    const rem = totalAmount - totalSplitPaid;
    return rem > 0.001 ? Number(rem.toFixed(2)) : 0;
  }, [totalAmount, totalSplitPaid]);

  const splitChangeDue = useMemo(() => {
    const over = totalSplitPaid - totalAmount;
    return over > 0.001 ? Number(over.toFixed(2)) : 0;
  }, [totalAmount, totalSplitPaid]);

  const isSplitFullyPaid = useMemo(() => {
    return totalAmount > 0 && totalSplitPaid >= totalAmount - 0.02;
  }, [totalSplitPaid, totalAmount]);

  // Categories list
  const categories = useMemo(() => {
    const set = new Set<string>();
    catalog.forEach((item) => {
      if (item.categoryName) set.add(item.categoryName);
    });
    return Array.from(set);
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    return catalog.filter((item) => {
      const matchesSearch =
        !searchQuery ||
        item.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.barcode && item.barcode.includes(searchQuery));

      const matchesCat =
        selectedCategory === "all" || item.categoryName === selectedCategory;

      return matchesSearch && matchesCat;
    });
  }, [catalog, searchQuery, selectedCategory]);

  // Submit POS Sale
  const handleCompleteSale = async () => {
    if (cart.length === 0) return;
    if (!ensureCustomerPhoneForCheckout()) {
      setIsPaymentModalOpen(false);
      return;
    }

    try {
      setIsProcessing(true);

      const idempotencyKey = `POS-${storeContext.storeCode}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      const payments = [
        {
          method: primaryPaymentMethod,
          amount: totalAmount,
          reference: cardRef || null,
        },
      ];

      const payload = {
        idempotencyKey,
        items: cart.map((line) => ({
          productId: line.item.productId,
          variantId: line.item.variantId,
          name: line.item.name,
          variantName: line.item.variantName,
          sku: line.item.sku,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
        })),
        customerName,
        customerPhone: customerPhone || null,
        orderChannel,
        payments,
        discount: discountAmount,
        discountPercent: discountPercentLabel,
      };

      const res = await fetch("/api/erp/pos/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to complete sale");
      }

      // Success: show receipt modal, reset cart
      setCompletedReceipt(data.receipt);
      setCart([]);
      setDiscountValue("");
      setDiscountType("FIXED");
      setOrderChannel("Walk-in Customer");
      setCustomerName("Walk-in Customer");
      setCustomerPhone("");
      setCustomerPhoneError(null);
      setLookedUpCustomer(null);
      setCustomerLookupChecked(false);
      nameEditedManuallyRef.current = false;
      setCashTendered(0);
      setCardRef("");
      setIsPaymentModalOpen(false);

      // Refresh catalog stock
      loadCatalog(searchQuery);
    } catch (err: unknown) {
      alert(`POS Transaction Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // Open Pay by Multiple Means modal
  const openSplitPaymentModal = () => {
    setIsPaymentModalOpen(false);
    if (!ensureCustomerPhoneForCheckout()) return;
    setIsSplitPaymentModalOpen(true);
    if (splitPayments.length === 0) {
      setPartialAmount(totalAmount > 0 ? totalAmount.toFixed(2) : "");
      setPartialMethod("CASH");
    } else if (splitRemainingBalance > 0) {
      setPartialAmount(splitRemainingBalance.toFixed(2));
    }
  };

  // Record a partial subtransaction
  const handleAddSplitPayment = () => {
    const amt = Number(partialAmount);
    if (isNaN(amt) || amt <= 0) {
      alert("Please enter a valid partial amount greater than 0");
      return;
    }

    const newSubPayment: SplitSubPayment = {
      id: `split-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      method: partialMethod,
      amount: Number(amt.toFixed(2)),
      reference: partialRef.trim() || undefined,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const updatedPayments = [...splitPayments, newSubPayment];
    setSplitPayments(updatedPayments);

    const updatedTotalPaid = updatedPayments.reduce((s, p) => s + p.amount, 0);
    const updatedRemaining = Math.max(0, Number((totalAmount - updatedTotalPaid).toFixed(2)));

    setSplitFeedback(`✓ Recorded ${storeContext.currency} ${amt.toFixed(2)} via ${partialMethod}`);
    setTimeout(() => setSplitFeedback(null), 3500);

    if (updatedRemaining > 0) {
      setPartialAmount(updatedRemaining.toFixed(2));
      if (partialMethod === "CASH") {
        setPartialMethod("CARD");
      }
    } else {
      setPartialAmount("");
    }
    setPartialRef("");
  };

  // Remove a recorded subtransaction
  const handleRemoveSplitPayment = (id: string) => {
    const updated = splitPayments.filter((p) => p.id !== id);
    setSplitPayments(updated);
    const updatedTotalPaid = updated.reduce((s, p) => s + p.amount, 0);
    const updatedRemaining = Math.max(0, Number((totalAmount - updatedTotalPaid).toFixed(2)));
    if (updatedRemaining > 0) {
      setPartialAmount(updatedRemaining.toFixed(2));
    }
  };

  // Reset all recorded split payments
  const handleResetSplitPayments = () => {
    if (splitPayments.length === 0) return;
    if (confirm("Reset all partial payments recorded for this order?")) {
      setSplitPayments([]);
      setPartialAmount(totalAmount > 0 ? totalAmount.toFixed(2) : "");
      setPartialRef("");
      setSplitFeedback(null);
    }
  };

  // Finalize Split POS Sale & Print Receipt
  const handleCompleteSplitSale = async () => {
    if (cart.length === 0) {
      alert("Cart is empty");
      return;
    }
    if (!ensureCustomerPhoneForCheckout()) {
      setIsSplitPaymentModalOpen(false);
      return;
    }
    if (!isSplitFullyPaid) {
      alert(
        `Please complete payment before finalizing. Remaining balance: ${storeContext.currency} ${splitRemainingBalance.toFixed(2)}`
      );
      return;
    }

    try {
      setIsProcessing(true);
      const idempotencyKey = `POS-SPLIT-${storeContext.storeCode}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      const paymentsPayload = splitPayments.map((p) => ({
        method: p.method,
        amount: p.amount,
        reference: p.reference || null,
      }));

      const payload = {
        idempotencyKey,
        items: cart.map((line) => ({
          productId: line.item.productId,
          variantId: line.item.variantId,
          name: line.item.name,
          variantName: line.item.variantName,
          sku: line.item.sku,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
        })),
        customerName,
        customerPhone: customerPhone || null,
        orderChannel,
        payments: paymentsPayload,
        discount: discountAmount,
        discountPercent: discountPercentLabel,
      };

      const res = await fetch("/api/erp/pos/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to complete split sale");
      }

      // Success: show receipt modal, reset cart & split states
      setCompletedReceipt(data.receipt);
      setCart([]);
      setDiscountValue("");
      setDiscountType("FIXED");
      setOrderChannel("Walk-in Customer");
      setCustomerName("Walk-in Customer");
      setCustomerPhone("");
      setCustomerPhoneError(null);
      setLookedUpCustomer(null);
      setCustomerLookupChecked(false);
      nameEditedManuallyRef.current = false;
      setSplitPayments([]);
      setPartialAmount("");
      setPartialRef("");
      setIsSplitPaymentModalOpen(false);

      // Refresh catalog stock
      loadCatalog(searchQuery);
    } catch (err: unknown) {
      alert(`POS Split Transaction Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="h-[calc(100vh-6.5rem)] flex flex-col lg:flex-row gap-4 select-none">
      {/* LEFT AREA: Product Catalog & Fast Search (Flex 1) */}
      <div className="flex-1 flex flex-col bg-[#1c1c1c] border border-[#2a2a2a] rounded-[10px] p-4 min-w-0 overflow-hidden shadow-md">
        {/* Search Bar with Barcode Scanner Indicator */}
        <div className="flex items-center gap-2.5 pb-3 border-b border-[#2a2a2a]">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" size={16} />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search fragrance, SKU, or scan barcode (F2)..."
              className="w-full bg-[#262626] border border-[#383838] focus:border-[#faedcd] rounded-[6px] pl-10 pr-10 py-2.5 text-xs text-white placeholder-neutral-500 focus:outline-none transition-colors"
            />
            {searchQuery ? (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
              >
                <X size={14} />
              </button>
            ) : (
              <Barcode className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-500" size={16} />
            )}
          </div>

          <button
            onClick={() => loadCatalog(searchQuery)}
            className="px-3 py-2.5 bg-[#2a2a2a] hover:bg-[#333333] border border-[#3d3d3d] rounded-[6px] text-xs text-neutral-300 hover:text-white transition-colors cursor-pointer"
            title="Refresh Stock"
          >
            <RotateCcw size={14} />
          </button>

          {/* POS Order History & Reprint Invoices Button */}
          <button
            onClick={() => setIsHistoryModalOpen(true)}
            className="px-3.5 py-2.5 bg-[#222222] hover:bg-[#2c2c2c] border border-[#3a3a3a] hover:border-[#faedcd]/50 rounded-[6px] text-xs text-white font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
            title="View In-Store Sales History & Reprint Customer Invoices (F9)"
          >
            <History size={14} className="text-[#faedcd]" />
            <span>Order History</span>
            <span className="hidden md:inline px-1 py-0.2 rounded bg-[#333333] text-[9px] text-[#faedcd] font-mono">F9</span>
          </button>

          <a
            href="/erp/returns"
            className="px-3 py-2.5 bg-[#242424] hover:bg-[#2e2e2e] border border-[#383838] hover:border-amber-400/40 rounded-[6px] text-xs text-amber-300 font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title="Customer Returns & Exchanges Desk"
          >
            <RotateCcw size={13} className="text-amber-300" />
            <span className="hidden sm:inline">Returns Desk</span>
          </a>
        </div>

        {/* Category Pill Filters */}
        <div className="flex items-center gap-1.5 py-2.5 overflow-x-auto no-scrollbar border-b border-[#262626]">
          <button
            onClick={() => setSelectedCategory("all")}
            className={`px-3 py-1 rounded-[5px] text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
              selectedCategory === "all"
                ? "bg-[#faedcd] text-[#1c1c1c]"
                : "bg-[#242424] text-neutral-400 hover:text-white"
            }`}
          >
            All Fragrances ({catalog.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1 rounded-[5px] text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? "bg-[#faedcd] text-[#1c1c1c]"
                  : "bg-[#242424] text-neutral-400 hover:text-white"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Product Grid */}
        <div className="flex-1 overflow-y-auto pt-3 pr-1">
          {loading ? (
            <div className="h-full flex items-center justify-center text-neutral-500 text-xs">
              Loading in-store inventory...
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-neutral-500">
              <Barcode size={36} className="mb-2 opacity-50" />
              <span className="text-xs font-bold text-neutral-400">No matching fragrances found</span>
              <span className="text-[11px] mt-1">Try another search term or scan a physical bottle barcode</span>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {filteredCatalog.map((item) => {
                const isOutOfStock = item.availableStock <= 0;
                return (
                  <button
                    key={item.id}
                    onClick={() => addToCart(item)}
                    disabled={isOutOfStock}
                    className={`text-left p-2.5 rounded-[8px] border transition-all flex flex-col justify-between group cursor-pointer relative ${
                      isOutOfStock
                        ? "bg-[#181818] border-[#222222] opacity-50 cursor-not-allowed"
                        : "bg-[#222222] border-[#2f2f2f] hover:border-[#faedcd] hover:bg-[#282828] shadow-xs active:scale-[0.98]"
                    }`}
                  >
                    {/* Image & Stock Badge */}
                    <div className="relative w-full aspect-square bg-[#171717] rounded-[6px] overflow-hidden mb-2 flex items-center justify-center">
                      {item.imageUrl ? (
                        <Image
                          src={item.imageUrl}
                          alt={item.displayName}
                          fill
                          sizes="(max-width: 768px) 50vw, 25vw"
                          className="object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <Sparkles size={24} className="text-neutral-600" />
                      )}

                      {/* In-store Available Stock Badge */}
                      <span
                        className={`absolute top-1.5 right-1.5 text-[9px] font-mono font-black px-1.5 py-0.5 rounded shadow-xs ${
                          item.availableStock > 10
                            ? "bg-emerald-900/90 text-emerald-300 border border-emerald-700"
                            : item.availableStock > 0
                            ? "bg-amber-900/90 text-amber-300 border border-amber-700"
                            : "bg-red-900/90 text-red-300 border border-red-700"
                        }`}
                      >
                        {item.availableStock} in stock
                      </span>
                    </div>

                    {/* Title & SKU */}
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-white truncate leading-tight group-hover:text-[#faedcd] transition-colors">
                        {item.name}
                      </div>
                      {item.variantName && (
                        <span className="text-[10px] font-bold text-neutral-400 block truncate">
                          Size: {item.variantName}
                        </span>
                      )}
                      <span className="text-[9px] font-mono text-neutral-500 block truncate">
                        {item.sku}
                      </span>
                    </div>

                    {/* Price & Add Indicator */}
                    <div className="mt-2 pt-1.5 border-t border-[#2d2d2d] flex items-center justify-between">
                      <span className="text-xs font-black font-mono text-[#faedcd]">
                        {item.currency} {item.price.toFixed(2)}
                      </span>
                      <span className="w-5 h-5 rounded-full bg-[#faedcd]/10 text-[#faedcd] flex items-center justify-center group-hover:bg-[#faedcd] group-hover:text-[#1c1c1c] transition-colors">
                        <Plus size={12} />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT AREA: Cashier Cart, Customer & Checkout (Width: 380px) */}
      <div className="w-full lg:w-96 flex flex-col bg-[#1c1c1c] border border-[#2a2a2a] rounded-[10px] p-4 shadow-xl shrink-0">
        {/* Customer & Order Channel Header */}
        <div className="pb-3 border-b border-[#2a2a2a] space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                  orderChannel === "WhatsApp Order"
                    ? "bg-emerald-950/70 text-emerald-400 border border-emerald-800/60"
                    : orderChannel === "Online Order"
                    ? "bg-sky-950/70 text-sky-400 border border-sky-800/60"
                    : "bg-[#2a2a2a] text-[#faedcd]"
                }`}
              >
                {orderChannel === "WhatsApp Order" ? (
                  <MessageCircle size={14} />
                ) : orderChannel === "Online Order" ? (
                  <Globe size={14} />
                ) : (
                  <Store size={14} />
                )}
              </div>
              <div
                className="min-w-0 cursor-pointer group"
                onClick={() => openCustomerModal()}
                title="Click to enter customer mobile & name (F4)"
              >
                <span className="text-xs font-bold text-white group-hover:text-[#faedcd] transition-colors truncate block">
                  {customerName}
                </span>
                <span className="text-[10px] block truncate">
                  {customerPhone ? (
                    <span className="text-neutral-400">
                      {customerPhone}
                      {cashierName ? ` • Cashier: ${cashierName}` : ""}
                    </span>
                  ) : (
                    <span className="text-amber-400 font-semibold">
                      Mobile No. required • Tap (F4)
                    </span>
                  )}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openCustomerModal()}
              className="text-[10px] font-bold text-[#faedcd] hover:underline px-2 py-1 rounded bg-[#2a2a2a] hover:bg-[#333333] transition-colors cursor-pointer shrink-0"
            >
              Change (F4)
            </button>
          </div>

          {/* Quick Order Channel Switcher Pills */}
          <div className="grid grid-cols-3 gap-1 pt-1">
            <button
              type="button"
              onClick={() => {
                setOrderChannel("Walk-in Customer");
                if (customerName === "Online Order" || customerName === "WhatsApp Order") {
                  setCustomerName("Walk-in Customer");
                }
              }}
              className={`py-1 px-1.5 text-[10px] font-bold rounded flex items-center justify-center gap-1 transition-all cursor-pointer ${
                orderChannel === "Walk-in Customer"
                  ? "bg-[#faedcd] text-[#1c1c1c] shadow-xs"
                  : "bg-[#242424] text-neutral-400 hover:text-white border border-[#303030]"
              }`}
            >
              <Store size={11} />
              <span>Walk-in</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOrderChannel("WhatsApp Order");
                if (customerName === "Walk-in Customer" || customerName === "Online Order") {
                  setCustomerName("WhatsApp Order");
                }
              }}
              className={`py-1 px-1.5 text-[10px] font-bold rounded flex items-center justify-center gap-1 transition-all cursor-pointer ${
                orderChannel === "WhatsApp Order"
                  ? "bg-emerald-500 text-black shadow-xs font-black"
                  : "bg-[#242424] text-neutral-400 hover:text-white border border-[#303030]"
              }`}
            >
              <MessageCircle size={11} />
              <span>WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOrderChannel("Online Order");
                if (customerName === "Walk-in Customer" || customerName === "WhatsApp Order") {
                  setCustomerName("Online Order");
                }
              }}
              className={`py-1 px-1.5 text-[10px] font-bold rounded flex items-center justify-center gap-1 transition-all cursor-pointer ${
                orderChannel === "Online Order"
                  ? "bg-sky-500 text-black shadow-xs font-black"
                  : "bg-[#242424] text-neutral-400 hover:text-white border border-[#303030]"
              }`}
            >
              <Globe size={11} />
              <span>Online</span>
            </button>
          </div>
        </div>

        {/* Cart Item Rows */}
        <div className="flex-1 overflow-y-auto py-2 space-y-2">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-neutral-500">
              <ShoppingCart size={32} className="mb-2 opacity-30" />
              <span className="text-xs font-bold text-neutral-400">Register Cart is Empty</span>
              <span className="text-[11px] mt-1">Scan a bottle or tap an item from the left catalog</span>
            </div>
          ) : (
            cart.map((line) => (
              <div
                key={line.item.id}
                className="bg-[#242424] border border-[#303030] rounded-[6px] p-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">
                    {line.item.displayName}
                  </div>
                  <div className="text-[10px] font-mono text-neutral-400 flex items-center gap-1.5 mt-0.5">
                    <span>{line.item.currency} {line.unitPrice.toFixed(2)}</span>
                    <span>•</span>
                    <span className="text-[#faedcd] font-bold">
                      {line.item.currency} {(line.unitPrice * line.quantity).toFixed(2)}
                    </span>
                  </div>
                </div>

                {/* Quantity Buttons */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => updateQuantity(line.item.id, -1)}
                    className="w-6 h-6 rounded bg-[#2e2e2e] hover:bg-[#3a3a3a] text-neutral-300 flex items-center justify-center cursor-pointer"
                  >
                    <Minus size={11} />
                  </button>
                  <span className="w-6 text-center text-xs font-mono font-extrabold text-white">
                    {line.quantity}
                  </span>
                  <button
                    onClick={() => updateQuantity(line.item.id, 1)}
                    className="w-6 h-6 rounded bg-[#2e2e2e] hover:bg-[#3a3a3a] text-neutral-300 flex items-center justify-center cursor-pointer"
                  >
                    <Plus size={11} />
                  </button>
                  <button
                    onClick={() => removeFromCart(line.item.id)}
                    className="w-6 h-6 rounded bg-red-950/40 hover:bg-red-900/60 text-red-400 flex items-center justify-center ml-1 cursor-pointer"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Financial Totals & Actions */}
        <div className="pt-3 border-t border-[#2a2a2a] space-y-2 bg-[#1c1c1c]">
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-neutral-400">
              <span>Subtotal:</span>
              <span className="font-mono text-white">
                {storeContext.currency} {subtotal.toFixed(2)}
              </span>
            </div>

            {/* Custom Discount (Amount or Percentage) */}
            <div className="bg-[#181818] border border-[#2b2b2b] rounded-[6px] p-2 space-y-1.5 my-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-400 text-[11px] font-medium">Custom Discount:</span>
                <div className="inline-flex rounded bg-[#242424] p-0.5 border border-[#333333]">
                  <button
                    type="button"
                    onClick={() => setDiscountType("FIXED")}
                    className={`px-1.5 py-0.5 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                      discountType === "FIXED"
                        ? "bg-[#faedcd] text-[#1c1c1c]"
                        : "text-neutral-400 hover:text-white"
                    }`}
                  >
                    {storeContext.currency}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountType("PERCENT")}
                    className={`px-1.5 py-0.5 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                      discountType === "PERCENT"
                        ? "bg-[#faedcd] text-[#1c1c1c]"
                        : "text-neutral-400 hover:text-white"
                    }`}
                  >
                    %
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-neutral-500 font-mono text-[10px]">
                    {discountType === "FIXED" ? storeContext.currency : "%"}
                  </span>
                  <input
                    type="number"
                    min="0"
                    max={discountType === "PERCENT" ? "100" : String(subtotal)}
                    step={discountType === "PERCENT" ? "1" : "0.5"}
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    placeholder={discountType === "FIXED" ? "0.00" : "0%"}
                    className="w-full bg-[#121212] border border-[#333333] rounded px-2 pl-7 py-1 text-right text-xs font-mono text-white placeholder-neutral-600 focus:outline-hidden focus:border-[#faedcd]"
                  />
                </div>
                {discountType === "PERCENT" && (
                  <div className="flex items-center gap-1">
                    {[5, 10, 15, 20].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setDiscountValue(String(pct))}
                        className={`px-1.5 py-1 text-[10px] font-mono font-bold rounded border cursor-pointer ${
                          discountValue === String(pct)
                            ? "bg-[#faedcd] text-[#1c1c1c] border-[#faedcd]"
                            : "bg-[#202020] text-neutral-400 border-[#303030] hover:text-white"
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                )}
                {discountValue && (
                  <button
                    type="button"
                    onClick={() => setDiscountValue("")}
                    className="text-neutral-400 hover:text-rose-400 text-xs px-1 cursor-pointer"
                    title="Remove discount"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-400 font-medium">
                <span>
                  Discount {discountType === "PERCENT" && discountValue ? `(${discountValue}%)` : ""}:
                </span>
                <span className="font-mono">
                  -{storeContext.currency} {discountAmount.toFixed(2)}
                </span>
              </div>
            )}

            {storeContext.taxRate > 0 && (
              <div className="flex justify-between text-neutral-400">
                <span>VAT ({storeContext.taxRate}%):</span>
                <span className="font-mono text-white">
                  {storeContext.currency} {taxAmount.toFixed(2)}
                </span>
              </div>
            )}

            <div className="flex justify-between text-base font-black text-white pt-1 border-t border-[#2f2f2f]">
              <span>TOTAL:</span>
              <span className="font-mono text-[#faedcd]">
                {storeContext.currency} {totalAmount.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-1.5 pt-1">
            <div className="grid grid-cols-4 gap-2">
              <button
                onClick={clearCart}
                disabled={cart.length === 0}
                className="px-2 py-2.5 rounded-[6px] bg-[#292929] hover:bg-[#333333] text-neutral-400 hover:text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Clear
              </button>

              <button
                onClick={() => {
                  if (ensureCustomerPhoneForCheckout()) {
                    setIsPaymentModalOpen(true);
                  }
                }}
                disabled={cart.length === 0}
                className="col-span-3 py-2.5 rounded-[6px] bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c] font-black text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <CreditCard size={15} />
                <span>Charge {storeContext.currency} {totalAmount.toFixed(2)} (F8)</span>
              </button>
            </div>

            <button
              onClick={openSplitPaymentModal}
              disabled={cart.length === 0}
              className="w-full py-2 px-3 rounded-[6px] bg-[#222222] hover:bg-[#2a2a2a] border border-[#383838] hover:border-[#faedcd]/60 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Split size={14} className="text-[#faedcd]" />
              <span>Pay by Multiple Means (Split Cash & Card)</span>
              {splitPayments.length > 0 && (
                <span className="ml-1 px-1.5 py-0.5 rounded-full bg-[#faedcd] text-[#1c1c1c] text-[10px] font-mono font-black">
                  {splitPayments.length} paid
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* MODAL: Customer Selector (F4) */}
      {isCustomerModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#222222] border border-[#383838] rounded-[10px] w-full max-w-md p-5 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#303030] pb-2">
              <h3 className="text-sm font-black text-white">Select Customer &amp; Channel (F4)</h3>
              <button onClick={dismissCustomerModal} className="text-neutral-400 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3.5">
              {/* Order Channel Selector */}
              <div>
                <label className="text-[11px] font-bold text-neutral-400 block mb-1.5">
                  Order Channel / Source *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOrderChannel("Walk-in Customer");
                      if (
                        customerName === "Walk-in Customer" ||
                        customerName === "Online Order" ||
                        customerName === "WhatsApp Order"
                      ) {
                        setCustomerName("");
                      }
                    }}
                    className={`p-2.5 rounded-[8px] border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                      orderChannel === "Walk-in Customer"
                        ? "bg-[#faedcd]/15 border-[#faedcd] text-white"
                        : "bg-[#181818] border-[#303030] text-neutral-400 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Store size={14} className={orderChannel === "Walk-in Customer" ? "text-[#faedcd]" : ""} />
                      <span className="text-xs font-bold">Walk-in</span>
                    </div>
                    <span className="text-[10px] text-neutral-500 leading-tight">In-store counter</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOrderChannel("WhatsApp Order");
                      if (
                        customerName === "Walk-in Customer" ||
                        customerName === "Online Order" ||
                        customerName === "WhatsApp Order"
                      ) {
                        setCustomerName("");
                      }
                    }}
                    className={`p-2.5 rounded-[8px] border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                      orderChannel === "WhatsApp Order"
                        ? "bg-emerald-950/40 border-emerald-500 text-white"
                        : "bg-[#181818] border-[#303030] text-neutral-400 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <MessageCircle size={14} className={orderChannel === "WhatsApp Order" ? "text-emerald-400" : ""} />
                      <span className="text-xs font-bold">WhatsApp</span>
                    </div>
                    <span className="text-[10px] text-neutral-500 leading-tight">Chat booking</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOrderChannel("Online Order");
                      if (
                        customerName === "Walk-in Customer" ||
                        customerName === "Online Order" ||
                        customerName === "WhatsApp Order"
                      ) {
                        setCustomerName("");
                      }
                    }}
                    className={`p-2.5 rounded-[8px] border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                      orderChannel === "Online Order"
                        ? "bg-sky-950/40 border-sky-500 text-white"
                        : "bg-[#181818] border-[#303030] text-neutral-400 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Globe size={14} className={orderChannel === "Online Order" ? "text-sky-400" : ""} />
                      <span className="text-xs font-bold">Online</span>
                    </div>
                    <span className="text-[10px] text-neutral-500 leading-tight">Click &amp; Collect</span>
                  </button>
                </div>
              </div>

              {/* Compulsory Mobile Number First */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-neutral-300">
                    Mobile Number <span className="text-rose-400">*</span>
                  </label>
                  {customerLookupLoading && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-[#faedcd]">
                      <Loader2 size={11} className="animate-spin" />
                      <span>Searching customer...</span>
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Phone size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none" />
                  <input
                    type="tel"
                    autoFocus
                    required
                    value={customerPhone}
                    onChange={(e) => {
                      const nextPhone = e.target.value;
                      setCustomerPhone(nextPhone);
                      if (customerPhoneError) setCustomerPhoneError(null);
                      if (nextPhone.replace(/\D/g, "").length < 4) {
                        setLookedUpCustomer(null);
                        setCustomerLookupChecked(false);
                      }
                      nameEditedManuallyRef.current = false;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        saveCustomerModal();
                      }
                    }}
                    placeholder="+974 5500 1234"
                    className={`w-full bg-[#1c1c1c] border rounded-[6px] pl-8 pr-8 py-2 text-xs text-white placeholder-neutral-600 focus:outline-hidden ${
                      customerPhoneError
                        ? "border-rose-500 focus:border-rose-400"
                        : "border-[#333333] focus:border-[#faedcd]"
                    }`}
                  />
                  {customerPhone && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerPhone("");
                        setCustomerPhoneError(null);
                        setLookedUpCustomer(null);
                        setCustomerLookupChecked(false);
                        nameEditedManuallyRef.current = false;
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                      title="Clear Mobile Number"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                {customerPhoneError && (
                  <p className="text-[11px] text-rose-400 font-semibold mt-1">
                    {customerPhoneError}
                  </p>
                )}

                {/* Returning Customer Match Summary Card */}
                {lookedUpCustomer && (
                  <div className="mt-2 p-2.5 rounded-[7px] bg-emerald-950/35 border border-emerald-700/60 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                        <UserCheck size={13} />
                        <span>Returning Customer Found</span>
                      </span>
                      <span className="text-[10px] font-mono font-bold bg-emerald-900/70 text-emerald-200 px-2 py-0.5 rounded">
                        {lookedUpCustomer.ordersCount} {lookedUpCustomer.ordersCount === 1 ? "order" : "orders"} • {lookedUpCustomer.currency} {lookedUpCustomer.totalSpent.toFixed(2)}
                      </span>
                    </div>
                    <div className="text-neutral-200 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px]">
                      {lookedUpCustomer.name && (
                        <span>
                          Name: <strong className="text-white">{lookedUpCustomer.name}</strong>
                        </span>
                      )}
                      {lookedUpCustomer.email && (
                        <span className="text-neutral-400">{lookedUpCustomer.email}</span>
                      )}
                      {lookedUpCustomer.rewardPoints > 0 && (
                        <span className="text-[#faedcd] font-semibold">
                          {lookedUpCustomer.rewardPoints} pts
                        </span>
                      )}
                    </div>
                    {lookedUpCustomer.lastOrder && (
                      <div className="text-[10px] text-neutral-400 pt-1 border-t border-emerald-800/40 truncate">
                        Last order <span className="text-neutral-200 font-mono">#{lookedUpCustomer.lastOrder.orderNumber}</span>:{" "}
                        {lookedUpCustomer.lastOrder.itemsSummary || `${lookedUpCustomer.lastOrder.currency} ${lookedUpCustomer.lastOrder.total.toFixed(2)}`}
                      </div>
                    )}
                  </div>
                )}

                {!lookedUpCustomer &&
                  !customerLookupLoading &&
                  customerLookupChecked &&
                  customerPhone.replace(/\D/g, "").length >= 6 && (
                    <div className="mt-2 px-2.5 py-1.5 rounded-[6px] bg-[#181818] border border-[#303030] flex items-center gap-1.5 text-[10.5px] text-neutral-300">
                      <UserPlus size={12} className="text-[#faedcd] shrink-0" />
                      <span>New customer — name &amp; mobile number will be saved for next time.</span>
                    </div>
                  )}
              </div>

              {/* Customer Full Name Below Mobile Number */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-neutral-400">
                    Customer Full Name
                  </label>
                  {customerName && (
                    <button
                      type="button"
                      onClick={() => {
                        nameEditedManuallyRef.current = true;
                        setCustomerName("");
                      }}
                      className="text-[10px] text-neutral-400 hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={customerName}
                    onFocus={() => {
                      if (
                        customerName === "Walk-in Customer" ||
                        customerName === "Online Order" ||
                        customerName === "WhatsApp Order"
                      ) {
                        setCustomerName("");
                      }
                    }}
                    onChange={(e) => {
                      nameEditedManuallyRef.current = true;
                      setCustomerName(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        saveCustomerModal();
                      }
                    }}
                    placeholder={`e.g. Tariq Al-Kuwari (default: ${orderChannel})`}
                    className="w-full bg-[#1c1c1c] border border-[#333333] rounded-[6px] pl-3 pr-8 py-2 text-xs text-white placeholder-neutral-600 focus:outline-hidden focus:border-[#faedcd]"
                  />
                  {customerName && (
                    <button
                      type="button"
                      onClick={() => {
                        nameEditedManuallyRef.current = true;
                        setCustomerName("");
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                      title="Clear Name"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-[#303030]">
              <button
                type="button"
                onClick={() => {
                  setOrderChannel("Walk-in Customer");
                  setCustomerName("Walk-in Customer");
                  setCustomerPhone("");
                  setCustomerPhoneError(null);
                  setLookedUpCustomer(null);
                  setCustomerLookupChecked(false);
                  nameEditedManuallyRef.current = false;
                  setIsCustomerModalOpen(false);
                }}
                className="flex-1 py-2 rounded bg-[#2e2e2e] text-xs font-bold text-neutral-300 hover:text-white cursor-pointer"
              >
                Reset to Walk-in
              </button>
              <button
                type="button"
                onClick={saveCustomerModal}
                className="flex-1 py-2 rounded bg-[#faedcd] text-xs font-black text-[#1c1c1c] cursor-pointer hover:bg-[#ebd59f]"
              >
                Save Details
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Payment Tender (F8) */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#202020] border border-[#333333] rounded-[10px] w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#2d2d2d] pb-3">
              <div>
                <span className="text-[10px] font-mono text-[#faedcd] font-bold uppercase tracking-wider">
                  Checkout Settlement
                </span>
                <h3 className="text-base font-black text-white">Payment Method & Tender</h3>
              </div>
              <button onClick={() => setIsPaymentModalOpen(false)} className="text-neutral-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            {/* Total Amount Banner */}
            <div className="bg-[#181818] border border-[#2b2b2b] rounded-[8px] p-3.5 flex justify-between items-center">
              <div>
                <span className="text-[11px] text-neutral-400">Total Payable</span>
                <div className="text-2xl font-black font-mono text-[#faedcd]">
                  {storeContext.currency} {totalAmount.toFixed(2)}
                </div>
              </div>
              <div className="text-right text-[11px] text-neutral-400 flex flex-col items-end gap-1">
                <span>Items: {cart.reduce((s, l) => s + l.quantity, 0)} bottles</span>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      orderChannel === "WhatsApp Order"
                        ? "bg-emerald-950/60 text-emerald-400 border border-emerald-800/50"
                        : orderChannel === "Online Order"
                        ? "bg-sky-950/60 text-sky-400 border border-sky-800/50"
                        : "bg-[#252525] text-neutral-300 border border-[#383838]"
                    }`}
                  >
                    {orderChannel === "WhatsApp Order" && <MessageCircle size={10} />}
                    {orderChannel === "Online Order" && <Globe size={10} />}
                    {orderChannel === "Walk-in Customer" && <Store size={10} />}
                    {orderChannel}
                  </span>
                  <span className="text-white font-bold">{customerName}</span>
                </div>
              </div>
            </div>

            {/* Split Tender Banner Option */}
            <div className="bg-[#181818] border border-dashed border-[#444444] rounded-[8px] p-2.5 flex items-center justify-between">
              <div className="text-[11px] text-neutral-300 flex items-center gap-2">
                <Split size={15} className="text-[#faedcd]" />
                <span>Split payment across cash &amp; card?</span>
              </div>
              <button
                type="button"
                onClick={openSplitPaymentModal}
                className="px-2.5 py-1 rounded bg-[#2e2e2e] hover:bg-[#383838] text-[11px] font-bold text-[#faedcd] border border-[#444] hover:border-[#faedcd] transition-all cursor-pointer whitespace-nowrap"
              >
                Pay by Multiple Means →
              </button>
            </div>

            {/* Payment Method Selector */}
            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => setPrimaryPaymentMethod("CASH")}
                className={`p-3 rounded-[6px] border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  primaryPaymentMethod === "CASH"
                    ? "bg-[#faedcd]/15 border-[#faedcd] text-white"
                    : "bg-[#181818] border-[#2f2f2f] text-neutral-400 hover:text-white"
                }`}
              >
                <Banknote size={20} className={primaryPaymentMethod === "CASH" ? "text-[#faedcd]" : ""} />
                <span className="text-xs font-bold">Cash</span>
              </button>

              <button
                onClick={() => setPrimaryPaymentMethod("CARD")}
                className={`p-3 rounded-[6px] border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  primaryPaymentMethod === "CARD"
                    ? "bg-[#faedcd]/15 border-[#faedcd] text-white"
                    : "bg-[#181818] border-[#2f2f2f] text-neutral-400 hover:text-white"
                }`}
              >
                <CreditCard size={20} className={primaryPaymentMethod === "CARD" ? "text-[#faedcd]" : ""} />
                <span className="text-xs font-bold">Card / Terminal</span>
              </button>

              <button
                onClick={() => setPrimaryPaymentMethod("BENEFIT_PAY")}
                className={`p-3 rounded-[6px] border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  primaryPaymentMethod === "BENEFIT_PAY"
                    ? "bg-[#faedcd]/15 border-[#faedcd] text-white"
                    : "bg-[#181818] border-[#2f2f2f] text-neutral-400 hover:text-white"
                }`}
              >
                <Smartphone size={20} className={primaryPaymentMethod === "BENEFIT_PAY" ? "text-[#faedcd]" : ""} />
                <span className="text-xs font-bold">QR / App</span>
              </button>
            </div>

            {/* Cash Tender & Change Calculations */}
            {primaryPaymentMethod === "CASH" ? (
              <div className="space-y-2 bg-[#181818] border border-[#2b2b2b] rounded-[6px] p-3">
                <label className="text-xs font-bold text-neutral-300 block">Cash Received from Customer:</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={cashTendered || ""}
                    onChange={(e) => setCashTendered(Number(e.target.value))}
                    placeholder={`e.g. ${Math.ceil(totalAmount)}`}
                    className="w-full bg-[#222222] border border-[#333333] rounded-[5px] px-3 py-2 text-sm text-white font-mono font-bold"
                  />
                  <button
                    onClick={() => setCashTendered(totalAmount)}
                    className="px-3 py-2 bg-[#2d2d2d] hover:bg-[#383838] text-xs font-bold text-neutral-300 rounded whitespace-nowrap cursor-pointer"
                  >
                    Exact
                  </button>
                </div>

                {changeDue > 0 && (
                  <div className="flex justify-between items-center pt-2 text-xs border-t border-[#262626]">
                    <span className="text-neutral-400">Change Due to Customer:</span>
                    <strong className="text-emerald-400 font-mono text-sm font-bold">
                      {storeContext.currency} {changeDue.toFixed(2)}
                    </strong>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-[#181818] border border-[#2b2b2b] rounded-[6px] p-3 space-y-1">
                <label className="text-xs font-bold text-neutral-300 block">Card Approval / Auth Reference (Optional):</label>
                <input
                  type="text"
                  value={cardRef}
                  onChange={(e) => setCardRef(e.target.value)}
                  placeholder="e.g. QNB-AUTH-9842"
                  className="w-full bg-[#222222] border border-[#333333] rounded-[5px] px-3 py-2 text-xs text-white"
                />
              </div>
            )}

            {/* Discount Option */}
            <div className="bg-[#181818] border border-[#2b2b2b] rounded-[6px] p-2.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-300 font-bold">Apply Custom Discount:</span>
                <div className="inline-flex rounded bg-[#242424] p-0.5 border border-[#333333]">
                  <button
                    type="button"
                    onClick={() => setDiscountType("FIXED")}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                      discountType === "FIXED"
                        ? "bg-[#faedcd] text-[#1c1c1c]"
                        : "text-neutral-400 hover:text-white"
                    }`}
                  >
                    Flat ({storeContext.currency})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountType("PERCENT")}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                      discountType === "PERCENT"
                        ? "bg-[#faedcd] text-[#1c1c1c]"
                        : "text-neutral-400 hover:text-white"
                    }`}
                  >
                    Percent (%)
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-500 font-mono text-xs">
                    {discountType === "FIXED" ? storeContext.currency : "%"}
                  </span>
                  <input
                    type="number"
                    min="0"
                    max={discountType === "PERCENT" ? "100" : String(subtotal)}
                    step={discountType === "PERCENT" ? "1" : "0.5"}
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    placeholder={discountType === "FIXED" ? "0.00" : "0%"}
                    className="w-full bg-[#222222] border border-[#333333] rounded px-3 pl-8 py-1.5 text-right text-xs font-mono text-white placeholder-neutral-600 focus:outline-hidden focus:border-[#faedcd]"
                  />
                </div>
                {discountType === "PERCENT" && (
                  <div className="flex items-center gap-1">
                    {[5, 10, 15, 20].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setDiscountValue(String(pct))}
                        className={`px-2 py-1.5 text-[10px] font-mono font-bold rounded border cursor-pointer ${
                          discountValue === String(pct)
                            ? "bg-[#faedcd] text-[#1c1c1c] border-[#faedcd]"
                            : "bg-[#252525] text-neutral-400 border-[#383838] hover:text-white"
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                )}
                {discountValue && (
                  <button
                    type="button"
                    onClick={() => setDiscountValue("")}
                    className="px-2 py-1 text-xs text-neutral-400 hover:text-rose-400 hover:bg-[#252525] rounded border border-transparent hover:border-[#383838] cursor-pointer"
                    title="Remove discount"
                  >
                    Clear
                  </button>
                )}
              </div>

              {discountAmount > 0 && (
                <div className="flex justify-between items-center text-[11px] text-emerald-400 border-t border-[#262626] pt-1.5">
                  <span>
                    Discount Applied {discountType === "PERCENT" && discountValue ? `(${discountValue}%)` : ""}:
                  </span>
                  <span className="font-mono font-bold">
                    -{storeContext.currency} {discountAmount.toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            {/* Complete Sale Confirmation Button */}
            <div className="flex gap-2 pt-2 border-t border-[#2d2d2d]">
              <button
                onClick={() => setIsPaymentModalOpen(false)}
                className="py-2.5 px-4 rounded bg-[#2a2a2a] hover:bg-[#333333] text-xs font-bold text-neutral-300 cursor-pointer"
              >
                Back to Cart
              </button>
              <button
                onClick={handleCompleteSale}
                disabled={isProcessing}
                className="flex-1 py-2.5 rounded bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c] text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm disabled:opacity-50"
              >
                {isProcessing ? (
                  <span>Authorizing & Deducting Stock...</span>
                ) : (
                  <>
                    <CheckCircle2 size={16} />
                    <span>Confirm Sale & Print Receipt</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Pay by Multiple Means (Split Tender) */}
      {isSplitPaymentModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#202020] border border-[#383838] rounded-[12px] w-full max-w-2xl p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex justify-between items-center border-b border-[#2d2d2d] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-[#faedcd]/10 text-[#faedcd] border border-[#faedcd]/20">
                  <Split size={20} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-black text-white">Pay by Multiple Means</h3>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#faedcd]/20 text-[#faedcd] border border-[#faedcd]/30">
                      Split Tender
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400">
                    Settle order across cash, card, or multiple partial subtransactions
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsSplitPaymentModalOpen(false)}
                className="text-neutral-400 hover:text-white p-1 rounded hover:bg-neutral-800 transition-colors"
                title="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Financial Overview Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-[#181818] border border-[#2e2e2e] rounded-[8px] p-3">
                <div className="text-[10px] uppercase font-bold text-neutral-400">Total Payable</div>
                <div className="text-lg font-black font-mono text-[#faedcd] mt-0.5">
                  {storeContext.currency} {totalAmount.toFixed(2)}
                </div>
                <div className="text-[10px] text-neutral-400 truncate mt-0.5 flex items-center gap-1">
                  <span className="text-[#faedcd] font-bold">•</span>
                  <span className="text-neutral-300 font-medium">{orderChannel}</span>
                  <span className="text-neutral-500">({customerName})</span>
                </div>
              </div>

              <div className="bg-[#181818] border border-[#2e2e2e] rounded-[8px] p-3">
                <div className="text-[10px] uppercase font-bold text-neutral-400">Paid So Far</div>
                <div
                  className={`text-lg font-black font-mono mt-0.5 ${
                    totalSplitPaid > 0 ? "text-emerald-400" : "text-neutral-400"
                  }`}
                >
                  {storeContext.currency} {totalSplitPaid.toFixed(2)}
                </div>
                <div className="text-[10px] text-neutral-500 mt-0.5">
                  {splitPayments.length} payment{splitPayments.length === 1 ? "" : "s"}
                </div>
              </div>

              <div
                className={`rounded-[8px] p-3 border ${
                  splitRemainingBalance > 0
                    ? "bg-amber-950/20 border-amber-800/40"
                    : "bg-emerald-950/20 border-emerald-800/40"
                }`}
              >
                <div
                  className={`text-[10px] uppercase font-bold ${
                    splitRemainingBalance > 0 ? "text-amber-400" : "text-emerald-400"
                  }`}
                >
                  Remaining
                </div>
                <div
                  className={`text-lg font-black font-mono mt-0.5 ${
                    splitRemainingBalance > 0 ? "text-amber-300" : "text-emerald-400"
                  }`}
                >
                  {storeContext.currency} {splitRemainingBalance.toFixed(2)}
                </div>
                <div
                  className={`text-[10px] mt-0.5 ${
                    splitRemainingBalance > 0 ? "text-amber-500/80" : "text-emerald-500/80"
                  }`}
                >
                  {splitRemainingBalance > 0 ? "Needs settlement" : "Fully paid ✓"}
                </div>
              </div>

              <div className="bg-[#181818] border border-[#2e2e2e] rounded-[8px] p-3">
                <div className="text-[10px] uppercase font-bold text-neutral-400">Change Due</div>
                <div
                  className={`text-lg font-black font-mono mt-0.5 ${
                    splitChangeDue > 0 ? "text-cyan-400" : "text-neutral-500"
                  }`}
                >
                  {storeContext.currency} {splitChangeDue.toFixed(2)}
                </div>
                <div className="text-[10px] text-neutral-500 mt-0.5">
                  {splitChangeDue > 0 ? "Return cash" : "Exact"}
                </div>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-neutral-400 font-mono">
                <span>Settlement Progress</span>
                <span>
                  {Math.min(
                    100,
                    Math.round((totalSplitPaid / Math.max(1, totalAmount)) * 100)
                  )}
                  %
                </span>
              </div>
              <div className="w-full bg-[#181818] rounded-full h-2 overflow-hidden border border-[#2a2a2a]">
                <div
                  className={`h-full transition-all duration-300 ${
                    isSplitFullyPaid ? "bg-emerald-500" : "bg-[#faedcd]"
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      (totalSplitPaid / Math.max(1, totalAmount)) * 100
                    )}%`,
                  }}
                />
              </div>
            </div>

            {/* Recorded Subtransactions List */}
            <div className="space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-neutral-300">
                  Recorded Subtransactions ({splitPayments.length})
                </span>
                {splitPayments.length > 0 && (
                  <button
                    onClick={handleResetSplitPayments}
                    className="text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {splitPayments.length === 0 ? (
                <div className="bg-[#181818] border border-dashed border-[#333333] rounded-[8px] p-4 text-center text-xs text-neutral-400">
                  No partial payments recorded yet. Enter an amount below and select payment mode.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {splitPayments.map((p, idx) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between bg-[#181818] border border-[#2c2c2c] hover:border-[#383838] px-3 py-2 rounded-[6px] text-xs transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-neutral-500 text-[11px]">#{idx + 1}</span>
                        <div className="p-1 rounded bg-[#252525] text-neutral-300">
                          {p.method === "CASH" && <Banknote size={15} className="text-emerald-400" />}
                          {p.method === "CARD" && <CreditCard size={15} className="text-sky-400" />}
                          {p.method === "BENEFIT_PAY" && <Smartphone size={15} className="text-amber-400" />}
                        </div>
                        <div>
                          <span className="font-bold text-white uppercase">{p.method}</span>
                          {p.reference && (
                            <span className="ml-1.5 text-[11px] text-neutral-400 font-mono">
                              (Ref: {p.reference})
                            </span>
                          )}
                          <span className="ml-2 text-[10px] text-neutral-500">
                            {p.timestamp}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="font-mono font-bold text-white text-sm">
                          {storeContext.currency} {p.amount.toFixed(2)}
                        </span>
                        <button
                          onClick={() => handleRemoveSplitPayment(p.id)}
                          title="Remove subpayment"
                          className="text-neutral-500 hover:text-red-400 p-1 rounded hover:bg-neutral-800 transition-colors"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Success feedback notice */}
            {splitFeedback && (
              <div className="bg-emerald-950/50 border border-emerald-800/60 rounded-[6px] px-3 py-2 text-xs text-emerald-300 flex items-center gap-2 animate-in fade-in">
                <CheckCircle2 size={15} />
                <span>{splitFeedback}</span>
              </div>
            )}

            {/* Interactive Entry Panel */}
            {isSplitFullyPaid ? (
              <div className="bg-emerald-950/30 border border-emerald-800/50 rounded-[8px] p-4 text-center space-y-2">
                <div className="inline-flex p-2 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <CheckCircle2 size={24} />
                </div>
                <h4 className="text-sm font-black text-emerald-300">
                  Total Amount Covered! Order is Ready to be Placed
                </h4>
                <p className="text-xs text-neutral-300 max-w-md mx-auto">
                  All subtransactions have been recorded successfully. Click &quot;Confirm Sale &amp; Print Receipt&quot; below to finalize the transaction and deduct inventory.
                </p>
                {splitChangeDue > 0 && (
                  <div className="inline-block mt-1 px-3 py-1.5 rounded bg-emerald-900/60 border border-emerald-700 text-xs font-mono font-bold text-emerald-200">
                    Return Change in Cash: {storeContext.currency} {splitChangeDue.toFixed(2)}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-[#181818] border border-[#2b2b2b] rounded-[8px] p-4 space-y-3.5">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Add Subtransaction
                  </span>
                  <span className="text-[11px] text-amber-400 font-mono">
                    Remaining: {storeContext.currency} {splitRemainingBalance.toFixed(2)}
                  </span>
                </div>

                {/* Mode Selector */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPartialMethod("CASH")}
                    className={`p-2.5 rounded-[6px] border flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      partialMethod === "CASH"
                        ? "bg-[#faedcd]/15 border-[#faedcd] text-white"
                        : "bg-[#202020] border-[#303030] text-neutral-400 hover:text-white"
                    }`}
                  >
                    <Banknote size={16} className={partialMethod === "CASH" ? "text-[#faedcd]" : ""} />
                    <span className="text-xs font-bold">Cash</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPartialMethod("CARD")}
                    className={`p-2.5 rounded-[6px] border flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      partialMethod === "CARD"
                        ? "bg-[#faedcd]/15 border-[#faedcd] text-white"
                        : "bg-[#202020] border-[#303030] text-neutral-400 hover:text-white"
                    }`}
                  >
                    <CreditCard size={16} className={partialMethod === "CARD" ? "text-[#faedcd]" : ""} />
                    <span className="text-xs font-bold">Card / Terminal</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPartialMethod("BENEFIT_PAY")}
                    className={`p-2.5 rounded-[6px] border flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      partialMethod === "BENEFIT_PAY"
                        ? "bg-[#faedcd]/15 border-[#faedcd] text-white"
                        : "bg-[#202020] border-[#303030] text-neutral-400 hover:text-white"
                    }`}
                  >
                    <Smartphone size={16} className={partialMethod === "BENEFIT_PAY" ? "text-[#faedcd]" : ""} />
                    <span className="text-xs font-bold">QR / App</span>
                  </button>
                </div>

                {/* Amount input & Quick Chips */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-neutral-400 block">
                    Amount to Tender ({storeContext.currency}):
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 font-mono text-xs font-bold">
                        {storeContext.currency}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        value={partialAmount}
                        onChange={(e) => setPartialAmount(e.target.value)}
                        placeholder={splitRemainingBalance.toFixed(2)}
                        className="w-full bg-[#222222] border border-[#333333] rounded-[6px] pl-14 pr-3 py-2 text-sm text-white font-mono font-bold focus:border-[#faedcd] outline-none"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddSplitPayment();
                          }
                        }}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleAddSplitPayment}
                      disabled={!partialAmount || Number(partialAmount) <= 0}
                      className="px-4 py-2 bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c] font-black text-xs rounded-[6px] transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 whitespace-nowrap shadow-sm"
                    >
                      <Plus size={15} />
                      <span>Add Payment</span>
                    </button>
                  </div>

                  {/* Quick Tender Suggestions */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] text-neutral-500 font-bold uppercase">Quick:</span>
                    <button
                      type="button"
                      onClick={() => setPartialAmount(splitRemainingBalance.toFixed(2))}
                      className="px-2 py-0.5 rounded bg-[#242424] hover:bg-[#2e2e2e] text-[11px] font-mono text-[#faedcd] border border-[#333] transition-colors cursor-pointer"
                    >
                      Exact ({splitRemainingBalance.toFixed(2)})
                    </button>
                    {splitRemainingBalance > 50 && (
                      <button
                        type="button"
                        onClick={() => setPartialAmount("50.00")}
                        className="px-2 py-0.5 rounded bg-[#242424] hover:bg-[#2e2e2e] text-[11px] font-mono text-neutral-300 border border-[#333] transition-colors cursor-pointer"
                      >
                        50.00
                      </button>
                    )}
                    {splitRemainingBalance > 100 && (
                      <button
                        type="button"
                        onClick={() => setPartialAmount("100.00")}
                        className="px-2 py-0.5 rounded bg-[#242424] hover:bg-[#2e2e2e] text-[11px] font-mono text-neutral-300 border border-[#333] transition-colors cursor-pointer"
                      >
                        100.00
                      </button>
                    )}
                    {splitRemainingBalance > 200 && (
                      <button
                        type="button"
                        onClick={() => setPartialAmount("200.00")}
                        className="px-2 py-0.5 rounded bg-[#242424] hover:bg-[#2e2e2e] text-[11px] font-mono text-neutral-300 border border-[#333] transition-colors cursor-pointer"
                      >
                        200.00
                      </button>
                    )}
                    {splitRemainingBalance > 10 && (
                      <button
                        type="button"
                        onClick={() => setPartialAmount((splitRemainingBalance / 2).toFixed(2))}
                        className="px-2 py-0.5 rounded bg-[#242424] hover:bg-[#2e2e2e] text-[11px] font-mono text-neutral-300 border border-[#333] transition-colors cursor-pointer"
                      >
                        50% ({(splitRemainingBalance / 2).toFixed(2)})
                      </button>
                    )}
                  </div>
                </div>

                {/* Reference input for Card / QR */}
                {partialMethod !== "CASH" && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-neutral-400 block">
                      Auth / Approval Reference (Optional):
                    </label>
                    <input
                      type="text"
                      value={partialRef}
                      onChange={(e) => setPartialRef(e.target.value)}
                      placeholder="e.g. QNB-AUTH-8821"
                      className="w-full bg-[#222222] border border-[#333333] rounded-[6px] px-3 py-1.5 text-xs text-white placeholder-neutral-500 font-mono"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex gap-2 pt-2 border-t border-[#2d2d2d]">
              <button
                onClick={() => setIsSplitPaymentModalOpen(false)}
                className="py-2.5 px-4 rounded bg-[#2a2a2a] hover:bg-[#333333] text-xs font-bold text-neutral-300 cursor-pointer"
              >
                Close
              </button>

              <button
                onClick={handleCompleteSplitSale}
                disabled={!isSplitFullyPaid || isProcessing}
                className="flex-1 py-2.5 rounded bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c] text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isProcessing ? (
                  <span>Authorizing & Deducting Stock...</span>
                ) : isSplitFullyPaid ? (
                  <>
                    <CheckCircle2 size={16} />
                    <span>Confirm Sale & Print Receipt</span>
                  </>
                ) : (
                  <span>
                    Remaining Balance: {storeContext.currency} {splitRemainingBalance.toFixed(2)}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Completed Sale Invoice / Receipt View */}
      <ErpInvoiceModal
        receipt={completedReceipt}
        onClose={() => setCompletedReceipt(null)}
        title={
          <span className="flex items-center gap-1.5 text-emerald-400">
            <CheckCircle2 size={16} />
            <span>Sale Completed Successfully</span>
          </span>
        }
      />

      {/* MODAL: Order History & Past Invoices */}
      {isHistoryModalOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-xs flex items-center justify-center z-[150] p-4">
          <div className="bg-[#181818] border border-[#333333] rounded-[12px] w-full max-w-4xl p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <PosSalesHistoryView
              isModal={true}
              onClose={() => setIsHistoryModalOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
