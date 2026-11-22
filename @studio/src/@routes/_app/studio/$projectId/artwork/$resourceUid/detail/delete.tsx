import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/delete")(
	{},
).lazy(async () => {
	const { StudioVisualDeleteSection } = await import(
		"~studio/resource-authoring/ui/StudioVisualDeleteSection"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/delete")({
		component: () => (
			<StudioVisualDeleteSection
				resourceUid={Route.useParams().resourceUid}
				type="artwork"
			/>
		),
	});
});
