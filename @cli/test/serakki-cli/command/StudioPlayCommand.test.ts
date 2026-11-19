import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { Command } from "effect/cli";
import { expect, it, vi } from "vitest";
import { StudioPlayCommand } from "~cli/serakki-cli/command/StudioPlayCommand";
import { TestNodeServicesLayer } from "./fixture";

const dispatched = vi.hoisted(() => vi.fn());
vi.mock("~cli/serakki-cli/fx/requestStudioCliFx", () => ({
	requestStudioCliFx: dispatched,
}));

it("admits the complete JSONL file before dispatching an earlier destructive command", async () => {
	const directory = await mkdtemp(join(tmpdir(), "serakki-play-admission-"));
	const file = join(directory, "scene.jsonl");
	try {
		await writeFile(file, '{"id":"reset","type":"reset"}\n{"broken":\n');
		const result = await Effect.runPromiseExit(
			Command.runWith(StudioPlayCommand, {
				version: "1.0",
			})([
				"--file",
				file,
			]).pipe(Effect.provide(TestNodeServicesLayer)),
		);
		expect(result._tag).toBe("Failure");
		expect(dispatched).not.toHaveBeenCalled();
	} finally {
		await rm(directory, {
			recursive: true,
			force: true,
		});
	}
});
