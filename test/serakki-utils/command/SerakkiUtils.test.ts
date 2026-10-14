import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createTestSerapack } from "~test/serapack-support/fx/createTestSerapack";

const execFileFn = promisify(execFile);
let root = "";

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-utils-cli-"));
});

afterEach(async () => {
	await rm(root, {
		force: true,
		recursive: true,
	});
});

const stageFn = (source: string, output: string) =>
	execFileFn(process.execPath, [
		"node_modules/tsx/dist/cli.mjs",
		"src/serakki-utils/serakki-utils.ts",
		"serapack",
		"stage",
		source,
		"--output",
		output,
	]);

describe("repository Serapack utility boundary", () => {
	it("passes explicit source and creation destination through the source CLI", async () => {
		const source = join(root, "chosen-source.serapack");
		const output = join(root, "nested", "selected-output");
		const bytes = createTestSerapack();
		await writeFile(source, bytes);

		await stageFn(source, output);

		expect(await readdir(output)).toEqual([
			"game.serapack",
		]);
		expect(await readFile(join(output, "game.serapack"))).toEqual(Buffer.from(bytes));
	}, 15_000);
});
