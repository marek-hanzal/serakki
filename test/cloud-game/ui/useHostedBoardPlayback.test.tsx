import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { act, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuPlayback } from "~/game-menu/ui/useGameMenuPlayback";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import type { GameSession } from "~/game-session/type/GameSession";
import { createJobTestConfig, prepareJobLineFx } from "~test/line-execution/support/jobTestConfig";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { useHostedBoardPlayback } from "../../../src/cloud-game/ui/useHostedBoardPlayback";

let selected: GameSession | undefined;
const readGameFn = () => {
	if (selected === undefined) throw new Error("Game was not selected.");
	return selected;
};

vi.mock("~/game-presentation/ui/usePackageGameEngine", () => ({
	usePackageGameEngine: () => readGameFn(),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

beforeAll(() =>
	Effect.runPromise(
		RendererRuntime.installFx(
			Layer.succeed(RendererLifecycle, {
				waitUntilVisibleFx: Effect.succeed(0),
				subscribeSystemPauseFx: () => Effect.void,
				subscribeCloseFailuresFx: () => Effect.void,
			}),
		),
	),
);
afterAll(() => RendererRuntime.dispose());

it.effect(
	"pauses the exact departing Board with its menu closed and resumes only the returned Board",
	() =>
		Effect.gen(function* () {
			const game = yield* createGameSessionFx({
				config: prepareGameConfigFn(createJobTestConfig()),
			});
			selected = game;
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
			const Probe = () => {
				useHostedBoardPlayback();
				const game = readGameFn();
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
			const root = createRoot(container);
			const renderFx = Effect.promise(() =>
				act(async () =>
					root.render(
						<GameMenuProvider>
							<Probe />
						</GameMenuProvider>,
					),
				),
			);
			yield* Effect.gen(function* () {
				yield* renderFx;
				yield* TestClock.adjust(100);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(900);
				yield* Effect.promise(() => act(async () => root.render(null)));
				yield* TestClock.adjust(60_000);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(900);
				yield* renderFx;
				yield* TestClock.adjust(100);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(800);
			}).pipe(
				Effect.ensuring(Effect.promise(() => act(async () => root.unmount()))),
				Effect.ensuring(game.disposeWithoutSaveFx.pipe(Effect.orDie)),
			);
		}),
);
