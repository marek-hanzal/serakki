import { z } from "zod";

/** Two decimal places within a technical guard, independent of authored gameplay bounds. */
export const CounterNumberSchema = z
	.number()
	.min(-1_000_000)
	.max(1_000_000)
	// Canonical hundredths for an admitted value; negative zero normalizes to zero.
	.overwrite((value) => {
		const units = Math.round(value * 100);
		return units === 0 ? 0 : units / 100;
	})
	.meta({
		id: "CounterNumberSchema",
		description:
			"A finite Counter value from -1,000,000 to 1,000,000, rounded to whole hundredths on admission. The technical guard is not an authored minimum or maximum.",
	});
