import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import { Effect } from "effect";

interface Props {
	readonly applyTransitionFn: (
		transition: GameSceneFrame,
		mode: "hydrate" | "present" | "board-arrive",
	) => void;
	readonly initialTransition: GameSceneFrame;
	readonly readLatestTransitionFn: () => GameSceneFrame;
	readonly renderBoardFn: () => Promise<void>;
	readonly reportCriticalFailureFn: (cause: unknown) => void;
	readonly setInteractionBlockedFn: (blocked: boolean) => void;
}

/** Browser owns outgoing pixels; Scene replaces its one live Board inside the native update. */
export const createBoardTransitionPresenterFx = Effect.fn("createBoardTransitionPresenterFx")(
	({
		applyTransitionFn,
		initialTransition,
		readLatestTransitionFn,
		renderBoardFn,
		reportCriticalFailureFn,
		setInteractionBlockedFn,
	}: Props) =>
		Effect.sync(() => {
			let closed = false;
			let visible = initialTransition;
			let latest = initialTransition;
			let externalBlocked = false;
			let effectiveBlocked = false;
			let active: {
				native?: ViewTransition;
			} | null = null;

			const syncBlockFn = () => {
				const blocked = externalBlocked || active !== null;
				if (blocked === effectiveBlocked) return;
				effectiveBlocked = blocked;
				setInteractionBlockedFn(blocked);
			};
			const applyFn = (mode: "hydrate" | "present" | "board-arrive") => {
				visible = latest;
				applyTransitionFn(visible, mode);
			};
			const processFn = (mode: "hydrate" | "present") => {
				if (latest.board.boardEpoch !== visible.board.boardEpoch) {
					startFn();
				} else {
					if (latest.publicationId > visible.publicationId)
						applyFn(latest.presentation === "reset" ? "hydrate" : mode);
					syncBlockFn();
				}
			};
			const startFn = () => {
				const request: {
					native?: ViewTransition;
				} = {};
				active = request;
				syncBlockFn();
				const updateFn = async () => {
					if (closed || active !== request) return;
					// This is the only read-ahead boundary: outgoing pixels have already been captured.
					latest = readLatestTransitionFn();
					applyFn("board-arrive");
					await renderBoardFn();
				};
				const finishFn = () => {
					if (closed || active !== request) return;
					active = null;
					try {
						// Coalesced commits hydrate without replaying hidden gameplay feedback.
						processFn("hydrate");
					} catch (cause) {
						active = request;
						syncBlockFn();
						reportCriticalFailureFn(cause);
					}
				};
				const failFn = (cause: unknown) => {
					if (!closed && active === request) reportCriticalFailureFn(cause);
				};
				if (
					typeof document.startViewTransition === "function" &&
					window.CSS?.supports("selector(:active-view-transition-type(serakki-board))") &&
					!document.hidden &&
					document.activeViewTransition == null
				) {
					request.native = document.startViewTransition({
						types: [
							"serakki-board",
						],
						update: updateFn,
					});
					// Skipping animation does not cancel update. Only finished releases admission.
					void request.native.ready.catch(() => undefined);
					void request.native.updateCallbackDone.catch(failFn);
					void request.native.finished.then(finishFn, () => undefined);
				} else {
					// A routed transition already owns the document, or native animation is unavailable.
					void updateFn().then(finishFn, failFn);
				}
			};

			return {
				isSettledFx: Effect.sync(() => !closed && active === null),
				presentFn: (transition: GameSceneFrame) => {
					if (closed || transition.publicationId <= latest.publicationId) return;
					latest = transition;
					if (active === null) processFn("present");
				},
				refreshFn: () => {
					if (!closed && active === null) applyTransitionFn(visible, "hydrate");
				},
				setInteractionBlockedFx: (blocked: boolean) =>
					Effect.sync(() => {
						if (closed) return;
						externalBlocked = blocked;
						syncBlockFn();
					}),
				closeFx: Effect.sync(() => {
					if (closed) return;
					closed = true;
					active?.native?.skipTransition();
					active = null;
				}),
			};
		}),
);
