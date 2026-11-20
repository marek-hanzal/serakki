import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/groups/")({}).lazy(async () => {
	const { StudioGroups } = await import("~studio/group-authoring/ui/StudioGroups");
	return createLazyRoute("/_app/studio/$projectId/groups/")({
		component: StudioGroups,
	});
});
