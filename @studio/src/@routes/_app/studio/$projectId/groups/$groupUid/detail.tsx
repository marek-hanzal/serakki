import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/groups/$groupUid/detail")({}).lazy(
	async () => {
		const { createStudioProjectIdGroupViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdGroupViewFn"
		);
		return createLazyRoute("/_app/studio/$projectId/groups/$groupUid/detail")(
			createStudioProjectIdGroupViewFn(
				"/_app/studio/$projectId/groups/$groupUid/detail",
				"detail",
			),
		);
	},
);
