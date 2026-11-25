import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { promisify } from "node:util";
import { Effect } from "effect";

const execFileFn = promisify(execFile);

/** Captures buffered CPU samples in a named WPR session owned by one run. */
export const recordCpuFx = (output: string) =>
	Effect.promise(async () => {
		if (process.platform !== "win32")
			throw new Error("The CPU recording uses Windows Performance Recorder.");
		const options = {
			windowsHide: true,
			timeout: 30_000,
		};
		const instance = [
			"-instancename",
			`serakki-engine-run-${randomUUID()}`,
		];
		const changeFn = async (args: string[]) => {
			try {
				await execFileFn(
					"wpr.exe",
					[
						...args,
						...instance,
					],
					options,
				);
			} catch (error) {
				try {
					await execFileFn(
						"wpr.exe",
						[
							"-cancel",
							...instance,
						],
						options,
					);
				} catch (cleanup) {
					throw new Error(
						`WPR failed for ${instance[1]}. ${String(error)}. Cancel reported ${String(cleanup)}`,
						{
							cause: error,
						},
					);
				}
				throw error;
			}
		};
		await changeFn([
			"-start",
			"CPU",
		]);
		const file = join(output, "cpu.etl");
		return {
			file,
			stopFn: () =>
				changeFn([
					"-stop",
					file,
					// The release build supplies the engine PDB alongside the addon.
					"-skipPdbGen",
				]),
		};
	});
