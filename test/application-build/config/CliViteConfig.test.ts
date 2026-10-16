import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { build } from "vite";
import { expect, it } from "vitest";
import CliViteConfig from "~/application-build/config/CliViteConfig";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const execFileFn = promisify(execFile);

it("emits a runnable standalone CLI with its repository version and complete command graph", async () => {
	await mkdir(".out", {
		recursive: true,
	});
	const root = await mkdtemp(resolve(".out/cli-compiler-test-"));
	try {
		await build({
			...CliViteConfig,
			configFile: false,
			logLevel: "silent",
			build: {
				...CliViteConfig.build,
				outDir: root,
			},
		});
		const cli = join(root, "serakki.mjs");
		const { stdout } = await execFileFn(process.execPath, [
			cli,
			"--version",
		]);
		expect(stdout.trim()).toBe(`serakki-cli v${SerakkiAppVersion}`);
		await execFileFn(process.execPath, [
			cli,
			"editor",
			"import",
			"--help",
		]);
	} finally {
		await rm(root, {
			recursive: true,
			force: true,
		});
	}
});
