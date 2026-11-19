import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/counters/$counterUid/delete")(
	{},
).lazy(async () => {
	const { createStudioProjectIdCounterViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdCounterViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/counters/$counterUid/delete")(
		createStudioProjectIdCounterViewFn(
			"/studio-demo/studio/$projectId/counters/$counterUid/delete",
			"delete",
		),
	);
});
