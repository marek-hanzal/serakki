import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/groups/$groupUid/delete")({}).lazy(
	async () => {
		const { StudioProjectIdGroupView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdGroupView"
		);
		return createLazyRoute("/_app/studio/$projectId/groups/$groupUid/delete")({
			component: () => <StudioProjectIdGroupView mode="delete" />,
		});
	},
);
