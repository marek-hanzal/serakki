import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/groups/new")({}).lazy(
	async () => {
		const { StudioGroupForm } = await import("~/group-authoring/ui/StudioGroupForm");
		return createLazyRoute("/studio-demo/studio/$projectId/groups/new")({
			component: () => <StudioGroupForm />,
		});
	},
);
