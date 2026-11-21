import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { readStudioAudioResourceSectionFn } from "~studio/audio-authoring/fn/readStudioAudioResourceSectionFn";
import { StudioAudioResourceRouteParams } from "~studio/audio-authoring/route/StudioAudioResourceRouteParams";

export const Route = createFileRoute("/_app/studio/$projectId/music/$resourceUid/$sectionId")({
	params: StudioAudioResourceRouteParams,
	beforeLoad: ({ params }) => {
		if (readStudioAudioResourceSectionFn(params.sectionId) !== params.sectionId)
			throw Route.redirect({
				params: {
					sectionId: "view",
				},
				replace: true,
			});
	},
}).lazy(async () => {
	const { StudioAudioResourceDetail } = await import(
		"~studio/audio-authoring/ui/StudioAudioResourceDetail"
	);
	return createLazyRoute("/_app/studio/$projectId/music/$resourceUid/$sectionId")({
		component: () => {
			const { resourceUid, sectionId } = Route.useParams();
			return (
				<StudioAudioResourceDetail
					key={`${resourceUid}:${sectionId}`}
					type="music"
					resourceUid={resourceUid}
					section={readStudioAudioResourceSectionFn(sectionId)}
				/>
			);
		},
	});
});
