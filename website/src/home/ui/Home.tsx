import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import {
	desktopMediaQuery,
	mobileMediaQuery,
	useDesktopViewport,
} from "../../viewport/ui/useDesktopViewport";
import { DesktopHome } from "./DesktopHome";
import { MobileHome } from "./MobileHome";

/** Prerender one native mobile document; mount only the chosen composition after viewport discovery. */
export function Home() {
	const desktop = useDesktopViewport();
	return (
		<div
			className="home"
			data-ui="Home"
		>
			{desktop ? (
				<Hydrate when={media(desktopMediaQuery)}>
					<DesktopHome />
				</Hydrate>
			) : (
				<Hydrate when={media(mobileMediaQuery)}>
					<MobileHome />
				</Hydrate>
			)}
		</div>
	);
}
