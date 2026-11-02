import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";

export namespace readItemLineUsesFn {
	export interface Props {
		readonly item: ItemSchema.Type;
	}
}

/** Resolves each consumer's immutable recipe reference without sharing its runtime bucket. */
export const readItemLineUsesFn = ({ item }: readItemLineUsesFn.Props) => {
	const executions: ItemLineUse[] = [];
	for (const production of item.production?.lines ?? []) {
		const line = item.lines.find((line) => line.uid === production.lineUid);
		if (line === undefined) continue;
		executions.push({
			...line,
			...production,
			uid: readItemLineUseUidFn({
				type: "production",
				uid: production.uid,
			}),
			lineUid: line.uid,
			type: "production",
			sourceUid: production.uid,
			trigger: "manual",
		});
	}
	for (const type of [
		"interval",
		"lifetime",
	] as const) {
		for (const { lineUid, weight } of item[type]?.lines ?? []) {
			const line = item.lines.find((line) => line.uid === lineUid);
			if (line === undefined) continue;
			const context = match(type)
				.with(
					"interval",
					() =>
						({
							type: "interval",
							trigger: "clock-interval",
						}) satisfies {
							type: "interval";
							trigger: "clock-interval";
						},
				)
				.with(
					"lifetime",
					() =>
						({
							type: "lifetime",
							trigger: "item-termination",
							terminationCause: "expired",
						}) satisfies {
							type: "lifetime";
							trigger: "item-termination";
							terminationCause: "expired";
						},
				)
				.exhaustive();
			executions.push({
				...line,
				weight,
				uid: readItemLineUseUidFn({
					type,
					uid: line.uid,
				}),
				lineUid: line.uid,
				...context,
				sourceUid: line.uid,
				runtimeMs: 0,
				default: false,
				ui: "simple",
			});
		}
	}
	for (const reaction of item.reactions ?? []) {
		for (const { lineUid, weight } of reaction.lines) {
			const line = item.lines.find(({ uid }) => uid === lineUid);
			if (line === undefined) continue;
			executions.push({
				...line,
				uid: readItemLineUseUidFn({
					type: "reaction",
					uid: reaction.uid,
					lineUid,
				}),
				lineUid,
				weight,
				type: "reaction",
				sourceUid: reaction.uid,
				trigger: "condition",
				conditionUid: reaction.conditionUid,
				reactionTitle: reaction.title,
			});
		}
	}
	for (const interaction of item.interactions ?? []) {
		for (const branch of [
			"dragged",
			"target",
		] as const) {
			for (const { lineUid, weight } of (branch === "dragged"
				? interaction.dragged
				: interaction.receiver) ?? []) {
				const line = item.lines.find(({ uid }) => uid === lineUid);
				if (line === undefined) continue;
				executions.push({
					...line,
					uid: readItemLineUseUidFn({
						type: "interaction",
						uid: interaction.uid,
						branch,
						lineUid,
					}),
					lineUid,
					weight,
					type: "interaction",
					sourceUid: interaction.uid,
					trigger: "interaction",
					interactionOn: interaction.on,
					interactionBranch: branch,
				});
			}
		}
	}
	return executions;
};
