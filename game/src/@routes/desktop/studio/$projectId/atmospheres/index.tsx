import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/atmospheres/")({}).lazy(
	async () => {
		const { StudioAtmospheres } = await import("~/atmosphere-authoring/ui/StudioAtmospheres");
		return createLazyRoute("/desktop/studio/$projectId/atmospheres/")({
			component: StudioAtmospheres,
		});
	},
);
