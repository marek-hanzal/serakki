import { Deferred, Effect, Exit, Scope } from "effect";
import { expect, it } from "vitest";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { createDiagnosticExecutionFx } from "~test/game-incident/fx/createGameWorkerDiagnosticsFx.test/fixture";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";
import { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";
import { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";

it("archives the exact terminal capture and settles its write before the host receipt, then records one end", async () => {
	const scope = Effect.runSync(Scope.make());
	const seed = await Effect.runPromise(
		createDiagnosticExecutionFx({
			config: startTestConfig,
			sessionId: "archive:seed",
		}).pipe(Scope.provide(scope)),
	);
	const item = (await Effect.runPromise(seed.checkpointFx)).state.items[0]!;
	await Effect.runPromise(
		seed.commandFx({
			op: "interaction.start",
			payload: {
				interactionId: 1,
				origin: {
					kind: "tool",
				},
				source: {
					itemId: item.id,
					itemUid: item.itemUid,
					location: item.location,
				},
			},
		}),
	);
	const checkpoint = await Effect.runPromise(seed.checkpointFx);
	expect(checkpoint.state.items[0]?.itemHoldId).toBeDefined();
	await Effect.runPromise(seed.execution.closeFx("discard"));
	const fixture = await Effect.runPromise(
		createDiagnosticExecutionFx({
			config: startTestConfig,
			sessionId: "archive:test",
			checkpoint,
			identity: {
				packageId: "package:test",
				contentHash: "0".repeat(64),
				gameVersion: "1.0",
				serakkiVersion: SerakkiAppVersion,
			},
		}).pipe(Scope.provide(scope)),
	);
	const config = fixture.config;
	const records: DiagnosticRecordSchema.Type[] = [];
	const incidents: GameIncidentWriteSchema.Type[] = [];
	const entered = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	try {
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
		fixture.execution.freezeFn("presentation", new Error("Original engine failure"));
		await Effect.runPromise(fixture.execution.quiesceFx);
		expect(await Effect.runPromise(fixture.checkpointFx)).toEqual(checkpoint);
		const capture = await Effect.runPromise(fixture.captureFx);
		expect(capture.checkpoint.state.items[0]).not.toHaveProperty("itemHoldId");
		expect(capture.checkpoint.identityCursor).toBe(checkpoint.identityCursor);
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
		const sequence = fixture.execution.readSnapshotFn().sequence;
		await Effect.runPromise(fixture.execution.closeFx("discard"));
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
		await Effect.runPromise(fixture.execution.closeFx("discard"));
	}
});

it("keeps an archive defect ancillary to the original captured failure", async () => {
	const scope = Effect.runSync(Scope.make());
	const fixture = await Effect.runPromise(
		createDiagnosticExecutionFx({
			config: startTestConfig,
			sessionId: "archive:failed",
		}).pipe(Scope.provide(scope)),
	);
	const config = fixture.config;
	const records: DiagnosticRecordSchema.Type[] = [];
	try {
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
		fixture.execution.freezeFn("presentation", failure);
		await Effect.runPromise(fixture.execution.quiesceFx);
		await host.acceptFn(await Effect.runPromise(fixture.captureFx));
		expect(fixture.execution.readSnapshotFn().fatal?.cause).toBe(failure);
		expect(records.at(-1)).toMatchObject({
			event: "fatal-capture-failed",
		});
		await Effect.runPromise(fixture.execution.closeFx("discard"));
		Effect.runSync(host.closeFx("discarded", fixture.execution.readSnapshotFn().sequence));
		expect(records.at(-1)).toMatchObject({
			event: "session-ended",
		});
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await Effect.runPromise(fixture.execution.closeFx("discard"));
	}
});
