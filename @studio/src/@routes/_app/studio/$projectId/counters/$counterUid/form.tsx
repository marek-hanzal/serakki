import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/counters/$counterUid/form")({}).lazy(
	async () => {
		const { StudioProjectIdCounterView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdCounterView"
		);
		return createLazyRoute("/_app/studio/$projectId/counters/$counterUid/form")({
			component: () => <StudioProjectIdCounterView mode="form" />,
		});
	},
);
