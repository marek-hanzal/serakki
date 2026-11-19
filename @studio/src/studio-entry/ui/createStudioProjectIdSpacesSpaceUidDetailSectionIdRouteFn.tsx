import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { SpaceSectionOptions } from "~studio/space-authoring/constant/SpaceSectionOptions";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/spaces/$spaceUid/detail/$sectionId"
		| "/studio-demo/studio/$projectId/spaces/$spaceUid/detail/$sectionId"
	>,
) => {
	return createFileRoute(routeId)({
		params: {
			parse: ({ spaceUid, sectionId }) => ({
				sectionId,
				spaceUid: IdKeySchema.parse(spaceUid),
			}),
			stringify: ({ spaceUid, sectionId }) => ({
				sectionId,
				spaceUid: String(spaceUid),
			}),
		},
		beforeLoad: ({ params }) => {
			if (
				params.sectionId === "delete" ||
				SpaceSectionOptions.some(({ value }) => value === params.sectionId)
			)
				return;
			throw redirect({
				to: routeId,
				params: {
					...params,
					sectionId: "general",
				},
				replace: true,
			});
		},
	});
};
