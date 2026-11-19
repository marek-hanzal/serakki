import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/images/$resourceUid/edit")(
	{},
).lazy(async () => {
	const { createStudioProjectIdImagesResourceUidEditViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidEditViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/images/$resourceUid/edit")(
		createStudioProjectIdImagesResourceUidEditViewFn(
			"/studio-demo/studio/$projectId/images/$resourceUid/edit",
		),
	);
});
