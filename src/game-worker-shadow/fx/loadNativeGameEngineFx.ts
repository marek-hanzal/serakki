import { createRequire } from "node:module";
import { Effect } from "effect";
import type { NativeGameEngine } from "~/game-worker-shadow/type/NativeGameEngine";

const requireNativeFn = createRequire(import.meta.url);

/** Node owners load one exact staged addon; browser/renderer code never acquires this capability. */
export const loadNativeGameEngineFx = (filename: string) =>
	Effect.try({
		try: () => {
			const binding: {
				readonly NativeEngine: new (input: Uint8Array) => NativeGameEngine;
			} = requireNativeFn(filename);
			return {
				createFn: (input: Uint8Array): NativeGameEngine => new binding.NativeEngine(input),
			};
		},
		catch: (cause) => cause,
	});
