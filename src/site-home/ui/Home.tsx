import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { useHomeFragmentNavigation } from "~/site-home/ui/useHomeFragmentNavigation";
import { desktopMediaQuery, mobileMediaQuery } from "~/ui/ui/useDesktopViewport";
import { DesktopHome } from "~/site-home/ui/DesktopHome";
import { MobileHome } from "~/site-home/ui/MobileHome";

/** CSS selects native HTML before first paint; matching media hydration loads its root. */
export function Home(props: useHomeFragmentNavigation.Props) {
	useHomeFragmentNavigation(props);
	return (
		<div
			className="home"
			data-ui="Home"
		>
			<div className="home-viewport-desktop">
				<Hydrate when={media(desktopMediaQuery)}>
					<DesktopHome />
				</Hydrate>
			</div>
			<div className="home-viewport-mobile">
				<Hydrate when={media(mobileMediaQuery)}>
					<MobileHome />
				</Hydrate>
			</div>
		</div>
	);
}
