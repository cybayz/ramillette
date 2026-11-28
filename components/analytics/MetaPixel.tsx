"use client";

import React, { useEffect, useRef, Suspense } from "react";
import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";
import { META_PIXEL_ID, trackPageView } from "@/lib/analytics/meta-pixel";

function MetaPixelNavigation() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isFirstRender = useRef(true);

  useEffect(() => {
    // The initial script execution in layout tracks the first PageView.
    // Subsequent SPA route transitions need an explicit PageView tracking call.
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    const currentUrl =
      typeof window !== "undefined"
        ? window.location.href
        : `${pathname}${searchParams?.toString() ? `?${searchParams.toString()}` : ""}`;

    trackPageView(currentUrl);
  }, [pathname, searchParams]);

  return null;
}

export function MetaPixel() {
  const pixelId = META_PIXEL_ID;

  return (
    <>
      {/* Meta Pixel Core Script */}
      <Script
        id="meta-pixel-script"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', '${pixelId}');
            fbq('track', 'PageView');
          `,
        }}
      />

      {/* Meta Pixel Noscript Fallback */}
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          height="1"
          width="1"
          style={{ display: "none" }}
          src={`https://www.facebook.com/tr?id=${pixelId}&ev=PageView&noscript=1`}
          alt="Meta Pixel"
        />
      </noscript>

      {/* Dynamic SPA PageView Tracker for Subsequent App Router Navigations */}
      <Suspense fallback={null}>
        <MetaPixelNavigation />
      </Suspense>
    </>
  );
}

