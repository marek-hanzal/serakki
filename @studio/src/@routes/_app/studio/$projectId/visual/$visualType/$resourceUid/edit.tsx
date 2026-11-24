import { createFileRoute, createLazyRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/studio/$projectId/visual/$visualType/$resourceUid/edit")(
	{},
).lazy(async () => {
	const { StudioVisualEdit } = await import("~studio/resource-authoring/ui/StudioVisualEdit");
	return createLazyRoute("/_app/studio/$projectId/visual/$visualType/$resourceUid/edit")({
		component: () => {
			const { projectId, visualType, resourceUid } = Route.useParams();
			return (
				<StudioVisualEdit
					key={`${projectId}:${visualType}:${resourceUid}`}
					filter={Route.useSearch().filter ?? "all"}
					resourceUid={resourceUid}
					type={visualType}
				/>
			);
		},
	});
});
