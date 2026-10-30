import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/spaces/")({}).lazy(async () => {
	const { Spaces } = await import("~/space-authoring/ui/Spaces");
	return createLazyRoute("/my/studio/$projectId/spaces/")({
		component: Spaces,
	});
});
