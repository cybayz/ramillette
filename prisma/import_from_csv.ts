import { PrismaClient } from "@prisma/client";
import fs from "fs";
import path from "path";

const prisma = new PrismaClient();

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function parseCsv(content: string): Record<string, string>[] {
  const lines = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim().split("\n");
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const values = parseCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = (values[idx] ?? "").trim();
    });
    rows.push(row);
  }
  return rows;
}

function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function computeCountryPrice(qarPrice: number, countryCode: string, exchangeRate: number): number {
  if (countryCode === "QA") return qarPrice;
  if (countryCode === "BH") return Number((qarPrice * exchangeRate).toFixed(3));
  return Math.round(qarPrice * exchangeRate);
}

const IMAGE_OVERRIDES: Record<string, string> = {
  "dylan-blue-pour-homme": "dylan-blue.png",
};

const FEATURED_SLUGS = new Set([
  "baccarat-rouge-540",
  "sauvage",
  "aventus",
  "imagination",
  "megamire",
  "bin-shaikh",
  "delina",
  "oud-maraccuja",
  "grand-soir",
]);

const BESTSELLER_SLUGS = new Set([
  "sauvage",
  "marj",
  "oud-rose",
  "oud-maraccuja",
  "oud-lavender",
  "baccarat-rouge-540",
  "aventus",
  "hawas-for-him",
  "khamra",
  "delina",
  "good-girl",
  "tobaco-vanilla",
]);

const NEW_ARRIVAL_SLUGS = new Set([
  "oud-maraccuja",
  "megamire",
  "imagination",
  "grand-soir",
  "guidance",
  "decision",
  "khamra-qahwa",
  "oud-for-greatness",
  "outlands",
  "purpose-50",
]);

async function updatePricesOnly(rows: Record<string, string>[]) {
  const countries = await prisma.country.findMany({ where: { active: true } });
  let updatedProducts = 0;

  for (const row of rows) {
    const materialId = row["Material ID"].trim();
    const price30 = Math.round(Number(row["30 mL retail (QAR)"]));
    const price50 = Math.round(Number(row["50 mL retail (QAR)"]));
    const price100 = Math.round(Number(row["100 mL retail (QAR)"]));
    const variantPrices: Record<string, number> = {
      "30ml": price30,
      "50ml": price50,
      "100ml": price100,
    };
    const minPrice = Math.min(price30, price50, price100);

    const product = await prisma.product.findUnique({
      where: { sku: materialId },
      include: { variants: true },
    });
    if (!product) {
      throw new Error(`Product with SKU ${materialId} not found in database`);
    }

    await prisma.product.update({
      where: { id: product.id },
      data: { basePrice: minPrice },
    });

    for (const c of countries) {
      const rate = parseFloat(c.exchangeRate.toString()) || 1.0;
      const localPrice = computeCountryPrice(minPrice, c.code, rate);
      await prisma.productCountry.updateMany({
        where: { productId: product.id, country: c.code },
        data: { price: localPrice },
      });
    }

    for (const v of product.variants) {
      const vPrice = variantPrices[v.name];
      if (!vPrice) continue;
      await prisma.productVariant.update({
        where: { id: v.id },
        data: { price: vPrice },
      });
      for (const c of countries) {
        const rate = parseFloat(c.exchangeRate.toString()) || 1.0;
        const localPrice = computeCountryPrice(vPrice, c.code, rate);
        await prisma.productVariantCountry.updateMany({
          where: { variantId: v.id, country: c.code },
          data: { price: localPrice },
        });
      }
    }

    updatedProducts++;
  }

  console.log(`Updated rounded whole-number prices for ${updatedProducts} products in place.`);
}

