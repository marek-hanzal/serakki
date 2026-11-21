import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { createDiagnosticExecutionFx } from "./createGameWorkerDiagnosticsFx.test/fixture";

it("keeps tick-only commits quiet while preserving semantic and fatal context", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createDiagnosticExecutionFx();
				const initial = yield* fixture.captureFx;
				expect(initial.text.history).toContain("## Sequence");
				yield* fixture.commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect((yield* fixture.captureFx).text.history).toBe(initial.text.history);
				const owner = (yield* fixture.checkpointFx).state.items[0]!;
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
				const semantic = yield* fixture.captureFx;
				expect(semantic.text.history).toContain("job:started");
				expect(semantic.checkpoint.state.jobs).toHaveLength(1);
				yield* fixture.commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect((yield* fixture.captureFx).text.history).toBe(semantic.text.history);
				const before = yield* fixture.checkpointFx;
				const failure = new Error("Original product failure");
				Object.defineProperty(failure, "ownerItemId", {
					enumerable: true,
					value: owner.id,
				});
				fixture.execution.freezeFn("presentation", failure);
				yield* fixture.execution.quiesceFx;
				const capture = yield* fixture.captureFx;
				expect(fixture.execution.readSnapshotFn().fatal?.cause).toBe(failure);
				expect(capture.checkpoint).toEqual(before);
				expect(capture.records.at(-1)).toMatchObject({
					event: "session-failed",
					level: "fatal",
					data: {
						source: "presentation",
						sequence: before.sequence,
						error: {
							message: "Original product failure",
						},
					},
				});
				expect(capture.records.at(-1)?.data).toMatchObject({
					relatedItems: [
						expect.objectContaining({
							runtimeItemId: owner.id,
							definition: expect.objectContaining({
								itemUid: 1,
							}),
						}),
					],
				});
				expect(capture.text.failure).toContain("Original product failure");
				expect(capture.text.runtimeState).toContain("30");
				GameWorkerProtocolSchema.parse(
					structuredClone({
						protocol: 1,
						sessionId: "diagnostic:test",
						kind: "diagnostics",
						capture,
					}),
				);
			}),
		),
	);
});
