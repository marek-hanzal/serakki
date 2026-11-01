import { match } from "ts-pattern";

import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeProjection } from "~/outcome/type/OutcomeProjection";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

type ItemTitles = ReadonlyMap<string, Pick<ItemSchema.Type, "title" | "counters">>;

const projectOutcomeFn = (
	outcome: OutcomeSchema.Type,
	items: ItemTitles,
	spaces: readonly SpaceSchema.Type[] = [],
	playlists?: MusicSchema.Type["playlists"],
	ownerItemUid?: string,
):
	| OutcomeProjection.AuthoredItem
	| OutcomeProjection.Move
	| OutcomeProjection.Space
	| OutcomeProjection.SpaceReset
	| OutcomeProjection.Stack
	| OutcomeProjection.Restore
	| OutcomeProjection.Remove
	| OutcomeProjection.Counter
	| OutcomeProjection.Time
	| OutcomeProjection.Playlist =>
	match(outcome)
		.returnType<
			| OutcomeProjection.AuthoredItem
			| OutcomeProjection.Move
			| OutcomeProjection.Space
			| OutcomeProjection.SpaceReset
			| OutcomeProjection.Stack
			| OutcomeProjection.Restore
			| OutcomeProjection.Remove
			| OutcomeProjection.Counter
			| OutcomeProjection.Time
			| OutcomeProjection.Playlist
		>()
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
				type: "stack",
			},
			(outcome) => ({
				type: "stack",
				itemUid: outcome.itemUid,
				title: items.get(outcome.itemUid)?.title ?? outcome.itemUid,
				enable: outcome.enable,
				disable: outcome.disable,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "restore",
			},
			(outcome) => ({
				type: "restore",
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
				type: "move",
			},
			(outcome) => ({
				type: "move",
				distance: outcome.distance,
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
				...(typeof space === "object"
					? {
							spaceTitle: spaces.find(
								(definition) => definition.uid === space.spaceUid,
							)?.title,
						}
					: {}),
				enable,
				disable,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "item",
			},
			(outcome) => ({
				type: "item",
				activeRuleHints: [],
				itemUid: outcome.itemUid,
				placement: outcome.placement,
				...(outcome.spaceUid === undefined
					? {}
					: {
							spaceUid: outcome.spaceUid,
							spaceTitle: spaces.find(({ uid }) => uid === outcome.spaceUid)?.title,
						}),
				quantity: outcome.quantity,
				...(outcome.position === undefined
					? {}
					: {
							position: outcome.position,
						}),
				enable: outcome.enable,
				disable: outcome.disable,
				title: items.get(outcome.itemUid)?.title ?? outcome.itemUid,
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
): readonly OutcomeProjection.Set<OutcomeProjection.AuthoredItem>[] =>
	table?.map((set) => ({
		activeRuleHints: [],
		enable: set.enable,
		disable: set.disable,
		roll: set.roll.map((roll): OutcomeProjection.Roll<OutcomeProjection.AuthoredItem> => {
			const outcome = roll.outcome.map((outcome) =>
				projectOutcomeFn(outcome, items, spaces, playlists, ownerItemUid),
			);
			return match(roll)
				.returnType<OutcomeProjection.Roll<OutcomeProjection.AuthoredItem>>()
				.with(
					{
						type: "guaranteed",
					},
					() => ({
						outcome,
						kind: "guaranteed",
					}),
				)
				.with(
					{
						type: "chance",
					},
					(roll) => ({
						chance: roll.chance,
						outcome,
						kind: "chance",
					}),
				)
				.exhaustive();
		}),
		weight: set.weight,
	})) ?? [];
