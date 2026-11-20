import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/counters/$counterUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdCounterViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdCounterViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/counters/$counterUid/detail")(
		createStudioProjectIdCounterViewFn(
			"/_app/studio/$projectId/counters/$counterUid/detail",
			"detail",
		),
	);
});
