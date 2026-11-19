import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/spaces/")({}).lazy(async () => {
	const { Spaces } = await import("~studio/space-authoring/ui/Spaces");
	return createLazyRoute("/desktop/studio/$projectId/spaces/")({
		component: Spaces,
	});
});
