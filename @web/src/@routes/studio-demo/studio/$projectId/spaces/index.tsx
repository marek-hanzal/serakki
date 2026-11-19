import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/spaces/")({}).lazy(
	async () => {
		const { Spaces } = await import("~studio/space-authoring/ui/Spaces");
		return createLazyRoute("/studio-demo/studio/$projectId/spaces/")({
			component: Spaces,
		});
	},
);
