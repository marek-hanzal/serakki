import { match, P } from "ts-pattern";
import type { z } from "zod";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { readOutcomeRollsFn } from "~studio/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~studio/outcome/fn/readOutcomeSetsFn";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { DropDestinationSchema } from "~/outcome/schema/DropDestinationSchema";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";

import { readItemLineEntriesFn } from "~/production/fn/readItemLineEntriesFn";
import { readItemOutcomeEntriesFn } from "./readItemOutcomeEntriesFn";

interface Operation {
	readonly ownerUid: IdSchema.Type;
	/** Line inputs or the interaction counterparty; each needs at least one reachable match. */
	readonly requires: readonly SelectorSchema.Type[];
	readonly plan: z.infer<typeof OutcomePlanSchema>;
}

const readOperationsFn = (itemUid: IdSchema.Type, item: ItemSchema.Type): Operation[] => [
	...readItemLineEntriesFn({
		itemUid,
		item,
	}).map(({ line }) => ({
		ownerUid: itemUid,
		requires: line.input.map(({ query }) => query.selector),
		plan: line.outcome,
	})),
	...readItemOutcomeEntriesFn({
		itemUid,
		item,
	}).flatMap(({ line, interaction, outcome }) =>
		line === undefined
			? [
					{
						ownerUid: itemUid,
						requires:
							interaction === undefined
								? []
								: [
										interaction.rule.selector,
									],
						plan: outcome,
					},
				]
			: [],
	),
];

type Place =
	| z.infer<typeof DropDestinationSchema>
	| z.infer<typeof DropTargetSchema>
	| z.infer<typeof SpaceDestinationSchema>
	| undefined;

/** Previous, Parent and an omitted destination reuse an existing instance and add no Space definition. */
const readPlaceSpaceUidsFn = (...places: readonly Place[]) =>
	places.flatMap((place) =>
		match(place)
			.returnType<IdSchema.Type[]>()
			.with(
				P.union(undefined, "previous", {
					type: "parent",
				}),
				() => [],
			)
			.with(
				{
					type: P.union("space", "inventory", "position"),
				},
				({ spaceUid }) => [
					spaceUid,
				],
			)
			.exhaustive(),
	);

/** Item definitions an Outcome creates and Space definitions whose Board it can instantiate. Order starts a Line that runs on its own terms. */
const readOutcomeProductsFn = (outcome: z.infer<typeof OutcomeSchema>) =>
	match(outcome)
		.with(
			{
				type: "item",
				subject: "item",
			},
			({ itemUid, destination, target }) => ({
				itemUids: [
					itemUid,
				],
				spaceUids: readPlaceSpaceUidsFn(destination, target),
			}),
		)
		.with(
			{
				type: "item",
				subject: "self",
			},
			({ destination }) => ({
				itemUids: [],
				spaceUids: readPlaceSpaceUidsFn(destination),
			}),
		)
		.with(
			{
				type: "replace",
			},
			({ itemUid }) => ({
				itemUids: [
					itemUid,
				],
				spaceUids: [],
			}),
		)
		.with(
			{
				type: "space",
			},
			({ space }) => ({
				itemUids: [],
				spaceUids: readPlaceSpaceUidsFn(space),
			}),
		)
		.with(
			{
				type: "space-reset",
			},
			({ spaceUid }) => ({
				itemUids: [],
				spaceUids: [
					spaceUid,
				],
			}),
		)
		.with(
			{
				type: P.union(
					"counter",
					"counter-transfer",
					"order",
					"move",
					"playlist",
					"atmosphere",
					"time",
					"remove",
				),
			},
			() => ({
				itemUids: [],
				spaceUids: [],
			}),
		)
		.exhaustive();

/**
 * Item definitions that can appear from the start, over-approximated from authored config alone.
 *
 * A fixpoint seeded by the Boards initialized at startup: a reachable Space adds its Board
 * Items. A Line, Interval or interaction branch runs once its owner and every gating selector (Line
 * inputs, the interaction counterparty) have a reachable match; its Outcomes in every set and roll
 * add spawned and replacing Items and the Spaces they enter, reset or drop into. Conditions, Rules,
 * Counters and chances are ignored, so an Item outside the result can never appear.
 */
export const readReachableItemUidsFn = (
	config: GameConfig,
	globalSpaceUids: readonly IdSchema.Type[],
): ReadonlySet<IdSchema.Type> => {
	const reachable = new Map<IdSchema.Type, ItemSchema.Type>();
	const spaces = new Set<IdSchema.Type>();
	const addItemFn = (itemUid: IdSchema.Type) => {
		const item = config.itemById.get(itemUid);
		if (item !== undefined) reachable.set(itemUid, item);
	};
	const addSpaceFn = (spaceUid: IdSchema.Type) => {
		if (spaces.has(spaceUid)) return;
		spaces.add(spaceUid);
		for (const { itemUid } of config.spaces.find(({ uid }) => uid === spaceUid)?.board ?? [])
			addItemFn(itemUid);
	};
	const isSatisfiedFn = (selector: SelectorSchema.Type) => {
		for (const item of reachable.values())
			if (
				matchesItemSelectorFn({
					item,
					selector,
				})
			)
				return true;
		return false;
	};

	for (const spaceUid of globalSpaceUids) addSpaceFn(spaceUid);
	let pending = Array.from(config.itemById).flatMap(([itemUid, item]) =>
		readOperationsFn(itemUid, item),
	);
	// Reachability only grows, so each pass retries the operations still waiting until none runs.
	let ran = true;
	while (ran) {
		ran = false;
		const waiting: Operation[] = [];
		for (const operation of pending) {
			if (!reachable.has(operation.ownerUid) || !operation.requires.every(isSatisfiedFn)) {
				waiting.push(operation);
				continue;
			}
			ran = true;
			for (const set of readOutcomeSetsFn(operation.plan))
				for (const roll of readOutcomeRollsFn(set))
					for (const outcome of roll.outcome) {
						const { itemUids, spaceUids } = readOutcomeProductsFn(outcome);
						for (const itemUid of itemUids) addItemFn(itemUid);
						for (const spaceUid of spaceUids) addSpaceFn(spaceUid);
					}
		}
		pending = waiting;
	}
	return new Set(reachable.keys());
};
