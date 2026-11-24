import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { StudioVisualSectionSchema } from "~studio/resource-authoring/schema/StudioVisualSectionSchema";

export const Route = createFileRoute(
	"/_app/studio/$projectId/visual/$visualType/$resourceUid/detail/$sectionId",
)({
	params: {
		parse: ({ sectionId }) => ({
			sectionId: StudioVisualSectionSchema.parse(sectionId),
		}),
		stringify: ({ sectionId }) => ({
			sectionId,
		}),
	},
}).lazy(async () => {
	const { StudioVisualSection } = await import(
		"~studio/resource-authoring/ui/StudioVisualSection"
	);
	return createLazyRoute(
		"/_app/studio/$projectId/visual/$visualType/$resourceUid/detail/$sectionId",
	)({
		component: () => {
			const { projectId, visualType, resourceUid, sectionId } = Route.useParams();
			return (
				<StudioVisualSection
					key={`${projectId}:${visualType}:${resourceUid}:${sectionId}`}
					resourceUid={resourceUid}
					section={sectionId}
					type={visualType}
				/>
			);
		},
	});
});
