import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/groups/$groupUid/detail")({}).lazy(
	async () => {
		const { StudioProjectIdGroupView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdGroupView"
		);
		return createLazyRoute("/_app/studio/$projectId/groups/$groupUid/detail")({
			component: () => <StudioProjectIdGroupView mode="detail" />,
		});
	},
);
