import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import type { LineExecutionDefinition } from "~/line-execution/type/LineExecutionDefinition";

export namespace readItemLineExecutionsFn {
	export interface Props {
		readonly item: ItemSchema.Type;
	}
}

/** Resolves each consumer's immutable recipe reference without sharing its runtime bucket. */
export const readItemLineExecutionsFn = ({ item }: readItemLineExecutionsFn.Props) => {
	const executions: LineExecutionDefinition[] = [];
	for (const production of item.production?.lines ?? []) {
		const line = item.lines.find((line) => line.uid === production.lineUid);
		if (line === undefined) continue;
		executions.push({
			...line,
			...production,
			uid: readLineExecutionUidFn({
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
		for (const lineUid of item[type]?.lines ?? []) {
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
				uid: readLineExecutionUidFn({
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
