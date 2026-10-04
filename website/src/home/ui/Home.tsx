import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { useEffect } from "react";
import { desktopMediaQuery, mobileMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { DesktopHome } from "./DesktopHome";
import { MobileHome } from "./MobileHome";

const mobileSectionAnchors: Readonly<Record<string, string | undefined>> = {
	"#game": "mobile-game",
	"#editor": "mobile-editor",
};

/** CSS selects native HTML before first paint; matching media hydration loads its root. */
export function Home() {
	useEffect(() => {
		// Public fragments retain desktop's native IDs; mobile owns separate section nodes.
		const scrollToMobileSectionFn = () => {
			if (!window.matchMedia(mobileMediaQuery).matches) return;
			const target = mobileSectionAnchors[window.location.hash];
			if (target !== undefined) document.getElementById(target)?.scrollIntoView();
		};
		scrollToMobileSectionFn();
		window.addEventListener("hashchange", scrollToMobileSectionFn);
		return () => window.removeEventListener("hashchange", scrollToMobileSectionFn);
	}, []);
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
