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

const runWithArgvFn = <A>(args: readonly string[], effect: Effect.Effect<A, unknown>): A => {
	const argv = process.argv;
	try {
		process.argv = [
			process.execPath,
			"serakki",
			...args,
		];
		return Effect.runSync(effect);
	} finally {
		process.argv = argv;
	}
};

describe("Serakki data root selection", () => {
	it("keeps the system user's home authoritative when no override is supplied", () => {
		const home = resolve("system-user-home");
		harness.userInfo.mockReturnValue({
			homedir: home,
		});
		vi.stubEnv("HOME", resolve("other-home"));
		const paths = runWithArgvFn([], resolveSerakkiUserDataPathsFx());
		expect(paths.root).toBe(join(home, ".serakki"));
	});

	it("roots persistence and Studio discovery in the override without reading the system home", () => {
		const root = resolve("isolated-profile");
		harness.userInfo.mockImplementation(() => {
			throw new Error("system home unavailable");
		});
		const paths = runWithArgvFn(
			[
				"--data",
				root,
			],
			resolveSerakkiUserDataPathsFx(),
		);
		expect(paths.root).toBe(root);
		expect(harness.userInfo).not.toHaveBeenCalled();
	});

	it("rejects an empty override instead of selecting another data root", () => {
		expect(() =>
			runWithArgvFn(
				[
					"--data",
					"  ",
				],
				resolveSerakkiUserDataPathsFx(),
			),
		).toThrow("Supply --data once with a non-empty user data directory.");
		expect(harness.userInfo).not.toHaveBeenCalled();
	});
	it("shares a Steam account across editions while isolating other accounts, local data and explicit overrides", () => {
		const home = resolve("system-user-home");
		harness.userInfo.mockReturnValue({
			homedir: home,
		});
		const steam = {
			appId: 5475010,
			userId: "76561198000000001",
		};
		const steamArgs = [
			"--steam",
		];
		const first = runWithArgvFn(
			steamArgs,
			resolveSerakkiUserDataPathsFx({
				steam,
			}),
		);
		const otherAccount = runWithArgvFn(
			steamArgs,
			resolveSerakkiUserDataPathsFx({
				steam: {
					...steam,
					userId: "76561198000000002",
				},
			}),
		);
		const otherApp = runWithArgvFn(
			steamArgs,
			resolveSerakkiUserDataPathsFx({
				steam: {
					...steam,
					appId: 5475020,
				},
			}),
		);
		expect(otherApp).toEqual(first);
		expect(otherAccount.root).not.toBe(first.root);
		expect(first.game.saves).toBe(
			join(home, ".serakki-steam-76561198000000001", "game", "saves"),
		);
		const local = runWithArgvFn(
			[],
			resolveSerakkiUserDataPathsFx({
				steam,
			}),
		);
		expect(local.root).toBe(join(home, ".serakki"));
		const dataHome = resolve("redirected-app-data");
		const redirected = runWithArgvFn(
			steamArgs,
			resolveSerakkiUserDataPathsFx({
				steam: {
					...steam,
					dataHome,
				},
			}),
		);
		expect(redirected.root).toBe(join(dataHome, ".serakki-steam-76561198000000001"));
		const override = runWithArgvFn(
			[
				"--steam",
				"--data",
				"sandbox",
			],
			resolveSerakkiUserDataPathsFx(),
		);
		expect(override.root).toBe(resolve("sandbox"));
	});

	it("rejects unknown or unsafe Steam identity instead of admitting another profile", () => {
		expect(() =>
			runWithArgvFn(
				[
					"--steam",
				],
				resolveSerakkiUserDataPathsFx(),
			),
		).toThrow("Steam user data requires an available Steam account");
		expect(() =>
			runWithArgvFn(
				[
					"--steam",
				],
				resolveSerakkiUserDataPathsFx({
					steam: {
						appId: 5475010,
						userId: "../other-account",
					},
				}),
			),
		).toThrow("Invalid Steam application or user identity");
		expect(harness.userInfo).not.toHaveBeenCalled();
	});
});
