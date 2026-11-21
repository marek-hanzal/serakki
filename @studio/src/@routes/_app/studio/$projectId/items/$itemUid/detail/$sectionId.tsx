import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { match } from "ts-pattern";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { readSectionsFn } from "~studio/item-authoring/fn/readSectionsFn";

interface StudioItemDetailRouteSearch {
	readonly ruleSetUid?: number;
	readonly conditionUid?: number;
	readonly counterUid?: number;
	readonly intervalUid?: number;
	readonly productionUid?: number;
	readonly interaction?: number;
}

export const Route = createFileRoute("/_app/studio/$projectId/items/$itemUid/detail/$sectionId")({
	validateSearch: (search): StudioItemDetailRouteSearch => ({
		ruleSetUid: IdSchema.safeParse(search.ruleSetUid).data,
		conditionUid: IdSchema.safeParse(search.conditionUid).data,
		productionUid: IdSchema.safeParse(search.productionUid).data,
		counterUid: IdSchema.safeParse(search.counterUid).data,
		intervalUid: IdSchema.safeParse(search.intervalUid).data,
		interaction:
			typeof search.interaction === "number" &&
			Number.isInteger(search.interaction) &&
			search.interaction >= 0
				? search.interaction
				: undefined,
	}),
	beforeLoad: ({ params, search }) => {
		const admitted = match(params.sectionId)
			.with("conditions", () => search.conditionUid !== undefined)
			.otherwise((id) => readSectionsFn().some((section) => section.id === id));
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
	const { StudioProjectIdItemsItemUidDetailSectionIdView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdItemsItemUidDetailSectionIdView"
	);
	return createLazyRoute("/_app/studio/$projectId/items/$itemUid/detail/$sectionId")({
		component: StudioProjectIdItemsItemUidDetailSectionIdView,
	});
});
