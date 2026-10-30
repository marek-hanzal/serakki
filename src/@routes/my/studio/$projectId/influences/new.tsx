import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/influences/new")({}).lazy(async () => {
	const { InfluenceForm } = await import("~/influence/ui/InfluenceForm");
	return createLazyRoute("/my/studio/$projectId/influences/new")({
		component: InfluenceForm,
	});
});
