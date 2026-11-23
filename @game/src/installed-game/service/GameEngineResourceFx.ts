import { type Cause, Context, type Effect } from "effect";
import { type CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { type GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";

export namespace GameEngineResourceFx {
	/** Sticky bootstrap receipt; its identity authorizes exactly one discard. */
	export interface BootstrapFailure {
		readonly packageId: string;
		readonly cause: Cause.Cause<unknown>;
	}

	export type State =
		| {
				readonly _tag: "Idle";
		  }
		| {
				readonly _tag: "Active";
				readonly resource: InstalledGameEngineResource;
		  }
		| {
				readonly _tag: "Failed";
				readonly failure: BootstrapFailure;
		  }
		| {
				/** Sticky fail-stop; `frozen` is a Game whose final save failed and still needs discard. */
				readonly _tag: "Broken";
				readonly error: CriticalGameLifecycleError;
				readonly frozen: InstalledGameEngineResource | null;
				/** Exact settlement Cause, retained so shutdown can surface defects. */
				readonly cause: Cause.Cause<unknown>;
		  }
		| {
				readonly _tag: "Closed";
		  };

	export interface OpenProps {
		readonly packageId: string;
		/** New Game: discard any same-package session without saving and clear its save before creation. */
		readonly fresh?: boolean;
	}

	export type CloseResult =
		| {
				/** The owner was idle without a Game when close was requested. */
				readonly type: "none";
		  }
		| {
				/** A Game or admitted operation existed at the request, but no Game remained to save. */
				readonly type: "ended";
		  }
		| {
				readonly type: "saved";
		  }
		| {
				readonly type: "finalization-failed";
				readonly cause: unknown;
		  };
}

export namespace GameEngineResourceFx {
	/**
	 * Every operation except the lock-free reads `currentFx` and `closingFx` is admitted
	 * into one FIFO queue and runs to completion; caller interruption only stops waiting.
	 */
	export interface Service {
		/** Lock-free snapshot; it may precede operations already admitted. */
		readonly currentFx: Effect.Effect<GameEngineResourceFx.State>;
		/** Lock-free package of the last Game whose creation this run admitted, open or not. */
		readonly lastPackageIdFx: Effect.Effect<string | null>;
		/** State after every operation admitted before this read settles. */
		readonly settledFx: Effect.Effect<GameEngineResourceFx.State>;
		/** Returns the same-package Game, or saves and releases another one before creating the requested package. */
		readonly openFx: (
			props: GameEngineResourceFx.OpenProps,
		) => Effect.Effect<InstalledGameEngineResource, unknown>;
		readonly releaseFx: (resource: InstalledGameEngineResource) => Effect.Effect<void, unknown>;
		readonly resetFx: (resource: InstalledGameEngineResource) => Effect.Effect<void, unknown>;
		/** Validates and pins the slot before the current Game is discarded. */
		readonly restoreFx: (props: {
			readonly resource: InstalledGameEngineResource;
			readonly slot: GameSaveSlotSchema.Type;
		}) => Effect.Effect<void, unknown>;
		/** Discards the exact receipt; an exact verified save failure of its package also clears that save. */
		readonly discardFailedFx: (
			failure: GameEngineResourceFx.BootstrapFailure,
		) => Effect.Effect<void, unknown>;
		/** True once close was requested; lifecycle routes and failure presentation yield to the exit frame. */
		readonly closingFx: Effect.Effect<boolean>;
		/** Final save and release; idempotent, and every later open is refused. */
		readonly closeFx: Effect.Effect<GameEngineResourceFx.CloseResult>;
		/** Session replacement: discards without saving; idempotent and joined by Scope disposal. */
		readonly retireFx: Effect.Effect<void, unknown>;
	}
}

/** One Effect-owned renderer authority for installed Game lifetime. */
export class GameEngineResourceFx extends Context.Service<
	GameEngineResourceFx,
	GameEngineResourceFx.Service
>()("GameEngineResourceFx") {
	//
}
