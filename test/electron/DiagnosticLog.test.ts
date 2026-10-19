import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const electron = vi.hoisted(() => ({
	isPackaged: false,
	openPath: vi.fn(() => Promise.resolve("")),
}));

vi.mock("electron", () => ({
	app: {
		isPackaged: electron.isPackaged,
	},
	shell: {
		openPath: electron.openPath,
	},
}));

import { createDiagnosticLogFx } from "~electron/main/diagnostics/createDiagnosticLogFx";
import { writeFatalApplicationLogFx } from "~electron/main/diagnostics/writeFatalApplicationLogFx";
import { readGameDiagnosticLogSessionFx } from "~/game-incident/fx/readGameDiagnosticLogSessionFx";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";

const temporaryDirectories: string[] = [];

afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		rmSync(directory, {
			force: true,
			recursive: true,
		});
	}
	electron.openPath.mockClear();
});

describe("Diagnostic log", () => {
	const sessionIdentities: ReadonlyArray<Record<string, DiagnosticValueSchema.Type>> = [
		{
			packageId: "custom-game",
			contentHash: "b".repeat(64),
			gameVersion: "1.0.0",
			serakki: "0.5.2",
		},
		{
			projectId: "private-editor-project",
			projectRevision: 17,
		},
	];
	it.each(sessionIdentities)(
		"retains game and Editor failure evidence for export and CLI inspection: %j",
		async (identity) => {
			const directory = mkdtempSync(join(tmpdir(), "serakki-session-diagnostics-"));
			temporaryDirectories.push(directory);
			const diagnostics = Effect.runSync(createDiagnosticLogFx(directory));
			try {
				const records: ReadonlyArray<Pick<DiagnosticRecordSchema.Type, "event" | "data">> =
					[
						{
							event: "session-started",
							data: {
								...identity,
								applicationVersion: SerakkiAppVersion,
								restored: false,
								startedAt: "2026-10-06T09:00:00.000Z",
							},
						},
						{
							event: "session-failed",
							data: {
								source: "presentation",
								error: "private failure at /Users/player/project",
								errorTruncated: false,
								sequence: 7,
								lastCommitted: null,
								lastCommittedTruncated: false,
								relatedItems: [],
								relatedItemsTruncated: false,
							},
						},
					];
				for (const record of records) {
					Effect.runSync(
						diagnostics.writeFx({
							category: [
								"game",
								"session",
							],
							level: "info",
							sessionId: "session:custom",
							...record,
						}),
					);
				}
				const files = await Effect.runPromise(diagnostics.snapshotFx);
				const support = files
					.map(({ bytes }) => new TextDecoder().decode(bytes))
					.join("\n");
				expect(support).toContain("session:custom");
				expect(support).not.toContain("private failure");
				expect(support).not.toContain("private-editor-project");
				const session = await Effect.runPromise(
					readGameDiagnosticLogSessionFx({
						input: directory,
						requestedSessionId: "session:custom",
					}).pipe(Effect.provide(NodeServices.layer)),
				);
				expect(session.failure).toMatchObject({
					source: "presentation",
					sequence: 7,
					error: "<redacted>",
				});
				expect(session.identity).toMatchObject(
					"packageId" in identity
						? {
								packageId: "custom-game",
							}
						: {
								projectId: "<redacted>",
								projectRevision: 17,
							},
				);
			} finally {
				await Effect.runPromise(diagnostics.closeFx);
			}
		},
	);
	it("preserves renderer fatal evidence locally while excluding it from support snapshots", async () => {
		const directory = mkdtempSync(join(tmpdir(), "serakki-renderer-fatal-"));
		temporaryDirectories.push(directory);
		const pathRoots = [
			{
				path: "/src",
				placeholder: "<app-root>" as const,
			},
			{
				path: "/Users/player/private",
				placeholder: "<data-root>" as const,
			},
		];
		const diagnostics = Effect.runSync(createDiagnosticLogFx(directory, pathRoots));
		try {
			const cause = new Error("Invalid project at /Users/player/private/game.json");
			const error = new Error("Editor project could not be opened", {
				cause,
			});
			error.stack =
				"Error: Editor project could not be opened\n    at openProject (/src/editor/openProject.ts:12:3)";
			cause.stack =
				"Error: Invalid project\n    at readProject (/src/editor/readProject.ts:4:2)";
			const body = formatApplicationDiagnosticTextFn({
				value: error,
				pathRoots,
				prefix: "Boundary: renderer root",
			});
			await Effect.runPromise(
				diagnostics.writeApplicationFx({
					level: "fatal",
					message: "Renderer entered the fatal boundary",
					body,
				}),
			);
			const local = readFileSync(join(directory, "application.md"), "utf8");
			expect(local).toContain(body);
			expect(local).toContain("[FATAL] - Renderer entered the fatal boundary");
			expect(local).not.toContain("/Users/player/private/game.json");
			expect(local).toContain("<data-root>/game.json");
			expect(local).toContain("openProject (<app-root>/editor/openProject.ts:12:3)");
			expect(local).toContain("readProject (<app-root>/editor/readProject.ts:4:2)");
			const snapshot = await Effect.runPromise(diagnostics.snapshotFx);
			expect(snapshot.map(({ name }) => name)).not.toContain("application.md");
			const support = snapshot.map(({ bytes }) => new TextDecoder().decode(bytes)).join("\n");
			expect(support).toContain("Renderer entered the fatal boundary");
			expect(support).not.toContain("Editor project could not be opened");
			expect(support).not.toContain("/Users/player/private");
			expect(support).not.toContain("readProject");
		} finally {
			await Effect.runPromise(diagnostics.closeFx);
		}
	});
	it("persists local MCP evidence without weakening support-log redaction or export privacy", async () => {
		const directory = mkdtempSync(join(tmpdir(), "serakki-mcp-diagnostics-"));
		temporaryDirectories.push(directory);
		const diagnostics = Effect.runSync(createDiagnosticLogFx(directory));
		try {
			const record = {
				level: "warning" as const,
				message: "Editor MCP tool completed",
				body: 'Tool: "graph_schema"\nProtocol error -32602: Tool graph_schema not found',
			};
			await Effect.runPromise(diagnostics.writeEditorMcpFx(record));
			await Effect.runPromise(diagnostics.writeApplicationFx(record));
			const local = readFileSync(join(directory, "editor-mcp.md"), "utf8");
			expect(local).toContain("Tool graph_schema not found");
			expect(readFileSync(join(directory, "support.md"), "utf8")).not.toContain(
				"Protocol error",
			);
			const files = await Effect.runPromise(diagnostics.snapshotFx);
			expect(files.map(({ name }) => name)).not.toContain("editor-mcp.md");
		} finally {
			await Effect.runPromise(diagnostics.closeFx);
		}
	});
	it("keeps human application history beside bounded gameplay JSONL", async () => {
		const userDataPath = mkdtempSync(join(tmpdir(), "serakki-diagnostics-"));
		temporaryDirectories.push(userDataPath);
		const diagnostics = Effect.runSync(
			createDiagnosticLogFx(join(userDataPath, "serakki", "diagnostics"), [
				{
					path: "/Users/player/private",
					placeholder: "<data-root>",
				},
			]),
		);

		await Effect.runPromise(diagnostics.openDirectoryFx);
		expect(electron.openPath).toHaveBeenCalledWith(diagnostics.directoryPath);
		Effect.runSync(
			diagnostics.writeFx({
				category: [
					"game",
					"session",
				],
				event: "session-started",
				level: "info",
				sessionId: "session:test",
				data: {
					applicationVersion: SerakkiAppVersion,
					packageId: "serakki",
					contentHash: "a".repeat(64),
					gameVersion: "1.0.0",
					serakki: "0.5.1",
					restored: false,
					startedAt: "2026-09-22T18:00:00.000Z",
				},
			}),
		);

		// Cross the 5 MiB rotation boundary with few synchronous writes on Windows.
		const payload = "x".repeat(700_000);
		for (let index = 0; index < 9; index += 1) {
			Effect.runSync(
				diagnostics.writeFx({
					category: [
						"test",
						"rotation",
					],
					event: "large-record",
					level: "info",
					sessionId: "session:test",
					data: {
						index,
						payload,
					},
				}),
			);
			Effect.runSync(
				diagnostics.writeApplicationFx({
					level: "error",
					message: `Application failure ${index}`,
					body:
						index === 8
							? 'Project {"projectId":"private-player-project"} at /Users/player/private'
							: `Operation: test\n\n${payload}`,
				}),
			);
		}
		Effect.runSync(
			diagnostics.writeFx({
				category: [
					"game",
					"failure",
				],
				event: "runtime-failed",
				level: "error",
				sessionId: "session:test",
				data: {
					error: "private failure text",
					nested: {
						projectId: "private-player-project",
					},
				},
			}),
		);
		Effect.runSync(
			diagnostics.writeFx({
				category: [
					"game",
					"session",
				],
				event: "session-failed",
				level: "fatal",
				sessionId: "session:test",
				data: {
					source: "runtime",
					error: "private failure text",
					errorTruncated: false,
					sequence: 1,
					lastCommitted: null,
					lastCommittedTruncated: false,
					relatedItems: [],
					relatedItemsTruncated: false,
				},
			}),
		);
		Effect.runSync(
			diagnostics.writeFx({
				category: [
					"game",
					"session",
				],
				event: "session-started",
				level: "info",
				sessionId: "session:user-game",
				data: {
					packageId: "user-game",
					contentHash: "b".repeat(64),
					gameVersion: "2.0.0",
					serakki: "0.5.2",
					projectId: "private-player-project",
				},
			}),
		);
		Effect.runSync(
			diagnostics.writeFx({
				category: [
					"editor",
					"item-save",
				],
				event: "item-save-started",
				level: "info",
				data: {
					itemId: "private-player-item",
					commitProjectId: "private-commit-project",
					navigation: {
						pathname: "/private/editor/project",
					},
				},
			}),
		);
		const snapshot = await Effect.runPromise(diagnostics.snapshotFx);
		await expect(Effect.runPromise(diagnostics.readLastGameFx)).resolves.toEqual({
			packageId: "user-game",
			contentHash: "b".repeat(64),
			version: "2.0.0",
			serakki: "0.5.2",
		});
		expect(snapshot.map(({ name }) => name)).toEqual([
			"support.jsonl",
			"support.jsonl.1",
			"support.md",
		]);
		expect(snapshot.every(({ bytes }) => bytes.byteLength > 0)).toBe(true);
		Effect.runSync(diagnostics.closeFx);

		const filenames = readdirSync(diagnostics.directoryPath)
			.filter((filename) => filename.startsWith("support.jsonl"))
			.sort();
		expect(filenames).toEqual([
			"support.jsonl",
			"support.jsonl.1",
		]);
		for (const filename of filenames) {
			expect(statSync(join(diagnostics.directoryPath, filename)).size).toBeLessThan(
				5.1 * 1_024 * 1_024,
			);
		}
		const applicationFilenames = readdirSync(diagnostics.directoryPath)
			.filter((filename) => filename.startsWith("support.md"))
			.sort();
		expect(applicationFilenames).toEqual([
			"support.md",
		]);
		for (const filename of applicationFilenames) {
			expect(statSync(join(diagnostics.directoryPath, filename)).size).toBeLessThan(
				5.1 * 1_024 * 1_024,
			);
		}
		const applicationText = readFileSync(join(diagnostics.directoryPath, "support.md"), "utf8");
		expect(applicationText).toMatch(
			/^# \d{4}-\d{2}-\d{2}T[^\n]+ \[ERROR\] - Application failure \d+/u,
		);
		expect(applicationText).toContain(
			`\n\nSerakki v${SerakkiAppVersion} · development · ${process.platform} ${process.arch}\n\nDetails omitted from support log.\n\n`,
		);
		expect(applicationText).not.toContain('"logger"');
		expect(applicationText).not.toContain("item-save-started");
		expect(applicationText).not.toContain("private-player-project");
		expect(applicationText).not.toContain("/Users/player/private");
		const localApplicationFilenames = readdirSync(diagnostics.directoryPath)
			.filter((filename) => filename.startsWith("application.md"))
			.sort();
		expect(localApplicationFilenames).toEqual([
			"application.md",
			"application.md.1",
		]);
		for (const filename of localApplicationFilenames) {
			expect(statSync(join(diagnostics.directoryPath, filename)).size).toBeLessThan(
				5.1 * 1_024 * 1_024,
			);
		}
		expect(readFileSync(join(diagnostics.directoryPath, "application.md"), "utf8")).toContain(
			'Project {"projectId":"private-player-project"} at <data-root>',
		);
		const currentRecords = readFileSync(
			join(diagnostics.directoryPath, "support.jsonl"),
			"utf8",
		)
			.trim()
			.split("\n")
			.map((line) => z.record(z.string(), z.unknown()).parse(JSON.parse(line)));
		expect(currentRecords.find((record) => record.message === "session-failed")).toMatchObject({
			level: "FATAL",
			logger: "serakki.game.session",
			message: "session-failed",
			properties: {
				error: "<redacted>",
				errorTruncated: false,
				event: "session-failed",
			},
		});
		expect(JSON.stringify(currentRecords)).toContain('"error":"<redacted>"');
		expect(JSON.stringify(currentRecords)).not.toContain("private failure text");
		expect(JSON.stringify(currentRecords)).toContain("session:user-game");
		expect(JSON.stringify(currentRecords)).toContain("private-player-item");
		expect(JSON.stringify(currentRecords)).not.toContain("private-player-project");
		expect(JSON.stringify(currentRecords)).not.toContain("private-commit-project");
		expect(JSON.stringify(currentRecords)).not.toContain("/private/editor/project");
		expect(
			currentRecords.find((record) => record.message === "item-save-started"),
		).toMatchObject({
			properties: {
				commitProjectId: "<redacted>",
				navigation: {
					pathname: "<redacted>",
				},
			},
		});
		await expect(
			Effect.runPromise(
				readGameDiagnosticLogSessionFx({
					input: diagnostics.directoryPath,
					requestedSessionId: "session:test",
				}).pipe(Effect.provide(NodeServices.layer)),
			),
		).resolves.toMatchObject({
			failure: {
				error: "<redacted>",
				errorTruncated: false,
			},
		});
		await Effect.runPromise(
			writeFatalApplicationLogFx({
				directoryPath: diagnostics.directoryPath,
				error: new Error("late main failure"),
			}),
		);
		const fatalText = readFileSync(join(diagnostics.directoryPath, "support.md"), "utf8");
		expect(fatalText).toContain("[FATAL] - Application lifecycle failed");
		expect(fatalText).toContain(
			`Serakki v${SerakkiAppVersion} · development · ${process.platform} ${process.arch}`,
		);
		expect(fatalText).toContain("Details omitted from support log.");
		expect(fatalText).not.toContain("late main failure");
		expect(readFileSync(join(diagnostics.directoryPath, "application.md"), "utf8")).toContain(
			"late main failure",
		);
	});
});
