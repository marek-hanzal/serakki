import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/overview")(
	{},
).lazy(async () => {
	const { StudioVisualOverviewSection } = await import(
		"~studio/resource-authoring/ui/StudioVisualOverviewSection"
	);
	return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail/overview")({
		component: () => (
			<StudioVisualOverviewSection
				resourceUid={Route.useParams().resourceUid}
				type="image"
			/>
		),
	});
});
