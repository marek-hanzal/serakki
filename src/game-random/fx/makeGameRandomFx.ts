import { Effect } from "effect";
import type { GameRandomFx } from "~/game-random/context/GameRandomFx";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";

/** xoshiro128** 1.1. The caller discards this capsule when its outer write fails. */
export const makeGameRandomFx = (initial: GameRandomStateSchema.Type) =>
	Effect.sync(() => {
		let [a, b, c, d] = initial;
		let drawn = false;
		const nextWordFn = () => {
			const product = Math.imul(b, 5);
			const result = Math.imul((product << 7) | (product >>> 25), 9) >>> 0;
			const temporary = b << 9;
			c ^= a;
			d ^= b;
			b ^= c;
			a ^= d;
			c ^= temporary;
			d = (d << 11) | (d >>> 21);
			drawn = true;
			return result;
		};
		return {
			random: {
				nextDoubleUnsafe: () => nextWordFn() / 0x1_0000_0000,
				nextIntUnsafe: () => nextWordFn(),
			},
			readState: Effect.sync(
				() =>
					[
						a >>> 0,
						b >>> 0,
						c >>> 0,
						d >>> 0,
					] satisfies GameRandomStateSchema.Type,
			),
			hasDrawn: Effect.sync(() => drawn),
		} satisfies GameRandomFx.Service;
	});
