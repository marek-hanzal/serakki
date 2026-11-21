import { z } from "zod";

/** Whole amounts shared by Counter values, bounds and deltas. */
export const CounterNumberSchema = z
	.int()
	.min(-1_000_000)
	.max(1_000_000)
	.meta({
		id: "CounterNumberSchema",
		description:
			"A signed whole Counter amount from -1,000,000 to 1,000,000. Item Counters can define narrower gameplay bounds.",
	});
