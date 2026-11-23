import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { readItemDetailSearchFn } from "~studio/item-authoring/fn/readItemDetailSearchFn";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";

export const Route = createFileRoute("/_app/studio/$projectId/items/$itemUid/detail/$sectionId")({
	validateSearch: readItemDetailSearchFn,
	beforeLoad: ({ params, search }) => {
		const admitted =
			params.sectionId === "conditions"
				? search.conditionUid !== undefined
				: readSectionIdFn(params.sectionId) === params.sectionId;
		if (admitted) return;
		throw Route.redirect({
			params: {
				...params,
				sectionId: "identity",
			},
			replace: true,
		});
	},
}).lazy(async () => {
	const { DetailSectionRoute } = await import("~studio/item-authoring/ui/DetailSectionRoute");
	return createLazyRoute("/_app/studio/$projectId/items/$itemUid/detail/$sectionId")({
		component: DetailSectionRoute,
	});
});
