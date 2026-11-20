import { createRequire } from "node:module";
import { Effect } from "effect";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
import { ParityEncodeError } from "~parity/error/ParityEncodeError";
import type { ParityBinding } from "~parity/type/ParityBinding";
import { decodeEngineProtocolFn } from "~protocol/decodeEngineProtocolFn";
import { EngineProtocolHash } from "~protocol/EngineProtocolHash";
import { encodeEngineProtocolFn } from "~protocol/encodeEngineProtocolFn";

const requireNativeFn = createRequire(import.meta.url);

/** Loads the SKB3 candidate addon and pairs it with the codec generated from the same layout. */
export const loadSkb3ParityBindingFx = (filename: string): Effect.Effect<ParityBinding, unknown> =>
	Effect.try({
		try: () => {
			const addon: {
				readonly NativeEngine: new (input: Uint8Array) => GameEngine;
				readonly wireFormat?: unknown;
			} = requireNativeFn(filename);
			if (addon.wireFormat !== `serakki-binary-3:${EngineProtocolHash}`)
				throw new Error(
					`The candidate addon speaks ${String(addon.wireFormat)}, not this generated codec.`,
				);
			return {
				createFn: (input: Uint8Array): GameEngine => new addon.NativeEngine(input),
				encodeFn: (value: unknown): Uint8Array => {
					const result = encodeEngineProtocolFn(value);
					if (!result.ok)
						throw new ParityEncodeError({
							message: result.diagnostic,
						});
					return result.value;
				},
				decodeFn: (bytes: Uint8Array): unknown => {
					const result = decodeEngineProtocolFn(bytes);
					if (!result.ok) throw new Error(result.diagnostic);
					return result.value;
				},
			} satisfies ParityBinding;
		},
		catch: (cause) => cause,
	});
