import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import { readDropTargetLabelFn } from "~/outcome/fn/readDropTargetLabelFn";
import { readDropDestinationLabelFn } from "~/outcome/fn/readDropDestinationLabelFn";
import { match, P } from "ts-pattern";

import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeProjection } from "~/outcome/type/OutcomeProjection";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

type ItemTitles = ReadonlyMap<
	string,
	Pick<ItemSchema.Type, "title" | "counters" | "production" | "lines">
>;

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
	| OutcomeProjection.Lock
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
			| OutcomeProjection.Lock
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
				const productionOwnerItemUid =
					outcome.target.type === "self"
						? ownerItemUid
						: outcome.target.query.selector.itemUid;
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
					lineUid: production?.lineUid,
					title: owner?.lines.find(({ uid }) => uid === production?.lineUid)?.title,
					targetItemTitle: outcome.target.type === "query" ? owner?.title : undefined,
					activeRuleHints: [],
				};
			},
		)
		.with(
			{
				type: "counter",
			},
			(outcome) => {
				const counterOwnerItemUid = match(outcome.target)
					.with(
						{
							type: "self",
						},
						() => ownerItemUid,
					)
					.with(
						{
							type: "query",
						},
						({ query }) => query.selector.itemUid,
					)
					.exhaustive();
				const owner =
					counterOwnerItemUid === undefined ? undefined : items.get(counterOwnerItemUid);
				return {
					...outcome,
					counterOwnerItemUid,
					title: owner?.counters?.find(({ uid }) => uid === outcome.counterUid)?.title,
					targetItemTitle: outcome.target.type === "query" ? owner?.title : undefined,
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
				enable: outcome.enable,
				disable: outcome.disable,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "remove",
			},
			(outcome) => ({
				type: "remove",
				enable: outcome.enable,
				disable: outcome.disable,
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
				enable: outcome.enable,
				disable: outcome.disable,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "lock",
			},
			(outcome) => ({
				...outcome,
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
				enable: outcome.enable,
				disable: outcome.disable,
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
				enable: outcome.enable,
				disable: outcome.disable,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "space",
			},
			({ space, enable, disable }) => ({
				type: "space",
				space,
				...match(space)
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
				enable,
				disable,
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
				enable: outcome.enable,
				disable: outcome.disable,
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
				position: outcome.position,
				target: outcome.target,
				targetLabel:
					outcome.target === undefined
						? undefined
						: readDropTargetLabelFn({
								target: outcome.target,
								items,
								spaces,
							}),
				destination: outcome.destination,
				destinationLabel:
					outcome.destination === undefined
						? undefined
						: readDropDestinationLabelFn(outcome.destination, spaces),
				title: items.get(outcome.itemUid)?.title ?? outcome.itemUid,
				enable: outcome.enable,
				disable: outcome.disable,
				activeRuleHints: [],
			}),
		)
		.exhaustive();

/** Projects canonical authored table into the shared visible table structure. */
export const projectAuthoredOutcomeFn = (
	table: OutcomeTableSchema.Type | undefined,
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
					enable: P.string,
					disable: P.string,
				},
				({ enable, disable }) => ({
					enable,
					disable,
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
