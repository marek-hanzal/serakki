import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";

import { createCompletionFx } from "~studio-electron/main/cli/createCompletionFx";

const temporaryDirectories: string[] = [];

afterEach(async () => {
	await Promise.all(
		temporaryDirectories.splice(0).map((directory) =>
			rm(directory, {
				recursive: true,
				force: true,
			}),
		),
	);
});

const createFixture = async () => {
	const directory = await mkdtemp(join(tmpdir(), "serakki CLI completion-"));
	temporaryDirectories.push(directory);
	const executablePath = join(directory, "Serakki.app", "Contents", "Resources", "serakki-cli");
	const completionPath = join(directory, "home", ".zsh", "completions", "_serakki-cli");
	await mkdir(dirname(executablePath), {
		recursive: true,
	});
	await writeFile(executablePath, "#!/bin/sh\nprintf '# generated %s completion\\n' \"$2\"\n");
	await chmod(executablePath, 0o755);
	const completion = Effect.runSync(
		createCompletionFx({
			completion: {
				path: completionPath,
				shell: "zsh",
			},
			executablePath,
		}),
	);
	return {
		completion,
		completionPath,
	};
};

describe.skipIf(process.platform === "win32")("filesystem CLI completion", () => {
	it("installs generated completion and removes only its managed file", async () => {
		const fixture = await createFixture();

		await expect(Effect.runPromise(fixture.completion.installFx)).resolves.toMatchObject({
			type: "installed",
			shell: "zsh",
		});
		expect(await readFile(fixture.completionPath, "utf8")).toBe(
			"# serakki-cli managed completion\n# generated zsh completion\n",
		);
		await expect(Effect.runPromise(fixture.completion.uninstallFx)).resolves.toMatchObject({
			type: "not-installed",
		});
	});
});
