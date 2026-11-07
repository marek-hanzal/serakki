import { match } from "ts-pattern";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readInteractionSubjectsFn } from "./readInteractionSubjectsFn";
import { readItemLineUseUidFn } from "./readItemLineUseUidFn";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
import type { readReactionLineEntriesFn } from "~/reaction/fn/readReactionLineEntriesFn";

interface LineIdentity {
	readonly uid: string;
}

export namespace readItemLineSubjectsFn {
	/** Only consumer identities decide Self; unfinished authored Line bodies are irrelevant. */
	export interface Definition extends Pick<ItemSchema.Type, "uid" | "groups"> {
		readonly interactions?: readonly (Pick<
			InteractionSchema.Type,
			"uid" | "on" | "selector"
		> & {
			readonly dragged?: readInteractionLinesFn.Branch<LineIdentity>;
			readonly receiver?: readInteractionLinesFn.Branch<LineIdentity>;
		})[];
		readonly production?: {
			readonly lines: readonly LineIdentity[];
		};
		readonly interval?: readTimerLinesFn.Action<LineIdentity>;
		readonly lifetime?: readTimerLinesFn.Action<LineIdentity>;
		readonly reactions?: readonly ({
			readonly uid: string;
		} & readReactionLineEntriesFn.Action<LineIdentity>)[];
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
	let hasInteractionUse = false;
	const ordinary = [
		...(item.production?.lines ?? []).map((use) => ({
			type: "production" as const,
			uid: use.uid,
			lineUid: use.uid,
		})),
		...(
			[
				"interval",
				"lifetime",
			] as const
		).flatMap((type) =>
			(readTimerLinesFn(item, type) ?? []).map(({ uid }) => ({
				type,
				uid,
				lineUid: uid,
			})),
		),
		...(item.reactions ?? []).flatMap((reaction) =>
			reaction.type === "sequence"
				? []
				: reaction.lines.map((use) => ({
						type: "reaction" as const,
						uid: reaction.uid,
						lineUid: use.uid,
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
			for (const use of readInteractionLinesFn(
				branch === "dragged" ? interaction.dragged : interaction.receiver,
			)) {
				if (
					use.uid !== lineUid ||
					(executionUid !== undefined &&
						readItemLineUseUidFn({
							type: "interaction",
							uid: interaction.uid,
							branch,
							lineUid,
						}) !== executionUid)
				)
					continue;
				hasInteractionUse = true;
				const selected = readInteractionSubjectsFn({
					item,
					items,
					interaction,
					branch: branch === "dragged" ? "dragged" : "receiver",
				});
				for (const subject of selected) subjects.set(subject.uid, subject);
			}
	// An interaction with an unresolved selector in Studio still has a consumer.
	return subjects.size === 0 && !hasInteractionUse
		? [
				item,
			]
		: [
				...subjects.values(),
			];
};
