"use client";

import React, { useEffect, Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { trackSnapPageView } from "@/lib/analytics/snap-pixel";

function SnapPixelNavigation() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    const currentUrl =
      typeof window !== "undefined"
        ? window.location.href
        : `${pathname}${searchParams?.toString() ? `?${searchParams.toString()}` : ""}`;

    trackSnapPageView(currentUrl);
  }, [pathname, searchParams]);

  return null;
}

export function SnapPixel() {
  return (
    <Suspense fallback={null}>
      <SnapPixelNavigation />
    </Suspense>
  );
}
