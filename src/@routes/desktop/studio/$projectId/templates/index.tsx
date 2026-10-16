import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/templates/")({}).lazy(async () => {
	const { Templates } = await import("~/template-authoring/ui/Templates");
	return createLazyRoute("/desktop/studio/$projectId/templates/")({
		component: Templates,
	});
});
