import type { Effect, Exit } from "effect";
import type * as Atom from "effect/unstable/reactivity/Atom";

import type { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";
import type {
	GameSessionFatalError,
	GameSessionFatalSource,
} from "~/game-session/error/GameSessionFatalError";
import type { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import type { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import type { TickFx } from "~/game-tick/service/TickFx";
import type { GameEventBatchSchema } from "~/game-event/schema/GameEventBatchSchema";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { MergeRuntimeFx } from "~/item-merge/context/MergeRuntimeFx";

export type GameSessionServices =
	| GameConfigFx
	| RuntimeStoreFx
	| RuntimeFx
	| MergeRuntimeFx
	| CommittedTransitionsFx
	| TickFx
	| GameLoopFx
	| RuntimeSaveFx;

/** Exact committed game fact exposed to renderer presentation. */
export type GameTransition = CommittedTransitionSchema.Type;

/**
 * Stable renderer-facing owner of one loaded game's Effect services and resources.
 *
 * TODO(#397): Migrate the Atom-facing type directly to the stable Effect API without
 * weakening the session's runtime, command, subscription, or disposal ownership.
 */
export interface GameSession {
	/** Saves and releases the session; a failed final save leaves it frozen and retryable. */
	readonly disposeFx: Effect.Effect<void, unknown, never>;
	/** Destructive disposal for hard reset or an unpublished bootstrap. */
	readonly disposeWithoutSaveFx: Effect.Effect<void, unknown, never>;
	readonly flushSaveFx: Effect.Effect<void, unknown, never>;
	/** Read-only renderer projection of the authoritative committed transition source. */
	readonly committedTransitionAtom: Atom.Atom<GameTransition>;
	readonly getSnapshotFn: () => RuntimeSchema.Type;
	/** Latest exact runtime plus the ordered facts and bounded outgoing snapshot for that commit. */
	readonly getTransitionSnapshotFn: () => GameTransition;
	/** The exact first background failure that permanently froze this session. */
	readonly getFatalErrorFn: () => GameSessionFatalError | null;
	/** Synchronously freezes this exact session on its first unrecoverable failure. */
	readonly failStopFn: (source: GameSessionFatalSource, cause: unknown) => GameSessionFatalError;
	/** Notifies once when this exact session first becomes fatally unusable. */
	readonly subscribeFatalErrorFn: (listenerFn: () => void) => () => void;
	/**
	 * Executes one synchronous query inside this Game's existing session runtime.
	 * Read and run are lifecycle modes, not type-level authority barriers.
	 */
	readonly readFn: <Result, Error, Requirements extends GameSessionServices>(
		effect: Effect.Effect<Result, Error, Requirements>,
	) => Exit.Exit<Result, Error | GameSessionNotRunningError>;
	/** Runs one typed, interruptible command owned by this session's command scope. */
	readonly runFx: <Result, Error, Requirements extends GameSessionServices>(
		effect: Effect.Effect<Result, Error, Requirements>,
	) => Effect.Effect<Result, Error | GameSessionNotRunningError, never>;
	/** Promise edge retained for non-Effect callers; implemented by `runFx`. */
	readonly runFn: <Result, Error, Requirements extends GameSessionServices>(
		effect: Effect.Effect<Result, Error, Requirements>,
	) => Promise<Result>;
	readonly subscribeFn: (listenerFn: () => void | PromiseLike<void>) => () => void;
	/** Replays the atomically captured current transition, then every later commit in order. */
	readonly subscribeTransitionsFn: (
		listenerFn: (transition: GameTransition) => void | PromiseLike<void>,
	) => () => void;
	readonly subscribeEventsFn: (
		listenerFn: (batch: GameEventBatchSchema.Type) => void | PromiseLike<void>,
	) => () => void;
}
