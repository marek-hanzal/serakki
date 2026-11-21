import { createFileRoute, createLazyRoute, Outlet, useParams } from "@tanstack/react-router";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";
import { match, P } from "ts-pattern";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";

const readIndexFn = (value: unknown): number | undefined =>
	typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;

const readTextFn = (value: unknown): string | undefined =>
	typeof value === "string" && value.length > 0 ? value : undefined;

interface StudioItemFormSearch {
	readonly defaultTitle?: string;
	readonly enable?: OptionalCapability;
	readonly create?: boolean;
	readonly ruleSetUid?: number;
	readonly conditionUid?: number;
	readonly counterUid?: number;
	readonly intervalUid?: number;
	readonly productionUid?: number;
	readonly input?: number;
	readonly rule?: number;
	readonly interaction?: number;
	readonly interactionBranch?: "dragged" | "receiver";
	readonly outcomeSet?: number;
	readonly outcomeRoll?: number;
	readonly outcomeIndex?: number;
	readonly resourceUid?: number;
}

export const Route = createFileRoute("/_app/studio/$projectId/items/$itemUid/form")({
	validateSearch: (search): StudioItemFormSearch => ({
		defaultTitle: readTextFn(search.defaultTitle),
		enable: match(search.enable)
			.returnType<OptionalCapability | undefined>()
			.with(P.union("apply", "receive", "interval", "production"), (value) => value)
			.otherwise(() => undefined),
		create: search.create === true ? true : undefined,
		ruleSetUid: IdSchema.safeParse(search.ruleSetUid).data,
		conditionUid: IdSchema.safeParse(search.conditionUid).data,
		counterUid: IdSchema.safeParse(search.counterUid).data,
		intervalUid: IdSchema.safeParse(search.intervalUid).data,
		productionUid: IdSchema.safeParse(search.productionUid).data,
		input: readIndexFn(search.input),
		rule: readIndexFn(search.rule),
		interaction: readIndexFn(search.interaction),
		interactionBranch: match(search.interactionBranch)
			.with(P.union("dragged", "receiver"), (value) => value)
			.otherwise(() => undefined),
		outcomeSet: readIndexFn(search.outcomeSet),
		outcomeRoll: readIndexFn(search.outcomeRoll),
		outcomeIndex: readIndexFn(search.outcomeIndex),
		resourceUid: IdSchema.safeParse(search.resourceUid).data,
	}),
}).lazy(async () => {
	const { Form } = await import("~studio/item-authoring/ui/Form");
	return createLazyRoute("/_app/studio/$projectId/items/$itemUid/form")({
		component: () => {
			const { itemUid } = Route.useParams();
			const {
				defaultTitle,
				enable,
				create,
				ruleSetUid,
				conditionUid,
				counterUid,
				intervalUid,
				productionUid,
				input,
				rule,
				interaction,
				interactionBranch,
				outcomeSet,
				outcomeRoll,
				outcomeIndex,
				resourceUid,
			} = Route.useSearch();
			const params = useParams({
				strict: false,
			});
			return (
				<Form
					defaultTitle={defaultTitle}
					enableCapability={enable}
					create={create}
					inputIndex={input}
					ruleIndex={rule}
					interactionIndex={interaction}
					interactionBranch={interactionBranch}
					outcomeSetIndex={outcomeSet}
					outcomeRollIndex={outcomeRoll}
					outcomeIndex={outcomeIndex}
					ruleSetUid={ruleSetUid}
					conditionUid={conditionUid}
					counterUid={counterUid}
					intervalUid={intervalUid}
					productionUid={productionUid}
					resourceUid={resourceUid}
					sectionId={readSectionIdFn(params.sectionId, "form")}
					uid={itemUid}
				>
					<Outlet />
				</Form>
			);
		},
	});
});
