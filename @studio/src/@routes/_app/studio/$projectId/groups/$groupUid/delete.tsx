import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/groups/$groupUid/delete")({}).lazy(
	async () => {
		const { createStudioProjectIdGroupViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdGroupViewFn"
		);
		return createLazyRoute("/_app/studio/$projectId/groups/$groupUid/delete")(
			createStudioProjectIdGroupViewFn(
				"/_app/studio/$projectId/groups/$groupUid/delete",
				"delete",
			),
		);
	},
);
