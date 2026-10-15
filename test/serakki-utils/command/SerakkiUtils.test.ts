import { Effect } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { execFile } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

const execFileFn = promisify(execFile);
let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-utils-cli-");
});
afterEach(async () => harness.close());

describe("repository game directory utility boundary", () => {
	it("passes explicit source and creation destination through the source CLI", async () => {
		const project = await harness.createExternalProject("chosen-game");
		const { build: source } = await Effect.runPromise(
			buildGameDirectoryFx({
				input: project,
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		const output = join(harness.temporaryDirectory, "nested", "selected-output");
		await execFileFn(process.execPath, [
			"node_modules/tsx/dist/cli.mjs",
			"src/serakki-utils/serakki-utils.ts",
			"game-directory",
			"stage",
			source,
			"--output",
			output,
		]);
		expect(await readdir(output)).toEqual([
			"default",
		]);
		expect(await readFile(join(output, "default/pack.json"))).toEqual(
			await readFile(join(source, "pack.json")),
		);
	}, 15_000);
});
