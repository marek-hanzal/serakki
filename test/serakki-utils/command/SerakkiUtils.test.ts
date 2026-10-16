import { Effect } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { execFile } from "node:child_process";
import { readFile, readdir, writeFile } from "node:fs/promises";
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
	it("passes explicit staging and prepared-bundle verification inputs through the source CLI", async () => {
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
			"--runtime",
			"mini",
			"--output",
			output,
		]);
		expect(await readdir(output)).toEqual([
			"default",
		]);
		expect(await readFile(join(output, "default/pack.json"))).toEqual(
			await readFile(join(source, "pack.json")),
		);
		const verificationArguments = [
			"node_modules/tsx/dist/cli.mjs",
			"src/serakki-utils/serakki-utils.ts",
			"game-directory",
			"verify",
			output,
			"--runtime",
			"mini",
		];
		await execFileFn(process.execPath, verificationArguments, {
			env: {
				...process.env,
				SERAKKI_MODE: "invalid",
			},
		});
		const pack = join(output, "default/pack.json");
		const game = JSON.parse(await readFile(pack, "utf8"));
		game.config.meta.runtime = "game";
		await writeFile(pack, JSON.stringify(game));
		await expect(
			execFileFn(process.execPath, verificationArguments, {
				env: {
					...process.env,
					SERAKKI_MODE: "game",
				},
			}),
		).rejects.toMatchObject({
			code: 1,
		});
		await writeFile(pack, "invalid prepared pack");
		await expect(execFileFn(process.execPath, verificationArguments)).rejects.toMatchObject({
			code: 1,
		});
		expect(await readFile(pack, "utf8")).toBe("invalid prepared pack");
	}, 15_000);
});
