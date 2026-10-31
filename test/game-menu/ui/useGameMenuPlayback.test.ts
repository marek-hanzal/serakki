import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { useMemo } from "react";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
// @vitest-environment jsdom

import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { it } from "@effect/vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect } from "vitest";

import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { useGameMenuPlayback } from "~/game-menu/ui/useGameMenuPlayback";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/line-execution/support/jobTestConfig";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const pauseListeners = new Set<() => void>();

beforeAll(async () => {
	const lifecycle = Effect.runSync(
		createRendererLifecycleFx(() => ({
			forceCloseFn: () => undefined,
			requestCloseFn: async () => undefined,
			waitUntilVisibleFn: async () => 0,
			onCloseFailedFn: () => () => undefined,
			onSystemPauseFn: (listenerFn) => {
				pauseListeners.add(listenerFn);
				return () => pauseListeners.delete(listenerFn);
			},
		})),
	);
	await Effect.runPromise(RendererRuntime.installFx(Layer.succeed(RendererLifecycle, lifecycle)));
});

afterAll(() => RendererRuntime.dispose());

it.effect(
	"pauses real playback through menu motion and host interruptions without losing actions",
	() =>
		Effect.gen(function* () {
			const game = yield* createGameSessionFx({
				config: prepareGameConfigFn(createJobTestConfig()),
			});
			yield* game.runFx(
				Effect.gen(function* () {
					yield* prepareJobLineFx();
					yield* startLineFx({
						ownerItemId: "runtime:forge",
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
					});
				}),
			);
			let menu: GameMenuControl | undefined;
			const readMenuFn = () => {
				if (menu === undefined) throw new Error("Missing menu control.");
				return menu;
			};
			const Probe = () => {
				menu = useGameMenuControl();
				const presentation = useMemo(
					() => Effect.runSync(createGamePresentationFx()),
					[
						game,
					],
				);
				useGameMenuPlayback(game, presentation);
				return null;
			};
			const container = document.createElement("div");
			document.body.append(container);
			const root = createRoot(container);
			const unmountFx = Effect.promise(() => act(async () => root.unmount()));
			const updateFx = (updateFn: () => void) =>
				Effect.promise(() => act(async () => updateFn()));
			const hostPauseFn = () => {
				for (const listenerFn of pauseListeners) listenerFn();
			};
			yield* Effect.gen(function* () {
				yield* updateFx(() =>
					root.render(createElement(GameMenuProvider, null, createElement(Probe))),
				);
				expect(pauseListeners.size).toBe(1);
				yield* TestClock.adjust(100);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(900);
				yield* updateFx(() => readMenuFn().openFn());
				yield* TestClock.adjust(6 * 3_600_000);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(900);
				yield* updateFx(() => {
					readMenuFn().completeEnterFn();
					readMenuFn().closeFn();
				});
				yield* TestClock.adjust(100);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(900);
				yield* updateFx(() => readMenuFn().completeExitFn());
				yield* TestClock.adjust(100);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(800);

				yield* updateFx(() => {
					expect(readMenuFn().beginActionFn("save")).toBe(true);
					hostPauseFn();
				});
				expect(readMenuFn().phase).toBe("entering");
				expect(readMenuFn().activeAction).toBe("save");
				yield* TestClock.adjust(100);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(800);
				yield* updateFx(() => {
					readMenuFn().completeActionFn("save");
					readMenuFn().completeEnterFn();
					readMenuFn().closeFn();
				});
				expect(readMenuFn().phase).toBe("exiting");
				yield* updateFx(() => {
					hostPauseFn();
					readMenuFn().completeExitFn();
				});
				expect(readMenuFn().phase).toBe("entering");
				yield* TestClock.adjust(100);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(800);
				yield* updateFx(() => root.render(null));
				expect(pauseListeners.size).toBe(0);
				yield* TestClock.adjust(6 * 3_600_000);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(800);
				yield* updateFx(() =>
					root.render(createElement(GameMenuProvider, null, createElement(Probe))),
				);
				expect(readMenuFn().phase).toBe("closed");
				yield* TestClock.adjust(100);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(700);
			}).pipe(
				Effect.ensuring(unmountFx),
				Effect.ensuring(game.disposeWithoutSaveFx.pipe(Effect.orDie)),
				Effect.ensuring(Effect.sync(() => container.remove())),
			);
		}),
);
