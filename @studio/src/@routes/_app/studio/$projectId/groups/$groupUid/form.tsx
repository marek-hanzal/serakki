import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/groups/$groupUid/form")({}).lazy(
	async () => {
		const { StudioProjectIdGroupView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdGroupView"
		);
		return createLazyRoute("/_app/studio/$projectId/groups/$groupUid/form")({
			component: () => <StudioProjectIdGroupView mode="form" />,
		});
	},
);
