import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/influences/new")({}).lazy(
	async () => {
		const { InfluenceForm } = await import("~/influence/ui/InfluenceForm");
		return createLazyRoute("/desktop/studio/$projectId/influences/new")({
			component: InfluenceForm,
		});
	},
);
