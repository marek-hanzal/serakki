import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { ConditionPlansFx } from "~/condition/context/ConditionPlansFx";
import { compileConditionPlansFn } from "~/condition/fn/compileConditionPlansFn";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";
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
import type { createGameWorkerInteractionFx } from "~/game-worker/fx/createGameWorkerInteractionFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
interface ProjectedBoardAndDetail {
	readonly transition: CommittedTransitionSchema.Type;
	readonly selection: GameWorkerProtocolSchema.ViewSelection;
	readonly subject: GameDetailSubject | null;
	readonly boardEpoch: number;
	readonly navigationNotice: GameViewSchema.NavigationNotice | null;
	readonly board: GameViewSchema.Board | null;
	readonly detail: GameViewSchema.Detail | null;
}

export namespace createTsGameWorkerProjectionFx {
	export interface Output {
		readonly readSequenceFn: () => number;
		readonly readBoardEpochFn: () => number;
		readonly readDetailFn: () => {
			readonly watchId: number | null;
			readonly ownerItemId: number | null;
		};
		readonly setSelectionFn: GameWorkerExecution["setSelectionFn"];
		readonly resetProjectionFn: GameWorkerExecution["resetProjectionFn"];
		readonly readProjectionFx: GameWorkerExecution["readProjectionFx"];
		readonly projectionPublishedFn: GameWorkerExecution["projectionPublishedFn"];
	}
}

/** TS-only semantic projection retains pinned Runtime facts behind the finite worker DTO boundary. */
export const createTsGameWorkerProjectionFx = Effect.fn("createTsGameWorkerProjectionFx")(
	function* ({
		session,
		config,
		readSessionFactsFn,
		readInteractionFn,
		followFn,
		dirtyFn,
	}: {
		readonly session: GameSession;
		readonly config: GameConfig;
		readonly readSessionFactsFn: (
			runtime: RuntimeSchema.Type,
		) => GameWorkerExecution.SessionFacts;
		readonly readInteractionFn: () => createGameWorkerInteractionFx.ViewReader | null;
		readonly followFn: (transition: CommittedTransitionSchema.Type) => void;
		readonly dirtyFn: () => void;
	}) {
		const conditionPlans = compileConditionPlansFn(config);
		const itemIndex = yield* createRuntimeItemIndexFx();
		let current = session.getTransitionSnapshotFn();
		let boardEpoch = 0;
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
		let projection: ProjectedBoardAndDetail | null = null;
		const unsubscribeFn = session.subscribeTransitionsFn((transition) => {
			if (transition.sequence <= current.sequence) return;
			projection = null;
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
				runtime.spaces.find((row) => row.id === runtime.currentSpace)?.activeDef !==
					old.spaces.find((row) => row.id === old.currentSpace)?.activeDef ||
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
			if (subject !== null)
				subject = followGameDetailSubjectFn({
					subject,
					transition,
				});
			simulationStep += (transition.simulationElapsedMs ?? 0) / SimulationStepMs;
			current = transition;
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
			dirtyFn();
		});
		yield* Effect.addFinalizer(() => Effect.sync(unsubscribeFn));
		const setSelectionFn = (next: GameWorkerProtocolSchema.ViewSelection) => {
			if (next.viewRevision <= selection.viewRevision) return selection.viewRevision;
			projection = null;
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
		const resetProjectionFn = () => {
			reset = true;
			facts = [];
			navigationBaselinePending = true;
			dirtyFn();
		};
		const readProjectionFx = (previousBoard: GameViewSchema.Board | null) =>
			Effect.gen(function* () {
				const snapshot = current;
				const selected = selection;
				const selectedSubject = subject;
				const epoch = boardEpoch;
				const step = simulationStep;
				const capturedFacts = facts;
				const capturedNavigationNotice = navigationNotice;
				const liveCurrentSpaceChanged = navigationBaselinePending
					? null
					: pendingNavigation;
				const shouldReset = reset;
				const reusableProjection =
					projection !== null &&
					projection.transition === snapshot &&
					projection.selection === selected &&
					projection.subject === selectedSubject &&
					projection.boardEpoch === epoch &&
					projection.navigationNotice === capturedNavigationNotice
						? projection
						: null;
				const sessionView = readSessionFactsFn(snapshot.runtime);
				const interactionReader = readInteractionFn();
				const interactionSnapshot = interactionReader?.captureViewFn() ?? null;
				facts = [];
				reset = false;
				const { board, detail, interaction } = yield* Effect.gen(function* () {
					const queryCandidates = yield* createItemQueryCandidatesFx(snapshot.runtime);
					// Candidate preparation is fresh even when target-only dirties reuse Board/Detail.
					return yield* Effect.gen(function* () {
						let board = reusableProjection?.board ?? null;
						let detail = reusableProjection?.detail ?? null;
						if (reusableProjection === null) {
							board =
								selected.boardObservationRevision !== null
									? yield* readGameBoardViewFx({
											runtime: snapshot.runtime,
											boardEpoch: epoch,
											navigationNotice: capturedNavigationNotice,
										})
									: null;
							detail =
								selected.detail !== null && selectedSubject !== null
									? yield* readGameDetailViewFx({
											runtime: snapshot.runtime,
											watchId: selected.detail.watchId,
											subject: selectedSubject,
										})
									: null;
						}
						return {
							board,
							detail,
							interaction:
								interactionReader === null
									? null
									: yield* interactionReader.readViewFx(
											snapshot.runtime,
											interactionSnapshot,
										),
						};
					}).pipe(
						Effect.provideService(ItemQueryCandidatesFx, queryCandidates),
						Effect.provideService(RuntimeFx, {
							read: Effect.succeed(snapshot.runtime),
						}),
					);
				});
				if (selection !== selected) {
					reset = true;
					dirtyFn();
					return null;
				}
				// A commit during the read must not leave its retired Runtime retained by this receipt.
				if (snapshot === current)
					projection = {
						transition: snapshot,
						selection: selected,
						subject: selectedSubject,
						boardEpoch: epoch,
						navigationNotice: capturedNavigationNotice,
						board,
						detail,
					};
				let hints: GameViewSchema.Hint[] = [];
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
									previous: previousBoard,
									current: board,
								});
				const view = {
					board,
					detail,
					interaction,
					hints,
				};
				return {
					view,
					session: sessionView,
					viewRevision: selected.viewRevision,
					throughSequence: snapshot.sequence,
					simulationStep: step,
					reset: shouldReset,
					liveCurrentSpaceChanged,
				} satisfies GameWorkerExecution.Projection;
			}).pipe(
				Effect.provideService(GameConfigFx, config),
				Effect.provideService(ConditionPlansFx, conditionPlans),
				Effect.provideService(RuntimeItemIndexFx, itemIndex),
			);
		return {
			readSequenceFn: () => current.sequence,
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
			setSelectionFn,
			resetProjectionFn,
			readProjectionFx,
			projectionPublishedFn: (receipt) => {
				navigationBaselinePending = false;
				if (pendingNavigation === receipt.liveCurrentSpaceChanged) pendingNavigation = null;
				if (pendingNavigation !== null) dirtyFn();
			},
		} satisfies createTsGameWorkerProjectionFx.Output;
	},
);
