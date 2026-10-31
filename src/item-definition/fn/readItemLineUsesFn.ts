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
		"units",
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
				.with(
					"units",
					() =>
						({
							type: "units",
							trigger: "item-termination",
							terminationCause: "depleted",
						}) satisfies {
							type: "units";
							trigger: "item-termination";
							terminationCause: "depleted";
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
	return executions;
};
