import { type GameEngineLease } from "~/installed-game/service/GameEngineLease";
import { type Cause, Context, type Effect, type Scope } from "effect";
import { type CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { type GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
export namespace GameEngineResourceFx {
	export interface BootstrapFailure {
		readonly packageId: string;
		readonly cause: Cause.Cause<unknown>;
	}

	export interface AcquireProps {
		readonly packageId: string;
	}

	export interface ReleaseProps {
		readonly allowAlreadyFinalized?: boolean;
		readonly resource: InstalledGameEngineResource;
	}

	export interface ResetProps {
		readonly resource: InstalledGameEngineResource;
	}

	export interface RecoverFailedSaveProps {
		readonly packageId: string;
	}

	export type CloseResult =
		| {
				readonly type: "saved";
		  }
		| {
				readonly type: "finalization-failed";
				readonly cause: unknown;
		  };
}

export namespace GameEngineResourceFx {
	export interface Service {
		/** Permanently retires this renderer owner; concurrent cleanup joins the exact discard result and Cause. */
		readonly retireFx: Effect.Effect<void, unknown, never>;
		/** Reads the exact sticky bootstrap receipt; route replacement does not change its package or Cause. */
		readonly failedBootstrapFx: Effect.Effect<
			GameEngineResourceFx.BootstrapFailure | null,
			never,
			never
		>;
		/** Reads only the adopted or currently finalizing renderer Game. */
		readonly currentFx: Effect.Effect<
			InstalledGameEngineResource | null,
			CriticalGameLifecycleError,
			never
		>;
		/** Joins accepted finalization, then re-reads the exact active usable Game for ordinary route admission. */
		readonly admitCurrentFx: Effect.Effect<
			InstalledGameEngineResource | null,
			CriticalGameLifecycleError,
			never
		>;
		/**
		 * Joins every in-flight ownership transition before handing the renderer to
		 * a Studio game. An active resource is returned so its save route can own
		 * the final handoff; provisional ownership is cancelled here.
		 */
		readonly prepareStudioHandoffFx: Effect.Effect<
			InstalledGameEngineResource | null,
			CriticalGameLifecycleError,
			never
		>;
		/**
		 * Acquires one scoped lease. Its Scope owns provisional cleanup until the
		 * exact lease is adopted by the route.
		 */
		readonly acquireLeaseFx: (
			props: GameEngineResourceFx.AcquireProps,
		) => Effect.Effect<GameEngineLease, unknown, Scope.Scope>;
		readonly adoptLeaseFx: (
			lease: GameEngineLease,
		) => Effect.Effect<InstalledGameEngineResource, unknown, never>;
		/**
		 * Claims a pending provisional resource for native close before route
		 * interruption can release its final consumer.
		 * During native admission, route claims retain its exact target across reset/restore settlement.
		 */
		readonly claimForCloseFx: Effect.Effect<
			InstalledGameEngineResource | null,
			CriticalGameLifecycleError,
			never
		>;
		/** Refuses successor acquisition and retains the exact close target until native shutdown or canceled close. */
		readonly claimNativeCloseFx: Effect.Effect<
			InstalledGameEngineResource | null,
			unknown,
			Scope.Scope
		>;
		readonly releaseFx: (
			props: GameEngineResourceFx.ReleaseProps,
		) => Effect.Effect<void, unknown, never>;
		readonly restoreFx: (props: {
			resource: InstalledGameEngineResource;
			slot: GameSaveSlotSchema.Type;
		}) => Effect.Effect<void, unknown>;
		readonly resetFx: (
			props: GameEngineResourceFx.ResetProps,
		) => Effect.Effect<void, unknown, never>;
		readonly closeFx: (
			resource: InstalledGameEngineResource,
		) => Effect.Effect<GameEngineResourceFx.CloseResult, never, never>;
		readonly discardFailedFx: (packageId: string) => Effect.Effect<void, unknown, never>;
		readonly recoverFailedSaveFx: (
			props: GameEngineResourceFx.RecoverFailedSaveProps,
		) => Effect.Effect<void, unknown, never>;
	}
}

/** One Effect-owned renderer authority for Game acquisition and finalization. */
export class GameEngineResourceFx extends Context.Service<
	GameEngineResourceFx,
	GameEngineResourceFx.Service
>()("GameEngineResourceFx") {
	//
}
