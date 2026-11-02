import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { TickFx } from "~/game-tick/service/TickFx";
import type { TickPerformance } from "~/game-tick/type/TickPerformance";
import { Cause, Effect, Exit, Scope } from "effect";
import { describe, expect, it } from "vitest";

import type { GameSession } from "~/game-session/type/GameSession";
import { GameSessionFatalError } from "~/game-session/error/GameSessionFatalError";
import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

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
		const scope = Effect.runSync(Scope.make());
		let transitionListener: ((transition: CommittedTransitionSchema.Type) => void) | undefined;
		let performanceListener: ((sample: TickPerformance) => void) | undefined;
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
			"readFn" | "getFatalErrorFn" | "getTransitionSnapshotFn" | "subscribeTransitionsFn"
		>;
		const diagnostics = Effect.runSync(
			createGameWorkerDiagnosticsFx({
				config: prepareGameConfigFn(createJobTestConfig()),
				session,
				sessionId: "diagnostic:test",
				identity: {
					projectId: "project:test",
					projectRevision: 1,
				},
				restored: true,
			}).pipe(Scope.provide(scope)),
		);
		const initialHistory = diagnostics.captureFn().text.history;
		expect(initialHistory).toContain("## Sequence 0");
		transitionListener?.(createTransition(1));
		expect(diagnostics.captureFn().text.history).toBe(initialHistory);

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
		expect(diagnostics.captureFn().text.history).toContain("request:water:1");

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
		expect(diagnostics.captureFn().text.history).toContain("line:water");
		const semanticHistory = diagnostics.captureFn().text.history;
		transitionListener?.({
			...defaultProductionTransition,
			sequence: 4,
		});
		expect(diagnostics.captureFn().text.history).toBe(semanticHistory);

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
		expect(diagnostics.captureFn().text.history).toContain("current-space:changed");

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
		expect(diagnostics.captureFn().records.at(-1)).toMatchObject({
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
		performanceListener?.(sample);
		expect(
			diagnostics.captureFn().records.find((record) => record.event === "tick-performance"),
		).toMatchObject({
			event: "tick-performance",
			sessionId: "diagnostic:test",
			data: sample,
		});
		Effect.runSync(Scope.close(scope, Exit.void));
		expect(performanceListener).toBeUndefined();
		expect(transitionListener).toBeUndefined();
	});
});
