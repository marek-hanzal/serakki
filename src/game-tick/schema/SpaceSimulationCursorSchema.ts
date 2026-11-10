import { z } from "zod";

/** Save-backed next rotation slot, independent of wall time and world time. */
export const SpaceSimulationCursorSchema = z
	.number()
	.int()
	.nonnegative()
	.max(Number.MAX_SAFE_INTEGER);
