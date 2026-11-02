import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Cause, Effect, Exit, Scope } from "effect";
import { describe, expect, it } from "vitest";

import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { GameSessionFatalError } from "~/game-session/error/GameSessionFatalError";

import { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

const ownerItemId = "runtime:item:queued-owner";
const requestIds = [
	"job:queued:1",
	"job:queued:2",
];

describe("Game fatal-state diagnostics", () => {
	it("records the committed state that explains active and queued work at failure", () => {
		const scope = Effect.runSync(Scope.make());
		const baseConfig = createJobTestConfig();
		const ownerDefinition = {
			...baseConfig.items.forge,
			uid: "producer:finite",
			title: "Active producer",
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
			events: [
				{
					type: "job:started",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					itemUid: ownerDefinition.uid,
					jobId: "job:last",
					ownerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:finite:work",
					}),
				},
			],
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
				items: [
					{
						id: ownerItemId,
						item: ownerDefinition,
						location: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 4,
								y: 2,
							},
						},

						revision: "revision:queued-owner",
					},
				],
				jobs: [
					{
						id: "job:last",
						ownerItemId,
						lineUid: "line:finite:work",
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:finite:work",
						}),
						durationMs: 5_000,
						remainingMs: 100,
					},
				],
				jobQueue: requestIds.map((id) => ({
					id,
					ownerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:finite:work",
					}),
				})),
				defaultProductionByOwnerItemId: {
					[ownerItemId]: "line:finite:work",
				},
			},
		} satisfies CommittedTransitionSchema.Type;
		const fatal = new GameSessionFatalError({
			source: "tick",
			cause: Cause.fail(
				new JobOwnerBusyError({
					ownerItemId,
					jobIds: [],
					requestIds,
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
		const capture = diagnostics.captureFn();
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
							jobId: "job:last",
							ownerItemId,
						},
					],
					runtime: {
						items: [
							{
								item: {
									runtimeItemId: ownerItemId,
									definition: {
										itemUid: "producer:finite",
									},
								},
							},
						],
						jobs: [
							{
								jobId: "job:last",
								remainingMs: 100,
							},
						],
						queue: requestIds.map((requestId) => ({
							requestId,
							owner: {
								runtimeItemId: ownerItemId,
							},
						})),
					},
				},
				relatedItems: [
					{
						runtimeItemId: ownerItemId,
						definition: {
							itemUid: "producer:finite",
						},
					},
				],
			},
		});
		expect(capture.text.failure).toContain("config-uid producer:finite");
		expect(capture.text.runtimeState).toContain("config-uid producer:finite");
		expect(capture.text.runtimeState).not.toContain("Revision:");
		expect(capture.state.items).toEqual([
			expect.objectContaining({
				id: ownerItemId,
			}),
		]);
		expect(capture.state.jobs).toEqual(transition.runtime.jobs);
		expect(capture.state.jobQueue).toEqual(transition.runtime.jobQueue);
		expect(capture.text.history.match(/^## Sequence /gm)).toHaveLength(32);
		expect(capture.text.history).toContain("## Sequence 326");
		expect(capture.text.history).toContain("## Sequence 357");

		Effect.runSync(Scope.close(scope, Exit.void));
	});
});
