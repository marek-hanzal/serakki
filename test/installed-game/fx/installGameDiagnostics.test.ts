import { Deferred, Effect, Exit, Scope } from "effect";
import { expect, it } from "vitest";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";
import { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";
import { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

it("archives the exact terminal capture and settles its write before the host receipt, then records one end", async () => {
	const scope = Effect.runSync(Scope.make());
	const config = prepareGameConfigFn(startTestConfig);
	const session = await Effect.runPromise(
		createGameSessionFx({
			config,
			startPaused: true,
		}),
	);
	const records: DiagnosticRecordSchema.Type[] = [];
	const incidents: GameIncidentWriteSchema.Type[] = [];
	const entered = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	try {
		const canonical = Effect.runSync(
			createGameWorkerDiagnosticsFx({
				config,
				session,
				sessionId: "archive:test",
				identity: {
					packageId: "package:test",
					contentHash: "0".repeat(64),
					gameVersion: "1.0",
					serakkiVersion: SerakkiAppVersion,
				},
				restored: true,
			}).pipe(Scope.provide(scope)),
		);
		const host = Effect.runSync(
			installGameDiagnosticsFx({
				sessionId: "archive:test",
				config,
				restored: true,
				runRendererEffectFn: Effect.runSync,
				directory: {
					packageId: "package:test",
					contentHash: "0".repeat(64),
					title: "Test",
					version: "1.0",
					serakki: SerakkiAppVersion,
					source: "bundled",
				},
				incidentStorage: {
					writeFx: (incident) =>
						Effect.gen(function* () {
							incidents.push(GameIncidentWriteSchema.parse(incident));
							yield* Deferred.succeed(entered, undefined);
							yield* Deferred.await(release);
						}),
				},
			}).pipe(
				Effect.provideService(ApplicationDiagnostics, {
					writeApplicationLogFx: () => Effect.void,
					writeDiagnosticRecordFx: (record) =>
						Effect.sync(() => {
							records.push(DiagnosticRecordSchema.parse(record));
						}),
				}),
			),
		);
		await Effect.runPromise(session.runFx(startFx()));
		session.failStopFn("tick", new Error("Original engine failure"));
		const capture = await Effect.runPromise(canonical.captureFx);
		let accepted = false;
		const accepting = host.acceptFn(structuredClone(capture)).then(() => {
			accepted = true;
		});
		await Effect.runPromise(Deferred.await(entered));
		expect(accepted).toBe(false);
		const incident = incidents[0];
		if (incident === undefined) throw new Error("Missing accepted archive.");
		expect(GameIncidentSnapshotSchema.parse(JSON.parse(incident.gameJson))).toMatchObject({
			config: startTestConfig,
			version: "1.0",
			serakki: SerakkiAppVersion,
		});
		expect(Effect.runSync(decodeSerakkiSaveFx(incident.saveBytes)).checkpoint).toEqual(
			capture.checkpoint,
		);
		expect(incident.text).toEqual(capture.text);
		expect(incident.text.failure).toContain("Original engine failure");
		expect(records.at(-1)).toMatchObject({
			event: "session-failed",
			level: "fatal",
			sessionId: "archive:test",
		});
		Effect.runSync(Deferred.succeed(release, undefined));
		await accepting;
		const sequence = session.getTransitionSnapshotFn().sequence;
		await Effect.runPromise(session.disposeWithoutSaveFx);
		Effect.runSync(host.closeFx("discarded", sequence));
		Effect.runSync(host.closeFx("discarded", sequence));
		expect(records.filter((record) => record.event === "session-ended")).toEqual([
			expect.objectContaining({
				data: {
					reason: "discarded",
					lastPublishedSequence: sequence,
				},
			}),
		]);
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});

it("keeps an archive defect ancillary to the original captured failure", async () => {
	const scope = Effect.runSync(Scope.make());
	const config = prepareGameConfigFn(startTestConfig);
	const session = await Effect.runPromise(
		createGameSessionFx({
			config,
			startPaused: true,
		}),
	);
	const records: DiagnosticRecordSchema.Type[] = [];
	try {
		const canonical = Effect.runSync(
			createGameWorkerDiagnosticsFx({
				config,
				session,
				sessionId: "archive:failed",
				identity: {
					projectId: "project:test",
					projectRevision: 1,
				},
				restored: false,
			}).pipe(Scope.provide(scope)),
		);
		const host = Effect.runSync(
			installGameDiagnosticsFx({
				sessionId: "archive:failed",
				config,
				restored: false,
				runRendererEffectFn: Effect.runSync,
				directory: {
					packageId: "package:test",
					contentHash: "0".repeat(64),
					title: "Test",
					version: "1.0",
					serakki: SerakkiAppVersion,
					source: "bundled",
				},
				incidentStorage: {
					writeFx: () => Effect.die(new Error("Archive unavailable")),
				},
			}).pipe(
				Effect.provideService(ApplicationDiagnostics, {
					writeApplicationLogFx: () => Effect.void,
					writeDiagnosticRecordFx: (record) =>
						Effect.sync(() => {
							records.push(record);
						}),
				}),
			),
		);
		const failure = new Error("Original engine failure");
		session.failStopFn("tick", failure);
		await host.acceptFn(await Effect.runPromise(canonical.captureFx));
		expect(session.getFatalErrorFn()?.cause).toBe(failure);
		expect(records.at(-1)).toMatchObject({
			event: "fatal-capture-failed",
		});
		await Effect.runPromise(session.disposeWithoutSaveFx);
		Effect.runSync(host.closeFx("discarded", 0));
		expect(records.at(-1)).toMatchObject({
			event: "session-ended",
		});
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
