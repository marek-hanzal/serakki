import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/usage")(
	{},
).lazy(async () => {
	const { StudioVisualUsage } = await import("~studio/resource-authoring/ui/StudioVisualUsage");
	return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail/usage")({
		component: () => (
			<StudioVisualUsage
				resourceUid={Route.useParams().resourceUid}
				type="image"
			/>
		),
	});
});
