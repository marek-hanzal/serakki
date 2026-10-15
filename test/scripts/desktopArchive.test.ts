import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileFn = promisify(execFile);

describe("compiled desktop archive", () => {
	it("restores exact compiled bytes and removes stale native staging from paths containing spaces", async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki desktop archive "));
		try {
			await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
			await writeFile(join(root, "package.json"), '{"version":"0.5.2-dev.1"}');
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
					".out/desktop/build/renderer/index.html",
					Buffer.from("compiled renderer"),
				],
				[
					".output/server/index.mjs",
					Buffer.from("compiled server"),
				],
				[
					".out/desktop/build/renderer/asset bytes.bin",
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
			const archive = join(root, "compiled desktop.tar");
			const env = {
				...process.env,
				SERAKKI_MISE_ACTIVE: "1",
			};
			await execFileFn(
				"bash",
				[
					"Argcfile.sh",
					"desktop-archive",
					archive,
				],
				{
					cwd: root,
					env,
				},
			);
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
			await execFileFn(
				"bash",
				[
					"Argcfile.sh",
					"desktop-restore",
					archive,
				],
				{
					cwd: root,
					env,
				},
			);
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
