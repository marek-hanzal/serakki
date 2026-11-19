import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";

import { AboutPortraitUrls } from "~studio/launcher/constant/AboutPortraitUrls";
import { About } from "~studio/launcher/ui/About";
import { AboutEasterEgg } from "~studio/launcher/ui/AboutEasterEgg";
import { AboutJumpscare } from "~studio/launcher/ui/AboutJumpscare";
import { LauncherPageLayout } from "~studio/launcher/ui/LauncherPageLayout";

const aboutEasterEggDelayMs = 2_000;

/** Delays the route-only easter egg until the settled About page has remained visible. */
const useAboutEasterEggDelay = () => {
	const [active, setActiveFn] = useState(false);

	useEffect(() => {
		const timeout = window.setTimeout(() => setActiveFn(true), aboutEasterEggDelayMs);
		return () => window.clearTimeout(timeout);
	}, []);

	return active;
};

export const Route = createFileRoute("/desktop/_launcher/about")({
	component: createClientOnlyFn(() => {
		const easterEggActive = useAboutEasterEggDelay();

		return (
			<LauncherPageLayout
				foregroundOverlay={
					<AboutJumpscare
						active={easterEggActive}
						portraitUrls={AboutPortraitUrls}
					/>
				}
				overlay={
					<AboutEasterEgg
						active={easterEggActive}
						portraitUrls={AboutPortraitUrls}
					/>
				}
				page="about"
			>
				<About />
			</LauncherPageLayout>
		);
	}),
});
