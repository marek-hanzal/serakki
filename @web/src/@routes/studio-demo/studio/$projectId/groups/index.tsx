import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/groups/")({}).lazy(
	async () => {
		const { StudioGroups } = await import("~studio/group-authoring/ui/StudioGroups");
		return createLazyRoute("/studio-demo/studio/$projectId/groups/")({
			component: StudioGroups,
		});
	},
);
