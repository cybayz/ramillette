import { resolveAutoApplyOffer } from "@/lib/coupons/autoApply";
import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getSession } from "@/lib/auth/session";
import { CountryCode, getCountryConfig, isValidCountry, GiftWrapOption } from "@/lib/country/config";
import { resolveProductForCountry, resolveVariantForCountry } from "@/lib/country/productResolver";
import { getPaymentProvider } from "@/lib/services/payment";
import { getSmsProvider } from "@/lib/services/sms";
import { getEmailProvider } from "@/lib/services/email";
import {
  findOptimalFulfillmentStore,
  reserveStockForOrder,
  syncWebsiteStockForStoreItem,
} from "@/lib/inventory/inventoryService";
import { generatePickupCode, generateQrDataUrl } from "@/lib/services/qr";
import {
  calculateEarnedPoints,
  calculatePointsDiscount,
  verifyLoyaltyToken,
} from "@/lib/loyalty/loyaltyService";
import { createPayLaterPaymentLink } from "@/lib/services/paylater";
import {
  calculateDeliveryShipping,
  resolveNearestStoreDistance,
} from "@/lib/shipping/distanceDelivery";

export async function POST(request: Request) {
  try {
    const session = await getSession();

    if (!session || !session.userId) {
      return NextResponse.json(
        { error: "Please sign in or create an account to proceed with your order." },
        { status: 401 }
      );
    }

    const body = await request.json();

    const {
      customerName,
      customerEmail,
      customerPhone,
      addressLine1,
      addressLine2,
      area,
      city,
      selectedAddressId,
      saveAddress = false,
      customerLat,
      customerLng,
      country = "Qatar",
      countryCode: rawCountryCode,
      deliveryNotes,
      paymentMethod = "COD",
      couponCode,
      orderType = "DELIVERY", // "DELIVERY" | "PICKUP"
      pickupStoreId,
      pickupDate,
      pickupTimeSlot,
      isGift = false,
      giftMessage,
      hasGiftWrap = false,
      giftWrapOptionId,
      giftWrapName,
      items,
      pointsToRedeem = 0,
      loyaltyOtpToken,
    } = body;

    const isPickup = orderType === "PICKUP";

    // Resolve Country Code
    let targetCountryCode: CountryCode = "QA";
    if (isValidCountry(rawCountryCode)) {
      targetCountryCode = rawCountryCode;
    } else if (country.includes("Emirates") || country.includes("UAE") || country === "AE") {
      targetCountryCode = "AE";
    } else if (country.includes("Bahrain") || country === "BH") {
      targetCountryCode = "BH";
    }

    const countryConfig = getCountryConfig(targetCountryCode);

    // 1. Basic validation
    if (!customerName || !customerEmail || !customerPhone) {
      return NextResponse.json(
        { error: "Customer name, email, and phone number are required." },
        { status: 400 }
      );
    }

    if (!isPickup && !addressLine1) {
      return NextResponse.json(
        { error: "Delivery address is required for home delivery." },
        { status: 400 }
      );
    }

    let pickupStoreRecord: any = null;
    if (isPickup) {
      if (!pickupStoreId) {
        return NextResponse.json(
          { error: "Please select a boutique location for store pickup." },
          { status: 400 }
        );
      }

      pickupStoreRecord = await prisma.store.findUnique({
        where: { id: pickupStoreId },
        include: { region: true },
      });

      if (!pickupStoreRecord || !pickupStoreRecord.active) {
        return NextResponse.json(
          { error: "Selected pickup boutique is currently unavailable. Please choose another location." },
          { status: 400 }
        );
      }
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: "Shopping cart is empty." },
        { status: 400 }
      );
    }

    // 2. SERVER-SIDE PRICING & INVENTORY RECALCULATION PER COUNTRY
    let calculatedSubtotal = 0;
    const validatedOrderItems: {
      productId: string;
      variantId?: string;
      productName: string;
      variantName?: string;
      sku?: string;
      quantity: number;
      unitPrice: number;
      total: number;
    }[] = [];

    for (const item of items) {
      const product = await prisma.product.findUnique({
        where: { id: item.productId },
        include: {
          countries: true,
          variants: {
            include: { countries: true },
          },
        },
      });

      if (!product || !product.active) {
        return NextResponse.json(
          { error: `Product not found or unavailable: ${item.name || item.productId}` },
          { status: 400 }
        );
      }

      const resolvedProd = resolveProductForCountry(product, targetCountryCode);
      let unitPrice = resolvedProd.price;
      let variantName: string | undefined = undefined;
      let sku = product.sku || undefined;

      if (item.variantId) {
        const variant = product.variants.find((v) => v.id === item.variantId);
        if (!variant || !variant.active) {
          return NextResponse.json(
            { error: `Selected variant is no longer available for ${product.name}` },
            { status: 400 }
          );
        }

        const resolvedVar = resolveVariantForCountry(variant, targetCountryCode);
        if (resolvedVar.stock < item.quantity) {
          return NextResponse.json(
            {
              error: `Insufficient stock in ${countryConfig.name} for ${product.name} (${variant.name}). Only ${resolvedVar.stock} available.`,
            },
            { status: 400 }
          );
        }

        unitPrice = resolvedVar.price;
        variantName = variant.name;
        sku = variant.sku || sku;
      } else {
        if (resolvedProd.stock < item.quantity) {
          return NextResponse.json(
            {
              error: `Insufficient stock in ${countryConfig.name} for ${product.name}. Only ${resolvedProd.stock} available.`,
            },
            { status: 400 }
          );
        }
      }

      const lineTotal = unitPrice * item.quantity;
      calculatedSubtotal += lineTotal;

      validatedOrderItems.push({
        productId: product.id,
        variantId: item.variantId,
        productName: product.name,
        variantName,
        sku,
        quantity: item.quantity,
        unitPrice,
        total: lineTotal,
      });
    }

    // 3. Server-side Coupon & Auto-Apply Offer Recalculation
    let manualDiscountAmount = 0;
    let manualCouponId: string | null = null;

    if (couponCode && couponCode.trim()) {
      const coupon = await prisma.coupon.findUnique({
        where: { code: couponCode.trim().toUpperCase() },
      });

      if (
        coupon &&
        coupon.active &&
        coupon.type !== "BUY_X_GET_LOWEST_FREE" &&
        (!coupon.startsAt || new Date() >= coupon.startsAt) &&
        (!coupon.expiresAt || new Date() <= coupon.expiresAt) &&
        (!coupon.minimumOrder || calculatedSubtotal >= Number(coupon.minimumOrder)) &&
        (!coupon.usageLimit || coupon.usedCount < coupon.usageLimit)
      ) {
        manualCouponId = coupon.id;
        if (coupon.type === "PERCENTAGE") {
          manualDiscountAmount = (calculatedSubtotal * Number(coupon.value)) / 100;
          if (coupon.maximumDiscount) {
            manualDiscountAmount = Math.min(manualDiscountAmount, Number(coupon.maximumDiscount));
          }
        } else {
          manualDiscountAmount = Math.min(Number(coupon.value), calculatedSubtotal);
        }
      }
    }

    const now = new Date();
    const activeAutoOffersRaw = await prisma.coupon.findMany({
      where: {
        active: true,
        autoApply: true,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
      },
    });
    const eligibleAutoOffers = activeAutoOffersRaw
      .filter((c) => !c.usageLimit || c.usedCount < c.usageLimit)
      .map((c) => ({
        id: c.id,
        code: c.code,
        type: c.type,
        value: Number(c.value),
        minimumOrder: c.minimumOrder ? Number(c.minimumOrder) : null,
        maximumDiscount: c.maximumDiscount ? Number(c.maximumDiscount) : null,
        requiredQuantity: c.requiredQuantity ?? null,
        freeQuantity: c.freeQuantity ?? 1,
        repeatOffer: c.repeatOffer ?? true,
        includedProductIds: Array.isArray(c.includedProductIds) ? c.includedProductIds : [],
        excludedProductIds: Array.isArray(c.excludedProductIds) ? c.excludedProductIds : [],
        description: c.description || "",
      }));

    const autoResolved = resolveAutoApplyOffer(
      eligibleAutoOffers,
      calculatedSubtotal,
      validatedOrderItems.map((oi) => ({
        productId: oi.productId,
        quantity: oi.quantity,
        unitPrice: oi.unitPrice,
      }))
    );

    let discountAmount = manualDiscountAmount;
    let appliedCouponId: string | null = manualCouponId;
    let appliedAutoOfferNote = "";

    if (autoResolved.appliedOffer && autoResolved.discountAmount > manualDiscountAmount) {
      discountAmount = autoResolved.discountAmount;
      appliedCouponId = autoResolved.appliedOffer.id;
      appliedAutoOfferNote = `[Auto-Apply Offer: ${autoResolved.appliedOffer.code}]`;
    }

    // 4. Country-Specific Shipping & VAT Calculation (using DB settings if present)
    const dbCountry = await prisma.country.findUnique({
      where: { code: targetCountryCode },
    });

    const standardShippingFee = dbCountry
      ? Number(dbCountry.standardShippingFee)
      : countryConfig.standardShippingFee;
    const freeShippingThreshold = dbCountry
      ? Number(dbCountry.freeShippingThreshold)
      : countryConfig.freeShippingThreshold;
    const distanceDeliveryEnabled = Boolean(dbCountry?.distanceDeliveryEnabled);
    const freeDeliveryRadiusKm = dbCountry
      ? Number(dbCountry.freeDeliveryRadiusKm)
      : (countryConfig.freeDeliveryRadiusKm ?? 10);
    const outsideRadiusFreeThreshold = dbCountry
      ? Number(dbCountry.outsideRadiusFreeThreshold)
      : (countryConfig.outsideRadiusFreeThreshold ?? 200);
    const outsideRadiusShippingFee =
      dbCountry?.outsideRadiusShippingFee !== null &&
      dbCountry?.outsideRadiusShippingFee !== undefined
        ? Number(dbCountry.outsideRadiusShippingFee)
        : (countryConfig.outsideRadiusShippingFee ?? null);
    const taxRate = dbCountry
      ? Number(dbCountry.taxRate)
      : (targetCountryCode === "AE" ? 5.0 : targetCountryCode === "BH" ? 10.0 : 0.0);

    const parsedLat =
      typeof customerLat === "number" && Number.isFinite(customerLat)
        ? customerLat
        : null;
    const parsedLng =
      typeof customerLng === "number" && Number.isFinite(customerLng)
        ? customerLng
        : null;

    let resolvedDistanceKm: number | null = null;
    let nearestStoreByDistanceName: string | null = null;

    if (!isPickup && distanceDeliveryEnabled) {
      const hasStoreWithCoords = await prisma.store.count({
        where: {
          countryCode: targetCountryCode,
          active: true,
          deletedAt: null,
          isFulfillmentCenter: true,
          latitude: { not: null },
          longitude: { not: null },
        },
      });

      if (hasStoreWithCoords > 0) {
        if (parsedLat === null || parsedLng === null) {
          return NextResponse.json(
            {
              error:
                "Please pin your exact delivery location on the map so we can calculate delivery distance.",
            },
            { status: 400 }
          );
        }

        const distRes = await resolveNearestStoreDistance({
          countryCode: targetCountryCode,
          customerLat: parsedLat,
          customerLng: parsedLng,
        });
        if (distRes.found && distRes.distanceKm !== null) {
          resolvedDistanceKm = distRes.distanceKm;
          nearestStoreByDistanceName = distRes.nearestStoreName;
        }
      }
    }

    const shippingCalc = calculateDeliveryShipping({
      isPickup,
      subtotal: calculatedSubtotal,
      distanceKm: resolvedDistanceKm,
      countryConfig: {
        standardShippingFee,
        freeShippingThreshold,
        distanceDeliveryEnabled,
        freeDeliveryRadiusKm,
        outsideRadiusFreeThreshold,
        outsideRadiusShippingFee,
        distanceDeliverySlabs: dbCountry?.distanceDeliverySlabs ?? null,
      },
    });
    const shippingFee = shippingCalc.shippingFee;
    const allowGiftWrap = dbCountry?.allowGiftWrap ?? countryConfig.allowGiftWrap ?? true;

    // Resolve available gift wrap tiers from database or fallback defaults
    let availableGiftOptions: GiftWrapOption[] = [];
    if (dbCountry?.giftWrapOptions) {
      try {
        availableGiftOptions = typeof dbCountry.giftWrapOptions === "string"
          ? JSON.parse(dbCountry.giftWrapOptions)
          : (dbCountry.giftWrapOptions as any);
      } catch (e) {
        availableGiftOptions = [];
      }
    }
    if (!availableGiftOptions || !Array.isArray(availableGiftOptions) || availableGiftOptions.length === 0) {
      availableGiftOptions = countryConfig.giftWrapOptions || [];
    }

    const effectiveIsGift = Boolean(isGift && allowGiftWrap);
    let selectedWrapOpt: GiftWrapOption | undefined = undefined;
    if (effectiveIsGift && giftWrapOptionId) {
      selectedWrapOpt = availableGiftOptions.find((opt) => opt.id === giftWrapOptionId && opt.active !== false);
    }
    if (!selectedWrapOpt && effectiveIsGift && hasGiftWrap) {
      selectedWrapOpt = availableGiftOptions.find((opt) => opt.price > 0 && opt.active !== false) || {
        id: "paper-wrap",
        name: giftWrapName || "Classic Artisanal Paper Wrap",
        price: dbCountry?.giftWrapFee !== undefined ? Number(dbCountry.giftWrapFee) : (countryConfig.giftWrapFee ?? 25),
        description: "Signature gift wrap",
      };
    }

    const giftWrapAmount = (effectiveIsGift && selectedWrapOpt) ? Number(selectedWrapOpt.price || 0) : 0;
    const shouldApplyGiftWrap = Boolean(effectiveIsGift && selectedWrapOpt && giftWrapAmount > 0);
    const finalGiftWrapOptionId = effectiveIsGift && selectedWrapOpt ? selectedWrapOpt.id : null;
    const finalGiftWrapName = effectiveIsGift && selectedWrapOpt ? selectedWrapOpt.name : null;

    // 4b. Loyalty Program Calculation & OTP Verification
    const loyaltyEnabled = dbCountry?.loyaltyEnabled ?? countryConfig.loyaltyEnabled ?? true;
    const loyaltyEarnType = dbCountry?.loyaltyEarnType || countryConfig.loyaltyEarnType || "SPEND_RATIO";
    const loyaltyEarnValue = dbCountry ? Number(dbCountry.loyaltyEarnValue) : (countryConfig.loyaltyEarnValue ?? 100);
    const loyaltyPointValue = dbCountry ? Number(dbCountry.loyaltyPointValue) : (countryConfig.loyaltyPointValue ?? 0.10);
    const loyaltyMinRedeemPoints = dbCountry?.loyaltyMinRedeemPoints ?? countryConfig.loyaltyMinRedeemPoints ?? 10;

    let pointsDiscountAmount = 0;
    const requestedPoints = parseInt(String(pointsToRedeem || 0), 10);
    let validatedPointsToRedeem = 0;

    if (requestedPoints > 0) {
      if (!loyaltyEnabled) {
        return NextResponse.json(
          { error: "Loyalty rewards are currently unavailable for this country." },
          { status: 400 }
        );
      }

      if (!loyaltyOtpToken) {
        return NextResponse.json(
          { error: "OTP verification is required before redeeming loyalty points." },
          { status: 400 }
        );
      }

      const tokenCheck = await verifyLoyaltyToken(loyaltyOtpToken, session.userId);
      if (!tokenCheck.valid) {
        return NextResponse.json(
          { error: tokenCheck.error || "Loyalty OTP verification expired. Please verify again." },
          { status: 400 }
        );
      }

      const dbUser = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { rewardPoints: true },
      });

      if (!dbUser || dbUser.rewardPoints < requestedPoints) {
        return NextResponse.json(
          {
            error: `Insufficient loyalty points balance. You have ${dbUser?.rewardPoints || 0} points available.`,
          },
          { status: 400 }
        );
      }

      validatedPointsToRedeem = requestedPoints;
      const rawDiscount = calculatePointsDiscount(validatedPointsToRedeem, {
        loyaltyEnabled,
        loyaltyPointValue,
        currencyDecimals: countryConfig.currencyDecimals,
      });

      // Cap discount at remaining subtotal after coupon
      const remainingAfterCoupon = Math.max(0, calculatedSubtotal - discountAmount);
      pointsDiscountAmount = Math.min(rawDiscount, remainingAfterCoupon);
    }

    const netOrderValueForPoints = Math.max(0, calculatedSubtotal - discountAmount - pointsDiscountAmount);
    const orderPointsEarned = calculateEarnedPoints(netOrderValueForPoints, {
      loyaltyEnabled,
      loyaltyEarnType,
      loyaltyEarnValue,
    });

    const taxableAmount = Math.max(0, calculatedSubtotal - discountAmount - pointsDiscountAmount);
    const taxAmount = Number(((taxableAmount * taxRate) / 100).toFixed(countryConfig.currencyDecimals || 2));
    const finalTotal = Math.max(0, calculatedSubtotal - discountAmount - pointsDiscountAmount + shippingFee + giftWrapAmount + taxAmount);

    // 5. Generate Human-readable Unique Order Number (e.g. RAM-QA-2609-8472)
    const dateStr = new Date().toISOString().slice(2, 7).replace("-", "");
    let orderNumber = `RAM-${targetCountryCode}-${dateStr}-${Math.floor(1000 + Math.random() * 9000)}`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const taken = await prisma.order.findUnique({ where: { orderNumber }, select: { id: true } });
      if (!taken) break;
      orderNumber = `RAM-${targetCountryCode}-${dateStr}-${Math.floor(1000 + Math.random() * 9000)}`;
    }
    const pickupCode = isPickup ? generatePickupCode() : null;

    // 5a. Pre-generate PayLater payment link BEFORE committing an Order or deducting stock/points
    let paymentLinkUrl: string | null = null;
    if (paymentMethod === "PAYLATER") {
      try {
        const plConfig = await (await import("@/lib/services/paylater")).getPayLaterConfig();
        if (finalTotal < plConfig.minAmount) {
          return NextResponse.json(
            { error: `PayLater requires a minimum order value of ${plConfig.minAmount} ${countryConfig.currency}.` },
            { status: 400 }
          );
        }
        if (finalTotal > plConfig.maxAmount) {
          return NextResponse.json(
            { error: `PayLater maximum order limit is ${plConfig.maxAmount} ${countryConfig.currency}.` },
            { status: 400 }
          );
        }

        const origin = new URL(request.url).origin || "https://ramillette.com";
        const successUrl = `${origin}/checkout/success?orderNumber=${orderNumber}`;
        const failUrl = `${origin}/checkout?error=paylater_cancelled&orderNumber=${orderNumber}`;

        const plResult = await createPayLaterPaymentLink({
          orderId: orderNumber,
          amount: finalTotal,
          currency: countryConfig.currency,
          successRedirectUrl: successUrl,
          failRedirectUrl: failUrl,
          expiryMinutes: 60,
        });

        paymentLinkUrl = plResult.paymentLinkUrl;
      } catch (plErr: any) {
        console.error("[PayLater] Checkout generation error:", plErr);
        return NextResponse.json(
          { error: plErr.message || "Failed to initiate PayLater checkout. Please try another payment method." },
          { status: 400 }
        );
      }
    }

    // 5b. Smart Order Fulfillment Routing to Store
    const fulfillmentStore = isPickup && pickupStoreRecord
      ? { storeId: pickupStoreRecord.id, storeName: pickupStoreRecord.name }
      : await findOptimalFulfillmentStore({
          countryCode: targetCountryCode,
          cityName: city || null,
          areaName: area || null,
          customerLat: parsedLat,
          customerLng: parsedLng,
          items: validatedOrderItems.map((oi) => ({
            productId: oi.productId,
            variantId: oi.variantId,
            quantity: oi.quantity,
          })),
        });

    // Generate QR code Data URL for pickup verification
    let qrDataUrl: string | null = null;
    if (isPickup && pickupStoreRecord && pickupCode) {
      try {
        qrDataUrl = await generateQrDataUrl({
          orderNumber,
          pickupCode,
          storeCode: pickupStoreRecord.code,
          storeName: pickupStoreRecord.name,
          customerName,
          customerPhone,
          date: pickupDate ? String(pickupDate) : undefined,
        });
      } catch (qrErr) {
        console.warn("Failed to generate QR data URL:", qrErr);
      }
    }

    // 6. Database Transaction: Create Order, Deduct Country Stock, Increment Coupon
    const order = await prisma.$transaction(
      async (tx) => {
      const createdOrder = await tx.order.create({
        data: {
          userId: session?.userId || null,
          orderNumber,
          orderType: isPickup ? "PICKUP" : "DELIVERY",
          channel: "ONLINE",
          assignedStoreId: fulfillmentStore?.storeId || null,
          pickupStoreId: isPickup && pickupStoreRecord ? pickupStoreRecord.id : null,
          pickupDate: isPickup && pickupDate ? new Date(pickupDate) : null,
          pickupTimeSlot: isPickup ? (pickupTimeSlot || null) : null,
          pickupCode,
          idempotencyKey: `CHK-${orderNumber}`,
          status: paymentMethod === "PAYLATER" ? "PENDING" : "CONFIRMED",
          paymentStatus: paymentMethod === "ONLINE" || paymentMethod === "TABBY_TAMARA" || paymentMethod === "BENEFIT_PAY" ? "PAID" : "PENDING",
          fulfillmentStatus: "UNFULFILLED",
          customerName,
          customerEmail,
          customerPhone,
          shippingAddress: isPickup && pickupStoreRecord
            ? {
                orderType: "PICKUP",
                name: customerName,
                phone: customerPhone,
                storeId: pickupStoreRecord.id,
                storeCode: pickupStoreRecord.code,
                storeName: pickupStoreRecord.name,
                storeNameAr: pickupStoreRecord.nameAr || pickupStoreRecord.name,
                addressLine1: pickupStoreRecord.address || "Flagship Boutique",
                city: pickupStoreRecord.region?.name || city || countryConfig.defaultCity,
                country: countryConfig.name,
                countryCode: targetCountryCode,
                pickupDate: pickupDate || null,
                pickupTimeSlot: pickupTimeSlot || null,
              }
            : {
                orderType: "DELIVERY",
                name: customerName,
                phone: customerPhone,
                addressLine1: addressLine1 || "",
                addressLine2: addressLine2 || null,
                area: area || null,
                city: city || countryConfig.defaultCity,
                country: countryConfig.name,
                countryCode: targetCountryCode,
                latitude: parsedLat,
                longitude: parsedLng,
                distanceKm: shippingCalc.distanceKm,
                nearestStoreName: nearestStoreByDistanceName,
              },
          billingAddress: {
            name: customerName,
            addressLine1: isPickup ? (pickupStoreRecord?.address || "Flagship Boutique") : (addressLine1 || ""),
            city: isPickup ? (pickupStoreRecord?.region?.name || city || countryConfig.defaultCity) : (city || countryConfig.defaultCity),
            country: countryConfig.name,
          },
          deliveryNotes: deliveryNotes || null,
          adminNotes: appliedAutoOfferNote || null,
          isGift: effectiveIsGift,
          giftMessage: effectiveIsGift && giftMessage ? String(giftMessage).trim() : null,
          hasGiftWrap: shouldApplyGiftWrap,
          giftWrapOptionId: finalGiftWrapOptionId,
          giftWrapName: finalGiftWrapName,
          giftWrapFee: giftWrapAmount,
          subtotal: calculatedSubtotal,
          discount: discountAmount,
          pointsUsed: validatedPointsToRedeem,
          pointsDiscount: pointsDiscountAmount,
          pointsEarned: orderPointsEarned,
          shipping: shippingFee,
          deliveryDistanceKm: shippingCalc.distanceKm,
          shippingRuleApplied: shippingCalc.rule,
          tax: taxAmount,
          total: finalTotal,
          currency: countryConfig.currency,
          country: targetCountryCode,
          paymentMethod,
          items: {
            create: validatedOrderItems.map((oi) => ({
              productId: oi.productId,
              variantId: oi.variantId,
              productName: oi.productName,
              variantName: oi.variantName,
              sku: oi.sku,
              quantity: oi.quantity,
              unitPrice: oi.unitPrice,
              total: oi.total,
            })),
          },
        },
      });

      // Synchronize User Profile and Address from Order Details
      if (session?.userId) {
        const nameParts = customerName.trim().split(/\s+/);
        const firstName = nameParts[0] || "";
        const lastName = nameParts.slice(1).join(" ") || "";

        const currentUser = await tx.user.findUnique({
          where: { id: session.userId },
        });

        if (currentUser) {
          const profileUpdate: {
            firstName?: string;
            lastName?: string;
            phone?: string;
            email?: string;
          } = {};

          if (firstName && (!currentUser.firstName || currentUser.firstName.length === 0)) {
            profileUpdate.firstName = firstName;
          }
          if (lastName && (!currentUser.lastName || currentUser.lastName.length === 0)) {
            profileUpdate.lastName = lastName;
          }
          if (customerPhone && currentUser.phone !== customerPhone) {
            profileUpdate.phone = customerPhone;
          }

          // If current email is a synthetic placeholder (@ramillette.user), upgrade to valid customerEmail
          if (
            customerEmail &&
            !customerEmail.endsWith("@ramillette.user") &&
            currentUser.email.endsWith("@ramillette.user")
          ) {
            const normalizedNewEmail = customerEmail.trim().toLowerCase();
            const existingWithEmail = await tx.user.findUnique({
              where: { email: normalizedNewEmail },
            });
            if (!existingWithEmail || existingWithEmail.id === session.userId) {
              profileUpdate.email = normalizedNewEmail;
            }
          }

          if (Object.keys(profileUpdate).length > 0) {
            await tx.user.update({
              where: { id: session.userId },
              data: profileUpdate,
            });
          }

          // Save delivery address if requested (or auto-save first-ever address unless unchecked)
          if (!isPickup && addressLine1) {
            const existingAddressesCount = await tx.address.count({
              where: { userId: session.userId },
            });

            const isNewAddressFlow = !selectedAddressId || selectedAddressId === "new";
            const shouldSaveNew =
              isNewAddressFlow &&
              (Boolean(saveAddress) || (existingAddressesCount === 0 && saveAddress !== false));

            if (shouldSaveNew) {
              const duplicate = await tx.address.findFirst({
                where: {
                  userId: session.userId,
                  addressLine1: addressLine1.trim(),
                  city: (city || countryConfig.defaultCity).trim(),
                },
              });

              if (duplicate) {
                await tx.address.update({
                  where: { id: duplicate.id },
                  data: {
                    name: customerName,
                    phone: customerPhone,
                    addressLine2: addressLine2 || null,
                    area: area || null,
                    country: countryConfig.name,
                    ...(parsedLat !== null && parsedLng !== null
                      ? { latitude: parsedLat, longitude: parsedLng }
                      : {}),
                  },
                });
              } else {
                await tx.address.create({
                  data: {
                    userId: session.userId,
                    name: customerName,
                    phone: customerPhone,
                    addressLine1: addressLine1.trim(),
                    addressLine2: addressLine2 || null,
                    area: area || null,
                    city: (city || countryConfig.defaultCity).trim(),
                    country: countryConfig.name,
                    latitude: parsedLat,
                    longitude: parsedLng,
                    isDefault: existingAddressesCount === 0,
                  },
                });
              }
            } else if (
              selectedAddressId &&
              selectedAddressId !== "new" &&
              parsedLat !== null &&
              parsedLng !== null
            ) {
              // Persist GPS pin back onto the selected saved address so future checkouts keep it
              await tx.address.updateMany({
                where: { id: String(selectedAddressId), userId: session.userId },
                data: { latitude: parsedLat, longitude: parsedLng },
              });
            }
          }
        }

        // Apply Points Deduction if user redeemed points
        if (validatedPointsToRedeem > 0) {
          const debitedUser = await tx.user.update({
            where: { id: session.userId },
            data: {
              rewardPoints: { decrement: validatedPointsToRedeem },
            },
          });

          await tx.rewardPointTransaction.create({
            data: {
              userId: session.userId,
              orderId: createdOrder.id,
              points: -validatedPointsToRedeem,
              balanceAfter: debitedUser.rewardPoints,
              type: "REDEEMED",
              description: `Redeemed ${validatedPointsToRedeem} points for discount on order ${orderNumber}`,
              country: targetCountryCode,
            },
          });
        }

        // Credit Points Earned from this order
        if (orderPointsEarned > 0) {
          const creditedUser = await tx.user.update({
            where: { id: session.userId },
            data: {
              rewardPoints: { increment: orderPointsEarned },
            },
          });

          await tx.rewardPointTransaction.create({
            data: {
              userId: session.userId,
              orderId: createdOrder.id,
              points: orderPointsEarned,
              balanceAfter: creditedUser.rewardPoints,
              type: "EARNED",
              description: `Earned ${orderPointsEarned} points from order ${orderNumber}`,
              country: targetCountryCode,
            },
          });
        }
      }

      // Reserve stock in assigned physical store if store was resolved
      if (fulfillmentStore) {
        let reservedCount = 0;
        for (const item of validatedOrderItems) {
          try {
            await reserveStockForOrder(
              {
                storeId: fulfillmentStore.storeId,
                productId: item.productId,
                variantId: item.variantId,
                quantity: item.quantity,
                referenceId: orderNumber,
                performedById: session?.userId || null,
              },
              tx
            );
            reservedCount++;
          } catch (reserveErr) {
            console.warn("Store stock reservation fallback:", reserveErr);
          }
        }
        if (reservedCount > 0 && reservedCount === validatedOrderItems.length) {
          await tx.order.update({
            where: { id: createdOrder.id },
            data: { inventoryReservedAt: new Date() },
          });
        }
        // Sync website stock directly from active country stores after reserving
        for (const item of validatedOrderItems) {
          await syncWebsiteStockForStoreItem(
            fulfillmentStore.storeId,
            item.productId,
            item.variantId,
            tx
          );
        }
      } else {
        // Fallback: Deduct country warehouse stock or base stock when no physical store is assigned
        for (const item of validatedOrderItems) {
          if (item.variantId) {
            const existingVariantCountry = await tx.productVariantCountry.findUnique({
              where: {
                variantId_country: {
                  variantId: item.variantId,
                  country: targetCountryCode,
                },
              },
            });

            if (existingVariantCountry) {
              await tx.productVariantCountry.update({
                where: { id: existingVariantCountry.id },
                data: { stock: { decrement: item.quantity } },
              });
            } else {
              await tx.productVariant.update({
                where: { id: item.variantId },
                data: { stock: { decrement: item.quantity } },
              });
            }
          }

          const existingProductCountry = await tx.productCountry.findUnique({
            where: {
              productId_country: {
                productId: item.productId,
                country: targetCountryCode,
              },
            },
          });

          if (existingProductCountry) {
            await tx.productCountry.update({
              where: { id: existingProductCountry.id },
              data: { stock: { decrement: item.quantity } },
            });
          } else {
            await tx.product.update({
              where: { id: item.productId },
              data: { stock: { decrement: item.quantity } },
            });
          }
        }
      }

      // Increment coupon if applied
      if (appliedCouponId) {
        await tx.coupon.update({
          where: { id: appliedCouponId },
          data: { usedCount: { increment: 1 } },
        });
      }

        return createdOrder;
      },
      {
        maxWait: 15000,
        timeout: 30000,
      }
    );

    // 7. Payment Provider Abstraction per Country
    const paymentProvider = getPaymentProvider(targetCountryCode, paymentMethod);
    const paymentResult = await paymentProvider.initiatePayment({
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: finalTotal,
      currency: countryConfig.currency,
      country: targetCountryCode,
      customerName,
      customerEmail,
      customerPhone,
    });

    // 8. Asynchronous Notifications: SMS and Email per Country (Skip immediate confirmation for PayLater until paid via webhook)
    if (paymentMethod !== "PAYLATER") {
      try {
        const smsProvider = getSmsProvider(targetCountryCode);
        await smsProvider.sendOrderConfirmation({
          orderNumber: order.orderNumber,
          total: finalTotal,
          currency: countryConfig.currency,
          customerName,
          customerPhone,
          country: targetCountryCode,
        });

        const emailProvider = getEmailProvider(targetCountryCode);
        await emailProvider.sendOrderConfirmation({
          orderNumber: order.orderNumber,
          total: finalTotal,
          subtotal: calculatedSubtotal,
          shipping: shippingFee,
          discount: discountAmount,
          currency: countryConfig.currency,
          country: targetCountryCode,
          customerName,
          customerEmail,
          orderType: isPickup ? "PICKUP" : "DELIVERY",
          pickupStoreName: pickupStoreRecord?.name || null,
          pickupStoreAddress: pickupStoreRecord?.address || null,
          pickupStorePhone: pickupStoreRecord?.phone || null,
          pickupDate: pickupDate ? String(pickupDate) : null,
          pickupTimeSlot: pickupTimeSlot || null,
          pickupCode: pickupCode || null,
          qrCodeDataUrl: qrDataUrl || null,
          items: validatedOrderItems.map((vi) => ({
            name: vi.productName,
            variantName: vi.variantName,
            quantity: vi.quantity,
            unitPrice: vi.unitPrice,
            total: vi.total,
          })),
        });
      } catch (notifErr) {
        console.warn("Non-blocking notification error:", notifErr);
      }
    }

    return NextResponse.json({
      success: true,
      orderNumber: order.orderNumber,
      orderId: order.id,
      orderType: order.orderType,
      pickupCode,
      pickupDate: isPickup && pickupDate ? pickupDate : null,
      country: targetCountryCode,
      currency: countryConfig.currency,
      paymentResult,
      paymentLinkUrl,
    });
  } catch (error) {
    console.error("Checkout execution error:", error);
    return NextResponse.json(
      { error: "Failed to process checkout. Please try again." },
      { status: 500 }
    );
  }
}
