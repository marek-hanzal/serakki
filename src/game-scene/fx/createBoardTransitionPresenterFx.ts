import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import { Cause, Deferred, Effect } from "effect";

interface Props {
	readonly host: HTMLElement;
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

interface Transition {
	animation?: Animation;
	replaced: Deferred.Deferred<void>;
}

/** Fades the live host before cold work; one hidden Board is prepared before input or pixels return. */
export const createBoardTransitionPresenterFx = Effect.fn("createBoardTransitionPresenterFx")(
	function* ({
		host,
		applyTransitionFn,
		initialTransition,
		readLatestTransitionFn,
		renderBoardFn,
		reportCriticalFailureFn,
		setInteractionBlockedFn,
	}: Props) {
		const context = yield* Effect.context<never>();
		const runPromiseFn = Effect.runPromiseWith(context);
		const originalOpacity = host.style.opacity;
		let closed = false;
		let visible = initialTransition;
		let latest = initialTransition;
		let externalBlocked = false;
		let effectiveBlocked = false;
		let active: Transition | null = null;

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
			const request: Transition = {
				replaced: Deferred.makeUnsafe<void>(),
			};
			active = request;
			syncBlockFn();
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
			void runPromiseFn(
				prepareFx(request).pipe(
					Effect.matchCauseEffect({
						onSuccess: () => Effect.sync(finishFn),
						onFailure: (cause) => Effect.sync(() => failFn(Cause.squash(cause))),
					}),
				),
			);
		};
		const fadeFx = Effect.fnUntraced(function* (request: Transition, to: 0 | 1) {
			if (closed || active !== request) return;
			if (!document.hidden && document.activeViewTransition == null) {
				const animation = host.animate(
					[
						{
							opacity: 1 - to,
						},
						{
							opacity: to,
						},
					],
					{
						duration: to === 0 ? 100 : 180,
						easing: "ease-out",
						fill: "forwards",
					},
				);
				request.animation = animation;
				yield* Effect.tryPromise({
					try: () => animation.finished,
					catch: (cause) => cause,
				});
				if (closed || active !== request) return;
				// Keep the endpoint before retiring its native effect, including the dark loading hold.
				host.style.opacity = String(to);
				request.animation = undefined;
				animation.cancel();
			} else {
				host.style.opacity = String(to);
			}
		});
		const prepareFx = Effect.fnUntraced(function* (request: Transition) {
			yield* fadeFx(request, 0);
			while (!closed && active === request) {
				latest = readLatestTransitionFn();
				request.replaced = Deferred.makeUnsafe<void>();
				applyFn(
					latest.board.boardEpoch === visible.board.boardEpoch
						? "hydrate"
						: "board-arrive",
				);
				const epoch = visible.board.boardEpoch;
				yield* Effect.raceFirst(
					Effect.tryPromise({
						try: renderBoardFn,
						catch: (cause) => cause,
					}),
					Deferred.await(request.replaced),
				).pipe(
					Effect.catch((cause) =>
						closed || active !== request || latest.board.boardEpoch !== epoch
							? Effect.void
							: Effect.fail(cause),
					),
				);
				if (closed || active !== request) return;
				latest = readLatestTransitionFn();
				if (latest.publicationId <= visible.publicationId) break;
			}
			if (closed || active !== request) return;
			yield* fadeFx(request, 1);
			if (!closed && active === request) host.style.opacity = originalOpacity;
		});
		const onVisibilityChangeFn = () => {
			if (document.hidden) active?.animation?.finish();
		};
		document.addEventListener("visibilitychange", onVisibilityChangeFn);

		return {
			isSettledFx: Effect.sync(() => !closed && active === null),
			presentFn: (transition: GameSceneFrame) => {
				if (closed || transition.publicationId <= latest.publicationId) return;
				latest = transition;
				if (active === null) processFn("present");
				else if (latest.board.boardEpoch !== visible.board.boardEpoch)
					Deferred.doneUnsafe(active.replaced, Effect.void);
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
				document.removeEventListener("visibilitychange", onVisibilityChangeFn);
				active?.animation?.cancel();
				if (active !== null) Deferred.doneUnsafe(active.replaced, Effect.void);
				active = null;
				host.style.opacity = originalOpacity;
			}),
		};
	},
);
