import { match, P } from "ts-pattern";
import { createFileRoute } from "@tanstack/react-router";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";

const readIndexFn = (value: unknown): number | undefined =>
	typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;

const readTextFn = (value: unknown): string | undefined =>
	typeof value === "string" && value.length > 0 ? value : undefined;

export const createStudioProjectIdItemsItemUidFormRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/items/$itemUid/form"
		| "/my/studio/$projectId/items/$itemUid/form"
		| "/studio-demo/studio/$projectId/items/$itemUid/form",
) => {
	interface StudioItemFormSearch {
		readonly defaultTitle?: string;
		readonly enable?: OptionalCapability;
		readonly create?: boolean;
		readonly lineUid?: string;
		readonly ruleSetUid?: string;
		readonly conditionUid?: string;
		readonly counterUid?: string;
		readonly counterBound?: "min" | "max";
		readonly reactionUid?: string;
		readonly influenceUid?: string;
		readonly productionUid?: string;
		readonly input?: number;
		readonly rule?: number;
		readonly when?: number;
		readonly interaction?: number;
		readonly interactionBranch?: "dragged" | "receiver";
		readonly outcomeSet?: number;
		readonly outcomeRoll?: number;
		readonly outcomeIndex?: number;
		readonly resourceUid?: string;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): StudioItemFormSearch => ({
			defaultTitle: readTextFn(search.defaultTitle),
			enable: match(search.enable)
				.returnType<OptionalCapability | undefined>()
				.with(
					P.union("apply", "receive", "lifetime", "interval", "production"),
					(value) => value,
				)
				.otherwise(() => undefined),
			create: search.create === true ? true : undefined,
			lineUid: readTextFn(search.lineUid),
			ruleSetUid: readTextFn(search.ruleSetUid),
			conditionUid: readTextFn(search.conditionUid),
			counterUid: readTextFn(search.counterUid),
			counterBound:
				search.counterBound === "min" || search.counterBound === "max"
					? search.counterBound
					: undefined,
			reactionUid: readTextFn(search.reactionUid),
			influenceUid: readTextFn(search.influenceUid),
			productionUid: readTextFn(search.productionUid),
			input: readIndexFn(search.input),
			rule: readIndexFn(search.rule),
			when: readIndexFn(search.when),
			interaction: readIndexFn(search.interaction),
			interactionBranch: match(search.interactionBranch)
				.with(P.union("dragged", "receiver"), (value) => value)
				.otherwise(() => undefined),
			outcomeSet: readIndexFn(search.outcomeSet),
			outcomeRoll: readIndexFn(search.outcomeRoll),
			outcomeIndex: readIndexFn(search.outcomeIndex),
			resourceUid: readTextFn(search.resourceUid),
		}),
	});
};
