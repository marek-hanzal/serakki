import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Fiber } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDiagnosticLogFx } from "~electron/main/diagnostics/createDiagnosticLogFx";
import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";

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
	it("preserves renderer fatal evidence locally while excluding it from support snapshots", async () => {
		const directory = mkdtempSync(join(tmpdir(), "serakki-renderer-fatal-"));
		temporaryDirectories.push(directory);
		const diagnostics = Effect.runSync(createDiagnosticLogFx(directory));
		try {
			const cause = new Error("Invalid project file");
			const error = new Error("Studio project could not be opened", {
				cause,
			});
			error.stack =
				"Error: Studio project could not be opened\n    at openProject (/src/studio/openProject.ts:12:3)";
			cause.stack =
				"Error: Invalid project\n    at readProject (/src/studio/readProject.ts:4:2)";
			const body = formatApplicationDiagnosticTextFn({
				value: error,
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
			const snapshot = await Effect.runPromise(diagnostics.snapshotFx);
			expect(snapshot.map(({ name }) => name)).not.toContain("application.md");
			const support = snapshot.map(({ bytes }) => new TextDecoder().decode(bytes)).join("\n");
			expect(support).toContain("Renderer entered the fatal boundary");
			expect(support).not.toContain("Studio project could not be opened");
			expect(support).not.toContain("readProject");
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
