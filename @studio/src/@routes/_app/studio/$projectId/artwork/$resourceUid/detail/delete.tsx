import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/delete")(
	{},
).lazy(async () => {
	const { StudioArtworkDeleteSection } = await import(
		"~studio/artwork-authoring/ui/StudioArtworkDeleteSection"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/delete")({
		component: () => {
			const { resourceUid } = Route.useParams();
			const search = Route.useSearch();
			return (
				<StudioArtworkDeleteSection
					filter={search.filter ?? "all"}
					query={search.query ?? ""}
					resourceUid={resourceUid}
				/>
			);
		},
	});
});
