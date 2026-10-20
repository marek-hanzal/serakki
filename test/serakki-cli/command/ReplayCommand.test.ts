import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { Console, Deferred, Effect, Exit, Fiber, FileSystem } from "effect";
import { Command } from "effect/cli";
import { TestClock } from "effect/testing";
import { vi } from "vitest";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import * as ReplayText from "~/game-incident/fn/formatGameReplayTextFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import * as GameSessionFactory from "~/game-session/fx/createGameSessionFx";
import { ReplayCommand } from "~/serakki-cli/command/ReplayCommand";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

const createReplayHarnessFx = Effect.fnUntraced(function* () {
	const config = createJobTestConfig();
	const state = StateSchema.parse({
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		currentSpace: 0,
		templateUidBySpace: {},
		items: [],
		jobs: [],
		jobQueue: [],
	});
	const session = yield* Effect.acquireRelease(
		GameSessionFactory.createGameSessionFx({
			config: prepareGameConfigFn(config),
			state,
			startPaused: true,
		}),
		(session) => session.disposeWithoutSaveFx.pipe(Effect.orDie),
	);
	const subscribed = yield* Deferred.make<void>();
	const unsubscribeFatalFn = vi.fn();
	const unsubscribeTransitionsFn = vi.fn();
	const disposedFn = vi.fn();
	const outputFn = vi.fn();
	const formatFn = vi.spyOn(ReplayText, "formatGameReplayTextFn");
	const observations: string[] = [];
	vi.spyOn(GameSessionFactory, "createGameSessionFx").mockReturnValue(
		Effect.succeed({
			...session,
			getFatalErrorFn: () => {
				observations.push("read");
				return session.getFatalErrorFn();
			},
			subscribeFatalErrorFn: (listenerFn) => {
				observations.push("subscribe");
				const unsubscribeFn = session.subscribeFatalErrorFn(listenerFn);
				Effect.runSync(Deferred.succeed(subscribed, undefined));
				return () => {
					unsubscribeFatalFn();
					unsubscribeFn();
				};
			},
			subscribeTransitionsFn: (listenerFn) => {
				const unsubscribeFn = session.subscribeTransitionsFn(listenerFn);
				return () => {
					unsubscribeTransitionsFn();
					unsubscribeFn();
				};
			},
			disposeWithoutSaveFx: Effect.sync(disposedFn).pipe(
				Effect.andThen(session.disposeWithoutSaveFx),
			),
		}),
	);
	const runFx = Command.runWith(ReplayCommand, {
		version: SerakkiAppVersion,
	})([
		"--incident",
		"/replay",
		"--until-fatal",
		"--timeout-ms",
		"1000",
	]).pipe(
		Effect.provideService(
			FileSystem.FileSystem,
			FileSystem.makeNoop({
				readFileString: () =>
					Effect.succeed(
						JSON.stringify({
							config,
							version: "1.0",
							serakki: SerakkiAppVersion,
							contentHash: "a".repeat(64),
						}),
					),
				readFile: () =>
					Effect.succeed(
						new TextEncoder().encode(
							JSON.stringify({
								version: "1.0",
								serakki: SerakkiAppVersion,
								state,
							}),
						),
					),
			}),
		),
		Effect.provideService(Console.Console, {
			...console,
			log: outputFn,
		}),
		Effect.provide(NodeServices.layer),
	);
	const expectClosedFn = () => {
		expect(unsubscribeFatalFn).toHaveBeenCalledOnce();
		expect(unsubscribeTransitionsFn).toHaveBeenCalledOnce();
		expect(disposedFn).toHaveBeenCalledOnce();
	};
	return {
		session,
		runFx,
		subscribed,
		formatFn,
		outputFn,
		observations,
		expectClosedFn,
	};
});

it.effect("ends replay at the injected deadline and releases its session listeners", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const harness = yield* createReplayHarnessFx();
			const fiber = yield* harness.runFx.pipe(Effect.forkChild);
			yield* Deferred.await(harness.subscribed);
			yield* TestClock.adjust(999);
			expect(fiber.pollUnsafe()).toBeUndefined();
			expect(harness.outputFn).not.toHaveBeenCalled();
			yield* TestClock.adjust(1);
			expect(fiber.pollUnsafe()).toEqual(Exit.void);
			expect(harness.formatFn.mock.calls[0]?.[0]).toMatchObject({
				result: "timeout",
				elapsedMs: 1_000,
				failure: null,
			});
			harness.expectClosedFn();
		}),
	),
);

it.effect("reports a fatal session before the deadline and releases the wait", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const harness = yield* createReplayHarnessFx();
			const fiber = yield* harness.runFx.pipe(Effect.forkChild);
			yield* Deferred.await(harness.subscribed);
			yield* TestClock.adjust(250);
			harness.session.failStopFn("tick", new Error("Replay Tick failed"));
			yield* Fiber.join(fiber);
			expect(harness.formatFn.mock.calls[0]?.[0]).toMatchObject({
				result: "fatal",
				elapsedMs: 250,
				failure: {
					source: "tick",
				},
			});
			harness.expectClosedFn();
			yield* TestClock.adjust(1_000);
			expect(harness.outputFn).toHaveBeenCalledOnce();
		}),
	),
);

it.effect("observes an already fatal session after subscribing without waiting for time", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const harness = yield* createReplayHarnessFx();
			harness.session.failStopFn("tick", new Error("Replay bootstrap failed"));
			yield* harness.runFx;
			expect(harness.observations.slice(0, 2)).toEqual([
				"subscribe",
				"read",
			]);
			expect(harness.formatFn.mock.calls[0]?.[0]).toMatchObject({
				result: "fatal",
				elapsedMs: 0,
			});
			harness.expectClosedFn();
		}),
	),
);

it.effect("releases a cancelled replay without publishing a later timeout report", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const harness = yield* createReplayHarnessFx();
			const fiber = yield* harness.runFx.pipe(Effect.forkChild);
			yield* Deferred.await(harness.subscribed);
			yield* Fiber.interrupt(fiber);
			harness.expectClosedFn();
			yield* TestClock.adjust(1_000);
			expect(harness.formatFn).not.toHaveBeenCalled();
			expect(harness.outputFn).not.toHaveBeenCalled();
		}),
	),
);
