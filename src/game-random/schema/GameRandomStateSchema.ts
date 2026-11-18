import { z } from "zod";

const word = z.number().int().min(0).max(0xffff_ffff);

/** The exact 16-byte world stream state; an all-zero xoshiro state cannot advance. */
export const GameRandomStateSchema = z
	.tuple([
		word,
		word,
		word,
		word,
	])
	.refine((state) => state.some((value) => value !== 0), "Random state must not be all zero.")
	.meta({
		id: "GameRandomStateSchema",
		description: "Four unsigned 32-bit xoshiro128** 1.1 state words.",
	});

export type GameRandomStateSchema = typeof GameRandomStateSchema;

export namespace GameRandomStateSchema {
	export type Type = z.infer<GameRandomStateSchema>;
}
