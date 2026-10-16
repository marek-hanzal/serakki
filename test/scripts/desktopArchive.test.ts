import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createReleaseHarnessFn, runId } from "./releasePublication.test/harness";

describe("compiled desktop archive", () => {
	it("restores exact compiled bytes and removes stale native staging from paths containing spaces", async () => {
		const harness = await createReleaseHarnessFn();
		const root = harness.root;
		try {
			const files = new Map([
				[
					".out/desktop/legal/EULA.md",
					Buffer.from("the license supplied with this build"),
				],
				[
					".out/desktop/legal/PRIVACY.md",
					Buffer.from("the privacy policy supplied with this build"),
				],
				[
					".out/desktop/build/main/index.js",
					Buffer.from("compiled main"),
				],
				[
					".out/desktop/build/main/build.js",
					Buffer.from('export const SerakkiBuild = { SERAKKI_MODE: "mini" };'),
				],
				[
					".out/desktop/build/main/cli/serakki.js",
					Buffer.from(
						'if (!process.argv.includes("--version")) process.exit(1); console.log("serakki-cli v0.5.2-dev.1");',
					),
				],
				[
					".out/desktop/build/preload/index.cjs",
					Buffer.from("compiled preload"),
				],
				[
					".output/public/_shell.html",
					Buffer.from("compiled Start shell"),
				],
				[
					".output/server/index.mjs",
					Buffer.from("compiled server"),
				],
				[
					".output/public/asset bytes.bin",
					Buffer.from([
						0,
						255,
						128,
						10,
					]),
				],
				[
					".output/server/.hidden",
					Buffer.from("hidden server data"),
				],
			]);
			for (const [file, bytes] of files) {
				await mkdir(dirname(join(root, file)), {
					recursive: true,
				});
				await writeFile(join(root, file), bytes);
			}
			const archive = `internal-${runId}-desktop-game.tar`;
			await harness.runFn("prepare", "Archive compiled application");
			await mkdir(join(root, ".release/desktop"), {
				recursive: true,
			});
			await copyFile(join(root, archive), join(root, ".release/desktop", archive));
			await writeFile(join(root, ".out/desktop/build/main/index.js"), "stale main");
			await writeFile(join(root, ".output/server/.hidden"), "stale hidden data");
			const staleFiles = [
				".out/desktop/build/stale.js",
				".output/server/stale.js",
				".out/desktop/game/default/pack.json",
				".out/desktop/release/old release.bin",
			];
			for (const file of staleFiles) {
				await mkdir(dirname(join(root, file)), {
					recursive: true,
				});
				await writeFile(join(root, file), "stale output");
			}
			await harness.runFn("package", "Restore compiled application");
			for (const [file, bytes] of files)
				expect(await readFile(join(root, file))).toEqual(bytes);
			for (const file of staleFiles)
				await expect(readFile(join(root, file))).rejects.toThrow();
		} finally {
			await rm(root, {
				recursive: true,
				force: true,
			});
		}
	});
});
