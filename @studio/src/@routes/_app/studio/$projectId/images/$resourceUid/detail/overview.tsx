import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/images/$resourceUid/detail/overview")(
	{},
).lazy(async () => {
	const { StudioImageOverview } = await import("~studio/image-authoring/ui/StudioImageOverview");
	return createLazyRoute("/_app/studio/$projectId/images/$resourceUid/detail/overview")({
		component: () => <StudioImageOverview resourceUid={Route.useParams().resourceUid} />,
	});
});
