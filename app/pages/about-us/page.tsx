import React from "react";
import type { Metadata } from "next";
import { AboutUsContent } from "@/components/pages/AboutUsContent";

export const metadata: Metadata = {
  title: "About Us | Ramillette Perfumes Qatar",
  description:
    "Learn about Ramillette Perfumes Qatar. An upscale regional fragrance house rooted in Souq Al Wakra, crafting artisanal oud, amber, and designer-inspired scents.",
};

export default function AboutUsPage() {
  return <AboutUsContent />;
}
