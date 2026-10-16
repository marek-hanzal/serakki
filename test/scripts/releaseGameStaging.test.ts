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
	"builds and admits %s release content once, then stages its exact transferred bytes",
	async (mode) => {
		const release = await createReleaseHarnessFn();
		const projects = await createProjectTestHarness("release-game-staging-");
		try {
			await copyFile(resolve("Argcfile.sh"), join(release.root, "Argcfile.sh"));
			await writeFile(
				join(release.root, "bin/tsx"),
				`#!/usr/bin/env node
const { spawnSync } = require("node:child_process");
const { appendFileSync } = require("node:fs");
if (process.argv[2] === "src/serakki-cli/serakki.ts")
  appendFileSync("game-build-calls.jsonl", JSON.stringify(process.argv.slice(3)) + "\\n");
const result = spawnSync(process.execPath, [
  ${JSON.stringify(resolve("node_modules/tsx/dist/cli.mjs"))},
  "--tsconfig", ${JSON.stringify(resolve("tsconfig.json"))},
  ...process.argv.slice(2).map(argument => ["src/serakki-cli/serakki.ts", "src/serakki-utils/serakki-utils.ts"].includes(argument)
    ? ${JSON.stringify(resolve("."))} + "/" + argument : argument),
], { stdio: "inherit" });
process.exit(result.status ?? 1);
`,
				{
					mode: 0o755,
				},
			);
			const project = mode === "game" ? "serakki" : "serakki-mini";
			const input = await projects.createExternalProject("chosen-default");
			await cp(input, join(release.root, "game", project), {
				recursive: true,
			});
			await release.runFn("prepare", "Build and verify canonical game directory", {
				SERAKKI_RELEASE_MODE: mode,
				SERAKKI_RELEASE_PROJECT: project,
				SERAKKI_MISE_ACTIVE: "1",
				SERAKKI_MODE: "invalid",
			});
			const output = join(release.root, ".out/desktop/game");
			await cp(join(output, "default"), join(release.root, ".release/game/default"), {
				recursive: true,
			});
			if (mode === "game") {
				const additional = await projects.createExternalProject("chosen-mini");
				const built = await Effect.runPromise(
					buildGameDirectoryFx({
						input: additional,
					}).pipe(Effect.provide(NodeServices.layer)),
				);
				await cp(built.build, join(release.root, ".release/additional/mini"), {
					recursive: true,
				});
			}
			await release.runFn("package", "Stage the canonical game directories", {
				SERAKKI_RELEASE_MODE: mode,
				SERAKKI_MISE_ACTIVE: "1",
			});
			expect(await readFile(join(output, "default/pack.json"))).toEqual(
				await readFile(join(release.root, ".release/game/default/pack.json")),
			);
			expect(await readFile(join(output, "default/item-water.avif"))).toEqual(
				await readFile(join(release.root, ".release/game/default/item-water.avif")),
			);
			expect(
				(await readFile(join(release.root, "game-build-calls.jsonl"), "utf8"))
					.trim()
					.split("\n")
					.map((line) => JSON.parse(line)),
			).toEqual([
				[
					"game",
					"build",
					`game/${project}`,
				],
			]);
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
