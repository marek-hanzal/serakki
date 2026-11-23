import { Clock, Deferred, Effect } from "effect";
import { GameWorkerLimits } from "~/game-worker/constant/GameWorkerLimits";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

export namespace createGameWorkerPublicationFx {
	export interface Output {
		readonly dirtyFn: () => void;
		readonly throughFx: (sequence: number) => Effect.Effect<void>;
		readonly setSelectionFn: (next: GameWorkerProtocolSchema.ViewSelection) => number;
		readonly acknowledgeFn: (id: number) => void;
		readonly stopFn: () => void;
		readonly barrierFn: (sequence: number) => void;
	}
}

/** Common publication owns bounded DTO credit and cadence; engine semantics stay in execution. */
export const createGameWorkerPublicationFx = Effect.fn("createGameWorkerPublicationFx")(function* ({
	execution,
	readSessionFn,
	followFn,
	postFrameFn,
	failFn,
}: {
	readonly execution: Pick<
		GameWorkerExecution,
		| "readSnapshotFn"
		| "subscribeFn"
		| "readProjectionFx"
		| "projectionPublishedFn"
		| "setSelectionFn"
	>;
	readonly readSessionFn: (
		facts: GameWorkerExecution.SessionFacts,
	) => GameWorkerProtocolSchema.Session;
	readonly followFn: (snapshot: GameWorkerExecution.Snapshot) => void;
	readonly postFrameFn: (frame: GameWorkerProtocolSchema.Frame) => void;
	readonly failFn: (cause: unknown) => void;
}) {
	let observedSequence = execution.readSnapshotFn().sequence;
	let dirty = false;
	let stopped = false;
	let publicationId = 0;
	// The loop reads only while no frame is in flight, so the last sent Board is the
	// renderer's acknowledged Board that the engine diffs its Board facts against.
	let sent: GameWorkerProtocolSchema.Frame | null = null;
	let inFlight = false;
	let lastPublishedAt = Number.NEGATIVE_INFINITY;
	let wake = Deferred.makeUnsafe<void>();
	let advanced = Deferred.makeUnsafe<void>();
	const signalFn = () => {
		Deferred.doneUnsafe(wake, Effect.void);
		wake = Deferred.makeUnsafe<void>();
	};
	const dirtyFn = () => {
		dirty = true;
		signalFn();
	};
	let subscribed = false;
	const unsubscribeFn = execution.subscribeFn(() => {
		const snapshot = execution.readSnapshotFn();
		if (snapshot.sequence > observedSequence) {
			observedSequence = snapshot.sequence;
			Deferred.doneUnsafe(advanced, Effect.void);
			advanced = Deferred.makeUnsafe<void>();
		}
		followFn(snapshot);
		if (subscribed) dirtyFn();
	});
	subscribed = true;
	yield* Effect.addFinalizer(() => Effect.sync(unsubscribeFn));
	const throughFx = (sequence: number): Effect.Effect<void> =>
		Effect.suspend(() =>
			observedSequence >= sequence || stopped
				? Effect.void
				: Deferred.await(advanced).pipe(Effect.andThen(() => throughFx(sequence))),
		);
	const publishFx = Effect.gen(function* () {
		while (!stopped) {
			if (!dirty || inFlight) {
				yield* Deferred.await(wake);
				continue;
			}
			const now = Number(yield* Clock.monotonicTimeNanos) / 1_000_000;
			const delay = lastPublishedAt + 1000 / GameWorkerLimits.maxViewHz - now;
			if (delay > 0) yield* Effect.sleep(`${delay} millis`);
			if (stopped || !dirty || inFlight) continue;
			dirty = false;
			const projection = yield* execution.readProjectionFx(sent?.board ?? null);
			if (stopped) break;
			if (projection === null) {
				dirty = true;
				continue;
			}
			const frame: GameWorkerProtocolSchema.Frame = {
				publicationId: ++publicationId,
				viewRevision: projection.viewRevision,
				throughSequence: projection.throughSequence,
				simulationStep: projection.simulationStep,
				presentation: projection.reset ? "reset" : "continue",
				liveCurrentSpaceChanged: projection.liveCurrentSpaceChanged,
				session: readSessionFn(projection.session),
				board: projection.view.board,
				detail: projection.view.detail,
				interaction: projection.view.interaction,
				// A reset presentation never replays cosmetic history.
				hints: projection.reset ? [] : projection.view.hints,
			};
			sent = frame;
			inFlight = true;
			lastPublishedAt = Number(yield* Clock.monotonicTimeNanos) / 1_000_000;
			postFrameFn(frame);
			execution.projectionPublishedFn(projection);
		}
	}).pipe(Effect.catchCause((cause) => Effect.sync(() => failFn(cause))));
	yield* Effect.forkScoped(publishFx);
	return {
		dirtyFn,
		throughFx,
		setSelectionFn: execution.setSelectionFn,
		acknowledgeFn: (id) => {
			if (!inFlight || sent?.publicationId !== id) return;
			inFlight = false;
			signalFn();
		},
		stopFn: () => {
			stopped = true;
			sent = null;
			inFlight = false;
			signalFn();
			Deferred.doneUnsafe(advanced, Effect.void);
		},
		barrierFn: (sequence) => {
			if ((sent?.throughSequence ?? -1) < sequence) dirtyFn();
		},
	} satisfies createGameWorkerPublicationFx.Output;
});
