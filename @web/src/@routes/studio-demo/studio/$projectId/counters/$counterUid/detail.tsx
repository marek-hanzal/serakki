import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/counters/$counterUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdCounterViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdCounterViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/counters/$counterUid/detail")(
		createStudioProjectIdCounterViewFn(
			"/studio-demo/studio/$projectId/counters/$counterUid/detail",
			"detail",
		),
	);
});
