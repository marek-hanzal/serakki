import type { CounterSchema } from "~/counter/schema/CounterSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

export namespace readSelfCounterChoicesFn {
	export type Choice = Pick<CounterSchema.Type, "uid" | "title">;

	export interface Result {
		readonly itemUid?: string;
		readonly counters: readonly Choice[];
	}
}

/** A shared Condition can only select UIDs present on every possible Self. */
export const readSelfCounterChoicesFn = (
	subjects: readonly Pick<ItemSchema.Type, "uid" | "counters">[],
): readSelfCounterChoicesFn.Result => {
	const [first, ...others] = subjects;
	if (first === undefined)
		return {
			counters: [],
		};
	if (others.length === 0)
		return {
			itemUid: first.uid,
			counters: first.counters ?? [],
		};
	return {
		counters: (first.counters ?? []).flatMap(({ uid, title }) => {
			const matches = others.map(({ counters }) =>
				counters?.find((counter) => counter.uid === uid),
			);
			return matches.some((counter) => counter === undefined)
				? []
				: [
						{
							uid,
							title: matches.every((counter) => counter?.title === title)
								? title
								: uid,
						},
					];
		}),
	};
};
