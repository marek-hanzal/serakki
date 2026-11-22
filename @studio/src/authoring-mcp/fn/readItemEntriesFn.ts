import { match } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemEntryCollectionSchema } from "~studio/item-authoring/schema/ItemEntryCollectionSchema";

export namespace readItemEntriesFn {
	export interface Props {
		readonly config: GameConfig;
		readonly item: ItemSchema.Type;
		readonly at: ItemEntryCollectionSchema.Type;
		readonly uid?: number;
	}
	/** An index without uid, the exact authored entry with uid, or undefined when that uid is absent. */
	export type Result =
		| {
				readonly entries: readonly {
					readonly uid: number;
					readonly title: string;
				}[];
		  }
		| {
				readonly value: {
					readonly uid: number;
				};
		  }
		| undefined;
}

const readInteractionTitleFn =
	(config: GameConfig) =>
	({ on, selector }: InteractionSchema.Type) =>
		`${on} ${match(selector)
			.with(
				{
					type: "item",
				},
				({ itemUid }) =>
					`item ${JSON.stringify(config.itemById.get(itemUid)?.title ?? itemUid)}`,
			)
			.with(
				{
					type: "group",
				},
				({ groupUid }) =>
					`group ${JSON.stringify(config.groups.find(({ uid }) => uid === groupUid)?.title ?? groupUid)}`,
			)
			.with(
				{
					type: "any",
				},
				() => "any",
			)
			.exhaustive()}`;

/** Exact authored projection of one UID-addressed collection; no hydration, evaluation or retained mirror. */
export const readItemEntriesFn = ({
	config,
	item,
	at,
	uid,
}: readItemEntriesFn.Props): readItemEntriesFn.Result => {
	const viewFn = <
		Entry extends {
			readonly uid: number;
		},
	>(
		entries: readonly Entry[] = [],
		titleFn: (entry: Entry) => string,
	): readItemEntriesFn.Result => {
		if (uid === undefined)
			return {
				entries: entries.map((entry) => ({
					uid: entry.uid,
					title: titleFn(entry),
				})),
			};
		const value = entries.find((entry) => entry.uid === uid);
		return value === undefined
			? undefined
			: {
					value,
				};
	};
	switch (at) {
		case "counters":
			return viewFn(
				item.counters,
				({ uid }) =>
					config.counters.find((counter) => counter.uid === uid)?.title ?? String(uid),
			);
		case "conditions":
			return viewFn(item.conditions, ({ title }) => title);
		case "interactions":
			return viewFn(item.interactions, readInteractionTitleFn(config));
		case "interval":
			return viewFn(item.interval, ({ intervalMs }) => `Every ${intervalMs / 1000} s`);
		case "production.lines":
			return viewFn(item.production?.lines, ({ title }) => title);
		default:
			return at satisfies never;
	}
};
