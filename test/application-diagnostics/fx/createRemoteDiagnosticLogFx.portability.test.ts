import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { it } from "@effect/vitest";
import { expect, vi } from "vitest";
import { TestClock } from "effect/testing";
import { createRemoteDiagnosticLogFx } from "~/application-diagnostics/fx/createRemoteDiagnosticLogFx";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";
import { readGameDiagnosticLogSessionFx } from "~/game-incident/fx/readGameDiagnosticLogSessionFx";
import { DiagnosticLogFiles, DiagnosticLogMaxBytes } from "~shared/DiagnosticLogMetadata";

vi.mock("electron", () => ({
	app: {
		isPackaged: false,
	},
	shell: {},
}));
import { createDiagnosticLogFx } from "~electron/main/diagnostics/createDiagnosticLogFx";

it.effect(
	"copies native diagnostic bytes through cloud append and back into the existing local session reader",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const directory = yield* Effect.acquireRelease(
					Effect.sync(() => mkdtempSync(join(tmpdir(), "serakki-portable-log-"))),
					(path) =>
						Effect.sync(() =>
							rmSync(path, {
								recursive: true,
								force: true,
							}),
						),
				);
				const fixture = yield* createGameGrantFixtureFx();
				yield* TestClock.setTime(Date.parse("2026-10-17T12:00:00Z"));
				const native = yield* createDiagnosticLogFx(directory);
				yield* native.writeFx({
					level: "info",
					category: [
						"game",
						"session",
					],
					event: "session-started",
					sessionId: "portable",
					data: {
						applicationVersion: "0.5.2",
						packageId: "portable-game",
						contentHash: "a".repeat(64),
						gameVersion: "1.0.0",
						serakki: "0.5.2",
						restored: false,
						startedAt: "2026-10-17T12:00:00.000Z",
					},
				});
				yield* native.writeApplicationFx({
					level: "error",
					message: "Original error",
					body: "Private local detail",
				});
				yield* native.closeFx;
				for (const name of readdirSync(directory))
					fixture.objects.set(`diagnostics/${name}`, {
						bytes: Uint8Array.from(readFileSync(join(directory, name))),
						modifiedAtMs: 0,
					});
				const original = readFileSync(join(directory, DiagnosticLogFiles.session));
				const originalLastGame = readFileSync(join(directory, DiagnosticLogFiles.lastGame));
				const remote = yield* createRemoteDiagnosticLogFx(fixture.files);
				yield* TestClock.adjust(1000);
				yield* remote.writeBatchFx({
					records: [
						{
							type: "diagnostic",
							record: {
								level: "error",
								category: [
									"game",
									"session",
								],
								event: "session-failed",
								sessionId: "portable",
								data: {
									source: "ui",
									error: "private failure",
									errorTruncated: false,
									sequence: 7,
									lastCommitted: null,
									lastCommittedTruncated: false,
									relatedItems: [],
									relatedItemsTruncated: false,
								},
							},
						},
					],
				});
				for (const [path, file] of fixture.objects)
					writeFileSync(join(directory, path.slice("diagnostics/".length)), file.bytes);
				const downloaded = readFileSync(join(directory, DiagnosticLogFiles.session));
				expect(downloaded.subarray(0, original.length)).toEqual(original);
				expect(readFileSync(join(directory, DiagnosticLogFiles.lastGame))).toEqual(
					originalLastGame,
				);
				const parsed = yield* readGameDiagnosticLogSessionFx({
					input: directory,
					requestedSessionId: "portable",
				}).pipe(Effect.provide(NodeServices.layer));
				expect(parsed.identity).toMatchObject({
					packageId: "portable-game",
				});
				expect(parsed.failure).toMatchObject({
					source: "ui",
					sequence: 7,
					error: "<redacted>",
				});
				expect(parsed.source.issues).toEqual([]);
				const reopened = yield* createDiagnosticLogFx(directory);
				yield* reopened.writeFx({
					level: "info",
					category: [
						"game",
						"performance",
					],
					event: "tick-performance",
					sessionId: "portable",
				});
				yield* reopened.closeFx;
				expect(
					readFileSync(join(directory, DiagnosticLogFiles.session)).subarray(
						0,
						downloaded.length,
					),
				).toEqual(downloaded);
			}),
		),
);

it.effect(
	"matches native JSONL bytes and archive renames at the real five-MiB rotation boundary, including archive holes",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const timestamp = vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
				yield* Effect.addFinalizer(() => Effect.sync(() => timestamp.mockRestore()));

				const directory = yield* Effect.acquireRelease(
					Effect.sync(() => mkdtempSync(join(tmpdir(), "serakki-log-rotation-"))),
					(path) =>
						Effect.sync(() =>
							rmSync(path, {
								recursive: true,
								force: true,
							}),
						),
				);
				const fixture = yield* createGameGrantFixtureFx();
				const seeds = new Map([
					[
						DiagnosticLogFiles.session,
						" ".repeat(DiagnosticLogMaxBytes - 100) + "\n",
					],
					[
						`${DiagnosticLogFiles.session}.1`,
						"older-one\n",
					],
					[
						`${DiagnosticLogFiles.session}.3`,
						"older-three\n",
					],
				]);
				for (const [name, value] of seeds) {
					writeFileSync(join(directory, name), value);
					fixture.objects.set(`diagnostics/${name}`, {
						bytes: new TextEncoder().encode(value),
						modifiedAtMs: 0,
					});
				}
				const record = {
					level: "warning" as const,
					category: [
						"game",
					],
					event: "rotation",
					sessionId: "portable",
					data: {
						payload: "🌕".repeat(100),
					},
				};
				const native = yield* createDiagnosticLogFx(directory);
				yield* native.writeFx(record);
				yield* native.closeFx;
				const remote = yield* createRemoteDiagnosticLogFx(fixture.files);
				yield* remote.writeBatchFx({
					records: [
						{
							type: "diagnostic",
							record,
						},
					],
				});
				const localNames = readdirSync(directory).sort();
				const remoteNames = [
					...fixture.objects.keys(),
				]
					.map((path) => path.slice("diagnostics/".length))
					.sort();
				expect(remoteNames).toEqual(localNames);
				for (const name of localNames) {
					const remoteFile = fixture.objects.get(`diagnostics/${name}`);
					if (remoteFile === undefined) throw new Error(`Missing cloud file: ${name}`);
					expect(
						Buffer.from(remoteFile.bytes).equals(readFileSync(join(directory, name))),
					).toBe(true);
				}
			}),
		),
);
