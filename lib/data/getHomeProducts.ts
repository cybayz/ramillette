import prisma from "@/lib/db/prisma";

export async function getHomeProducts() {
  const includeConfig = {
    images: { orderBy: { sortOrder: "asc" as const } },
    variants: {
      where: { active: true },
      orderBy: { price: "asc" as const },
      include: { countries: true },
    },
    reviews: { where: { approved: true } },
    category: true,
    countries: true,
  };

  const [allProductsRaw, bestSellersRaw, ownBrandRaw, inspiredRaw, luxuryRaw, newArrivalsRaw] =
    await Promise.all([
      prisma.product.findMany({
        where: { active: true },
        include: includeConfig,
      }),
      prisma.product.findMany({
        where: { active: true, bestseller: true },
        include: includeConfig,
        take: 12,
      }),
      prisma.product.findMany({
        where: { active: true, category: { slug: "own-brand" } },
        include: includeConfig,
        take: 10,
      }),
      prisma.product.findMany({
        where: { active: true, category: { slug: "inspired" } },
        include: includeConfig,
        take: 12,
      }),
      prisma.product.findMany({
        where: { active: true, category: { slug: "luxury-perfumes" } },
        include: includeConfig,
        take: 12,
      }),
      prisma.product.findMany({
        where: { active: true, newArrival: true },
        include: includeConfig,
        take: 10,
      }),
    ]);

  const formatCard = (p: any) => ({
    id: p.id,
    name: p.name,
    nameAr: p.nameAr || null,
    slug: p.slug,
    brand: p.brand,
    categoryName: p.category?.name,
    basePrice: Number(p.basePrice),
    compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
    stock: p.stock,
    bestseller: p.bestseller,
    newArrival: p.newArrival,
    images: p.images.map((img: any) => ({ url: img.url, alt: img.alt })),
    countries: p.countries
      ? p.countries.map((c: any) => ({
          country: c.country,
          price: Number(c.price),
          compareAtPrice: c.compareAtPrice ? Number(c.compareAtPrice) : null,
          stock: c.stock,
          active: c.active,
        }))
      : [],
    variants: p.variants.map((v: any) => ({
      id: v.id,
      name: v.name,
      price: Number(v.price),
      compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
      stock: v.stock,
      countries: v.countries
        ? v.countries.map((vc: any) => ({
            country: vc.country,
            price: Number(vc.price),
            compareAtPrice: vc.compareAtPrice ? Number(vc.compareAtPrice) : null,
            stock: vc.stock,
            active: vc.active,
          }))
        : [],
    })),
    rating:
      p.reviews?.length > 0
        ? Math.round(
            (p.reviews.reduce((sum: number, r: any) => sum + r.rating, 0) /
              p.reviews.length) *
              10
          ) / 10
        : 5,
    reviewsCount: p.reviews && p.reviews.length >= 10 ? p.reviews.length : 10,
  });

  const tabFeaturedOrder = [
    "sauvage",
    "marj",
    "oud-rose",
    "oud-maraccuja",
    "oud-lavender",
  ];
  const sortedBestSellers = [...bestSellersRaw].sort((a, b) => {
    const idxA = tabFeaturedOrder.indexOf(a.slug);
    const idxB = tabFeaturedOrder.indexOf(b.slug);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return 0;
  });

  const bestSellers = sortedBestSellers.map(formatCard);
  const ownBrand = ownBrandRaw.map(formatCard);
  const inspired = inspiredRaw.map(formatCard);
  const luxuryPerfumes = luxuryRaw.map(formatCard);
  const newArrivals = (newArrivalsRaw.length > 0 ? newArrivalsRaw : inspiredRaw).map(formatCard);

  const topLuxuryOrder = [
    "sauvage",
    "marj",
    "tobaco-vanilla",
    "oud-maraccuja",
    "khamra",
    "baccarat-rouge-540",
    "aventus",
    "grand-soir",
  ];
  const topLuxuryMatched = topLuxuryOrder
    .map((slug) => allProductsRaw.find((p) => p.slug === slug))
    .filter(Boolean);
  const topLuxuryProducts = (
    topLuxuryMatched.length > 0
      ? topLuxuryMatched
      : allProductsRaw.filter((p) => p.featured).slice(0, 8)
  ).map(formatCard);

  const bestSellersOrder = [
    "sauvage",
    "marj",
    "oud-rose",
    "oud-maraccuja",
    "oud-lavender",
    "baccarat-rouge-540",
    "aventus",
    "hawas-for-him",
  ];
  const bestSellersMatched = bestSellersOrder
    .map((slug) => allProductsRaw.find((p) => p.slug === slug))
    .filter(Boolean);
  const bestSellersCarousel = (
    bestSellersMatched.length > 0
      ? bestSellersMatched
      : sortedBestSellers.slice(0, 8)
  ).map(formatCard);

  return {
    bestSellers,
    ownBrand,
    inspired,
    luxuryPerfumes,
    newArrivals,
    topLuxuryProducts,
    bestSellersCarousel,
  };
}
