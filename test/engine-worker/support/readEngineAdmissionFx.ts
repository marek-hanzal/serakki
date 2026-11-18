import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { z } from "zod";
import { loadNodeWasmGameEngineFx } from "~/engine-worker/fx/loadNodeWasmGameEngineFx";
import { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";

/** Raw checkpoint admission preserves corrupt input and unnormalized output as test evidence. */
export const readEngineAdmissionFx = Effect.fnUntraced(function* ({
	config,
	checkpoint,
}: {
	readonly config: GameConfig;
	readonly checkpoint: unknown;
}) {
	const binding = yield* loadNodeWasmGameEngineFx().pipe(Effect.provide(NodeServices.layer));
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
					return binding.decodeFn(engine.snapshot());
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
