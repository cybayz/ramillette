import React from "react";
import prisma from "@/lib/db/prisma";
import {
  ProductForm,
  CategoryOption,
  CountryOption,
  StoreOption,
} from "@/components/admin/ProductForm";

export const revalidate = 0;

export default async function NewProductPage() {
  const [categoriesRaw, countriesRaw, storesRaw] = await Promise.all([
    prisma.category.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, slug: true },
    }),
    prisma.country.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
      select: {
        code: true,
        name: true,
        flag: true,
        currency: true,
        currencySymbol: true,
        exchangeRate: true,
        active: true,
      },
    }),
    prisma.store.findMany({
      where: { active: true, deletedAt: null },
      orderBy: [{ countryCode: "asc" }, { priority: "desc" }, { code: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        countryCode: true,
      },
    }),
  ]);

  const categories: CategoryOption[] = categoriesRaw;
  const countries: CountryOption[] = countriesRaw.map((c) => ({
    code: c.code,
    name: c.name,
    flag: c.flag,
    currency: c.currency,
    currencySymbol: c.currencySymbol || c.currency,
    exchangeRate: Number(c.exchangeRate),
    active: c.active,
  }));
  const stores: StoreOption[] = storesRaw;

  return (
    <div className="space-y-6">
      <ProductForm
        categories={categories}
        countries={countries}
        stores={stores}
        isEdit={false}
      />
    </div>
  );
}
