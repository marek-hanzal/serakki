// long-file: 319 lines; one Board transition presenter: hide, destination preparation, reveal, retarget and close share one closure-owned loading claim and request identity.
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import { Cause, Deferred, Effect, Exit, Scope } from "effect";
import { match, P } from "ts-pattern";
import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

interface Props {
	readonly host: HTMLElement;
	readonly applyTransitionFn: (
		transition: GameSceneFrame,
		mode: "hydrate" | "present" | "board-arrive",
	) => void;
	readonly initialTransition: GameSceneFrame;
	readonly initialReveal: boolean;
	readonly readLatestTransitionFn: () => GameSceneFrame;
	readonly prepareBoardFx: Effect.Effect<void, unknown>;
	readonly setLoadingFx: (loading: boolean) => Effect.Effect<void>;
	readonly resumeFramesFx: Effect.Effect<void>;
	readonly reportCriticalFailureFn: (cause: unknown) => void;
	readonly setInteractionBlockedFn: (blocked: boolean) => void;
}
interface Transition {
	readonly initial?: {
		readonly reveal: boolean;
	};
	animation?: Animation;
	replaced: Deferred.Deferred<void>;
	revealing: boolean;
}

/** One loading claim covers hide, exact destination preparation and reveal, including retargets. */
export const createBoardTransitionPresenterFx = Effect.fn("createBoardTransitionPresenterFx")(
	function* ({
		host,
		applyTransitionFn,
		initialTransition,
		initialReveal,
		readLatestTransitionFn,
		prepareBoardFx,
		setLoadingFx,
		resumeFramesFx,
		reportCriticalFailureFn,
		setInteractionBlockedFn,
	}: Props) {
		const scope = yield* Scope.make();
		const runSyncFn = Effect.runSyncWith(yield* Effect.context<never>());
		const originalOpacity = host.style.opacity;
		let closed = false;
		let visible = initialTransition;
		let latest = initialTransition;
		let externalBlocked = false;
		let effectiveBlocked = false;
		let active: Transition | null = null;
		const setBoardTransitionMarkerFn = (transitioning: boolean) => {
			const { "data-ui": _dataUi, ...attributes } = readDataUiFn({
				dataUi: "BoardSurface",
				state: {
					boardTransition: transitioning ? true : undefined,
				},
			});
			for (const [name, value] of Object.entries(attributes)) {
				if (value === undefined) host.removeAttribute(name);
				else host.setAttribute(name, String(value));
			}
		};
		const cancelAnimationFn = (request: Transition) => {
			const animation = request.animation;
			request.animation = undefined;
			animation?.cancel();
		};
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
		const fadeFx = Effect.fnUntraced(function* (request: Transition, to: 0 | 1) {
			if (closed || active !== request) return;
			if (
				request.initial?.reveal === false ||
				document.hidden ||
				document.activeViewTransition != null
			) {
				host.style.opacity = String(to);
				return;
			}
			const revealDuration = request.initial === undefined ? 180 : 700;
			const animation = host.animate(
				[
					{
						opacity: 1 - to,
						...(request.initial === undefined
							? {}
							: {
									filter: "brightness(0.45)",
								}),
					},
					{
						opacity: to,
						...(request.initial === undefined
							? {}
							: {
									filter: "brightness(1)",
								}),
					},
				],
				{
					duration: to === 0 ? 100 : revealDuration,
					easing:
						request.initial === undefined
							? "ease-out"
							: "cubic-bezier(0.22, 1, 0.36, 1)",
					fill: "forwards",
				},
			);
			request.animation = animation;
			yield* Effect.tryPromise({
				try: () => animation.finished,
				catch: (cause) => cause,
			}).pipe(
				Effect.andThen(
					Effect.sync(() => {
						if (!closed && active === request) host.style.opacity = String(to);
					}),
				),
				Effect.ensuring(
					Effect.sync(() => {
						if (request.animation === animation) cancelAnimationFn(request);
					}),
				),
			);
		});
		const prepareFx = Effect.fnUntraced(function* (request: Transition) {
			yield* match(request)
				.with(
					{
						initial: P.not(undefined),
					},
					(request) =>
						// Immediate startup acquires this holder before MainRuntime releases its cold-bootstrap claim.
						setLoadingFx(true).pipe(
							Effect.andThen(() =>
								request.initial.reveal
									? waitForActiveViewTransitionFx()
									: Effect.void,
							),
						),
				)
				.otherwise(() =>
					// The fade starts immediately; the pause ACK joins the last in-flight simulation commit.
					Effect.all(
						[
							fadeFx(request, 0),
							setLoadingFx(true),
						],
						{
							concurrency: "unbounded",
						},
					),
				);
			while (!closed && active === request) {
				yield* setLoadingFx(true);
				// Give browser painting/input a task boundary before synchronous scene construction.
				yield* Effect.sleep(1);
				if (closed || active !== request) return;
				latest = readLatestTransitionFn();
				request.replaced = Deferred.makeUnsafe<void>();
				if (request.initial === undefined || latest.publicationId > visible.publicationId)
					applyFn(
						latest.board.boardEpoch === visible.board.boardEpoch
							? "hydrate"
							: "board-arrive",
					);
				yield* Effect.raceFirst(prepareBoardFx, Deferred.await(request.replaced)).pipe(
					Effect.catch((cause) =>
						closed || active !== request || latest.publicationId > visible.publicationId
							? Effect.void
							: Effect.fail(cause),
					),
				);
				if (closed || active !== request) return;
				latest = readLatestTransitionFn();
				if (latest.publicationId > visible.publicationId) continue;
				yield* resumeFramesFx;
				request.revealing = true;
				const revealed = yield* Effect.raceFirst(
					fadeFx(request, 1).pipe(Effect.as(true)),
					Deferred.await(request.replaced).pipe(Effect.as(false)),
				).pipe(
					Effect.catch((cause) =>
						latest.publicationId > visible.publicationId
							? Effect.succeed(false)
							: Effect.fail(cause),
					),
				);
				request.revealing = false;
				if (closed || active !== request) return;
				// Last comparison and admission are one synchronous boundary; no post-reveal hydrate.
				const finished = yield* Effect.sync(() => {
					latest = readLatestTransitionFn();
					if (!revealed || latest.publicationId > visible.publicationId) {
						host.style.opacity = "0";
						return false;
					}
					host.style.opacity = originalOpacity;
					setBoardTransitionMarkerFn(false);
					active = null;
					syncBlockFn();
					return true;
				});
				// biome-ignore lint/plugin/review-if-heavy-block: Loading clears only after this attempt settles. The earlier guards independently handle readiness and supersession.
				if (finished) {
					yield* setLoadingFx(false);
					return;
				}
			}
		});
		const startFn = (initial?: Transition["initial"]) => {
			const request: Transition = {
				initial,
				replaced: Deferred.makeUnsafe<void>(),
				revealing: false,
			};
			active = request;
			if (initial === undefined) setBoardTransitionMarkerFn(true);
			syncBlockFn();
			runSyncFn(
				Effect.forkIn(
					prepareFx(request).pipe(
						Effect.catchCause((cause) =>
							Effect.sync(() => {
								if (
									!closed &&
									active === request &&
									!Cause.hasInterruptsOnly(cause)
								) {
									setBoardTransitionMarkerFn(false);
									reportCriticalFailureFn(Cause.squash(cause));
								}
							}),
						),
					),
					scope,
					{
						startImmediately: true,
					},
				),
			);
		};
		const processFn = () => {
			if (latest.board.boardEpoch !== visible.board.boardEpoch) startFn();
			else {
				if (latest.publicationId > visible.publicationId)
					applyFn(
						match(latest)
							.returnType<"hydrate" | "present">()
							.with(
								{
									presentation: "reset",
								},
								() => "hydrate",
							)
							.otherwise(() => "present"),
					);
				syncBlockFn();
			}
		};
		const onVisibilityChangeFn = () => {
			if (document.hidden) active?.animation?.finish();
		};
		document.addEventListener("visibilitychange", onVisibilityChangeFn);
		const closeExitFx = yield* Effect.cached(
			Effect.gen(function* () {
				closed = true;
				document.removeEventListener("visibilitychange", onVisibilityChangeFn);
				if (active !== null) cancelAnimationFn(active);
				active = null;
				host.style.opacity = originalOpacity;
				setBoardTransitionMarkerFn(false);
				yield* Scope.close(scope, Exit.void).pipe(Effect.ensuring(setLoadingFx(false)));
			}).pipe(Effect.exit, Effect.uninterruptible),
		);
		host.style.opacity = "0";
		startFn({
			reveal: initialReveal,
		});
		return {
			isSettledFx: Effect.sync(() => !closed && active === null),
			presentFn: (transition: GameSceneFrame) => {
				if (closed || transition.publicationId <= latest.publicationId) return;
				latest = transition;
				if (active === null) processFn();
				else {
					const request = active;
					Deferred.doneUnsafe(request.replaced, Effect.void);
					if (active === request && request.revealing) {
						host.style.opacity = "0";
						cancelAnimationFn(request);
					}
				}
			},
			setInteractionBlockedFx: (blocked: boolean) =>
				Effect.sync(() => {
					if (closed) return;
					externalBlocked = blocked;
					syncBlockFn();
				}),
			closeFx: closeExitFx.pipe(
				Effect.flatMap((exit) => exit),
				Effect.uninterruptible,
			),
		};
	},
);
