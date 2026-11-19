import { type Cause, Context, type Effect, type SubscriptionRef } from "effect";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";

export namespace GameDirectoryCatalog {
	export type State =
		| {
				readonly type: "loading";
		  }
		| {
				readonly type: "ready";
				readonly games: ReadonlyArray<GameDirectoryDescriptor>;
		  }
		| {
				readonly type: "failed";
				readonly error: unknown;
		  }
		| {
				readonly type: "fatal";
				readonly cause: Cause.Cause<unknown>;
		  };
}

/** Stable renderer owner of one shared GameDirectory catalog request state. */
export interface GameDirectoryCatalog {
	/** Joins catalog mutations admitted before this Effect acquires the catalog boundary. */
	readonly awaitIdleFx: Effect.Effect<void, never, never>;
	readonly state: SubscriptionRef.SubscriptionRef<GameDirectoryCatalog.State>;
	readonly refreshFx: Effect.Effect<void, unknown, never>;
	readonly importFileFx: (
		sourcePath: string,
	) => Effect.Effect<GameDirectoryDescriptor, unknown, never>;
	readonly removeFx: (packageId: string) => Effect.Effect<void, unknown, never>;
}

/** Required process capability; OwnerAtom is its mounted UI projection. */
export const GameDirectoryCatalog = Context.Service<GameDirectoryCatalog>("GameDirectoryCatalog");
