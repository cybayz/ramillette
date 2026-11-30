"use client";

import React, { useEffect, useRef, Suspense } from "react";
import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";
import { SNAP_PIXEL_ID, trackSnapPageView } from "@/lib/analytics/snap-pixel";

function SnapPixelNavigation() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isFirstRender = useRef(true);

  useEffect(() => {
    // The initial script execution in layout tracks the first PAGE_VIEW.
    // Subsequent client-side route transitions need explicit tracking.
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    const currentUrl =
      typeof window !== "undefined"
        ? window.location.href
        : `${pathname}${searchParams?.toString() ? `?${searchParams.toString()}` : ""}`;

    trackSnapPageView(currentUrl);
  }, [pathname, searchParams]);

  return null;
}

export function SnapPixel() {
  const pixelId = SNAP_PIXEL_ID;

  return (
    <>
      {/* Snap Pixel Core Script */}
      <Script
        id="snap-pixel-script"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `
            (function(e,t,n){if(e.snaptr)return;var a=e.snaptr=function()
            {a.handleRequest?a.handleRequest.apply(a,arguments):a.queue.push(arguments)};
            a.queue=[];var s='script';r=t.createElement(s);r.async=!0;
            r.src=n;var u=t.getElementsByTagName(s)[0];
            u.parentNode.insertBefore(r,u);})(window,document,
            'https://sc-static.net/scevent.min.js');

            snaptr('init', '${pixelId}', {});
            snaptr('track', 'PAGE_VIEW');
          `,
        }}
      />

      {/* Dynamic SPA Navigation Tracker */}
      <Suspense fallback={null}>
        <SnapPixelNavigation />
      </Suspense>
    </>
  );
}
