import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { TickFx } from "~/game-tick/service/TickFx";
import type { TickPerformance } from "~/game-tick/type/TickPerformance";
import { Cause, Effect, Exit, Scope } from "effect";
import { describe, expect, it } from "vitest";

import type { GameSession } from "~/game-session/type/GameSession";
import { GameSessionFatalError } from "~/game-session/error/GameSessionFatalError";
import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

const createTransition = (sequence: number): CommittedTransitionSchema.Type =>
	({
		sequence,
		previousRuntime: null,
		random: [
			1,
			2,
			3,
			4,
		],
		events: [],
		runtime: {
			cheats: {
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: 1,
			spaces: [
				{
					id: 1,
					ownerId: 0,
					creatingDef: U.home,
					activeDef: U.home,
				},
			],
			items: [],
			jobs: [],
		},
	}) satisfies CommittedTransitionSchema.Type;

describe("Game diagnostics", () => {
	it("keeps tick-only commits quiet while preserving semantic and fatal context", () => {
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
			readCheckpointFx: Effect.sync(() => ({
				sequence: 5,
				identityCursor: 7,
				random: createTransition(5).random,
				state: fromRuntimeFn({
					runtime: createTransition(5).runtime,
				}),
			})),
		} satisfies Pick<
			GameSession,
			| "readFn"
			| "readCheckpointFx"
			| "getFatalErrorFn"
			| "getTransitionSnapshotFn"
			| "subscribeTransitionsFn"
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
		const initialHistory = Effect.runSync(diagnostics.captureFx).text.history;
		expect(initialHistory).toContain("## Sequence 0");
		transitionListener?.(createTransition(1));
		expect(Effect.runSync(diagnostics.captureFx).text.history).toBe(initialHistory);

		const workTransition = {
			...createTransition(2),
			previousRuntime: createTransition(1).runtime,
			runtime: {
				...createTransition(2).runtime,
				jobs: [
					{
						id: 6,
						ownerItemId: 3,
						productionUid: U.line,
						durationMs: 1000,
						remainingMs: 1000,
					},
				],
			},
		} satisfies CommittedTransitionSchema.Type;
		transitionListener?.(workTransition);
		expect(Effect.runSync(diagnostics.captureFx).text.history).toContain("6 · line 101");

		const semanticHistory = Effect.runSync(diagnostics.captureFx).text.history;
		transitionListener?.({
			...workTransition,
			sequence: 4,
		});
		expect(Effect.runSync(diagnostics.captureFx).text.history).toBe(semanticHistory);

		transitionListener?.({
			...workTransition,
			sequence: 5,
			events: [
				{
					type: "current-space:changed",
					previousSpace: 1,
					currentSpace: 2,
				},
			],
		} satisfies CommittedTransitionSchema.Type);
		expect(Effect.runSync(diagnostics.captureFx).text.history).toContain(
			"current-space:changed",
		);

		fatal = new GameSessionFatalError({
			source: "tick",
			cause: Cause.fail(
				new RuntimeInvalidError({
					result: {
						issues: [
							{
								type: "job:owner-missing",
								jobId: 7,
								ownerItemId: 4,
							},
						],
					},
				}),
			),
		});
		expect(Effect.runSync(diagnostics.captureFx).records.at(-1)).toMatchObject({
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
												type: "job:owner-missing",
												jobId: 7,
												ownerItemId: 4,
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
		};
		performanceListener?.(sample);
		expect(
			Effect.runSync(diagnostics.captureFx).records.find(
				(record) => record.event === "tick-performance",
			),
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
