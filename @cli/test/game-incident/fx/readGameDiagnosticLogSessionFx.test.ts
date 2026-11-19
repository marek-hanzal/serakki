import { mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { it } from "@effect/vitest";
import { Effect, Exit, FileSystem } from "effect";
import { expect } from "vitest";
import { readGameDiagnosticLogSessionFx } from "~cli/game-incident/fx/readGameDiagnosticLogSessionFx";
import { DiagnosticLogFiles } from "~/application-diagnostics/constant/DiagnosticLogFiles";
import { DiagnosticLogMaxArchives } from "~/application-diagnostics/constant/DiagnosticLogMaxArchives";

const sessionLines = (sessionId: string) =>
	[
		{
			event: "session-started",
			applicationVersion: "0.5.2",
			packageId: "portable-game",
			contentHash: "a".repeat(64),
			gameVersion: "1.0.0",
			serakki: "0.5.2",
			restored: false,
			startedAt: "2026-10-17T12:00:00.000Z",
		},
		{
			event: "session-failed",
			source: "ui",
			error: "<redacted>",
			errorTruncated: false,
			sequence: 7,
			lastCommitted: null,
			lastCommittedTruncated: false,
			relatedItems: [],
			relatedItemsTruncated: false,
		},
	]
		.map((data) =>
			JSON.stringify({
				"@timestamp": "2026-10-17T12:00:00.000Z",
				level: "INFO",
				message: data.event,
				logger: "serakki.game.session",
				properties: {
					...data,
					sessionId,
				},
			}),
		)
		.join("\n") + "\n";

it.effect(
	"keeps archive chronology and rejects a live rotation before selecting a failed session",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const directory = yield* Effect.acquireRelease(
					Effect.sync(() => mkdtempSync(join(tmpdir(), "serakki-log-order-"))),
					(path) =>
						Effect.sync(() =>
							rmSync(path, {
								recursive: true,
								force: true,
							}),
						),
				);
				for (const [filename, sessionId] of [
					[
						DiagnosticLogFiles.session,
						"newer",
					],
					[
						`${DiagnosticLogFiles.session}.1`,
						"older",
					],
					[
						`${DiagnosticLogFiles.session}.2`,
						"older-2",
					],
					[
						`${DiagnosticLogFiles.session}.3`,
						"older-3",
					],
					[
						`${DiagnosticLogFiles.session}.4`,
						"older-4",
					],
				]) {
					const path = join(directory, filename);
					writeFileSync(path, sessionLines(sessionId));
					utimesSync(path, 1_700_000_000, 1_700_000_000);
				}
				const session = yield* readGameDiagnosticLogSessionFx({
					input: directory,
					requestedSessionId: undefined,
				}).pipe(Effect.provide(NodeServices.layer));
				expect(session.identity.sessionId).toBe("newer");
				expect(session.source).toMatchObject({
					fileCount: 5,
					issues: [],
				});
				const fileSystem = yield* FileSystem.FileSystem.pipe(
					Effect.provide(NodeServices.layer),
				);
				let rotated = false;
				const changed = yield* Effect.exit(
					readGameDiagnosticLogSessionFx({
						input: directory,
						requestedSessionId: "older-3",
					}).pipe(
						Effect.provideService(FileSystem.FileSystem, {
							...fileSystem,
							readFileString: (path, encoding) =>
								fileSystem.readFileString(path, encoding).pipe(
									Effect.tap(() =>
										Effect.sync(() => {
											if (rotated) return;
											rotated = true;
											for (
												let archive = DiagnosticLogMaxArchives - 1;
												archive > 0;
												archive--
											)
												renameSync(
													join(
														directory,
														`${DiagnosticLogFiles.session}.${archive}`,
													),
													join(
														directory,
														`${DiagnosticLogFiles.session}.${archive + 1}`,
													),
												);
											renameSync(
												join(directory, DiagnosticLogFiles.session),
												join(directory, `${DiagnosticLogFiles.session}.1`),
											);
											writeFileSync(
												join(directory, DiagnosticLogFiles.session),
												"",
											);
										}),
									),
								),
						}),
					),
				);
				expect(rotated).toBe(true);
				expect(changed).toSatisfy(Exit.isFailure);
				if (Exit.isFailure(changed))
					expect(String(changed.cause)).toContain(
						"Diagnostic logs changed while being read",
					);
				const stable = yield* readGameDiagnosticLogSessionFx({
					input: directory,
					requestedSessionId: "older-3",
				}).pipe(Effect.provideService(FileSystem.FileSystem, fileSystem));
				expect(stable.identity.sessionId).toBe("older-3");
				expect(stable.source.fileCount).toBe(5);
			}),
		),
);
