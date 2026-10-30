import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/influences/")({}).lazy(
	async () => {
		const { StudioInfluences } = await import("~/influence/ui/StudioInfluences");
		return createLazyRoute("/studio-demo/studio/$projectId/influences/")({
			component: StudioInfluences,
		});
	},
);
