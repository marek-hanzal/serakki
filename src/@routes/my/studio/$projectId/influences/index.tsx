import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/influences/")({}).lazy(async () => {
	const { StudioInfluences } = await import("~/influence/ui/StudioInfluences");
	return createLazyRoute("/my/studio/$projectId/influences/")({
		component: StudioInfluences,
	});
});
