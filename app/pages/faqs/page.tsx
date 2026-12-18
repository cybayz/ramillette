import React from "react";
import type { Metadata } from "next";
import { FaqsContent } from "@/components/pages/FaqsContent";

export const metadata: Metadata = {
  title: "Frequently Asked Questions (FAQ) | Ramillette Perfumes Qatar",
  description:
    "Find answers about Qatar delivery, 2-hour Doha dispatch, cash on delivery, and our authentic perfume formulations.",
};

export default function FaqsPage() {
  return <FaqsContent />;
}
