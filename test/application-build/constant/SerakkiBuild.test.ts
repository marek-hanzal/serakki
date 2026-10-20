import { resolveConfig } from "electron-vite";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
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
export const runtime = SerakkiBuild.mode;`,
			);
			const output = join(root, "compiled");
			await writeFile(join(root, "package.json"), '{"type":"module"}');
			await writeFile(join(root, "_shell.html"), "<!doctype html><html><body></body></html>");
			await writeFile(
				join(root, "vite.config.ts"),
				`export default ${JSON.stringify({
					logLevel: "silent",
					builder: {},
					environments: {
						client: {
							build: {
								ssr: false,
								outDir: join(root, "client"),
								rolldownOptions: {
									input: join(root, "_shell.html"),
								},
							},
						},
					},
					ssr: {
						noExternal: true,
					},
					build: {
						ssr: true,
						target: "node24",
						outDir: output,
						rolldownOptions: {
							input: {
								build: input.build,
								consumer,
							},
						},
					},
				})};`,
			);
			await execFileFn(
				process.execPath,
				[
					resolve("node_modules/tsx/dist/cli.mjs"),
					resolve("src/application-build/script/build.ts"),
					"start",
					mode,
				],
				{
					cwd: root,
					env: {
						...process.env,
						SERAKKI_MODE: "invalid",
					},
				},
			);
			await writeFile(join(output, "package.json"), '{"type":"module"}');
			const { stdout } = await execFileFn(
				process.execPath,
				[
					"--input-type=module",
					"--eval",
					`import { SerakkiBuild } from "./build.js";
import { runtime } from "./consumer.js";
console.log(JSON.stringify([SerakkiBuild.mode, runtime]));`,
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
