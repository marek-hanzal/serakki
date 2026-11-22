import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail")({}).lazy(
	async () => {
		const { StudioVisualDetailRoute } = await import(
			"~studio/resource-authoring/ui/StudioVisualDetailRoute"
		);
		return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail")({
			component: () => <StudioVisualDetailRoute type="image" />,
		});
	},
);
