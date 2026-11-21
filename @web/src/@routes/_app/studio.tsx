import { createFileRoute, Outlet } from "@tanstack/react-router";
import type { StudioHostNavigation } from "~studio/authoring-shell/type/StudioHostNavigation";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

/** Leaving the temporary project restarts the document, which re-enters the demo through `/studio-demo`. */
const navigation: StudioHostNavigation = {
	leaveFn: async () => window.location.reload(),
};

export const Route = createFileRoute("/_app/studio")({
	component: () => (
		<StudioEntryProvider value="/studio/$projectId">
			<StudioHostNavigationProvider value={navigation}>
				<Outlet />
			</StudioHostNavigationProvider>
		</StudioEntryProvider>
	),
});
