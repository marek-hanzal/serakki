import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { desktopMediaQuery, mobileMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { DesktopHome } from "./DesktopHome";
import { MobileHome } from "./MobileHome";

/** CSS selects native HTML before first paint; matching media hydration loads its root. */
export function Home() {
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
