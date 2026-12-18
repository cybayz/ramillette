import React from "react";
import type { Metadata } from "next";
import { HelpCenterContent } from "@/components/pages/HelpCenterContent";

export const metadata: Metadata = {
  title: "Help & Support | Ramillette Perfumes Qatar",
  description: "Customer service and support center for Ramillette Perfumes Qatar.",
};

export default function HelpPage() {
  return <HelpCenterContent />;
}
