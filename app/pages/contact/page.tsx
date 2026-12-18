import React from "react";
import type { Metadata } from "next";
import { ContactContent } from "@/components/pages/ContactContent";

export const metadata: Metadata = {
  title: "Contact Us | Ramillette Perfumes Qatar",
  description:
    "Get in touch with Ramillette Perfumes Qatar in Souq Al Wakra for orders, fragrance concierge advice, or support.",
};

export default function ContactPage() {
  return <ContactContent />;
}
