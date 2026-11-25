import type { z } from "zod";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";

type Item = z.infer<typeof StateItemSchema>;

/** Builds the expected probe Item after a pulse and accounts for the revisions its Outcomes issued. */
export const creditCountersFn = (
	before: Item,
	after: Item | undefined,
	increments: readonly {
		readonly uid: number;
		readonly amount: number;
	}[],
) => {
	if (!after || after.revision <= before.revision) return undefined;
	const counters: NonNullable<Item["counters"]> = {};
	let revisions = 0;
	for (const { uid, amount } of increments) {
		const counter = before.counters?.[uid];
		if (!counter) return undefined;
		counters[uid] = {
			...counter,
			value: counter.value + amount,
		};
		if (amount !== 0) revisions++;
	}
	return {
		item: {
			...before,
			revision: after.revision,
			counters,
		},
		revisions,
	};
};
