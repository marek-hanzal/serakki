import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/spaces/")({}).lazy(async () => {
	const { Spaces } = await import("~studio/space-authoring/ui/Spaces");
	return createLazyRoute("/_app/studio/$projectId/spaces/")({
		component: Spaces,
	});
});
