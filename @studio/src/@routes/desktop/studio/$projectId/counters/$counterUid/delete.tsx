import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/counters/$counterUid/delete")(
	{},
).lazy(async () => {
	const { createStudioProjectIdCounterViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdCounterViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/counters/$counterUid/delete")(
		createStudioProjectIdCounterViewFn(
			"/desktop/studio/$projectId/counters/$counterUid/delete",
			"delete",
		),
	);
});
