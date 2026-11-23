import type { GameEngine } from "~/engine-worker/type/GameEngine";

/** The host admits one engine image; every session owns its engine and returned bytes. */
export interface EngineBinding {
	readonly createFn: (input: Uint8Array) => GameEngine;
	readonly encodeFn: (value: unknown) => Uint8Array;
	readonly decodeFn: (bytes: Uint8Array) => unknown;
}
