import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/counters/$counterUid/detail")(
	{},
).lazy(async () => {
	const { StudioCounterRoute } = await import("~studio/counter-authoring/ui/StudioCounterRoute");
	return createLazyRoute("/_app/studio/$projectId/counters/$counterUid/detail")({
		component: () => <StudioCounterRoute mode="detail" />,
	});
});
