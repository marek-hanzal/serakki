import { match } from "ts-pattern";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { matchesItemSelectorFn } from "./matchesItemSelectorFn";
import { readItemLineUseUidFn } from "./readItemLineUseUidFn";

export namespace readItemLineSubjectsFn {
	/** Only consumer identities decide Self; unfinished authored Line bodies are irrelevant. */
	export interface Definition extends Pick<ItemSchema.Type, "uid" | "groups"> {
		readonly merge?: readonly MergeSchema.Type[];
		readonly production?: {
			readonly lines: readonly {
				readonly uid: string;
				readonly lineUid: string;
			}[];
		};
		readonly interval?: {
			readonly lines: readonly {
				readonly lineUid: string;
			}[];
		};
		readonly lifetime?: {
			readonly lines: readonly {
				readonly lineUid: string;
			}[];
		};
		readonly reactions?: readonly {
			readonly uid: string;
			readonly lines: readonly {
				readonly lineUid: string;
			}[];
		}[];
	}
}

/** Self namespaces belong to actual consumers, independently of the authored Line's definition owner. */
export const readItemLineSubjectsFn = <Item extends readItemLineSubjectsFn.Definition>({
	item,
	lineUid,
	items,
	executionUid,
}: {
	readonly item: Item;
	readonly lineUid: string;
	readonly items: readonly Item[];
	readonly executionUid?: string;
}): readonly Item[] => {
	const subjects = new Map<string, Item>();
	const ordinary = [
		...(item.production?.lines ?? []).map((use) => ({
			type: "production" as const,
			uid: use.uid,
			lineUid: use.lineUid,
		})),
		...(item.interval?.lines ?? []).map((use) => ({
			type: "interval" as const,
			uid: use.lineUid,
			lineUid: use.lineUid,
		})),
		...(item.lifetime?.lines ?? []).map((use) => ({
			type: "lifetime" as const,
			uid: use.lineUid,
			lineUid: use.lineUid,
		})),
		...(item.reactions ?? []).flatMap((reaction) =>
			reaction.lines.map((use) => ({
				type: "reaction" as const,
				uid: reaction.uid,
				lineUid: use.lineUid,
			})),
		),
	];
	for (const use of ordinary)
		if (
			use.lineUid === lineUid &&
			(executionUid === undefined ||
				match(use)
					.with(
						{
							type: "reaction",
						},
						(use) => readItemLineUseUidFn(use),
					)
					.otherwise(({ type, uid }) =>
						readItemLineUseUidFn({
							type,
							uid,
						}),
					) === executionUid)
		)
			subjects.set(item.uid, item);
	for (const merge of item.merge ?? [])
		for (const branch of [
			"dragged",
			"target",
		] as const)
			for (const use of (branch === "dragged" ? merge.dragged : merge.receiver) ?? []) {
				if (
					use.lineUid !== lineUid ||
					(executionUid !== undefined &&
						readItemLineUseUidFn({
							type: "merge",
							uid: merge.uid,
							branch,
							lineUid,
						}) !== executionUid)
				)
					continue;
				const selected = match({
					merge,
					branch,
				})
					.with(
						{
							merge: {
								on: "dragged",
							},
							branch: "target",
						},
						({ merge }) =>
							items.filter((candidate) =>
								matchesItemSelectorFn({
									item: candidate,
									selector: merge.target,
								}),
							),
					)
					.with(
						{
							merge: {
								on: "received",
							},
							branch: "dragged",
						},
						() => items,
					)
					.otherwise(() => [
						item,
					]);
				for (const subject of selected) subjects.set(subject.uid, subject);
			}
	return subjects.size === 0
		? [
				item,
			]
		: [
				...subjects.values(),
			];
};
