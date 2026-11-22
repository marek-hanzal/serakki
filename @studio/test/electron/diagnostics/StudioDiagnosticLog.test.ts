import { Effect } from "effect";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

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

import { createStudioDiagnosticLogFx } from "~studio-electron/main/diagnostics/createStudioDiagnosticLogFx";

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

describe("Studio diagnostic log", () => {
	it("persists local MCP evidence without weakening support-log redaction or export privacy", async () => {
		const directory = mkdtempSync(join(tmpdir(), "serakki-mcp-diagnostics-"));
		temporaryDirectories.push(directory);
		const diagnostics = Effect.runSync(
			createStudioDiagnosticLogFx(directory, [
				{
					path: "/Users/Synthetic Author/Project",
					placeholder: "<data-root>",
				},
			]),
		);
		try {
			const record = {
				level: "warning" as const,
				message: "Studio MCP tool completed",
				body: 'Tool: "missing_tool"\nProtocol error -32602: Tool missing_tool not found\n/Users/Synthetic Author/Project/config.json',
			};
			await Effect.runPromise(diagnostics.writeMcpFx(record));
			await Effect.runPromise(diagnostics.writeApplicationFx(record));
			const local = readFileSync(join(directory, "studio-mcp.md"), "utf8");
			expect(local).toContain("Tool missing_tool not found");
			expect(local).not.toContain("Synthetic Author");
			expect(local).toContain("<data-root>/config.json");
			expect(readFileSync(join(directory, "support.md"), "utf8")).not.toContain(
				"Protocol error",
			);
			const files = await Effect.runPromise(diagnostics.snapshotFx);
			expect(files.map(({ name }) => name)).not.toContain("studio-mcp.md");
		} finally {
			await Effect.runPromise(diagnostics.closeFx);
		}
	});
});
