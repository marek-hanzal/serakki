import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

type Line = ProductionLineSchema.Type;
type Sequence = Extract<
	Line["outcome"],
	{
		type: "sequence";
	}
>["outcome"];

/** The fixture pays inputs up front and applies the declared effects in order on completion. */
export const lineFn = (
	uid: number,
	title: string,
	input: Line["input"],
	outcome: Sequence,
	ticks = 1,
): Line => ({
	uid,
	title,
	input,
	outcome: {
		type: "sequence",
		outcome,
	},
	runtimeMs: ticks * SimulationStepMs,
	ui: "default",
});
