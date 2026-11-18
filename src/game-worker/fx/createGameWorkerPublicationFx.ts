import { Clock, Deferred, Effect } from "effect";
import { createGameViewFrameFn } from "~/game-worker/fn/createGameViewFrameFn";
import { GameWorkerLimits } from "~/game-worker/constant/GameWorkerLimits";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";

export namespace createGameWorkerPublicationFx {
	export interface Output {
		readonly dirtyFn: () => void;
		readonly throughFx: (sequence: number) => Effect.Effect<void>;
		readonly setSelectionFn: (next: GameWorkerProtocolSchema.ViewSelection) => number;
		readonly acknowledgeFn: (id: number) => void;
		readonly resyncFn: (id: number) => void;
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
		| "resetProjectionFn"
	>;
	readonly readSessionFn: (
		facts: GameWorkerExecution.SessionFacts,
	) => GameWorkerProtocolSchema.Session;
	readonly followFn: (snapshot: GameWorkerExecution.Snapshot) => void;
	readonly postFrameFn: (frame: GameWorkerProtocolSchema.Frame) => void;
	readonly failFn: (cause: unknown) => void;
}) {
	let observedSequence = execution.readSnapshotFn().projectionSequence;
	let dirty = false;
	let stopped = false;
	let publicationId = 0;
	let previous: GameWorkerClient.View | null = null;
	let inFlight: GameWorkerClient.View | null = null;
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
		if (snapshot.projectionSequence > observedSequence) {
			observedSequence = snapshot.projectionSequence;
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
			if (!dirty || inFlight !== null) {
				yield* Deferred.await(wake);
				continue;
			}
			const now = Number(yield* Clock.monotonicTimeNanos) / 1_000_000;
			const delay = lastPublishedAt + 1000 / GameWorkerLimits.maxViewHz - now;
			if (delay > 0) yield* Effect.sleep(`${delay} millis`);
			if (stopped || !dirty || inFlight !== null) continue;
			dirty = false;
			const projection = yield* execution.readProjectionFx(previous?.view.board ?? null);
			if (stopped) break;
			if (projection === null) {
				dirty = true;
				continue;
			}
			const session = readSessionFn(projection.session);
			const frame = createGameViewFrameFn({
				previous,
				view: projection.view,
				session,
				publicationId: ++publicationId,
				viewRevision: projection.viewRevision,
				throughSequence: projection.throughSequence,
				simulationStep: projection.simulationStep,
				reset: projection.reset,
				liveCurrentSpaceChanged: projection.liveCurrentSpaceChanged,
			});
			inFlight = {
				publicationId,
				viewRevision: projection.viewRevision,
				throughSequence: projection.throughSequence,
				simulationStep: projection.simulationStep,
				session,
				presentation: frame.presentation,
				liveCurrentSpaceChanged: projection.liveCurrentSpaceChanged,
				view: projection.view,
			};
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
			if (inFlight?.publicationId !== id) return;
			previous = inFlight;
			inFlight = null;
			signalFn();
		},
		resyncFn: (id) => {
			if (inFlight?.publicationId !== id) return;
			inFlight = null;
			previous = null;
			execution.resetProjectionFn();
			dirtyFn();
		},
		stopFn: () => {
			stopped = true;
			previous = null;
			inFlight = null;
			signalFn();
			Deferred.doneUnsafe(advanced, Effect.void);
		},
		barrierFn: (sequence) => {
			if (
				Math.max(previous?.throughSequence ?? -1, inFlight?.throughSequence ?? -1) <
				sequence
			)
				dirtyFn();
		},
	} satisfies createGameWorkerPublicationFx.Output;
});
