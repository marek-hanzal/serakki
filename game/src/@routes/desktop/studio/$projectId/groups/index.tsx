import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/groups/")({}).lazy(async () => {
	const { StudioGroups } = await import("~/group-authoring/ui/StudioGroups");
	return createLazyRoute("/desktop/studio/$projectId/groups/")({
		component: StudioGroups,
	});
});
