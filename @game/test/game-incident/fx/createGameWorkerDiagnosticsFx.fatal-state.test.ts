import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { readEngineRequestErrorFn } from "~/engine-worker/fn/readEngineRequestErrorFn";
import { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { createSessionConfigFn } from "~test/game-session/fx/createGameSession.test/fixture";
import { createDiagnosticExecutionFx } from "./createGameWorkerDiagnosticsFx.test/fixture";

describe("Game fatal-state diagnostics", () => {
	it("records the committed state that explains active paid work at failure", async () => {
		const config = createSessionConfigFn(5000);
		config.spaces[0]!.board.push({
			itemUid: 2,
			x: 1,
			y: 0,
		});
		const line = config.items[1]!.production!.lines[0]!;
		config.items[1]!.production!.lines.push({
			...line,
			uid: 31,
			title: "Paid work",
			input: [
				{
					type: "materials",
					query: {
						distance: "far",
						selector: {
							type: "item",
							itemUid: 2,
						},
					},
					quantity: 1,
				},
			],
		});
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDiagnosticExecutionFx({
						config,
						sessionId: "fatal:test",
					});
					const initial = yield* fixture.checkpointFx;
					const owner = initial.state.items.find(({ itemUid }) => itemUid === 1)!;
					const sequences: number[] = [
						initial.sequence,
					];
					// Real start/cancel receipts fill the bounded history before the final paid job.
					for (let index = 0; index < 20; index++) {
						yield* fixture.commandFx({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								productionUid: 30,
							},
						});
						const started = yield* fixture.checkpointFx;
						sequences.push(started.sequence);
						yield* fixture.commandFx({
							op: "production.cancelJob",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								jobId: started.state.jobs[0]!.id,
							},
						});
						sequences.push((yield* fixture.checkpointFx).sequence);
					}
					yield* fixture.commandFx({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: 31,
						},
					});
					sequences.push((yield* fixture.checkpointFx).sequence);
					yield* fixture.commandFx({
						op: "simulation.advance",
						payload: {
							steps: 49,
						},
					});
					const before = yield* fixture.execution.captureDiagnosticsFx;
					expect(before.checkpoint.state.items).toHaveLength(1);
					expect(before.checkpoint.state.jobs).toMatchObject([
						{
							ownerItemId: owner.id,
							productionUid: 31,
							durationMs: 5000,
							remainingMs: 100,
						},
					]);
					expect(before.history.entries.map(({ sequence }) => sequence)).toEqual(
						sequences.slice(-32),
					);
					const cause = readEngineRequestErrorFn(
						EngineErrorSchema.parse([
							EngineErrorCode.CounterEvaluationError,
							[
								Skb3.FailureField.ownerItemId,
								owner.id,
							],
						]),
					);
					fixture.execution.freezeFn("presentation", cause);
					yield* fixture.execution.quiesceFx;
					expect(fixture.execution.readSnapshotFn().fatal?.cause).toBe(cause);
					const capture = yield* fixture.captureFx;
					for (const record of capture.records) DiagnosticRecordSchema.parse(record);
					expect(capture.checkpoint).toEqual(before.checkpoint);
					expect(capture.records.at(-1)).toMatchObject({
						event: "session-failed",
						level: "fatal",
						data: {
							error: {
								cause: {
									code: EngineErrorCode.CounterEvaluationError,
									ownerItemId: owner.id,
								},
							},
							lastCommitted: {
								sequence: before.checkpoint.sequence,
								events: [],
								runtime: {
									items: [
										{
											item: {
												runtimeItemId: owner.id,
												definition: {
													itemUid: 1,
												},
											},
										},
									],
									jobs: [
										{
											jobId: before.checkpoint.state.jobs[0]!.id,
											remainingMs: 100,
										},
									],
								},
							},
							relatedItems: [
								{
									runtimeItemId: owner.id,
									definition: {
										itemUid: 1,
									},
								},
							],
						},
					});
					expect(capture.text.failure).toContain("config-uid 1");
					expect(capture.text.runtimeState).toContain("config-uid 1");
					expect(capture.text.runtimeState).toContain("100/5000 ms remaining");
					expect(capture.text.runtimeState).not.toContain("Revision:");
					expect(capture.text.history.match(/^## Sequence /gm)).toHaveLength(32);
					expect(capture.text.history).toContain(`## Sequence ${sequences.at(-32)}`);
					expect(capture.text.history).toContain(`## Sequence ${sequences.at(-1)}`);
				}),
			),
		);
	});
});
