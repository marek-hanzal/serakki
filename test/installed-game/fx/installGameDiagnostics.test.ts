import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { TickFx } from "~/game-tick/service/TickFx";
import type { TickPerformance } from "~/game-tick/type/TickPerformance";
import { Cause, Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import type { GameSession } from "~/game-session/type/GameSession";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";
import { GameSessionFatalError } from "~/game-session/error/GameSessionFatalError";
import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

const originalWindow = globalThis.window;
const runRendererEffectFn = <Value>(effect: Effect.Effect<Value>) => Effect.runSync(effect);

const testGameDirectory = {
	packageId: "package:test",
	contentHash: "0".repeat(64),
	title: "Test",
	version: "1.0",
	serakki: "1",
	projectRevision: 1,
	source: "bundled",
} satisfies GameDirectoryDescriptor;

afterEach(() => {
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: originalWindow,
	});
});

const createTransition = (sequence: number): CommittedTransitionSchema.Type =>
	({
		sequence,
		previousRuntime: null,
		events: [],
		runtime: {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			},
			items: [],
			jobs: [],
			jobQueue: [],
			defaultProductionByOwnerItemId: {},
		},
	}) satisfies CommittedTransitionSchema.Type;

describe("Game diagnostics", () => {
	it("keeps tick-only commits quiet while preserving semantic, delivery, and fatal context", () => {
		const write = vi.fn<(record: DiagnosticRecordSchema.Type) => Promise<void>>((record) => {
			DiagnosticRecordSchema.parse(record);
			return Promise.resolve();
		});
		Object.defineProperty(globalThis, "window", {
			configurable: true,
			value: {
				serakki: {
					diagnostics: {
						writeFn: write,
						writeApplicationFn: () => Promise.resolve(),
						openDirectoryFn: () => Promise.resolve(),
						exportFn: () => Promise.resolve(false),
					},
					incident: {
						writeFn: () => Promise.resolve(),
					},
				},
			},
		});
		let transitionListener: ((transition: CommittedTransitionSchema.Type) => void) | undefined;
		let performanceListener: ((sample: TickPerformance) => void) | undefined;
		let fatalListener: (() => void) | undefined;
		let fatal: GameSessionFatalError | null = null;
		const session = {
			subscribeTransitionsFn: (
				listener: Parameters<GameSession["subscribeTransitionsFn"]>[0],
			) => {
				transitionListener = listener;
				listener(createTransition(0));
				return () => {
					transitionListener = undefined;
				};
			},
			subscribeFatalErrorFn: (
				listener: Parameters<GameSession["subscribeFatalErrorFn"]>[0],
			) => {
				fatalListener = listener;
				return () => {
					fatalListener = undefined;
				};
			},
			readFn: <Value, Error, Requirements extends GameSession.Services>(
				effect: Effect.Effect<Value, Error, Requirements>,
			) => {
				const withTick = effect.pipe(
					Effect.provideService(TickFx, {
						rebaseWallClock: Effect.void,
						advanceRuntime: Effect.succeed(100),
						subscribePerformanceFn: (listenerFn) => {
							performanceListener = listenerFn;
							return () => {
								performanceListener = undefined;
							};
						},
					}),
				);
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: This fixture executes only the Tick read used by diagnostics; the GameSession signature also permits unrelated services.
				return Effect.runSyncExit(withTick as Effect.Effect<Value, Error>);
			},
			getFatalErrorFn: () => fatal,
			getTransitionSnapshotFn: () => createTransition(5),
		} satisfies Pick<
			GameSession,
			| "readFn"
			| "getFatalErrorFn"
			| "getTransitionSnapshotFn"
			| "subscribeFatalErrorFn"
			| "subscribeTransitionsFn"
		>;
		const diagnostics = Effect.runSync(
			installGameDiagnosticsFx({
				...{
					directory: testGameDirectory,
					config: prepareGameConfigFn(createJobTestConfig()),
					restored: true,
					runRendererEffectFn,
					session,
				},
				incidentStorage: Effect.runSync(
					createTestGameIncidentStorageFx(() =>
						typeof window === "undefined"
							? undefined
							: readTestRendererApiFn()?.incident,
					),
				),
			}).pipe(
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			),
		);

		expect(write.mock.calls.map(([record]) => record.event)).toEqual([
			"session-started",
			"runtime-committed",
		]);
		transitionListener?.(createTransition(1));
		expect(write).toHaveBeenCalledTimes(2);

		const queuedTransition = {
			...createTransition(2),
			previousRuntime: createTransition(1).runtime,
			runtime: {
				...createTransition(2).runtime,
				jobQueue: [
					{
						id: "request:water:1",
						ownerItemId: "runtime:item:well",
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:water",
						}),
					},
				],
			},
		} satisfies CommittedTransitionSchema.Type;
		transitionListener?.(queuedTransition);
		expect(write.mock.calls.at(-1)?.[0]).toMatchObject({
			event: "runtime-committed",
			data: {
				sequence: 2,
				history: {
					queueAdded: [
						{
							requestId: "request:water:1",
							executionUid: readItemLineUseUidFn({
								type: "production",
								uid: "line:water",
							}),
							owner: {
								runtimeItemId: "runtime:item:well",
							},
						},
					],
				},
			},
		});

		const defaultProductionTransition = {
			...queuedTransition,
			sequence: 3,
			previousRuntime: queuedTransition.runtime,
			runtime: {
				...queuedTransition.runtime,
				defaultProductionByOwnerItemId: {
					"runtime:item:well": "line:water",
				},
			},
		} satisfies CommittedTransitionSchema.Type;
		transitionListener?.(defaultProductionTransition);
		expect(write.mock.calls.at(-1)?.[0]).toMatchObject({
			event: "runtime-committed",
			data: {
				sequence: 3,
				history: {
					defaultProductionsChanged: [
						{
							owner: {
								runtimeItemId: "runtime:item:well",
							},
							productionUid: "line:water",
						},
					],
				},
			},
		});
		transitionListener?.({
			...defaultProductionTransition,
			sequence: 4,
		});
		expect(write).toHaveBeenCalledTimes(4);

		transitionListener?.({
			...defaultProductionTransition,
			sequence: 5,
			events: [
				{
					type: "current-space:changed",
					previousSpace: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					currentSpace: readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
				},
			],
		} satisfies CommittedTransitionSchema.Type);
		expect(write.mock.calls.at(-1)?.[0]).toMatchObject({
			event: "runtime-committed",
			data: {
				eventTypes: [
					"current-space:changed",
				],
				sequence: 5,
			},
		});

		fatal = new GameSessionFatalError({
			source: "tick",
			cause: Cause.fail(
				new RuntimeInvalidError({
					result: {
						issues: [
							{
								type: "job:owner-not-on-grid",
								jobId: "job:stuck",
								ownerItemId: "runtime:item:worker",
								location: {
									scope: "delivery",
									phase: "outbound",
									generation: 0,
									remainingDurationMs: 500,
									origin: {
										scope: "board",
										space: readSpaceInstanceIdFn({
											spaceUid: "home",
										}),
										position: {
											x: 2,
											y: 3,
										},
									},
									target: {
										kind: "line-input",
										ownerItemId: "runtime:item:upgrade",
										executionUid: readItemLineUseUidFn({
											type: "production",
											uid: "line:upgrade",
										}),
										inputIndex: 0,
									},
								},
							},
						],
					},
				}),
			),
		});
		fatalListener?.();
		expect(write.mock.calls.at(-1)?.[0]).toMatchObject({
			event: "session-failed",
			level: "fatal",
			data: {
				error: {
					cause: {
						reasons: [
							{
								error: {
									_tag: "RuntimeInvalidError",
									result: {
										issues: [
											{
												type: "job:owner-not-on-grid",
												jobId: "job:stuck",
												ownerItemId: "runtime:item:worker",
											},
										],
									},
								},
							},
						],
					},
				},
				source: "tick",
				sequence: 5,
			},
		});

		const sample: TickPerformance = {
			windowMs: 1200,
			wakes: 20,
			advances: 20,
			failedAdvances: 0,
			simulationBudgetMs: 2000,
			advanceMs: 900,
			maxAdvanceMs: 200,
			maxWakeGapMs: 250,
			droppedWallMs: 1100,
			speedMultiplier: 20,
			items: 187,
			jobs: 180,
			queuedJobs: 0,
			reactionEvaluations: 12,
			reactionAttempts: 3,
			reactionWaves: 2,
			reactionRejections: 0,
		};
		const retainedPerformanceListener = performanceListener;
		performanceListener?.(sample);
		expect(write.mock.calls.at(-1)?.[0]).toMatchObject({
			event: "tick-performance",
			sessionId: diagnostics.sessionId,
			data: sample,
		});
		diagnostics.close("saved");
		expect(performanceListener).toBeUndefined();
		const recordsAfterClose = write.mock.calls.length;
		retainedPerformanceListener?.(sample);
		expect(write).toHaveBeenCalledTimes(recordsAfterClose);
		expect(write.mock.calls.at(-1)?.[0]).toMatchObject({
			event: "session-ended",
			data: {
				reason: "saved",
				sequence: 5,
			},
		});
	});
});
