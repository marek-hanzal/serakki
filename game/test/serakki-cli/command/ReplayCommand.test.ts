import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { Cause, Console, Deferred, Effect, Exit, Fiber, FileSystem } from "effect";
import { Command } from "effect/cli";
import { TestClock } from "effect/testing";
import { vi } from "vitest";

import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import * as ReplayText from "~/game-incident/fn/formatGameReplayTextFn";
import * as ExecutionFactory from "~/engine-worker/fx/createEngineWorkerExecutionFx";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import { ReplayCommand } from "~/serakki-cli/command/ReplayCommand";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";

const createReplayHarnessFx = Effect.fnUntraced(function* (
	cleanupFx: Effect.Effect<void, unknown> = Effect.void,
) {
	const config = createJobTestConfig();
	const home = 1;
	const checkpoint = CheckpointSchema.parse({
		sequence: 0,
		identityCursor: 1,
		random: [
			1,
			2,
			3,
			4,
		],
		state: {
			cheats: {
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: home,
			spaces: [
				{
					id: home,
					ownerId: 0,
					creatingDef: U.home,
					activeDef: U.home,
				},
			],
			items: [],
			jobs: [],
		},
	});
	const subscribed = yield* Deferred.make<void>();
	const unsubscribedFn = vi.fn();
	const disposedFn = vi.fn();
	const outputFn = vi.fn();
	const formatFn = vi.spyOn(ReplayText, "formatGameReplayTextFn");
	const observations: string[] = [];
	const listeners = new Set<() => void>();
	let fatal: GameWorkerExecution.Snapshot["fatal"] = null;
	const unavailableFx = Effect.die(new Error("Unexpected replay capability."));
	const execution: GameWorkerExecution = {
		readSnapshotFn: () => {
			observations.push("read");
			return {
				sequence: checkpoint.sequence,
				projectionSequence: checkpoint.sequence,
				session: {
					worldTime: 720,
					currentSpace: home,
					currentSpaceUid: U.home,
					currentPlaylistUid: null,
					entrySeen: false,
					cheats: {
						enabled: false,
						everEnabled: false,
						speedUpGameplay: false,
					},
				},
				boardEpoch: 0,
				detail: {
					watchId: null,
					ownerItemId: null,
				},
				fatal,
			};
		},
		subscribeFn: (listenerFn) => {
			observations.push("subscribe");
			listeners.add(listenerFn);
			listenerFn();
			Effect.runSync(Deferred.succeed(subscribed, undefined));
			return () => {
				unsubscribedFn();
				listeners.delete(listenerFn);
			};
		},
		executeFx: () => unavailableFx,
		setPlaybackFx: () => Effect.void,
		flushSaveFx: unavailableFx,
		saveManualFx: unavailableFx,
		closeFx: (mode) =>
			Effect.sync(() => {
				expect(mode).toBe("discard");
				disposedFn();
			}).pipe(Effect.andThen(cleanupFx)),
		freezeFn: (source, cause) => {
			if (fatal !== null) return;
			fatal = {
				source,
				cause,
			};
			for (const listenerFn of listeners) listenerFn();
		},
		quiesceFx: Effect.void,
		captureDiagnosticsFx: Effect.succeed({
			checkpoint,
			semanticTransitions: 0,
			records: [],
			history: {
				retainedLimit: 100,
				totalEntries: 1,
				entries: [],
			},
		}),
		captureIncidentFx: unavailableFx,
		setSelectionFn: () => {
			throw new Error("Unexpected replay selection.");
		},
		resetProjectionFn: () => {
			throw new Error("Unexpected replay projection reset.");
		},
		readProjectionFx: () => unavailableFx,
		projectionPublishedFn: () => {
			throw new Error("Unexpected replay publication.");
		},
		setInteractionTargetFn: () => {
			throw new Error("Unexpected replay target.");
		},
	};
	vi.spyOn(ExecutionFactory, "createEngineWorkerExecutionFx").mockReturnValue((props) =>
		Effect.sync(() => {
			expect(props.open.initial).toEqual({
				kind: "restore",
				checkpoint,
			});
			expect(props.open.persistence).toEqual({
				kind: "none",
			});
			expect(props.isSavingEnabledFn()).toBe(false);
			return execution;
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
								checkpoint,
							}),
						),
					),
			}),
		),
		Effect.provideService(EngineImage, {
			loadFx: unavailableFx,
		}),
		Effect.provideService(Console.Console, {
			...console,
			log: outputFn,
		}),
		Effect.provide(NodeServices.layer),
	);
	const expectClosedFn = () => {
		expect(unsubscribedFn).toHaveBeenCalledOnce();
		expect(disposedFn).toHaveBeenCalledOnce();
	};
	return {
		execution,
		runFx,
		subscribed,
		formatFn,
		outputFn,
		observations,
		expectClosedFn,
	};
});

it.effect("ends replay at the injected deadline and releases its execution listener", () =>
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
			harness.execution.freezeFn("tick", new Error("Replay Tick failed"));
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
			harness.execution.freezeFn("tick", new Error("Replay bootstrap failed"));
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

it.effect(
	"joins cancelled replay cleanup and retains its complete failure Cause without a later report",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const cleanupStarted = yield* Deferred.make<void>();
				const finishCleanup = yield* Deferred.make<void>();
				const failure = new Error("Replay cleanup failed");
				const defect = new Error("Replay cleanup defect");
				const cleanupCause = Cause.combine(
					Cause.fail(failure),
					Cause.combine(Cause.die(defect), Cause.interrupt(987654)),
				);
				const harness = yield* createReplayHarnessFx(
					Deferred.succeed(cleanupStarted, undefined).pipe(
						Effect.andThen(Deferred.await(finishCleanup)),
						Effect.andThen(Effect.failCause(cleanupCause)),
					),
				);
				const fiber = yield* harness.runFx.pipe(Effect.forkChild);
				yield* Deferred.await(harness.subscribed);
				const interrupted = yield* Fiber.interrupt(fiber).pipe(Effect.forkChild);
				yield* Deferred.await(cleanupStarted);
				expect(fiber.pollUnsafe()).toBeUndefined();
				expect(interrupted.pollUnsafe()).toBeUndefined();
				harness.expectClosedFn();
				yield* Deferred.succeed(finishCleanup, undefined);
				yield* Fiber.join(interrupted);
				const exit = yield* Fiber.await(fiber);
				expect(exit).toSatisfy(Exit.isFailure);
				if (Exit.isFailure(exit)) {
					const retained = exit.cause.reasons
						.filter(Cause.isDieReason)
						.find((reason) => Cause.isCause(reason.defect));
					expect(retained).toBeDefined();
					if (retained !== undefined && Cause.isCause(retained.defect)) {
						const reasonsFn = (cause: Cause.Cause<unknown>) =>
							cause.reasons.map(({ annotations: _, ...reason }) => reason);
						expect(reasonsFn(retained.defect)).toEqual(reasonsFn(cleanupCause));
						expect(retained.defect.reasons.find(Cause.isFailReason)?.error).toBe(
							failure,
						);
						expect(retained.defect.reasons.find(Cause.isDieReason)?.defect).toBe(
							defect,
						);
					}
					expect(
						exit.cause.reasons
							.filter(Cause.isInterruptReason)
							.map((reason) => reason.fiberId),
					).toContain(interrupted.id);
				}

				yield* TestClock.adjust(1_000);
				expect(harness.formatFn).not.toHaveBeenCalled();
				expect(harness.outputFn).not.toHaveBeenCalled();
			}),
		),
);
