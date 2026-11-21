import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { match } from "ts-pattern";
import { readSectionsFn } from "~studio/item-authoring/fn/readSectionsFn";

export const Route = createFileRoute("/_app/studio/$projectId/items/$itemUid/form/$sectionId")({
	beforeLoad: ({ params, search }) => {
		const admitted = match(params.sectionId)
			.with("conditions", () => search.conditionUid !== undefined)
			.otherwise((id) => readSectionsFn("form").some((section) => section.id === id));
		if (admitted) return;
		throw Route.redirect({
			params: {
				...params,
				sectionId: "identity",
			},
			search: true,
			replace: true,
		});
	},
}).lazy(async () => {
	const { StudioProjectIdItemsItemUidFormSectionIdView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdItemsItemUidFormSectionIdView"
	);
	return createLazyRoute("/_app/studio/$projectId/items/$itemUid/form/$sectionId")({
		component: StudioProjectIdItemsItemUidFormSectionIdView,
	});
});