async function main() {
  const pricesOnly = process.argv.includes("--prices-only");
  const csvPath = path.join(__dirname, "products_import.csv");
  if (!fs.existsSync(csvPath)) {
    throw new Error(`CSV file not found at ${csvPath}`);
  }

  const uploadDir = path.join(process.cwd(), "public", "uploads", "products");
  const rows = parseCsv(fs.readFileSync(csvPath, "utf-8"));
  console.log(`Loaded ${rows.length} products from ${csvPath}`);

  if (rows.length === 0) {
    throw new Error("CSV has 0 product rows. Aborting before clearing database.");
  }

  if (pricesOnly) {
    await updatePricesOnly(rows);
    await prisma.$disconnect();
    return;
  }

  // Verify every product image exists locally in public/uploads/products before clearing DB
  for (const row of rows) {
    const name = row["Product name"];
    const slug = slugify(name);
    const imgFilename = IMAGE_OVERRIDES[slug] || `${slug}.png`;
    const fullImgPath = path.join(uploadDir, imgFilename);
    if (!fs.existsSync(fullImgPath)) {
      throw new Error(`Missing product image file: ${fullImgPath} for ${row["Material ID"]} (${name})`);
    }
  }
  console.log(`Verified all ${rows.length} product images exist in ${uploadDir}.`);

  // 1. Clear all existing orders, order history, inventory history, and products
  console.log("Clearing all existing order history, inventory records, and products...");
  await prisma.orderReturnItem.deleteMany();
  await prisma.orderReturn.deleteMany();
  await prisma.posPayment.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.rewardPointTransaction.deleteMany({ where: { orderId: { not: null } } });
  await prisma.order.deleteMany();
  await prisma.cartItem.deleteMany();
  await prisma.cart.deleteMany();
  await prisma.wishlist.deleteMany();
  await prisma.review.deleteMany();
  await prisma.stockTransferItem.deleteMany();
  await prisma.stockTransfer.deleteMany();
  await prisma.purchaseOrderItem.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  await prisma.inventoryTransaction.deleteMany();
  await prisma.storeInventory.deleteMany();
  await prisma.productVariantCountry.deleteMany();
  await prisma.productVariant.deleteMany();
  await prisma.productCountry.deleteMany();
  await prisma.productImage.deleteMany();
  await prisma.product.deleteMany();
  await prisma.coupon.updateMany({ data: { usedCount: 0 } });
  console.log("Database cleared of all products and order history.");

  // 2. Ensure "inspired" category exists
  const inspiredCategory = await prisma.category.upsert({
    where: { slug: "inspired" },
    create: {
      name: "Inspired",
      slug: "inspired",
      description: "Designer-inspired luxury fragrances with intense longevity and sillage",
      sortOrder: 2,
      active: true,
    },
    update: {},
  });

  const countries = await prisma.country.findMany({ where: { active: true } });
  const stores = await prisma.store.findMany({ where: { active: true } });

  const allStoreInventories: {
    storeId: string;
    productId: string;
    variantId: string | null;
    quantity: number;
    availableQuantity: number;
    reservedQuantity: number;
    damagedQuantity: number;
    lowStockThreshold: number;
  }[] = [];

  let count = 0;

  for (const row of rows) {
    const materialId = row["Material ID"].trim();
    const name = row["Product name"].trim();
    const slug = slugify(name);

    const price30 = Math.round(Number(row["30 mL retail (QAR)"]));
    const stock30 = parseInt(row["30 mL stock"], 10) || 15;
    const price50 = Math.round(Number(row["50 mL retail (QAR)"]));
    const stock50 = parseInt(row["50 mL stock"], 10) || 15;
    const price100 = Math.round(Number(row["100 mL retail (QAR)"]));
    const stock100 = parseInt(row["100 mL stock"], 10) || 15;

    const variantsData = [
      { name: "30ml", price: price30, stock: stock30 },
      { name: "50ml", price: price50, stock: stock50 },
      { name: "100ml", price: price100, stock: stock100 },
    ].filter((v) => !isNaN(v.price) && v.price > 0);

    if (variantsData.length === 0) {
      throw new Error(`No valid variants found for ${materialId} (${name})`);
    }

    const minPrice = Math.min(...variantsData.map((v) => v.price));
    const totalStock = variantsData.reduce((sum, v) => sum + v.stock, 0);

    const topNotes = row["Top notes"] || null;
    const heartNotes = row["Middle notes"] || null;
    const baseNotes = row["Base notes"] || null;
    const fragranceFamily = row["Fragrance type"] || null;
    const audienceCategory = row["Category"] || "";
    const description = row["Description"] || `${name} luxury eau de parfum by Ramillette.`;
    const shortDescription = [audienceCategory, fragranceFamily].filter(Boolean).join(" • ")
      ? `${name} — ${[audienceCategory, fragranceFamily].filter(Boolean).join(" • ")} fragrance by Ramillette.`
      : `${name} luxury parfum by Ramillette.`;

    const imgFilename = IMAGE_OVERRIDES[slug] || `${slug}.png`;
    const imageUrl = `/api/uploads/products/${imgFilename}`;

    const createdProduct = await prisma.product.create({
      data: {
        name,
        slug,
        sku: materialId,
        description,
        shortDescription,
        brand: "Ramillette",
        categoryId: inspiredCategory.id,
        basePrice: minPrice,
        compareAtPrice: null,
        stock: totalStock,
        active: true,
        featured: FEATURED_SLUGS.has(slug),
        bestseller: BESTSELLER_SLUGS.has(slug),
        newArrival: NEW_ARRIVAL_SLUGS.has(slug),
        topNotes,
        heartNotes,
        baseNotes,
        fragranceFamily,
        images: {
          create: [
            {
              url: imageUrl,
              alt: `${name} - Ramillette Perfumes`,
              sortOrder: 0,
            },
          ],
        },
        countries: {
          createMany: {
            data: countries.map((c) => {
              const rate = parseFloat(c.exchangeRate.toString()) || 1.0;
              const localPrice = computeCountryPrice(minPrice, c.code, rate);
              return {
                country: c.code,
                price: localPrice,
                compareAtPrice: null,
                stock: totalStock,
                active: true,
              };
            }),
          },
        },
        variants: {
          create: variantsData.map((v) => ({
            name: v.name,
            sku: `${materialId}-${v.name.toUpperCase()}`,
            price: v.price,
            compareAtPrice: null,
            stock: v.stock,
            active: true,
            countries: {
              createMany: {
                data: countries.map((c) => {
                  const rate = parseFloat(c.exchangeRate.toString()) || 1.0;
                  const localPrice = computeCountryPrice(v.price, c.code, rate);
                  return {
                    country: c.code,
                    price: localPrice,
                    compareAtPrice: null,
                    stock: v.stock,
                    active: true,
                  };
                }),
              },
            },
          })),
        },
      },
      include: {
        variants: true,
      },
    });

    count++;

    for (const s of stores) {
      allStoreInventories.push({
        storeId: s.id,
        productId: createdProduct.id,
        variantId: null,
        quantity: totalStock,
        availableQuantity: totalStock,
        reservedQuantity: 0,
        damagedQuantity: 0,
        lowStockThreshold: 10,
      });

      for (const v of createdProduct.variants) {
        allStoreInventories.push({
          storeId: s.id,
          productId: createdProduct.id,
          variantId: v.id,
          quantity: v.stock,
          availableQuantity: v.stock,
          reservedQuantity: 0,
          damagedQuantity: 0,
          lowStockThreshold: 5,
        });
      }
    }
  }

  console.log(`Created ${count} products. Inserting ${allStoreInventories.length} store inventory rows...`);
  const CHUNK = 200;
  for (let i = 0; i < allStoreInventories.length; i += CHUNK) {
    const chunk = allStoreInventories.slice(i, i + CHUNK);
    await prisma.storeInventory.createMany({
      data: chunk,
      skipDuplicates: true,
    });
  }

  console.log(`Successfully imported ${count} products and ${allStoreInventories.length} store inventories!`);
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Import error:", err);
  await prisma.$disconnect();
  process.exit(1);
});
