import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/atmospheres/")({}).lazy(
	async () => {
		const { StudioAtmospheres } = await import(
			"~studio/atmosphere-authoring/ui/StudioAtmospheres"
		);
		return createLazyRoute("/studio-demo/studio/$projectId/atmospheres/")({
			component: StudioAtmospheres,
		});
	},
);
