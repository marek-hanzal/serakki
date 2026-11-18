import { lazyRouteComponent } from "@tanstack/react-router";

// The route preloads this exact native lazy component before admitting a client navigation.
export const LazyDesktopHome = lazyRouteComponent(() => import("./DesktopHome"), "DesktopHome");
