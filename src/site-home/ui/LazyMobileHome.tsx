import { lazyRouteComponent } from "@tanstack/react-router";

// The route preloads this exact native lazy component before admitting a client navigation.
export const LazyMobileHome = lazyRouteComponent(() => import("./MobileHome"), "MobileHome");
