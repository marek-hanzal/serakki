import { SpaceSectionOptions } from "~/space-authoring/constant/SpaceSectionOptions";
import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/spaces/$spaceUid/detail/$sectionId"
		| "/my/studio/$projectId/spaces/$spaceUid/detail/$sectionId"
		| "/studio-demo/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
) => {
	return createFileRoute(routeId)({
		params: {
			parse: ({ spaceUid, sectionId }) => ({
				sectionId,
				spaceUid: Result.getOrThrowWith(
					decodeRouteIdFn(spaceUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ spaceUid, sectionId }) => ({
				sectionId,
				spaceUid: encodeRouteIdFn(spaceUid),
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
