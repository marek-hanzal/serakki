import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/counters/$counterUid/form")({}).lazy(
	async () => {
		const { createStudioProjectIdCounterViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdCounterViewFn"
		);
		return createLazyRoute("/_app/studio/$projectId/counters/$counterUid/form")(
			createStudioProjectIdCounterViewFn(
				"/_app/studio/$projectId/counters/$counterUid/form",
				"form",
			),
		);
	},
);
