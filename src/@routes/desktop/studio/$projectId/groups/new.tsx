import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/groups/new")({}).lazy(async () => {
	const { StudioGroupForm } = await import("~/group-authoring/ui/StudioGroupForm");
	return createLazyRoute("/desktop/studio/$projectId/groups/new")({
		component: () => <StudioGroupForm />,
	});
});
