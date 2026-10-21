import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/templates/")({}).lazy(
	async () => {
		const { Templates } = await import("~/template-authoring/ui/Templates");
		return createLazyRoute("/studio-demo/studio/$projectId/templates/")({
			component: Templates,
		});
	},
);
