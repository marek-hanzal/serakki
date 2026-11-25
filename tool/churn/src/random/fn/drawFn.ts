import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";

const rotateLeftFn = (word: number, bits: number) =>
	((word << bits) | (word >>> (32 - bits))) >>> 0;

/** Models one spent xoshiro128** word and scales it over a Churn probe's ticket range. */
export const drawFn = (
	[first, second, third, fourth]: GameRandomStateSchema.Type,
	span: number,
) => {
	const word = Math.imul(rotateLeftFn(Math.imul(second, 5), 7), 9) >>> 0;
	const mixedFourth = fourth ^ second;
	const random: GameRandomStateSchema.Type = [
		(first ^ mixedFourth) >>> 0,
		(first ^ second ^ third) >>> 0,
		(first ^ third ^ (second << 9)) >>> 0,
		rotateLeftFn(mixedFourth, 11),
	];
	return {
		ticket: Math.floor((word * span) / 2 ** 32),
		random,
	};
};
