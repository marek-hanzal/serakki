import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Cause, Effect } from "effect";
import { Command } from "effect/cli";
import { expect, it, vi } from "vitest";
import { StudioPlayCommand } from "~cli/serakki-cli/command/StudioPlayCommand";
import { TestNodeServicesLayer } from "./fixture";

const dispatched = vi.hoisted(() => vi.fn());
vi.mock("~cli/serakki-cli/fx/requestStudioCliFx", () => ({
	requestStudioCliFx: dispatched,
}));

it.each([
	[
		"invalid JSON",
		'{"broken":',
		"Invalid JSON on command row 2.",
	],
	[
		"a screenshot",
		'{"id":"image","type":"screenshot"}',
		"Command row 2 is a screenshot; capture Board screenshots through MCP board_command.",
	],
])(
	"rejects a file with %s before dispatching an earlier destructive command",
	async (_label, row, message) => {
		const directory = await mkdtemp(join(tmpdir(), "serakki-play-admission-"));
		const file = join(directory, "scene.jsonl");
		try {
			await writeFile(file, `{"id":"reset","type":"reset"}\n${row}\n`);
			const result = await Effect.runPromiseExit(
				Command.runWith(StudioPlayCommand, {
					version: "1.0",
				})([
					"--file",
					file,
				]).pipe(Effect.provide(TestNodeServicesLayer)),
			);
			if (result._tag !== "Failure") throw new Error("Playback admitted the file.");
			expect(Cause.pretty(result.cause)).toContain(message);
			expect(dispatched).not.toHaveBeenCalled();
		} finally {
			await rm(directory, {
				recursive: true,
				force: true,
			});
		}
	},
);
