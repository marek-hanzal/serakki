import { resolveConfig } from "electron-vite";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { build } from "vite";
import { describe, expect, it } from "vitest";

const execFileFn = promisify(execFile);

describe("compiled application mode", () => {
	it.each([
		"game",
		"mini",
	])("exports the same immutable %s mode to the application and packaging", async (mode) => {
		const root = await mkdtemp(join(tmpdir(), "serakki-compiled-mode-"));
		try {
			const { config } = await resolveConfig(
				{
					configFile: resolve("electron.vite.config.ts"),
					logLevel: "silent",
				},
				"build",
			);
			const main = config?.main;
			const options = main?.build?.rolldownOptions;
			const input = options?.input;
			if (
				!main ||
				!input ||
				typeof input !== "object" ||
				Array.isArray(input) ||
				!input.build
			)
				throw new Error("The application compiler must export its build metadata entry.");
			const consumer = join(root, "consumer.ts");
			await writeFile(
				consumer,
				`import { SerakkiBuild } from ${JSON.stringify(resolve("src/application-build/constant/SerakkiBuild.ts"))};
export const runtime = SerakkiBuild.SERAKKI_MODE;`,
			);
			const output = join(root, "compiled");
			await build({
				...main,
				configFile: false,
				logLevel: "silent",
				define: {
					...main.define,
					__SERAKKI_BUILD__: JSON.stringify({
						SERAKKI_MODE: mode,
					}),
				},
				build: {
					...main.build,
					outDir: output,
					rollupOptions: undefined,
					rolldownOptions: {
						...options,
						input: {
							build: input.build,
							consumer,
						},
					},
				},
			});
			await writeFile(join(output, "package.json"), '{"type":"module"}');
			const { stdout } = await execFileFn(
				process.execPath,
				[
					"--input-type=module",
					"--eval",
					`import { SerakkiBuild } from "./build.js";
import { runtime } from "./consumer.js";
console.log(JSON.stringify([SerakkiBuild.SERAKKI_MODE, runtime]));`,
				],
				{
					cwd: output,
					env: {
						...process.env,
						SERAKKI_MODE: "invalid",
					},
				},
			);
			expect(JSON.parse(stdout)).toEqual([
				mode,
				mode,
			]);
		} finally {
			await rm(root, {
				recursive: true,
				force: true,
			});
		}
	});
});
