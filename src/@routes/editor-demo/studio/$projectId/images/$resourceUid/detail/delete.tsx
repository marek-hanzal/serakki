import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/editor-demo/studio/$projectId/images/$resourceUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailDeleteViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailDeleteViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/images/$resourceUid/detail/delete")(
		createStudioProjectIdImagesResourceUidDetailDeleteViewFn(
			"/editor-demo/studio/$projectId/images/$resourceUid/detail/delete",
		),
	);
});
