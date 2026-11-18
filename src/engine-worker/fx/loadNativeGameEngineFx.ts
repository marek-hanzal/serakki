import { createRequire } from "node:module";
import { Effect } from "effect";
import { decodeEngineMessageFn } from "~/engine-worker/fn/decodeEngineMessageFn";
import { encodeEngineMessageFn } from "~/engine-worker/fn/encodeEngineMessageFn";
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
			const wireFormat = binding.wireFormat;
			if (wireFormat !== "serakki-binary-2")
				throw new Error("Unsupported native wire format.");
			return {
				host: "native",
				createFn: (input: Uint8Array): GameEngine => new binding.NativeEngine(input),
				wireFormat,
				encodeFn: (value: unknown): Uint8Array => {
					const result = encodeEngineMessageFn(value);
					if (!result.ok) throw new Error(result.diagnostic);
					return result.value;
				},
				decodeFn: (bytes: Uint8Array): unknown => {
					const result = decodeEngineMessageFn(bytes);
					if (!result.ok) throw new Error(result.diagnostic);
					return result.value;
				},
			} satisfies EngineBinding;
		},
		catch: (cause) => cause,
	});
