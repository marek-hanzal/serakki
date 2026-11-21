import { Effect } from "effect";
import { expect, it } from "vitest";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { createDiagnosticExecutionFx } from "./createGameWorkerDiagnosticsFx.test/fixture";

it("preserves the original canonical fatal with an unreadable relation in the error", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createDiagnosticExecutionFx({
					sessionId: "budget:test",
				});
				const failure = new Error("Original product failure");
				Object.defineProperty(failure, "ownerItemId", {
					enumerable: true,
					get: () => {
						throw new Error("Unreadable relation");
					},
				});
				fixture.execution.freezeFn("presentation", failure);
				yield* fixture.execution.quiesceFx;
				const capture = yield* fixture.captureFx;
				expect(fixture.execution.readSnapshotFn().fatal?.cause).toBe(failure);
				for (const record of capture.records) DiagnosticRecordSchema.parse(record);
				expect(capture.records.at(-1)).toMatchObject({
					event: "session-failed",
					level: "fatal",
					data: {
						source: "presentation",
						error: {
							message: "Original product failure",
						},
						relatedItemsTruncated: true,
					},
				});
				expect(capture.text.failure).toContain("Original product failure");
				expect(capture.checkpoint).toEqual(yield* fixture.checkpointFx);
			}),
		),
	);
});
