import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/delete")(
	{},
).lazy(async () => {
	const { StudioImageDeleteSection } = await import(
		"~studio/image-authoring/ui/StudioImageDeleteSection"
	);
	return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail/delete")({
		component: () => {
			const { resourceUid } = Route.useParams();
			const search = Route.useSearch();
			return (
				<StudioImageDeleteSection
					filter={search.filter ?? "all"}
					query={search.query ?? ""}
					resourceUid={resourceUid}
				/>
			);
		},
	});
});
