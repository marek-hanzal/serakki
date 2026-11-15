import { Effect, Exit, Scope } from "effect";
import { expect, it } from "vitest";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";

it("preserves the original canonical fatal with an unreadable relation in the error", async () => {
	const scope = Effect.runSync(Scope.make());
	const config = prepareGameConfigFn(startTestConfig);
	const session = await Effect.runPromise(
		createGameSessionFx({
			config,
			startPaused: true,
		}),
	);
	try {
		const diagnostics = Effect.runSync(
			createGameWorkerDiagnosticsFx({
				config,
				session,
				sessionId: "budget:test",
				restored: false,
				identity: {
					projectId: "project:test",
					projectRevision: 1,
				},
			}).pipe(Scope.provide(scope)),
		);
		await Effect.runPromise(session.runFx(startFx()));
		const failure = new Error("Original product failure");
		Object.defineProperty(failure, "ownerItemId", {
			enumerable: true,
			get: () => {
				throw new Error("Unreadable relation");
			},
		});
		session.failStopFn("tick", failure);
		const capture = Effect.runSync(diagnostics.captureFx);
		expect(session.getFatalErrorFn()?.cause).toBe(failure);
		for (const record of capture.records) DiagnosticRecordSchema.parse(record);
		expect(capture.records.at(-1)).toMatchObject({
			event: "session-failed",
			data: {
				source: "tick",
				error: {
					cause: {
						message: "Original product failure",
					},
				},
				relatedItemsTruncated: true,
			},
		});
		expect(capture.text.failure).toContain("Original product failure");
		expect(capture.checkpoint.state.items).toHaveLength(session.getSnapshotFn().items.length);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
