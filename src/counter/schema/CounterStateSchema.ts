import { z } from "zod";
import { CounterNumberSchema } from "./CounterNumberSchema";

/** Only the changing value is state; fixed bounds belong to the Item definition. */
export const CounterStateSchema = z
	.strictObject({
		value: CounterNumberSchema,
	})
	.meta({
		id: "CounterStateSchema",
		"x-serakki-canonical-validation": [
			"counter-value-containment",
		],
		description:
			"The canonical current value. Commit and hydration validate it against its Item's fixed Counter definition; no bounds are persisted.",
	});
export type CounterStateSchema = typeof CounterStateSchema;
export namespace CounterStateSchema {
	export type Type = z.infer<CounterStateSchema>;
}
