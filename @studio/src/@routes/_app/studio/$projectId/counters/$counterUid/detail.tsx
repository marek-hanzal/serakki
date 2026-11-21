import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/counters/$counterUid/detail")(
	{},
).lazy(async () => {
	const { StudioProjectIdCounterView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdCounterView"
	);
	return createLazyRoute("/_app/studio/$projectId/counters/$counterUid/detail")({
		component: () => <StudioProjectIdCounterView mode="detail" />,
	});
});
