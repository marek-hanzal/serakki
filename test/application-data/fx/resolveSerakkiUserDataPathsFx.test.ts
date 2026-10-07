import { join, resolve } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
	userInfo: vi.fn(),
}));
vi.mock("node:os", () => ({
	userInfo: harness.userInfo,
}));

import { resolveSerakkiUserDataPathsFx } from "~/application-data/fx/resolveSerakkiUserDataPathsFx";

beforeEach(() => {
	vi.stubEnv("SERAKKI_DATA_ROOT", undefined);
	harness.userInfo.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("Serakki data root selection", () => {
	it("keeps the system user's home authoritative when no override is supplied", async () => {
		const home = resolve("system-user-home");
		harness.userInfo.mockReturnValue({
			homedir: home,
		});
		vi.stubEnv("HOME", resolve("other-home"));
		const paths = await Effect.runPromise(resolveSerakkiUserDataPathsFx);
		expect(paths.root).toBe(join(home, ".serakki"));
	});

	it("roots persistence and Editor discovery in the override without reading the system home", async () => {
		const root = resolve("isolated-profile");
		vi.stubEnv("SERAKKI_DATA_ROOT", root);
		harness.userInfo.mockImplementation(() => {
			throw new Error("system home unavailable");
		});
		const paths = await Effect.runPromise(resolveSerakkiUserDataPathsFx);
		expect(paths.root).toBe(root);
		expect(paths.diagnostics).toBe(join(root, "diagnostics"));
		expect(paths.game.saves).toBe(join(root, "game", "saves"));
		expect(paths.game.serapacks).toBe(join(root, "game", "serapacks"));
		expect(paths.editor.catalog).toBe(join(root, "editor", "projects.json"));
		expect(paths.editor.runtime).toBe(join(root, "editor", "runtime.json"));
		expect(harness.userInfo).not.toHaveBeenCalled();
	});

	it("anchors relative overrides to the process working directory", async () => {
		vi.stubEnv("SERAKKI_DATA_ROOT", "profiles/../isolated-profile");
		const paths = await Effect.runPromise(resolveSerakkiUserDataPathsFx);
		expect(paths.root).toBe(resolve("isolated-profile"));
	});

	it("rejects an empty override instead of selecting another data root", async () => {
		vi.stubEnv("SERAKKI_DATA_ROOT", "  ");
		await expect(Effect.runPromise(resolveSerakkiUserDataPathsFx)).rejects.toThrow(
			"SERAKKI_DATA_ROOT must name a non-empty data directory.",
		);
		expect(harness.userInfo).not.toHaveBeenCalled();
	});
});
