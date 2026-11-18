import { createFileRoute, Outlet } from "@tanstack/react-router";
import { StudioHostNavigationProvider } from "~/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioEntryProvider } from "~/studio-entry/ui/StudioEntryProvider";
const navigation = {
	leaveFn: async () => window.location.reload(),
};
export const Route = createFileRoute("/studio-demo/studio")({
	component: () => (
		<StudioEntryProvider value="/studio-demo/studio/$projectId">
			<StudioHostNavigationProvider value={navigation}>
				<Outlet />
			</StudioHostNavigationProvider>
		</StudioEntryProvider>
	),
});
