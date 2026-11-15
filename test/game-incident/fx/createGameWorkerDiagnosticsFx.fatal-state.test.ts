import { timeConditions } from "~test/condition/support/timeConditions";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Cause, Effect, Exit, Scope } from "effect";
import { describe, expect, it } from "vitest";

import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { GameSessionFatalError } from "~/game-session/error/GameSessionFatalError";

import { ProductionLineNotFoundError } from "~/production/error/ProductionLineNotFoundError";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

const ownerItemId = 3;
describe("Game fatal-state diagnostics", () => {
	it("records the committed state that explains active paid work at failure", () => {
		const scope = Effect.runSync(Scope.make());
		const baseConfig = createJobTestConfig();
		const ownerDefinition = {
			...baseConfig.items[U.forge],
			uid: 14,
			title: "Active producer",
			conditions: [
				...timeConditions({
					daytime: 1031,
					daytimeRuleSet: 1032,
					nighttime: 1033,
					nighttimeRuleSet: 1034,
				}).conditions,
				{
					...baseConfig.items[U.forge].conditions[2],
					uid: 1035,
				},
			],
			production: {
				lines: baseConfig.items[U.forge].production!.lines.map((line) => ({
					...line,
					uid: 103,
					runWhile: 1035,
				})),
			},
		};
		const config = {
			...baseConfig,
			items: {
				...baseConfig.items,
				[ownerDefinition.uid]: ownerDefinition,
			},
		};
		const transition = {
			sequence: 357,
			previousRuntime: null,
			random: [
				1,
				2,
				3,
				4,
			],
			events: [
				{
					type: "job:started",
					space: 1,
					itemUid: ownerDefinition.uid,
					jobId: 5,
					ownerItemId,
					productionUid: 201,
				},
			],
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
				items: [
					{
						id: ownerItemId,
						item: ownerDefinition,
						location: {
							space: 1,
							position: {
								x: 4,
								y: 2,
							},
						},

						revision: 4,
					},
				],
				jobs: [
					{
						id: 5,
						ownerItemId,
						productionUid: 201,
						durationMs: 5_000,
						remainingMs: 100,
					},
				],
			},
		} satisfies CommittedTransitionSchema.Type;
		const fatal = new GameSessionFatalError({
			source: "tick",
			cause: Cause.fail(
				new ProductionLineNotFoundError({
					itemId: ownerItemId,
					productionUid: 201,
				}),
			),
		});
		const diagnostics = Effect.runSync(
			createGameWorkerDiagnosticsFx({
				config: prepareGameConfigFn(config),
				sessionId: "fatal:test",
				identity: {
					projectId: "project:test",
					projectRevision: 1,
				},
				restored: true,
				session: {
					readFn: () => Exit.die("No Tick in this fatal/transition fixture"),
					getFatalErrorFn: () => fatal,
					getTransitionSnapshotFn: () => transition,
					readCheckpointFx: Effect.sync(() => ({
						sequence: transition.sequence,
						identityCursor: 5,
						random: transition.random,
						state: fromRuntimeFn({
							runtime: transition.runtime,
						}),
					})),
					subscribeTransitionsFn: (listener) => {
						for (let sequence = 317; sequence <= 357; sequence += 1)
							listener({
								...transition,
								sequence,
							});
						return () => undefined;
					},
				},
			}).pipe(Scope.provide(scope)),
		);
		const capture = Effect.runSync(diagnostics.captureFx);
		for (const record of capture.records) DiagnosticRecordSchema.parse(record);

		expect(capture.records.at(-1)).toMatchObject({
			event: "session-failed",
			data: {
				lastCommitted: {
					sequence: 357,
					events: [
						{
							type: "job:started",
							itemUid: ownerDefinition.uid,
							jobId: 5,
							ownerItemId,
						},
					],
					runtime: {
						items: [
							{
								item: {
									runtimeItemId: ownerItemId,
									definition: {
										itemUid: 14,
									},
								},
							},
						],
						jobs: [
							{
								jobId: 5,
								remainingMs: 100,
							},
						],
					},
				},
				relatedItems: [
					{
						runtimeItemId: ownerItemId,
						definition: {
							itemUid: 14,
						},
					},
				],
			},
		});
		expect(capture.text.failure).toContain("config-uid 14");
		expect(capture.text.runtimeState).toContain("config-uid 14");
		expect(capture.text.runtimeState).not.toContain("Revision:");
		expect(capture.checkpoint.state.items).toEqual([
			expect.objectContaining({
				id: ownerItemId,
			}),
		]);
		expect(capture.checkpoint.state.jobs).toEqual(transition.runtime.jobs);
		expect(capture.text.history.match(/^## Sequence /gm)).toHaveLength(32);
		expect(capture.text.history).toContain("## Sequence 326");
		expect(capture.text.history).toContain("## Sequence 357");

		Effect.runSync(Scope.close(scope, Exit.void));
	});
});
