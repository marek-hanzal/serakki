import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/desktop/studio/$projectId/images/$resourceUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailDeleteViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailDeleteViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/images/$resourceUid/detail/delete")(
		createStudioProjectIdImagesResourceUidDetailDeleteViewFn(
			"/desktop/studio/$projectId/images/$resourceUid/detail/delete",
		),
	);
});
