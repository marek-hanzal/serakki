import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { StudioAudioResourceRouteParams } from "~studio/audio-authoring/route/StudioAudioResourceRouteParams";

export const Route = createFileRoute("/_app/studio/$projectId/sfx/$resourceUid/$sectionId")({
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
	const { StudioProjectIdSfxResourceUidSectionIdView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdSfxResourceUidSectionIdView"
	);
	return createLazyRoute("/_app/studio/$projectId/sfx/$resourceUid/$sectionId")({
		component: StudioProjectIdSfxResourceUidSectionIdView,
	});
});
