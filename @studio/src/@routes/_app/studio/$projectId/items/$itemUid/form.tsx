import { createFileRoute, createLazyRoute, Outlet, useParams } from "@tanstack/react-router";
import { readItemDetailSearchFn } from "~studio/item-authoring/fn/readItemDetailSearchFn";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";
import { match, P } from "ts-pattern";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import type { ItemDetailSearch } from "~studio/item-authoring/type/ItemDetailSearch";
import type { ItemFormSeed } from "~studio/item-authoring/type/ItemFormSeed";
import type { InteractionParticipant } from "~studio/item-apply-receive/type/InteractionParticipant";

interface StudioItemFormSearch extends Omit<ItemDetailSearch, "entryUid">, ItemFormSeed {
	readonly intervalUid?: number;
	readonly productionUid?: number;
	readonly interaction?: number;
	readonly enable?: OptionalCapability;
	readonly interactionBranch?: InteractionParticipant;
	readonly outcomeSet?: number;
	readonly outcomeRoll?: number;
	readonly outcomeIndex?: number;
}

/** Edit shares the View's Rule, Condition and Counter selection; only an Edit return writes `entryUid`. */
const readFormDetailSearchFn = (search: Record<string, unknown>) => {
	const { entryUid: _entryUid, ...shared } = readItemDetailSearchFn(search);
	return shared;
};

const readIndexFn = (value: unknown): number | undefined =>
	typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;

export const Route = createFileRoute("/_app/studio/$projectId/items/$itemUid/form")({
	validateSearch: (search): StudioItemFormSearch => ({
		...readFormDetailSearchFn(search),
		intervalUid: IdSchema.safeParse(search.intervalUid).data,
		productionUid: IdSchema.safeParse(search.productionUid).data,
		interaction: readIndexFn(search.interaction),
		defaultTitle:
			typeof search.defaultTitle === "string" && search.defaultTitle.length > 0
				? search.defaultTitle
				: undefined,
		enable: match(search.enable)
			.returnType<OptionalCapability | undefined>()
			.with(P.union("apply", "receive", "interval", "production"), (value) => value)
			.otherwise(() => undefined),
		create: search.create === true ? true : undefined,
		interactionBranch: match(search.interactionBranch)
			.returnType<InteractionParticipant | undefined>()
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
			const { enable, seed, selection } = Route.useSearch({
				select: ({
					defaultTitle,
					create,
					resourceUid,
					enable,
					interaction,
					outcomeSet,
					outcomeRoll,
					...rest
				}) => ({
					enable,
					seed: {
						defaultTitle,
						create,
						resourceUid,
					},
					selection: {
						...rest,
						interactionIndex: interaction,
						outcomeSetIndex: outcomeSet,
						outcomeRollIndex: outcomeRoll,
					},
				}),
				structuralSharing: true,
			});
			const params = useParams({
				strict: false,
			});
			return (
				<Form
					enableCapability={enable}
					seed={seed}
					selection={selection}
					sectionId={readSectionIdFn(params.sectionId, "form")}
					uid={itemUid}
				>
					<Outlet />
				</Form>
			);
		},
	});
});
