import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/delete")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidDetailDeleteViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailDeleteViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail/delete")(
		createStudioProjectIdImagesResourceUidDetailDeleteViewFn(
			"/_app/studio/$projectId/images/$resourceUid/detail/delete",
			"/_app/studio/$projectId/images",
		),
	);
});
