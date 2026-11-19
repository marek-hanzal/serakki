import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/groups/$groupUid/form")({}).lazy(
	async () => {
		const { createStudioProjectIdGroupViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdGroupViewFn"
		);
		return createLazyRoute("/desktop/studio/$projectId/groups/$groupUid/form")(
			createStudioProjectIdGroupViewFn(
				"/desktop/studio/$projectId/groups/$groupUid/form",
				"form",
			),
		);
	},
);
