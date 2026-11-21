import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/")({}).lazy(async () => {
	const { StudioImageManagerRoute } = await import(
		"~studio/image-authoring/ui/StudioImageManagerRoute"
	);
	return createLazyRoute("/_app/studio/$projectId/images/")({
		component: StudioImageManagerRoute,
	});
});
