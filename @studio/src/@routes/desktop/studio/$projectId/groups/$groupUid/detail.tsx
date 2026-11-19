import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/groups/$groupUid/detail")({}).lazy(
	async () => {
		const { createStudioProjectIdGroupViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdGroupViewFn"
		);
		return createLazyRoute("/desktop/studio/$projectId/groups/$groupUid/detail")(
			createStudioProjectIdGroupViewFn(
				"/desktop/studio/$projectId/groups/$groupUid/detail",
				"detail",
			),
		);
	},
);
