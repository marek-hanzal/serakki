import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { readStudioAudioResourceSectionFn } from "~studio/audio-authoring/fn/readStudioAudioResourceSectionFn";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

export const Route = createFileRoute(
	"/_app/studio/$projectId/audio/$audioType/$resourceUid/$sectionId",
)({
	params: {
		parse: ({ resourceUid, sectionId }) => ({
			sectionId,
			resourceUid: IdKeySchema.parse(resourceUid),
		}),
		stringify: ({ resourceUid, sectionId }) => ({
			sectionId,
			resourceUid: String(resourceUid),
		}),
	},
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
	return createLazyRoute("/_app/studio/$projectId/audio/$audioType/$resourceUid/$sectionId")({
		component: () => {
			const { audioType, resourceUid, sectionId } = Route.useParams();
			return (
				<StudioAudioResourceDetail
					key={`${audioType}:${resourceUid}:${sectionId}`}
					type={audioType}
					resourceUid={resourceUid}
					section={readStudioAudioResourceSectionFn(sectionId)}
				/>
			);
		},
	});
});
