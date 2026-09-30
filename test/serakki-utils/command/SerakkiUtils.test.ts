import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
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

const stageFn = (source: string, output: string, expectedProvenance: string, issuer?: string) =>
	execFileFn(
		process.execPath,
		[
			"node_modules/tsx/dist/cli.mjs",
			"src/serakki-utils/serakki-utils.ts",
			"serapack",
			"stage",
			source,
			"--output",
			output,
			"--expected-provenance",
			expectedProvenance,
		],
		{
			env: {
				...process.env,
				SERAKKI_RELEASE_ISSUER: issuer,
				SERAKKI_RELEASE_IDENTITY: undefined,
			},
		},
	);

describe("repository Serapack utility boundary", () => {
	it("passes explicit source and creation destination through the source CLI without release configuration", async () => {
		const source = join(root, "chosen-source.serapack");
		const output = join(root, "nested", "selected-output");
		const bytes = createTestSerapack();
		await writeFile(source, bytes);

		await stageFn(source, output, "community");

		expect(await readdir(output)).toEqual([
			"game%3Atest.serapack",
		]);
		expect(await readFile(join(output, "game%3Atest.serapack"))).toEqual(Buffer.from(bytes));
	}, 15_000);

	it("rejects partial external channel configuration and Official admission without a channel before staging", async () => {
		const source = join(root, "chosen-source.serapack");
		const output = join(root, "selected-output");
		await writeFile(source, createTestSerapack());
		await mkdir(output);
		await writeFile(join(output, "keep-on-admission-rejection"), "existing distribution");

		await expect(
			stageFn(source, output, "community", "https://issuer.example"),
		).rejects.toThrow();
		expect(await readdir(output)).toEqual([
			"keep-on-admission-rejection",
		]);
		await expect(stageFn(source, output, "official")).rejects.toThrow();
		expect(await readdir(output)).toEqual([
			"keep-on-admission-rejection",
		]);
	}, 20_000);
});
