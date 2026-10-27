import { useMemo } from "react";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
// @vitest-environment jsdom

import { Cause, Deferred, Effect, Layer } from "effect";
import { act, Component, type PropsWithChildren } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { useGameMenuPlayback } from "~/game-menu/ui/useGameMenuPlayback";
import { GameCriticalFailureBoundary } from "~/game-presentation/ui/GameCriticalFailureBoundary";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import type { GameSession } from "~/game-session/type/GameSession";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const config = prepareGameConfigFn(createTickFailureTestConfig());
const sessions: GameSession[] = [];
const roots: Root[] = [];
const releases: Array<Deferred.Deferred<void>> = [];
const pauseListeners = new Set<() => void>();
const capturedListeners: Array<() => void> = [];
let releaseSubscriptionFx: Effect.Effect<void> = Effect.void;

beforeAll(() =>
	Effect.runPromise(
		RendererRuntime.installFx(
			Layer.succeed(RendererLifecycle, {
				waitUntilVisibleFx: Effect.succeed(0),
				subscribeCloseFailuresFx: () => Effect.void,
				subscribeSystemPauseFx: (listenerFn) =>
					Effect.acquireRelease(
						Effect.sync(() => {
							pauseListeners.add(listenerFn);
							capturedListeners.push(listenerFn);
							return releaseSubscriptionFx;
						}),
						(releaseFx) =>
							Effect.sync(() => pauseListeners.delete(listenerFn)).pipe(
								Effect.andThen(releaseFx),
							),
					),
			}),
		),
	),
);
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await act(async () => {
		for (const release of releases.splice(0))
			Effect.runSync(Deferred.succeed(release, undefined));
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const game of sessions.splice(0)) await Effect.runPromise(game.disposeWithoutSaveFx);
	pauseListeners.clear();
	capturedListeners.splice(0);
	releaseSubscriptionFx = Effect.void;
	vi.restoreAllMocks();
});

class FailureBoundary extends Component<
	PropsWithChildren,
	{
		failed: boolean;
	}
> {
	state = {
		failed: false,
	};
	static getDerivedStateFromError() {
		return {
			failed: true,
		};
	}
	render() {
		return this.state.failed ? "failed" : this.props.children;
	}
}

const createResourceFn = async (clockFx = Effect.succeed(0)) => {
	const game = await Effect.runPromise(
		createGameSessionFx({
			config,
			startPaused: true,
			tickIntervalMs: 60_000,
		}).pipe(Effect.provideService(TickClockFx, clockFx)),
	);
	sessions.push(game);
	return Effect.runSync(
		createGameEngineResourceFx({
			...game,
			config,
			resources: [],
			getResourceUrlFn: () => "blob:test",
		}),
	);
};

const createHarnessFn = () => {
	let menu: GameMenuControl | undefined;
	const MenuProbe = () => {
		menu = useGameMenuControl();
		return null;
	};
	const Playback = ({ game }: { readonly game: GameSession }) => {
		const presentation = useMemo(
			() => Effect.runSync(createGamePresentationFx()),
			[
				game,
			],
		);
		useGameMenuPlayback(game, presentation);
		return "playing";
	};
	const container = document.createElement("div");
	const caughtFn = vi.fn();
	const root = createRoot(container, {
		onCaughtError: caughtFn,
	});
	roots.push(root);
	return {
		container,
		caughtFn,
		readMenuFn: () => {
			if (menu === undefined) throw new Error("Menu was not mounted.");
			return menu;
		},
		renderFn: (resource?: GameEngineResource) =>
			act(async () => {
				root.render(
					<GameMenuProvider>
						<MenuProbe />
						<FailureBoundary>
							{resource === undefined ? null : (
								<GameCriticalFailureBoundary resource={resource}>
									<Playback game={resource.game} />
								</GameCriticalFailureBoundary>
							)}
						</FailureBoundary>
					</GameMenuProvider>,
				);
			}),
	};
};

