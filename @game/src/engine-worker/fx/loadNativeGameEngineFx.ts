import { createRequire } from "node:module";
import { Effect } from "effect";
import { createEngineBindingFn } from "~/engine-worker/fn/createEngineBindingFn";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";

const requireNativeFn = createRequire(import.meta.url);

/** Node owners load one exact staged addon; browser/renderer code never acquires this capability. */
export const loadNativeGameEngineFx = (filename: string): Effect.Effect<EngineBinding, unknown> =>
	Effect.try({
		try: () => {
			const binding: {
				readonly NativeEngine: new (input: Uint8Array) => GameEngine;
				readonly wireFormat?: unknown;
			} = requireNativeFn(filename);
			if (binding.wireFormat !== "serakki-binary-3")
				throw new Error("Unsupported native wire format.");
			return createEngineBindingFn((input) => new binding.NativeEngine(input));
		},
		catch: (cause) => cause,
	});
