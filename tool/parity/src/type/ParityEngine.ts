import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ParityIntent } from "~parity/type/ParityIntent";

/** One world every adapter constructs from the same prepared configuration. */
export interface ParityWorld {
	readonly config: GameConfig;
	readonly preferences: {
		readonly simpleMode: boolean;
		readonly cheats: boolean;
	};
	readonly initial:
		| {
				readonly kind: "new";
				readonly random: readonly [
					number,
					number,
					number,
					number,
				];
		  }
		| {
				readonly kind: "restore";
				readonly checkpoint: CheckpointSchema.Type;
		  };
}

/**
 * Gameplay result of one intent in the adapter's raw identities. `accepted`
 * carries the result value, `refused` the gameplay refusal and `failed` a host
 * failure of a non-command channel; facts are the committed gameplay events.
 */
export type ParityOutcome =
	| {
			readonly kind: "accepted";
			readonly value: unknown;
			readonly facts: readonly unknown[];
	  }
	| {
			readonly kind: "refused";
			readonly error: unknown;
	  }
	| {
			readonly kind: "failed";
			readonly error: unknown;
	  };

/** Player-facing observation in raw identities; absent parts were not requested. */
interface ParityObservation {
	readonly state?: unknown;
	readonly session?: unknown;
	readonly view?: unknown;
}

/** One engine under comparison; every call is synchronous and owns its returned values. */
export interface ParityEngine {
	readonly apply: (intent: ParityIntent) => ParityOutcome;
	readonly observe: (parts: {
		readonly state: boolean;
		readonly view: boolean;
	}) => ParityObservation;
	readonly free: () => void;
}

/** Creates an engine or returns the refusal of its constructor. */
export type ParityEngineFactory = (world: ParityWorld) =>
	| {
			readonly kind: "created";
			readonly engine: ParityEngine;
	  }
	| {
			readonly kind: "refused";
			readonly error: unknown;
	  };
