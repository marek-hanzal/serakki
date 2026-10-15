import { execFile } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";

it("invalidates cached installed SDK bytes when a pinned patch changes, while ignoring release stamping", async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-dependency-cache-"));
	const executeFn = promisify(execFile);
	const script = resolve(".github/actions/dependencies/fingerprint.mjs");
	const stampFn = async (version: string) => {
		await writeFile(
			join(root, "package.json"),
			JSON.stringify({
				version,
				dependencies: {
					native: "1.0.0",
				},
			}),
		);
		await writeFile(
			join(root, "package-lock.json"),
			JSON.stringify({
				version,
				packages: {
					"": {
						version,
					},
				},
			}),
		);
	};
	const readFingerprintFn = async () =>
		(
			await executeFn(
				process.execPath,
				[
					script,
				],
				{
					cwd: root,
				},
			)
		).stdout;
	try {
		await stampFn("1.0.0");
		await writeFile(join(root, "mise.toml"), "[tools]\nnode = '24.19.0'\n");
		await mkdir(join(root, "patches"));
		const patch = join(root, "patches/native+1.0.0.patch");
		await writeFile(patch, "first patch\n");
		const first = await readFingerprintFn();
		await stampFn("1.0.1");
		expect(await readFingerprintFn()).toBe(first);
		await writeFile(patch, "corrected patch\n");
		expect(await readFingerprintFn()).not.toBe(first);
		await rm(patch);
		expect(await readFingerprintFn()).not.toBe(first);
	} finally {
		await rm(root, {
			recursive: true,
			force: true,
		});
	}
});
