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
		const paths = await Effect.runPromise(
			resolveSerakkiUserDataPathsFx({
				argv: [],
			}),
		);
		expect(paths.root).toBe(join(home, ".serakki"));
	});

	it("roots persistence and Studio discovery in the override without reading the system home", async () => {
		const root = resolve("isolated-profile");
		harness.userInfo.mockImplementation(() => {
			throw new Error("system home unavailable");
		});
		const paths = await Effect.runPromise(
			resolveSerakkiUserDataPathsFx({
				argv: [
					"--data",
					root,
				],
			}),
		);
		expect(paths.root).toBe(root);
		expect(harness.userInfo).not.toHaveBeenCalled();
	});

	it("rejects an empty override instead of selecting another data root", async () => {
		await expect(
			Effect.runPromise(
				resolveSerakkiUserDataPathsFx({
					argv: [
						"--data",
						"  ",
					],
				}),
			),
		).rejects.toThrow("Supply --data once with a non-empty user data directory.");
		expect(harness.userInfo).not.toHaveBeenCalled();
	});
	it("isolates Steam accounts and applications while keeping local data and explicit overrides independent", async () => {
		const home = resolve("system-user-home");
		harness.userInfo.mockReturnValue({
			homedir: home,
		});
		const steam = {
			appId: 5475010,
			userId: "76561198000000001",
		};
		const first = await Effect.runPromise(
			resolveSerakkiUserDataPathsFx({
				argv: [
					"--steam",
				],
				steam,
			}),
		);
		const otherAccount = await Effect.runPromise(
			resolveSerakkiUserDataPathsFx({
				argv: [
					"--steam",
				],
				steam: {
					...steam,
					userId: "76561198000000002",
				},
			}),
		);
		const otherApp = await Effect.runPromise(
			resolveSerakkiUserDataPathsFx({
				argv: [
					"--steam",
				],
				steam: {
					...steam,
					appId: 5475020,
				},
			}),
		);
		expect(
			new Set([
				first.root,
				otherAccount.root,
				otherApp.root,
			]).size,
		).toBe(3);
		expect(first.game.saves).toBe(
			join(home, ".serakki-steam-5475010-76561198000000001", "game", "saves"),
		);
		const local = await Effect.runPromise(
			resolveSerakkiUserDataPathsFx({
				argv: [],
				steam,
			}),
		);
		expect(local.root).toBe(join(home, ".serakki"));
		const dataHome = resolve("redirected-app-data");
		const redirected = await Effect.runPromise(
			resolveSerakkiUserDataPathsFx({
				argv: [
					"--steam",
				],
				steam: {
					...steam,
					dataHome,
				},
			}),
		);
		expect(redirected.root).toBe(join(dataHome, ".serakki-steam-5475010-76561198000000001"));
		const override = await Effect.runPromise(
			resolveSerakkiUserDataPathsFx({
				argv: [
					"--steam",
					"--data",
					"sandbox",
				],
			}),
		);
		expect(override.root).toBe(resolve("sandbox"));
	});

	it("rejects unknown or unsafe Steam identity instead of admitting another profile", async () => {
		await expect(
			Effect.runPromise(
				resolveSerakkiUserDataPathsFx({
					argv: [
						"--steam",
					],
				}),
			),
		).rejects.toThrow("Steam user data requires an available Steam account");
		await expect(
			Effect.runPromise(
				resolveSerakkiUserDataPathsFx({
					argv: [
						"--steam",
					],
					steam: {
						appId: 5475010,
						userId: "../other-account",
					},
				}),
			),
		).rejects.toThrow("Invalid Steam application or user identity");
		expect(harness.userInfo).not.toHaveBeenCalled();
	});
});
