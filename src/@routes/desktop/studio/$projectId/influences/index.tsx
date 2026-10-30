import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/influences/")({}).lazy(
	async () => {
		const { StudioInfluences } = await import("~/influence/ui/StudioInfluences");
		return createLazyRoute("/desktop/studio/$projectId/influences/")({
			component: StudioInfluences,
		});
	},
);
