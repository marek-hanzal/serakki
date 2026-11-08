import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/counters/$counterUid/form")({}).lazy(
	async () => {
		const { createStudioProjectIdCounterViewFn } = await import(
			"~/studio-entry/ui/createStudioProjectIdCounterViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/counters/$counterUid/form")(
			createStudioProjectIdCounterViewFn(
				"/my/studio/$projectId/counters/$counterUid/form",
				"form",
			),
		);
	},
);
