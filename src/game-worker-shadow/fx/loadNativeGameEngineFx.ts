import { createRequire } from "node:module";
import { Effect } from "effect";
import { decodeCppMessageFn } from "~/game-worker-shadow/fn/decodeCppMessageFn";
import { encodeCppMessageFn } from "~/game-worker-shadow/fn/encodeCppMessageFn";
import type { NativeGameEngine } from "~/game-worker-shadow/type/NativeGameEngine";

const requireNativeFn = createRequire(import.meta.url);

/** Node owners load one exact staged addon; browser/renderer code never acquires this capability. */
export const loadNativeGameEngineFx = (filename: string) =>
	Effect.try({
		try: () => {
			const binding: {
				readonly NativeEngine: new (input: Uint8Array) => NativeGameEngine;
				readonly wireFormat?: unknown;
			} = requireNativeFn(filename);
			const wireFormat = binding.wireFormat;
			if (wireFormat !== "serakki-binary-2")
				throw new Error("Unsupported native wire format.");
			return {
				createFn: (input: Uint8Array): NativeGameEngine => new binding.NativeEngine(input),
				wireFormat,
				encodeFn: (value: unknown): Uint8Array => {
					const result = encodeCppMessageFn(value);
					if (!result.ok) throw new Error(result.diagnostic);
					return result.value;
				},
				decodeFn: (bytes: Uint8Array): unknown => {
					const result = decodeCppMessageFn(bytes);
					if (!result.ok) throw new Error(result.diagnostic);
					return result.value;
				},
			};
		},
		catch: (cause) => cause,
	});
