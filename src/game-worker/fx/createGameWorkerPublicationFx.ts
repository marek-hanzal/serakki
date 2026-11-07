import { Clock, Deferred, Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { ConditionPlansFx } from "~/condition/context/ConditionPlansFx";
import { compileConditionPlansFn } from "~/condition/fn/compileConditionPlansFn";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";
import { LightingSourcesFx } from "~/lighting/context/LightingSourcesFx";
import { createLightingSourcesFx } from "~/lighting/fx/createLightingSourcesFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { GameSession } from "~/game-session/type/GameSession";
import type { GameDetailSubject } from "~/game-view/type/GameDetailSubject";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { followGameDetailSubjectFn } from "~/game-view/fn/followGameDetailSubjectFn";
import { captureGamePresentationFactsFn } from "~/game-view/fn/captureGamePresentationFactsFn";
import { projectGamePresentationHintsFn } from "~/game-view/fn/projectGamePresentationHintsFn";
import { readGameBoardViewFx } from "~/game-view/fx/readGameBoardViewFx";
import { readGameDetailViewFx } from "~/game-view/fx/readGameDetailViewFx";
import { readGameNavigationNoticeFn } from "~/game-view/fn/readGameNavigationNoticeFn";
import { createGameViewFrameFn } from "~/game-worker/fn/createGameViewFrameFn";
import { GameWorkerLimits } from "~/game-worker/constant/GameWorkerLimits";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

export namespace createGameWorkerPublicationFx {
	export interface Output {
		readonly dirtyFn: () => void;
		readonly throughFx: (sequence: number) => Effect.Effect<void>;
		readonly setSelectionFn: (next: GameWorkerProtocolSchema.ViewSelection) => number;
		readonly acknowledgeFn: (id: number) => void;
		readonly resyncFn: (id: number) => void;
		readonly stopFn: () => void;
		readonly barrierFn: (sequence: number) => void;
		readonly readBoardEpochFn: () => number;
		readonly readDetailFn: () => {
			readonly watchId: number | null;
			readonly ownerItemId: IdSchema.Type | null;
		};
	}
}

/** Publication owns credit, cadence and one Detail subject, independently of simulation commits. */
export const createGameWorkerPublicationFx = Effect.fn("createGameWorkerPublicationFx")(function* ({
	session,
	config,
	readSessionFn,
	readInteractionFx,
	followFn,
	postFrameFn,
	failFn,
}: {
	readonly session: GameSession;
	readonly config: GameConfig;
	readonly readSessionFn: (runtime: RuntimeSchema.Type) => GameWorkerProtocolSchema.Session;
	readonly readInteractionFx: (
		runtime: RuntimeSchema.Type,
	) => Effect.Effect<GameViewSchema.Interaction | null, unknown>;
	readonly followFn: (transition: CommittedTransitionSchema.Type) => void;
	readonly postFrameFn: (frame: GameWorkerProtocolSchema.Frame) => void;
	readonly failFn: (cause: unknown) => void;
}) {
	const conditionPlans = compileConditionPlansFn(config);
	const itemIndex = yield* createRuntimeItemIndexFx();
	let current = session.getTransitionSnapshotFn();
	let boardEpoch = 0;
	let assignmentRevision = 0;
	let simulationStep = 0;
	let selection: GameWorkerProtocolSchema.ViewSelection = {
		viewRevision: 0,
		boardObservationRevision: null,
		detail: null,
	};
	let subject: GameDetailSubject | null = null;
	let navigationNotice: GameViewSchema.NavigationNotice | null = null;
	let pendingNavigation: GameWorkerProtocolSchema.Frame["liveCurrentSpaceChanged"] = null;
	let navigationBaselinePending = true;
	let boardObservedAfterSequence = current.sequence;
	let facts: readonly captureGamePresentationFactsFn.Fact[] = [];
	let reset = true;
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
	const unsubscribeFn = session.subscribeTransitionsFn((transition) => {
		if (transition.sequence <= current.sequence) return;
		const runtime = transition.runtime;
		const old = current.runtime;
		if (
			selection.boardObservationRevision !== null &&
			transition.sequence > boardObservedAfterSequence
		) {
			navigationNotice = readGameNavigationNoticeFn({
				transition,
				previous: navigationNotice,
				homeSpaceUid: config.start.currentSpaceUid,
			});
			if (transition.events.some((event) => event.type === "current-space:changed"))
				pendingNavigation = {
					sequence: transition.sequence,
				};
		}
		const retired =
			runtime.currentSpace !== old.currentSpace ||
			runtime.spaceUidByInstance[runtime.currentSpace] !==
				old.spaceUidByInstance[old.currentSpace] ||
			transition.events.some(
				isMatching({
					type: "space:reset",
					space: runtime.currentSpace,
				}),
			);
		if (retired) {
			boardEpoch += 1;
			reset = true;
			facts = [];
		}
		const oldAtmosphere = old.atmosphereBySpace?.[old.currentSpace];
		const atmosphere = runtime.atmosphereBySpace?.[runtime.currentSpace];
		const nextTransition = atmosphere?.transition;
		// A cascade may retarget A → B → A in one commit. Elapsed Tick updates retain its frozen source.
		if (
			// biome-ignore lint/plugin/review-long-condition: A retirement, changed Atmosphere identity or changed transition source establishes a new assignment revision.
			retired ||
			oldAtmosphere?.atmosphereUid !== atmosphere?.atmosphereUid ||
			(nextTransition !== undefined &&
				(oldAtmosphere?.transition?.blend !== nextTransition.blend ||
					oldAtmosphere?.transition?.fromAtmosphereUid !==
						nextTransition.fromAtmosphereUid))
		)
			assignmentRevision = transition.sequence;
		if (subject !== null)
			subject = followGameDetailSubjectFn({
				subject,
				transition,
			});
		simulationStep += (transition.simulationElapsedMs ?? 0) / SimulationStepMs;
		current = transition;
		// biome-ignore lint/plugin/review-if-heavy-block: The earlier guards handle publication ownership and revision. A reset separately discards accumulated cosmetic facts before wake-up.
		if (!reset) {
			const captured = captureGamePresentationFactsFn({
				transition,
				previous: facts,
				...match(subject)
					.with(
						{
							kind: "instance",
							itemId: P.select(),
						},
						(itemId) => ({
							detailOwnerItemId: itemId,
						}),
					)
					.otherwise(() => ({})),
			});
			facts = captured.facts;
			reset = captured.overflow;
		}
		followFn(transition);
		Deferred.doneUnsafe(advanced, Effect.void);
		advanced = Deferred.makeUnsafe<void>();
		dirtyFn();
	});
	yield* Effect.addFinalizer(() => Effect.sync(unsubscribeFn));
	const throughFx = (sequence: number): Effect.Effect<void> =>
		Effect.suspend(() =>
			current.sequence >= sequence || stopped
				? Effect.void
				: Deferred.await(advanced).pipe(Effect.andThen(() => throughFx(sequence))),
		);
	const setSelectionFn = (next: GameWorkerProtocolSchema.ViewSelection) => {
		if (next.viewRevision <= selection.viewRevision) return selection.viewRevision;
		if (next.detail?.watchId !== selection.detail?.watchId)
			subject = next.detail?.target ?? null;
		if (next.boardObservationRevision !== selection.boardObservationRevision) {
			reset = true;
			facts = [];
			navigationNotice = null;
			pendingNavigation = null;
			navigationBaselinePending = true;
			// A queued transition from the offscreen interval is not a live notice.
			boardObservedAfterSequence = session.getTransitionSnapshotFn().sequence;
		}
		selection = next;
		dirtyFn();
		return selection.viewRevision;
	};
	const acknowledgeFn = (id: number) => {
		if (inFlight?.publicationId !== id) return;
		previous = inFlight;
		inFlight = null;
		signalFn();
	};
	const resyncFn = (id: number) => {
		if (inFlight?.publicationId !== id) return;
		inFlight = null;
		previous = null;
		reset = true;
		facts = [];
		// A failed frame is never replayed. A newer unsent navigation follows the silent snapshot.
		navigationBaselinePending = true;
		dirtyFn();
	};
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
			const snapshot = current;
			const selected = selection;
			const selectedSubject = subject;
			const epoch = boardEpoch;
			const assignment = assignmentRevision;
			const step = simulationStep;
			const capturedFacts = facts;
			const capturedNavigationNotice = navigationNotice;
			const liveCurrentSpaceChanged = navigationBaselinePending ? null : pendingNavigation;
			const shouldReset = reset;
			const sessionView = readSessionFn(snapshot.runtime);
			const interactionFx = readInteractionFx(snapshot.runtime);
			facts = [];
			reset = false;
			dirty = false;
			const { board, detail, interaction } = yield* Effect.gen(function* () {
				const queryCandidates = yield* createItemQueryCandidatesFx(snapshot.runtime);
				const lightingSources = yield* createLightingSourcesFx(snapshot.runtime);
				// Only immutable programs and weak ordinal metadata outlive this projection.
				// Candidate values and light sources belong to this exact snapshot.
				return yield* Effect.gen(function* () {
					const board =
						selected.boardObservationRevision !== null
							? yield* readGameBoardViewFx({
									runtime: snapshot.runtime,
									boardEpoch: epoch,
									assignmentRevision: assignment,
									navigationNotice: capturedNavigationNotice,
								})
							: null;
					const detail =
						selected.detail !== null && selectedSubject !== null
							? yield* readGameDetailViewFx({
									runtime: snapshot.runtime,
									watchId: selected.detail.watchId,
									subject: selectedSubject,
								})
							: null;
					return {
						board,
						detail,
						interaction: yield* interactionFx,
					};
				}).pipe(
					Effect.provideService(ItemQueryCandidatesFx, queryCandidates),
					Effect.provideService(LightingSourcesFx, lightingSources),
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(snapshot.runtime),
					}),
				);
			});
			if (stopped) break;
			if (selection !== selected) {
				dirty = true;
				reset = true;
				continue;
			}
			let hints: GameViewSchema.Hint[] = [];
			// biome-ignore lint/plugin/review-if-heavy-block: Credit, cadence, closure and view ownership are independent guards; reset only controls cosmetic hints.
			if (!shouldReset)
				hints =
					board === null
						? capturedFacts.filter(
								(
									fact,
								): fact is Extract<
									GameViewSchema.Hint,
									{
										kind: "production-started";
									}
								> =>
									isMatching(
										{
											kind: "production-started",
										},
										fact,
									) &&
									isMatching(
										{
											kind: "instance",
										},
										selectedSubject,
									) &&
									fact.ownerItemId === selectedSubject.itemId,
							)
						: projectGamePresentationHintsFn({
								facts: capturedFacts,
								previous: previous?.view.board ?? null,
								current: board,
							});
			const view = {
				board,
				detail,
				interaction,
				hints,
			};
			const frame = createGameViewFrameFn({
				previous,
				view,
				session: sessionView,
				publicationId: ++publicationId,
				viewRevision: selected.viewRevision,
				throughSequence: snapshot.sequence,
				simulationStep: step,
				reset: shouldReset,
				liveCurrentSpaceChanged,
			});
			// Consume only the published receipt; a commit during projection may have replaced it.
			navigationBaselinePending = false;
			if (pendingNavigation === liveCurrentSpaceChanged) pendingNavigation = null;
			if (pendingNavigation !== null) dirty = true;
			inFlight = {
				publicationId,
				viewRevision: selected.viewRevision,
				throughSequence: snapshot.sequence,
				simulationStep: step,
				session: sessionView,
				presentation: frame.presentation,
				liveCurrentSpaceChanged,
				view,
			};
			lastPublishedAt = Number(yield* Clock.monotonicTimeNanos) / 1_000_000;
			postFrameFn(frame);
		}
	}).pipe(
		Effect.provideService(GameConfigFx, config),
		Effect.provideService(ConditionPlansFx, conditionPlans),
		Effect.provideService(RuntimeItemIndexFx, itemIndex),
		Effect.catchCause((cause) => Effect.sync(() => failFn(cause))),
	);
	yield* Effect.forkScoped(publishFx);
	const stopFn = () => {
		stopped = true;
		inFlight = null;
		previous = null;
		facts = [];
		pendingNavigation = null;
		signalFn();
		Deferred.doneUnsafe(advanced, Effect.void);
	};
	return {
		dirtyFn,
		throughFx,
		setSelectionFn,
		acknowledgeFn,
		resyncFn,
		stopFn,
		barrierFn: (sequence: number) => {
			if (
				Math.max(previous?.throughSequence ?? -1, inFlight?.throughSequence ?? -1) <
				sequence
			)
				dirtyFn();
		},
		readBoardEpochFn: () => boardEpoch,
		readDetailFn: () => ({
			watchId: selection.detail?.watchId ?? null,
			ownerItemId: match(subject)
				.with(
					{
						kind: "instance",
						itemId: P.select(),
					},
					(itemId) => itemId,
				)
				.otherwise(() => null),
		}),
	} satisfies createGameWorkerPublicationFx.Output;
});
