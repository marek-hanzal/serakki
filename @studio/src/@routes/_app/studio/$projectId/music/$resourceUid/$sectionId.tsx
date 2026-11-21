import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { StudioAudioResourceRouteParams } from "~studio/audio-authoring/route/StudioAudioResourceRouteParams";

export const Route = createFileRoute("/_app/studio/$projectId/music/$resourceUid/$sectionId")({
	params: StudioAudioResourceRouteParams,
	beforeLoad: ({ params }) => {
		if (
			![
				"view",
				"edit",
				"delete",
			].includes(params.sectionId)
		)
			throw Route.redirect({
				params: {
					sectionId: "view",
				},
				replace: true,
			});
	},
}).lazy(async () => {
	const { StudioProjectIdMusicResourceUidSectionIdView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdMusicResourceUidSectionIdView"
	);
	return createLazyRoute("/_app/studio/$projectId/music/$resourceUid/$sectionId")({
		component: StudioProjectIdMusicResourceUidSectionIdView,
	});
});
