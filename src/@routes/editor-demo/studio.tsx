import { createFileRoute, Outlet } from "@tanstack/react-router";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { StudioEntryProvider } from "~/editor-entry/ui/StudioEntryProvider";
const navigation = {
	leaveFn: async () => window.location.reload(),
};
export const Route = createFileRoute("/editor-demo/studio")({
	component: () => (
		<StudioEntryProvider value="/editor-demo/studio/$projectId">
			<EditorHostNavigationProvider value={navigation}>
				<Outlet />
			</EditorHostNavigationProvider>
		</StudioEntryProvider>
	),
});