it("ignores queued native pause callbacks from a replaced Game and a departed Board", async () => {
	const first = await createResourceFn();
	const second = await createResourceFn();
	const harness = createHarnessFn();
	await harness.renderFn(first);
	const retiredFn = capturedListeners[0];
	if (retiredFn === undefined) throw new Error("Missing first pause callback.");
	await harness.renderFn(second);
	expect(pauseListeners.size).toBe(1);
	await act(async () => retiredFn());
	expect(harness.readMenuFn().phase).toBe("closed");
	const currentFn = capturedListeners[1];
	if (currentFn === undefined) throw new Error("Missing successor pause callback.");
	await act(async () => currentFn());
	expect(harness.readMenuFn().phase).toBe("entering");
	await act(async () => {
		harness.readMenuFn().completeEnterFn();
		harness.readMenuFn().closeFn();
	});
	await act(async () => harness.readMenuFn().completeExitFn());
	await harness.renderFn();
	await act(async () => currentFn());
	expect(harness.readMenuFn().phase).toBe("closed");
	expect(pauseListeners.size).toBe(0);
	expect(first.game.getFatalErrorFn()).toBeNull();
	expect(second.game.getFatalErrorFn()).toBeNull();
});

it.each([
	"mounted",
	"replacement",
] as const)(
	"keeps the accepted rebase failure in its canonical Game after %s without a UI error mirror",
	async (retirement) => {
		const started = Deferred.makeUnsafe<void>();
		const release = Deferred.makeUnsafe<void>();
		releases.push(release);
		const cause = Cause.die(new Error("Accepted clock rebase failed"));
		let hold = false;
		const first = await createResourceFn(
			Effect.suspend(() =>
				hold
					? Deferred.succeed(started, undefined).pipe(
							Effect.andThen(Deferred.await(release)),
							Effect.andThen(Effect.failCause(cause)),
							Effect.uninterruptible,
						)
					: Effect.succeed(0),
			),
		);
		const second = await createResourceFn();
		const reportFn = vi.spyOn(first.game, "failStopFn");
		hold = true;
		const harness = createHarnessFn();
		await harness.renderFn(first);
		await Effect.runPromise(Deferred.await(started));
		if (retirement === "replacement") await harness.renderFn(second);
		expect(first.game.getFatalErrorFn()).toBeNull();
		await act(async () => {
			Effect.runSync(Deferred.succeed(release, undefined));
		});
		await vi.waitFor(() => expect(first.game.getFatalErrorFn()).not.toBeNull());
		const reportedCause = reportFn.mock.calls[0]?.[1];
		if (!Cause.isCause(reportedCause)) throw new Error("Expected the exact playback Cause.");
		expect(reportedCause.reasons).toContain(cause.reasons[0]);
		expect(Cause.hasInterrupts(reportedCause)).toBe(retirement !== "mounted");
		expect(first.game.getFatalErrorFn()?.cause).toBe(reportedCause);
		expect(first.getCriticalFailureFn()?.cause).toBe(first.game.getFatalErrorFn());
		if (retirement === "mounted") {
			expect(harness.caughtFn.mock.calls[0]?.[0]).toBe(first.getCriticalFailureFn());
			expect(harness.caughtFn.mock.calls[0]?.[0]).toBeInstanceOf(CriticalGameLifecycleError);
		} else {
			expect(harness.caughtFn).not.toHaveBeenCalled();
			expect(second.game.getFatalErrorFn()).toBeNull();
			expect(harness.container.textContent).toBe(
				retirement === "replacement" ? "playing" : "",
			);
		}
	},
);

it("publishes delayed unsubscribe defects only through the retired Game's fatal owner", async () => {
	const release = Deferred.makeUnsafe<void>();
	releases.push(release);
	const defect = new Error("Native unsubscribe failed after departure");
	releaseSubscriptionFx = Deferred.await(release).pipe(Effect.andThen(Effect.die(defect)));
	const first = await createResourceFn();
	const second = await createResourceFn();
	const harness = createHarnessFn();
	await harness.renderFn(first);
	releaseSubscriptionFx = Effect.void;
	await harness.renderFn(second);
	expect(first.game.getFatalErrorFn()).toBeNull();
	await act(async () => {
		Effect.runSync(Deferred.succeed(release, undefined));
	});
	await vi.waitFor(() => expect(first.game.getFatalErrorFn()).not.toBeNull());
	const cause = first.game.getFatalErrorFn()?.cause;
	if (!Cause.isCause(cause)) throw new Error("Expected the unsubscribe Cause.");
	expect(cause.reasons).toContainEqual(
		expect.objectContaining({
			_tag: "Die",
			defect,
		}),
	);
	expect(second.game.getFatalErrorFn()).toBeNull();
	expect(harness.caughtFn).not.toHaveBeenCalled();
	expect(harness.container.textContent).toBe("playing");
});
