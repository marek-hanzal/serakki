import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail")({}).lazy(
	async () => {
		const { StudioImageDetailRoute } = await import(
			"~studio/image-authoring/ui/StudioImageDetailRoute"
		);
		return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail")({
			component: StudioImageDetailRoute,
		});
	},
);
