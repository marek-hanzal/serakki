import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/groups/$groupUid/delete")({}).lazy(
	async () => {
		const { StudioGroupRoute } = await import("~studio/group-authoring/ui/StudioGroupRoute");
		return createLazyRoute("/_app/studio/$projectId/groups/$groupUid/delete")({
			component: () => <StudioGroupRoute mode="delete" />,
		});
	},
);
