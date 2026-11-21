import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";

import { About } from "~/launcher/ui/About";
import { LauncherPageLayout } from "~studio/launcher/ui/LauncherPageLayout";

export const Route = createFileRoute("/_app/_launcher/about")({
	component: createClientOnlyFn(() => (
		<LauncherPageLayout page="about">
			<About />
		</LauncherPageLayout>
	)),
});
