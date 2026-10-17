import { Hydrate } from "@tanstack/react-start";
import { lazyRouteComponent, useHydrated } from "@tanstack/react-router";
import { media } from "@tanstack/react-start/hydration";
import { useState } from "react";
import { domAnimation, LazyMotion } from "motion/react";
import { useHomeFragmentNavigation } from "~/site-home/ui/useHomeFragmentNavigation";
import {
	desktopMediaQuery,
	mobileMediaQuery,
	useDesktopViewport,
} from "~/ui/ui/useDesktopViewport";

// The route preloads the matching native lazy component before admitting a client navigation.
export const LazyDesktopHome = lazyRouteComponent(() => import("./DesktopHome"), "DesktopHome");
export const LazyMobileHome = lazyRouteComponent(() => import("./MobileHome"), "MobileHome");

/** CSS selects native HTML before first paint; matching media hydration loads its root. */
export function Home(props: useHomeFragmentNavigation.Props) {
	useHomeFragmentNavigation(props);
	const hydrated = useHydrated();
	const [hydrateDocument] = useState(() => !hydrated);
	return (
		<LazyMotion
			features={domAnimation}
			strict
		>
			<div
				className="home overflow-x-clip"
				data-ui="Home"
			>
				{hydrateDocument ? (
					<>
						<div className="hidden min-[1280px]:block">
							<Hydrate
								when={media(desktopMediaQuery)}
								split={false}
							>
								<LazyDesktopHome />
							</Hydrate>
						</div>
						<div className="min-[1280px]:hidden">
							<Hydrate
								when={media(mobileMediaQuery)}
								split={false}
							>
								<LazyMobileHome />
							</Hydrate>
						</div>
					</>
				) : (
					<NavigatedHome />
				)}
			</div>
		</LazyMotion>
	);
}

/** A client navigation mounts only its current viewport, preloaded by the route before commit. */
function NavigatedHome() {
	return useDesktopViewport() ? <LazyDesktopHome /> : <LazyMobileHome />;
}
