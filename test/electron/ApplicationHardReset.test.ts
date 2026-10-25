import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(
	(): {
		home: string;
		removalFailure: Error | undefined;
		relaunch: ReturnType<typeof vi.fn>;
		exit: ReturnType<typeof vi.fn>;
	} => ({
		home: "",
		removalFailure: undefined,
		relaunch: vi.fn(),
		exit: vi.fn(),
	}),
);
vi.mock("electron", () => ({
	app: {
		relaunch: harness.relaunch,
		exit: harness.exit,
	},
}));
vi.mock("node:fs/promises", async (importOriginal) => {
	const original = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...original,
		rm: (...args: Parameters<typeof original.rm>) =>
			harness.removalFailure ? Promise.reject(harness.removalFailure) : original.rm(...args),
	};
});

import { consumeApplicationHardResetFx } from "~electron/main/consumeApplicationHardResetFx";
import { requestApplicationHardResetFx } from "~electron/main/requestApplicationHardResetFx";

import { createSerakkiUserDataPathsFn } from "~/application-data/fn/createSerakkiUserDataPathsFn";

const originalArgv = process.argv;
afterEach(async () => {
	process.argv = originalArgv;
	harness.removalFailure = undefined;
	vi.clearAllMocks();
	if (harness.home)
		await rm(harness.home, {
			recursive: true,
			force: true,
		});
	harness.home = "";
});

describe("application hard reset", () => {
	it("resets the overridden root while preserving the default profile", async () => {
		harness.home = await mkdtemp(join(tmpdir(), "serakki-reset-"));
		const defaultRoot = join(harness.home, ".serakki");
		const selectedRoot = join(harness.home, "selected-profile");
		await mkdir(defaultRoot);
		await mkdir(selectedRoot);
		await writeFile(join(defaultRoot, "save"), "keep default data");
		await writeFile(join(selectedRoot, "save"), "remove selected data");
		process.argv = [
			"electron",
			`--serakki-hard-reset=${selectedRoot}`,
		];

		await Effect.runPromise(
			consumeApplicationHardResetFx(createSerakkiUserDataPathsFn(selectedRoot)),
		);

		await expect(readFile(join(selectedRoot, "save"))).rejects.toThrow();
		expect(await readFile(join(defaultRoot, "save"), "utf8")).toBe("keep default data");
	});

	it("removes only the canonical root once on the next launch", async () => {
		harness.home = await mkdtemp(join(tmpdir(), "serakki-reset-"));
		const root = join(harness.home, ".serakki");
		const external = join(harness.home, "external-project");
		await mkdir(join(root, "game", "saves"), {
			recursive: true,
		});
		await mkdir(external);
		await writeFile(join(root, "game", "saves", "manual.serasave"), "old save");
		await writeFile(join(external, "project.json"), "keep");
		process.argv = [
			"electron",
			"app.js",
			"--some-option",
		];

		await Effect.runPromise(requestApplicationHardResetFx(root));
		expect(harness.relaunch).toHaveBeenCalledWith({
			args: [
				"app.js",
				"--some-option",
				`--serakki-hard-reset=${root}`,
			],
		});
		expect(harness.exit).toHaveBeenCalledWith(0);
		expect(await readFile(join(root, "game", "saves", "manual.serasave"), "utf8")).toBe(
			"old save",
		);

		process.argv.push(`--serakki-hard-reset=${root}`);
		await Effect.runPromise(consumeApplicationHardResetFx(createSerakkiUserDataPathsFn(root)));
		expect(process.argv).toEqual([
			"electron",
			"app.js",
			"--some-option",
		]);
		await expect(readFile(join(root, "game", "saves", "manual.serasave"))).rejects.toThrow();
		expect(await readFile(join(external, "project.json"), "utf8")).toBe("keep");

		await mkdir(root);
		await writeFile(join(root, "new-save"), "keep new data");
		await Effect.runPromise(consumeApplicationHardResetFx(createSerakkiUserDataPathsFn(root)));
		expect(await readFile(join(root, "new-save"), "utf8")).toBe("keep new data");
	});

	it("reports deletion failure and consumes the flag before a later ordinary launch", async () => {
		harness.home = await mkdtemp(join(tmpdir(), "serakki-reset-"));
		const root = join(harness.home, ".serakki");
		await mkdir(root);
		await writeFile(join(root, "save"), "keep");
		process.argv = [
			"electron",
			`--serakki-hard-reset=${root}`,
		];
		harness.removalFailure = new Error("access denied");
		await expect(
			Effect.runPromise(consumeApplicationHardResetFx(createSerakkiUserDataPathsFn(root))),
		).rejects.toThrow("access denied");
		expect(process.argv).toEqual([
			"electron",
		]);
		harness.removalFailure = undefined;
		await Effect.runPromise(consumeApplicationHardResetFx(createSerakkiUserDataPathsFn(root)));
		expect(await readFile(join(root, "save"), "utf8")).toBe("keep");
	});

	it("refuses to delete another account after the selected Steam profile changes during restart", async () => {
		harness.home = await mkdtemp(join(tmpdir(), "serakki-reset-"));
		const requested = join(harness.home, "steam-account-a");
		const selected = join(harness.home, "steam-account-b");
		await mkdir(selected);
		await writeFile(join(selected, "save"), "keep account B");
		process.argv = [
			"electron",
			`--serakki-hard-reset=${requested}`,
		];
		await expect(
			Effect.runPromise(
				consumeApplicationHardResetFx(createSerakkiUserDataPathsFn(selected)),
			),
		).rejects.toThrow("refused to reset another profile");
		expect(await readFile(join(selected, "save"), "utf8")).toBe("keep account B");
		expect(process.argv).toEqual([
			"electron",
		]);
	});

	it("does not exit if scheduling the restart fails", async () => {
		harness.relaunch.mockImplementationOnce(() => {
			throw new Error("cannot restart");
		});
		await expect(
			Effect.runPromise(requestApplicationHardResetFx("unused-profile")),
		).rejects.toThrow("cannot restart");
		expect(harness.exit).not.toHaveBeenCalled();
	});
});
