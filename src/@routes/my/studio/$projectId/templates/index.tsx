import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/templates/")({}).lazy(async () => {
	const { Templates } = await import("~/template-authoring/ui/Templates");
	return createLazyRoute("/my/studio/$projectId/templates/")({
		component: Templates,
	});
});
