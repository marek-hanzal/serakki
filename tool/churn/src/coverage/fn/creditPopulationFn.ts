import type { z } from "zod";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { PopulationProbe } from "../constant/PopulationProbe";
import { creditCountersFn } from "./creditCountersFn";

type Item = z.infer<typeof StateItemSchema>;

/** Each scope and selector permits exactly the Outcome whose range equals the fixture count. */
export const creditPopulationFn = (
	before: Item,
	after: Item | undefined,
	phase: keyof typeof PopulationProbe.expected,
) =>
	creditCountersFn(
		before,
		after,
		PopulationProbe.ranges.map(({ query, count, counterUid }) => ({
			uid: counterUid,
			amount: Number(PopulationProbe.expected[phase][query] === count),
		})),
	);
