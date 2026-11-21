import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/_app/studio/$projectId/artwork/$resourceUid/detail/overview",
)({}).lazy(async () => {
	const { StudioArtworkOverview } = await import(
		"~studio/artwork-authoring/ui/StudioArtworkOverview"
	);
	return createLazyRoute("/_app/studio/$projectId/artwork/$resourceUid/detail/overview")({
		component: () => <StudioArtworkOverview resourceUid={Route.useParams().resourceUid} />,
	});
});
