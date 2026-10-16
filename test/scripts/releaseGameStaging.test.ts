import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { copyFile, cp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import { createReleaseHarnessFn } from "./releasePublication.test/harness";

it.each([
	"game",
	"mini",
])(
	"stages the exact transferred %s inputs through the real repository utility",
	async (mode) => {
		const release = await createReleaseHarnessFn();
		const projects = await createProjectTestHarness("release-game-staging-");
		try {
			for (const [id, destination] of [
				[
					"chosen-default",
					".release/game/default",
				],
				[
					"chosen-mini",
					".release/additional/mini",
				],
			]) {
				const input = await projects.createExternalProject(id);
				const source = await Effect.runPromise(
					buildGameDirectoryFx({
						input,
					}).pipe(Effect.provide(NodeServices.layer)),
				);
				await cp(source.build, join(release.root, destination), {
					recursive: true,
				});
			}
			await copyFile(resolve("Argcfile.sh"), join(release.root, "Argcfile.sh"));
			await writeFile(
				join(release.root, "bin/tsx"),
				`#!/usr/bin/env node
const { spawnSync } = require("node:child_process");
const result = spawnSync(process.execPath, [
  ${JSON.stringify(resolve("node_modules/tsx/dist/cli.mjs"))},
  "--tsconfig", ${JSON.stringify(resolve("tsconfig.json"))},
  ...process.argv.slice(2).map(argument => argument === "src/serakki-utils/serakki-utils.ts"
    ? ${JSON.stringify(resolve("src/serakki-utils/serakki-utils.ts"))} : argument),
], { stdio: "inherit" });
process.exit(result.status ?? 1);
`,
				{
					mode: 0o755,
				},
			);
			await release.runFn("package", "Stage the canonical game directories", {
				SERAKKI_RELEASE_MODE: mode,
				SERAKKI_MISE_ACTIVE: "1",
			});
			const output = join(release.root, ".out/desktop/game");
			expect(await readFile(join(output, "default/pack.json"))).toEqual(
				await readFile(join(release.root, ".release/game/default/pack.json")),
			);
			expect(await readFile(join(output, "default/item-water.avif"))).toEqual(
				await readFile(join(release.root, ".release/game/default/item-water.avif")),
			);
			if (mode === "game") {
				expect(await readFile(join(output, "additional/chosen-mini/pack.json"))).toEqual(
					await readFile(join(release.root, ".release/additional/mini/pack.json")),
				);
			} else {
				expect(await readdir(output)).toEqual([
					"default",
				]);
			}
		} finally {
			await projects.close();
			await rm(release.root, {
				recursive: true,
				force: true,
			});
		}
	},
	15_000,
);
