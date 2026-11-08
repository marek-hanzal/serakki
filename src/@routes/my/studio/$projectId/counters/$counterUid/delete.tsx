import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/counters/$counterUid/delete")({}).lazy(
	async () => {
		const { createStudioProjectIdCounterViewFn } = await import(
			"~/studio-entry/ui/createStudioProjectIdCounterViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/counters/$counterUid/delete")(
			createStudioProjectIdCounterViewFn(
				"/my/studio/$projectId/counters/$counterUid/delete",
				"delete",
			),
		);
	},
);
