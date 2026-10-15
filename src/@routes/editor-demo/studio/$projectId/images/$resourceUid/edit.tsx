import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/images/$resourceUid/edit")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidEditViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdImagesResourceUidEditViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/images/$resourceUid/edit")(
		createStudioProjectIdImagesResourceUidEditViewFn(
			"/editor-demo/studio/$projectId/images/$resourceUid/edit",
		),
	);
});
