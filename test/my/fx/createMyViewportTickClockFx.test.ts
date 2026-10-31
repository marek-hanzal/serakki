import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect, Exit, Scope } from "effect";
import { TestClock } from "effect/testing";
import { expect, vi } from "vitest";
import { createMyViewportTickClockFx } from "~/my/fx/createMyViewportTickClockFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";

it.effect(
	"retains a running production and saves while narrow, then continues without replaying the covered time",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				let now = 0;
				vi.spyOn(performance, "now").mockImplementation(() => now);
				vi.stubGlobal("innerWidth", 1280);
				const tickClockFx = yield* createMyViewportTickClockFx();
				const saves: StateSchema.Type[] = [];
				const game = yield* createGameSessionFx({
					config: prepareGameConfigFn(createTickFailureTestConfig()),
					startPaused: true,
					save: {
						intervalMs: 100,
						writeFx: (state) =>
							Effect.sync(() => {
								saves.push(state);
							}),
					},
				}).pipe(Effect.provideService(TickClockFx, tickClockFx));
				const owner = yield* game.runFx(
					spawnItemFx({
						id: "viewport-forge",
						itemUid: "forge",
						location: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 0,
								y: 0,
							},
						},
					}),
				);
				yield* game.runFx(
					startLineFx({
						ownerItemId: owner.id,
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
					}),
				);
				yield* game.runFx(GameLoopFx.pipe(Effect.flatMap((loop) => loop.resume)));
				now = 100;
				yield* TestClock.adjust(100);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(100);

				vi.stubGlobal("innerWidth", 900);
				window.dispatchEvent(new Event("resize"));
				now = 5100;
				yield* TestClock.adjust(5000);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(100);
				yield* game.flushSaveFx;
				expect(saves.at(-1)?.jobs[0]?.remainingMs).toBe(100);

				vi.stubGlobal("innerWidth", 1280);
				window.dispatchEvent(new Event("resize"));
				now = 5199;
				yield* TestClock.adjust(99);
				expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(100);
				now = 5200;
				yield* TestClock.adjust(1);
				expect(game.getSnapshotFn().jobs).toHaveLength(0);
				expect(
					game.getSnapshotFn().items.some((item) => item.item.uid === "completionOutput"),
				).toBe(true);

				// Finalization must stay live even when width will never become available again.
				vi.stubGlobal("innerWidth", 800);
				window.dispatchEvent(new Event("resize"));
				yield* game.disposeFx;
				expect(
					saves.at(-1)?.items.some((item) => item.itemUid === "completionOutput"),
				).toBe(true);
			}),
		),
);

it.effect(
	"starts frozen in a narrow window, excludes repeated spans and retires its resize listener",
	() =>
		Effect.gen(function* () {
			let now = 100;
			vi.spyOn(performance, "now").mockImplementation(() => now);
			vi.stubGlobal("innerWidth", 900);
			const add = vi.spyOn(window, "addEventListener");
			const scope = yield* Scope.make();
			const clock = yield* createMyViewportTickClockFx().pipe(
				Effect.provideService(Scope.Scope, scope),
			);
			now = 1100;
			window.dispatchEvent(new Event("resize"));
			expect(yield* clock).toBe(100);
			vi.stubGlobal("innerWidth", 1280);
			window.dispatchEvent(new Event("resize"));
			now = 1200;
			expect(yield* clock).toBe(200);
			vi.stubGlobal("innerWidth", 1279);
			// A clock read can precede the queued native resize event.
			expect(yield* clock).toBe(200);
			now = 2200;
			expect(yield* clock).toBe(200);
			vi.stubGlobal("innerWidth", 1440);
			window.dispatchEvent(new Event("resize"));
			now = 2300;
			expect(yield* clock).toBe(300);
			const listener = add.mock.calls.find(([type]) => type === "resize")?.[1];
			yield* Scope.close(scope, Exit.void);
			if (typeof listener !== "function") throw new Error("Resize subscription missing.");
			vi.stubGlobal("innerWidth", 900);
			listener.call(window, new Event("resize"));
			now = 2400;
			expect(yield* clock).toBe(400);
		}),
);
