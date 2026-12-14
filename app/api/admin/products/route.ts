import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getSession, isAdminRole } from "@/lib/auth/session";
import { recordAuditLog } from "@/lib/audit/auditLogger";
import { seedStoreInventoryForProduct } from "@/lib/inventory/inventoryService";

function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w\-]+/g, "")
    .replace(/\-\-+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const products = await prisma.product.findMany({
      include: {
        category: true,
        images: { orderBy: { sortOrder: "asc" } },
        variants: true,
        countries: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ success: true, products });
  } catch (error) {
    console.error("Admin products fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch products" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json();
    const {
      name,
      nameAr,
      slug: customSlug,
      description,
      shortDescription,
      brand,
      categoryId,
      storeId,
      sku,
      basePrice,
      compareAtPrice,
      stock,
      active,
      featured,
      bestseller,
      newArrival,
      fragranceFamily,
      inspiredBy,
      topNotes,
      heartNotes,
      baseNotes,
      images,
      variants,
      countryPricing,
    } = body;

    if (!name || name.trim() === "") {
      return NextResponse.json(
        { error: "Product name is required" },
        { status: 400 }
      );
    }

    if (basePrice === undefined || isNaN(Number(basePrice))) {
      return NextResponse.json(
        { error: "Valid base price is required" },
        { status: 400 }
      );
    }

    // Determine unique slug
    let baseSlug = customSlug?.trim() ? slugify(customSlug) : slugify(name);
    if (!baseSlug) baseSlug = `perfume-${Date.now()}`;

    let slug = baseSlug;
    let count = 1;
    while (await prisma.product.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${count}`;
      count++;
    }

    const createdProduct = await prisma.$transaction(async (tx) => {
      // 1. Create product
      const p = await tx.product.create({
        data: {
          name: name.trim(),
          nameAr: nameAr?.trim() || null,
          slug,
          description: description?.trim() || "",
          shortDescription: shortDescription?.trim() || null,
          brand: brand?.trim() || "Ramillette",
          categoryId: categoryId || null,
          sku: sku?.trim() || null,
          basePrice: Number(basePrice),
          compareAtPrice: compareAtPrice ? Number(compareAtPrice) : null,
          stock: stock !== undefined ? Number(stock) : 100,
          active: active !== undefined ? Boolean(active) : true,
          featured: Boolean(featured),
          bestseller: Boolean(bestseller),
          newArrival: Boolean(newArrival),
          fragranceFamily: fragranceFamily?.trim() || null,
          inspiredBy: inspiredBy?.trim() || null,
          topNotes: topNotes?.trim() || null,
          heartNotes: heartNotes?.trim() || null,
          baseNotes: baseNotes?.trim() || null,
        },
      });

      // 2. Create images
      if (images && Array.isArray(images) && images.length > 0) {
        const imageRecords = images
          .filter((img) => img.url && typeof img.url === "string" && img.url.trim())
          .map((img, idx) => ({
            productId: p.id,
            url: img.url.trim(),
            alt: img.alt?.trim() || p.name,
            sortOrder: img.sortOrder !== undefined ? Number(img.sortOrder) : idx,
          }));

        if (imageRecords.length > 0) {
          await tx.productImage.createMany({
            data: imageRecords,
          });
        }
      }

      // 3. Create variants
      const createdVariants: Array<{
        id: string;
        price: number;
        compareAtPrice: number | null;
        stock: number;
        active: boolean;
      }> = [];

      if (variants && Array.isArray(variants) && variants.length > 0) {
        for (const v of variants) {
          if (!v.name || !v.name.trim()) continue;
          const vStock = v.stock !== undefined ? Number(v.stock) : 50;
          const vPrice = Number(v.price) || Number(basePrice);
          const vCompare = v.compareAtPrice ? Number(v.compareAtPrice) : null;
          const vActive = v.active !== undefined ? Boolean(v.active) : true;

          const createdVar = await tx.productVariant.create({
            data: {
              productId: p.id,
              name: v.name.trim(),
              sku: v.sku?.trim() || null,
              price: vPrice,
              compareAtPrice: vCompare,
              stock: vStock,
              active: vActive,
            },
          });

          createdVariants.push({
            id: createdVar.id,
            price: vPrice,
            compareAtPrice: vCompare,
            stock: vStock,
            active: vActive,
          });
        }
      }

      // 4. Auto-populate country pricing
      const activeCountries = await tx.country.findMany({
        where: { active: true },
      });

      const computedMasterStock =
        createdVariants.length > 0
          ? createdVariants.reduce((sum, v) => sum + v.stock, 0)
          : stock !== undefined
            ? Number(stock)
            : 100;

      for (const country of activeCountries) {
        const customPrice = countryPricing?.find(
          (cp: any) => cp.country?.toUpperCase() === country.code
        );

        let finalPrice = Number(basePrice);
        let finalCompare = compareAtPrice ? Number(compareAtPrice) : null;
        let finalStock = computedMasterStock;
        let isActive = true;

        if (customPrice) {
          finalPrice = Number(customPrice.price) || finalPrice;
          finalCompare = customPrice.compareAtPrice
            ? Number(customPrice.compareAtPrice)
            : null;
          isActive = customPrice.active !== undefined ? Boolean(customPrice.active) : true;
        } else {
          // Calculate price using exchange rate
          const rate = Number(country.exchangeRate) || 1.0;
          finalPrice = Math.round(Number(basePrice) * rate * 100) / 100;
          if (compareAtPrice) {
            finalCompare = Math.round(Number(compareAtPrice) * rate * 100) / 100;
          }
        }

        await tx.productCountry.create({
          data: {
            productId: p.id,
            country: country.code,
            price: finalPrice,
            compareAtPrice: finalCompare,
            stock: finalStock,
            active: isActive,
          },
        });
      }

      // 5. Link product & variants to selected Store (and seed 0 across other active branches)
      await seedStoreInventoryForProduct(
        {
          storeId: storeId || null,
          productId: p.id,
          productName: p.name,
          productStock: computedMasterStock,
          variants: createdVariants,
          performedById: session.userId,
          syncExistingTarget: true,
        },
        tx
      );

      const refreshed = await tx.product.findUnique({ where: { id: p.id } });
      return refreshed || p;
    });

    await recordAuditLog({
      userId: session.userId,
      userEmail: session.email,
      userName: session.name || session.email,
      action: "PRODUCT_CREATE",
      entity: "PRODUCT",
      entityId: createdProduct.id,
      summary: `Created new fragrance "${createdProduct.name}" (SKU: ${createdProduct.sku || "N/A"}) with price QAR ${createdProduct.basePrice}`,
      newValue: {
        id: createdProduct.id,
        name: createdProduct.name,
        slug: createdProduct.slug,
        sku: createdProduct.sku,
        basePrice: createdProduct.basePrice,
        stock: createdProduct.stock,
        brand: createdProduct.brand,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Fragrance added successfully",
      product: createdProduct,
    });
  } catch (error: any) {
    console.error("Admin create product error:", error);
    if (error.code === "P2002") {
      return NextResponse.json(
        { error: "A product with this SKU or slug already exists." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: "Failed to create product" },
      { status: 500 }
    );
  }
}
