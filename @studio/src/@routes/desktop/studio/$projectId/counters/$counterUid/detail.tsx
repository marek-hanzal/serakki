import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/counters/$counterUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdCounterViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdCounterViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/counters/$counterUid/detail")(
		createStudioProjectIdCounterViewFn(
			"/desktop/studio/$projectId/counters/$counterUid/detail",
			"detail",
		),
	);
});
