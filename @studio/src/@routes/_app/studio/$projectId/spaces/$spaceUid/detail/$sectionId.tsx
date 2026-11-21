import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { SpaceSectionOptions } from "~studio/space-authoring/constant/SpaceSectionOptions";

export const Route = createFileRoute("/_app/studio/$projectId/spaces/$spaceUid/detail/$sectionId")({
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
		throw Route.redirect({
			params: {
				...params,
				sectionId: "general",
			},
			replace: true,
		});
	},
}).lazy(async () => {
	const { StudioProjectIdSpacesSpaceUidDetailSectionIdView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdSpacesSpaceUidDetailSectionIdView"
	);
	return createLazyRoute("/_app/studio/$projectId/spaces/$spaceUid/detail/$sectionId")({
		component: StudioProjectIdSpacesSpaceUidDetailSectionIdView,
	});
});
