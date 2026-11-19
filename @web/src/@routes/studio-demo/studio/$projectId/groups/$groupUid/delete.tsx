import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/groups/$groupUid/delete")(
	{},
).lazy(async () => {
	const { createStudioProjectIdGroupViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdGroupViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/groups/$groupUid/delete")(
		createStudioProjectIdGroupViewFn(
			"/studio-demo/studio/$projectId/groups/$groupUid/delete",
			"delete",
		),
	);
});
