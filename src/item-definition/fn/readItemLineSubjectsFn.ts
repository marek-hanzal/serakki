import { match } from "ts-pattern";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { matchesItemSelectorFn } from "./matchesItemSelectorFn";
import { readItemLineUseUidFn } from "./readItemLineUseUidFn";

export namespace readItemLineSubjectsFn {
	/** Only consumer identities decide Self; unfinished authored Line bodies are irrelevant. */
	export interface Definition extends Pick<ItemSchema.Type, "uid" | "groups"> {
		readonly interactions?: readonly (Pick<
			InteractionSchema.Type,
			"uid" | "on" | "selector"
		> & {
			readonly dragged?: readonly {
				readonly line: {
					readonly uid: string;
				};
			}[];
			readonly receiver?: readonly {
				readonly line: {
					readonly uid: string;
				};
			}[];
		})[];
		readonly production?: {
			readonly lines: readonly {
				readonly uid: string;
				readonly line: {
					readonly uid: string;
				};
			}[];
		};
		readonly interval?: {
			readonly lines: readonly {
				readonly line: {
					readonly uid: string;
				};
			}[];
		};
		readonly lifetime?: {
			readonly lines: readonly {
				readonly line: {
					readonly uid: string;
				};
			}[];
		};
		readonly reactions?: readonly {
			readonly uid: string;
			readonly lines: readonly {
				readonly line: {
					readonly uid: string;
				};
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
			lineUid: use.line.uid,
		})),
		...(item.interval?.lines ?? []).map((use) => ({
			type: "interval" as const,
			uid: use.line.uid,
			lineUid: use.line.uid,
		})),
		...(item.lifetime?.lines ?? []).map((use) => ({
			type: "lifetime" as const,
			uid: use.line.uid,
			lineUid: use.line.uid,
		})),
		...(item.reactions ?? []).flatMap((reaction) =>
			reaction.lines.map((use) => ({
				type: "reaction" as const,
				uid: reaction.uid,
				lineUid: use.line.uid,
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
	for (const interaction of item.interactions ?? [])
		for (const branch of [
			"dragged",
			"target",
		] as const)
			for (const use of (branch === "dragged" ? interaction.dragged : interaction.receiver) ??
				[]) {
				if (
					use.line.uid !== lineUid ||
					(executionUid !== undefined &&
						readItemLineUseUidFn({
							type: "interaction",
							uid: interaction.uid,
							branch,
							lineUid,
						}) !== executionUid)
				)
					continue;
				const selected = match({
					interaction,
					branch,
				})
					.with(
						{
							interaction: {
								on: "apply",
							},
							branch: "target",
						},
						{
							interaction: {
								on: "receive",
							},
							branch: "dragged",
						},
						({ interaction }) =>
							items.filter((candidate) =>
								matchesItemSelectorFn({
									item: candidate,
									selector: interaction.selector,
								}),
							),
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
