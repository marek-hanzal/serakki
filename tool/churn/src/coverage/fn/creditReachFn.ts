import type { z } from "zod";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { PatternProbe } from "../constant/PatternProbe";
import { ReachProbe } from "../constant/ReachProbe";
import { creditCountersFn } from "./creditCountersFn";

type Item = z.infer<typeof StateItemSchema>;

/** Credits the range and pattern Outcomes that the exact layout permits. */
export const creditReachFn = (
	before: Item,
	after: Item | undefined,
	phase: "beforeMove" | "afterMove",
) =>
	creditCountersFn(before, after, [
		...ReachProbe.ranges.map((range) => ({
			uid: range.counterUid,
			amount: Number(range[phase] === range.count),
		})),
		...PatternProbe.gates.map((gate) => ({
			uid: gate.counterUid,
			amount: Number(gate[phase]),
		})),
	]);
