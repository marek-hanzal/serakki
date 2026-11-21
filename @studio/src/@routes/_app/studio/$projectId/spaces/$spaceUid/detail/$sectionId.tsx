import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { readSpaceSectionFn } from "~studio/space-authoring/fn/readSpaceSectionFn";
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
	const { SpaceDetail } = await import("~studio/space-authoring/ui/SpaceDetail");
	return createLazyRoute("/_app/studio/$projectId/spaces/$spaceUid/detail/$sectionId")({
		component: () => {
			const { spaceUid, sectionId } = Route.useParams();
			return (
				<SpaceDetail
					key={spaceUid}
					spaceUid={spaceUid}
					section={sectionId === "delete" ? "delete" : readSpaceSectionFn(sectionId)}
				/>
			);
		},
	});
});
