import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/counters/$counterUid/delete")(
	{},
).lazy(async () => {
	const { createStudioProjectIdCounterViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdCounterViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/counters/$counterUid/delete")(
		createStudioProjectIdCounterViewFn(
			"/_app/studio/$projectId/counters/$counterUid/delete",
			"delete",
		),
	);
});
