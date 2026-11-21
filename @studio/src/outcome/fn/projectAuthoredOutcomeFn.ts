// long-file: 332 lines; one authored Outcome-plan projection: the private exhaustive per-Outcome match serves only the sequence/roll set mapping, which passes it the same title lookups.
import type { z } from "zod";
import { match, P } from "ts-pattern";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import type { GroupSchema } from "~/group/schema/GroupSchema";
import { readSelectorLabelFn } from "~studio/item-definition/fn/readSelectorLabelFn";
import { readDropDestinationLabelFn } from "~studio/outcome/fn/readDropDestinationLabelFn";
import { readDropTargetLabelFn } from "~studio/outcome/fn/readDropTargetLabelFn";
import { readOutcomeSetsFn } from "~studio/outcome/fn/readOutcomeSetsFn";

import type { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { OutcomeProjection } from "~studio/outcome/type/OutcomeProjection";

type ItemTitles = ReadonlyMap<number, Pick<ItemSchema.Type, "title" | "production">>;
type AtmosphereTitles = readonly Pick<z.infer<typeof AtmosphereSchema>, "uid" | "title">[];

const projectOutcomeFn = (
	outcome: z.infer<typeof OutcomeSchema>,
	items: ItemTitles,
	groups: readonly z.infer<typeof GroupSchema>[],
	spaces: readonly z.infer<typeof SpaceSchema>[] = [],
	playlists?: z.infer<typeof MusicSchema>["playlists"],
	ownerItemUid?: number,
	atmospheres?: AtmosphereTitles,
	counters: readonly z.infer<typeof CounterSchema>[] = [],
):
	| OutcomeProjection.AuthoredItem
	| OutcomeProjection.Move
	| OutcomeProjection.Space
	| OutcomeProjection.SpaceReset
	| OutcomeProjection.Replace
	| OutcomeProjection.SelfDrop
	| OutcomeProjection.Remove
	| OutcomeProjection.Counter
	| OutcomeProjection.CounterTransfer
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
			| OutcomeProjection.CounterTransfer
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
			}),
		)
		.with(
			{
				type: "time",
			},
			(outcome) => ({
				...outcome,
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
					lineUid: production?.uid,
					title: production?.title,
					targetItemTitle: showTargetItemTitle ? owner?.title : undefined,
				};
			},
		)
		.with(
			{
				type: P.union("counter", "counter-transfer"),
			},
			(outcome) => ({
				...outcome,
				title: counters.find(({ uid }) => uid === outcome.counterUid)?.title,
			}),
		)

		.with(
			{
				type: "replace",
			},
			(outcome) => ({
				type: outcome.type,
				title: items.get(outcome.itemUid)?.title ?? String(outcome.itemUid),
				available: outcome.available,
			}),
		)
		.with(
			{
				type: "remove",
			},
			(outcome) => ({
				type: "remove",
				available: outcome.available,
			}),
		)
		.with(
			{
				type: "playlist",
			},
			(outcome) => ({
				type: "playlist",
				title: playlists?.[outcome.playlistUid]?.title,
				available: outcome.available,
			}),
		)
		.with(
			{
				type: "move",
			},
			(outcome) => ({
				type: "move",
				title:
					outcome.target === undefined
						? "Wander"
						: readSelectorLabelFn({
								selector: outcome.target,
								items,
								groups,
							}),
				available: outcome.available,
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
				destinationLabel:
					outcome.destination === undefined
						? undefined
						: readDropDestinationLabelFn(outcome.destination, spaces),
				available: outcome.available,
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
				targetLabel:
					outcome.target === undefined
						? undefined
						: readDropTargetLabelFn({
								target: outcome.target,
								spaces,
							}),
				destinationLabel:
					outcome.destination === undefined
						? undefined
						: readDropDestinationLabelFn(outcome.destination, spaces),
				available: outcome.available,
			}),
		)
		.exhaustive();

/** Projects canonical authored table into the shared visible table structure. */
export const projectAuthoredOutcomeFn = (
	table: z.infer<typeof OutcomePlanSchema> | undefined,
	items: ItemTitles,
	groups: readonly z.infer<typeof GroupSchema>[],
	spaces: readonly z.infer<typeof SpaceSchema>[] = [],
	playlists?: z.infer<typeof MusicSchema>["playlists"],
	ownerItemUid?: number,
	atmospheres?: AtmosphereTitles,
	counters: readonly z.infer<typeof CounterSchema>[] = [],
): readonly OutcomeProjection.Set<OutcomeProjection.AuthoredItem>[] =>
	readOutcomeSetsFn(table).map((set) => ({
		...match(set)
			.with(
				{
					available: P.number,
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
							groups,
							spaces,
							playlists,
							ownerItemUid,
							atmospheres,
							counters,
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
								groups,
								spaces,
								playlists,
								ownerItemUid,
								atmospheres,
								counters,
							),
						),
					})),
				}),
			)
			.exhaustive(),
	}));
