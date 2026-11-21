import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/counters/$counterUid/delete")(
	{},
).lazy(async () => {
	const { StudioProjectIdCounterView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdCounterView"
	);
	return createLazyRoute("/_app/studio/$projectId/counters/$counterUid/delete")({
		component: () => <StudioProjectIdCounterView mode="delete" />,
	});
});
