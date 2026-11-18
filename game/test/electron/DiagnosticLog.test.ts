import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Fiber } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";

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
			projectId: "private-studio-project",
			projectRevision: 17,
		},
	];
	it.each(sessionIdentities)(
		"retains game and Studio failure evidence for export and CLI inspection: %j",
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
							level: record.event === "session-failed" ? "warning" : "info",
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
				expect(support).not.toContain("private-studio-project");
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
			const error = new Error("Studio project could not be opened", {
				cause,
			});
			error.stack =
				"Error: Studio project could not be opened\n    at openProject (/src/studio/openProject.ts:12:3)";
			cause.stack =
				"Error: Invalid project\n    at readProject (/src/studio/readProject.ts:4:2)";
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
			expect(local).not.toContain("/Users/player/private/game.json");
			expect(local).not.toContain("/src/");
			expect(local).toContain("<data-root>/game.json");
			const snapshot = await Effect.runPromise(diagnostics.snapshotFx);
			expect(snapshot.map(({ name }) => name)).not.toContain("application.md");
			const support = snapshot.map(({ bytes }) => new TextDecoder().decode(bytes)).join("\n");
			expect(support).toContain("Renderer entered the fatal boundary");
			expect(support).not.toContain("Studio project could not be opened");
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
				message: "Studio MCP tool completed",
				body: 'Tool: "graph_schema"\nProtocol error -32602: Tool graph_schema not found',
			};
			await Effect.runPromise(diagnostics.writeStudioMcpFx(record));
			await Effect.runPromise(diagnostics.writeApplicationFx(record));
			const local = readFileSync(join(directory, "studio-mcp.md"), "utf8");
			expect(local).toContain("Tool graph_schema not found");
			expect(readFileSync(join(directory, "support.md"), "utf8")).not.toContain(
				"Protocol error",
			);
			const files = await Effect.runPromise(diagnostics.snapshotFx);
			expect(files.map(({ name }) => name)).not.toContain("studio-mcp.md");
		} finally {
			await Effect.runPromise(diagnostics.closeFx);
		}
	});
	it("freezes a coherent support snapshot before the live writer rotates", async () => {
		const directory = mkdtempSync(join(tmpdir(), "serakki-log-rotation-"));
		temporaryDirectories.push(directory);
		const diagnostics = Effect.runSync(createDiagnosticLogFx(directory));
		try {
			// Exercise the real 5 MiB writer limit, independently of privacy and session readers.
			const payload = "č".repeat(350_000);
			const writeFn = () => {
				Effect.runSync(
					diagnostics.writeFx({
						category: [
							"game",
						],
						event: "rotation",
						level: "info",
						data: {
							payload,
						},
					}),
				);
				Effect.runSync(
					diagnostics.writeApplicationFx({
						level: "error",
						message: "Rotation",
						body: payload,
					}),
				);
			};
			for (let index = 0; index < 7; index += 1) writeFn();
			const beforeRotation = Uint8Array.from(readFileSync(join(directory, "support.jsonl")));
			const snapshotting = Effect.runFork(diagnostics.snapshotFx);
			writeFn();
			writeFn();
			const frozen = await Effect.runPromise(Fiber.join(snapshotting));
			expect(frozen.map(({ name }) => name)).toEqual([
				"support.jsonl",
				"support.md",
			]);
			expect(
				Buffer.from(
					frozen.find(({ name }) => name === "support.jsonl")?.bytes ?? [],
				).equals(beforeRotation),
			).toBe(true);
			const snapshot = await Effect.runPromise(diagnostics.snapshotFx);
			expect(snapshot.map(({ name }) => name).sort()).toEqual([
				"support.jsonl",
				"support.jsonl.1",
				"support.md",
			]);
			expect(snapshot.every(({ bytes }) => bytes.byteLength > 0)).toBe(true);
			expect(
				Buffer.from(
					snapshot.find(({ name }) => name === "support.jsonl.1")?.bytes ?? [],
				).equals(beforeRotation),
			).toBe(true);
			expect(
				readdirSync(directory)
					.filter(
						(name) => name.startsWith("application.") || name.startsWith("support."),
					)
					.sort(),
			).toEqual([
				"application.md",
				"application.md.1",
				"support.jsonl",
				"support.jsonl.1",
				"support.md",
			]);
			for (const filename of readdirSync(directory))
				expect(statSync(join(directory, filename)).size).toBeLessThan(5.1 * 1_024 * 1_024);
			for (let index = 0; index < 35; index += 1) writeFn();
			expect(
				readdirSync(directory)
					.filter((name) => name.startsWith("support.jsonl"))
					.sort(),
			).toEqual([
				"support.jsonl",
				"support.jsonl.1",
				"support.jsonl.2",
				"support.jsonl.3",
				"support.jsonl.4",
			]);
		} finally {
			await Effect.runPromise(diagnostics.closeFx);
		}
	});
});
