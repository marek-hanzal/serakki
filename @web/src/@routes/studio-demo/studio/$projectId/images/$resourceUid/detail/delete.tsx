import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/images/$resourceUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailDeleteViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailDeleteViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/images/$resourceUid/detail/delete")(
		createStudioProjectIdImagesResourceUidDetailDeleteViewFn(
			"/studio-demo/studio/$projectId/images/$resourceUid/detail/delete",
			"/studio-demo/studio/$projectId/images",
		),
	);
});
