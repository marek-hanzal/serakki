import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import { z } from "zod";
import { loadTestEngineBindingFx } from "~test/engine-worker/support/loadTestEngineBindingFx";
import { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";

/** Sends a positional checkpoint directly to native admission and reads the resulting save or refusal. */
export const readEngineAdmissionFx = Effect.fnUntraced(function* ({
	config,
	checkpoint,
}: {
	readonly config: GameConfig;
	readonly checkpoint: unknown;
}) {
	const binding = yield* loadTestEngineBindingFx();
	const bytes = binding.encodeFn({
		config: readCoreGameConfigFn(config),
		preferences: {
			cheats: false,
			simpleMode: false,
		},
		initial: {
			kind: "restore",
			checkpoint,
		},
	});
	return yield* Effect.result(
		Effect.try({
			try: () => {
				const engine = binding.createFn(bytes);
				try {
					return binding.decodeFn(
						engine.query(
							binding.encodeFn({
								op: Skb3.Query["checkpoint.save"],
								payload: {},
							}),
						),
					);
				} finally {
					engine.free();
				}
			},
			catch: (error) => {
				const captured = z
					.object({
						nativeError: z.instanceof(Uint8Array),
					})
					.parse(error);
				return EngineErrorSchema.parse(binding.decodeFn(captured.nativeError));
			},
		}),
	);
});
