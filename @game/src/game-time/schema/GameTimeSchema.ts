import { z } from "zod";

/** Canonical four-decimal minutes; an admitted value rounding to midnight starts the next day. */
const normalizeGameTimeFn = (time: number): number => {
	const units = Math.round(time * 10_000) % 14_400_000;
	return units === 0 ? 0 : units / 10_000;
};

/** One world's position within its 24-hour cycle, expressed in game minutes. */
export const GameTimeSchema = z.number().min(0).lt(1440).overwrite(normalizeGameTimeFn).meta({
	id: "GameTimeSchema",
	description:
		"Game minutes in [0,1440), rounded to four decimal places on admission. Rounding to midnight wraps to zero.",
});

export type GameTimeSchema = typeof GameTimeSchema;
export namespace GameTimeSchema {
	export type Type = z.infer<GameTimeSchema>;
}
