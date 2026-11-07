import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import { readDropTargetLabelFn } from "~/outcome/fn/readDropTargetLabelFn";
import { readDropDestinationLabelFn } from "~/outcome/fn/readDropDestinationLabelFn";
import { match, P } from "ts-pattern";

import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeProjection } from "~/outcome/type/OutcomeProjection";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

type ItemTitles = ReadonlyMap<string, Pick<ItemSchema.Type, "title" | "counters" | "production">>;

const projectOutcomeFn = (
	outcome: OutcomeSchema.Type,
	items: ItemTitles,
	spaces: readonly SpaceSchema.Type[] = [],
	playlists?: MusicSchema.Type["playlists"],
	ownerItemUid?: string,
	atmospheres?: readonly {
		readonly uid: string;
		readonly title: string;
	}[],
):
	| OutcomeProjection.AuthoredItem
	| OutcomeProjection.Move
	| OutcomeProjection.Space
	| OutcomeProjection.SpaceReset
	| OutcomeProjection.Replace
	| OutcomeProjection.SelfDrop
	| OutcomeProjection.Remove
	| OutcomeProjection.Counter
	| OutcomeProjection.Order
	| OutcomeProjection.Time
	| OutcomeProjection.Atmosphere
	| OutcomeProjection.Playlist =>
	match(outcome)
		.returnType<
			| OutcomeProjection.AuthoredItem
			| OutcomeProjection.Move
			| OutcomeProjection.Space
			| OutcomeProjection.SpaceReset
			| OutcomeProjection.Replace
			| OutcomeProjection.SelfDrop
			| OutcomeProjection.Remove
			| OutcomeProjection.Counter
			| OutcomeProjection.Order
			| OutcomeProjection.Time
			| OutcomeProjection.Atmosphere
			| OutcomeProjection.Playlist
		>()
		.with(
			{
				type: "atmosphere",
			},
			(outcome) => ({
				...outcome,
				title: atmospheres?.find(({ uid }) => uid === outcome.atmosphereUid)?.title,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "time",
			},
			(outcome) => ({
				...outcome,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "order",
			},
			(outcome) => {
				const { productionOwnerItemUid, showTargetItemTitle } = match(outcome.target)
					.with(
						{
							type: "self",
						},
						() => ({
							productionOwnerItemUid: ownerItemUid,
							showTargetItemTitle: false,
						}),
					)
					.with(
						{
							type: "query",
							itemUid: P.select(),
						},
						(itemUid) => ({
							productionOwnerItemUid: itemUid,
							showTargetItemTitle: true,
						}),
					)
					.exhaustive();
				const owner =
					productionOwnerItemUid === undefined
						? undefined
						: items.get(productionOwnerItemUid);
				const production = owner?.production?.lines.find(
					({ uid }) => uid === outcome.productionUid,
				);
				return {
					...outcome,
					productionOwnerItemUid,
					lineUid: production?.uid,
					title: production?.title,
					targetItemTitle: showTargetItemTitle ? owner?.title : undefined,
					activeRuleHints: [],
				};
			},
		)
		.with(
			{
				type: "counter",
			},
			(outcome) => {
				const { counterOwnerItemUid, showTargetItemTitle } = match(outcome.target)
					.with(
						{
							type: "self",
						},
						() => ({
							counterOwnerItemUid: ownerItemUid,
							showTargetItemTitle: false,
						}),
					)
					.with(
						{
							type: "query",
							itemUid: P.select(),
						},
						(itemUid) => ({
							counterOwnerItemUid: itemUid,
							showTargetItemTitle: true,
						}),
					)
					.exhaustive();
				const owner =
					counterOwnerItemUid === undefined ? undefined : items.get(counterOwnerItemUid);
				return {
					...outcome,
					counterOwnerItemUid,
					title: owner?.counters?.find(({ uid }) => uid === outcome.counterUid)?.title,
					targetItemTitle: showTargetItemTitle ? owner?.title : undefined,
					activeRuleHints: [],
				};
			},
		)
		.with(
			{
				type: "replace",
			},
			(outcome) => ({
				type: outcome.type,
				itemUid: outcome.itemUid,
				title: items.get(outcome.itemUid)?.title ?? outcome.itemUid,
				available: outcome.available,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "remove",
			},
			(outcome) => ({
				type: "remove",
				available: outcome.available,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "playlist",
			},
			(outcome) => ({
				type: "playlist",
				playlistUid: outcome.playlistUid,
				title:
					outcome.playlistUid === undefined
						? undefined
						: playlists?.[outcome.playlistUid]?.title,
				available: outcome.available,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "move",
			},
			(outcome) => ({
				type: "move",
				target: outcome.target,
				title:
					outcome.target === undefined
						? "Wander"
						: readSelectorLabelFn({
								selector: outcome.target,
								items,
							}),
				available: outcome.available,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "space-reset",
			},
			(outcome) => ({
				type: "space-reset",
				spaceUid: outcome.spaceUid,
				...(outcome.targetSpaceUid === undefined
					? {}
					: {
							targetSpaceUid: outcome.targetSpaceUid,
						}),
				title: spaces.find((definition) => definition.uid === outcome.spaceUid)?.title,
				available: outcome.available,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "space",
			},
			(outcome) => ({
				type: "space",
				space: outcome.space,
				...match(outcome.space)
					.with(
						{
							spaceUid: P.select(),
						},
						(spaceUid) => ({
							spaceTitle: spaces.find((definition) => definition.uid === spaceUid)
								?.title,
						}),
					)
					.otherwise(() => ({})),
				available: outcome.available,
				activeRuleHints: [],
			}),
		)

		.with(
			{
				type: "item",
				subject: "self",
			},
			(outcome) => ({
				type: "self-drop",
				placement: outcome.placement,
				destination: outcome.destination,
				destinationLabel:
					outcome.destination === undefined
						? undefined
						: readDropDestinationLabelFn(outcome.destination, spaces),
				available: outcome.available,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "item",
				subject: "item",
			},
			(outcome) => ({
				subject: "item",
				type: "item",
				itemUid: outcome.itemUid,
				quantity: outcome.quantity,
				placement: outcome.placement,
				target: outcome.target,
				targetLabel:
					outcome.target === undefined
						? undefined
						: readDropTargetLabelFn({
								target: outcome.target,
								spaces,
							}),
				destination: outcome.destination,
				destinationLabel:
					outcome.destination === undefined
						? undefined
						: readDropDestinationLabelFn(outcome.destination, spaces),
				title: items.get(outcome.itemUid)?.title ?? outcome.itemUid,
				available: outcome.available,
				activeRuleHints: [],
			}),
		)
		.exhaustive();

/** Projects canonical authored table into the shared visible table structure. */
export const projectAuthoredOutcomeFn = (
	table: OutcomePlanSchema.Type | undefined,
	items: ItemTitles,
	spaces: readonly SpaceSchema.Type[] = [],
	playlists?: MusicSchema.Type["playlists"],
	ownerItemUid?: string,
	atmospheres?: readonly {
		readonly uid: string;
		readonly title: string;
	}[],
): readonly OutcomeProjection.Set<OutcomeProjection.AuthoredItem>[] =>
	readOutcomeSetsFn(table).map((set) => ({
		activeRuleHints: [],
		...match(set)
			.with(
				{
					available: P.string,
				},
				({ available }) => ({
					available,
				}),
			)
			.otherwise(() => ({})),
		...match(set)
			.with(
				{
					weight: P.number,
				},
				({ weight }) => ({
					weight,
				}),
			)
			.otherwise(() => ({})),
		...match(set)
			.with(
				{
					type: "sequence",
				},
				({ outcome }) => ({
					type: "sequence" as const,
					outcome: outcome.map((entry) =>
						projectOutcomeFn(
							entry,
							items,
							spaces,
							playlists,
							ownerItemUid,
							atmospheres,
						),
					),
				}),
			)
			.with(
				{
					type: "roll",
				},
				({ roll }) => ({
					type: "roll" as const,
					roll: roll.map(({ chance, outcome }) => ({
						chance,
						outcome: outcome.map((entry) =>
							projectOutcomeFn(
								entry,
								items,
								spaces,
								playlists,
								ownerItemUid,
								atmospheres,
							),
						),
					})),
				}),
			)
			.exhaustive(),
	}));
