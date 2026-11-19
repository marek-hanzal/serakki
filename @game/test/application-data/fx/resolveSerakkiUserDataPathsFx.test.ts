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
import { readApplicationLaunchFx } from "~electron/main/readApplicationLaunchFx";

beforeEach(() => {
	harness.userInfo.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("Serakki data root selection", () => {
	it("keeps the system user's home authoritative when no override is supplied", () => {
		const home = resolve("system-user-home");
		harness.userInfo.mockReturnValue({
			homedir: home,
		});
		vi.stubEnv("HOME", resolve("other-home"));
		const paths = Effect.runSync(resolveSerakkiUserDataPathsFx());
		expect(paths.root).toBe(join(home, ".serakki"));
	});

	it("roots persistence in the admitted override without reading the system home", () => {
		const root = resolve("isolated-profile");
		harness.userInfo.mockImplementation(() => {
			throw new Error("system home unavailable");
		});
		const launch = Effect.runSync(
			readApplicationLaunchFx(
				[
					"--data",
					"isolated-profile",
				],
				process.cwd(),
			),
		);
		const paths = Effect.runSync(
			resolveSerakkiUserDataPathsFx({
				data: launch.data,
			}),
		);
		expect(paths.root).toBe(root);
		expect(harness.userInfo).not.toHaveBeenCalled();
	});

	it("rejects an empty override instead of selecting another data root", () => {
		expect(
			Effect.runSync(
				Effect.result(
					readApplicationLaunchFx(
						[
							"--data",
							"  ",
						],
						process.cwd(),
					),
				),
			),
		).toMatchObject({
			_tag: "Failure",
		});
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
		const first = Effect.runSync(
			resolveSerakkiUserDataPathsFx({
				steamRequired: true,
				steam,
			}),
		);
		const otherAccount = Effect.runSync(
			resolveSerakkiUserDataPathsFx({
				steamRequired: true,
				steam: {
					...steam,
					userId: "76561198000000002",
				},
			}),
		);
		const otherApp = Effect.runSync(
			resolveSerakkiUserDataPathsFx({
				steamRequired: true,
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
		const local = Effect.runSync(
			resolveSerakkiUserDataPathsFx({
				steam,
			}),
		);
		expect(local.root).toBe(join(home, ".serakki"));
		const dataHome = resolve("redirected-app-data");
		const redirected = Effect.runSync(
			resolveSerakkiUserDataPathsFx({
				steamRequired: true,
				steam: {
					...steam,
					dataHome,
				},
			}),
		);
		expect(redirected.root).toBe(join(dataHome, ".serakki-steam-76561198000000001"));
		const launch = Effect.runSync(
			readApplicationLaunchFx(
				[
					"--steam",
					"--data",
					"sandbox",
				],
				process.cwd(),
			),
		);
		const override = Effect.runSync(
			resolveSerakkiUserDataPathsFx({
				data: launch.data,
				steamRequired: true,
			}),
		);
		expect(override.root).toBe(resolve("sandbox"));
	});

	it("rejects unknown or unsafe Steam identity instead of admitting another profile", () => {
		expect(() =>
			Effect.runSync(
				resolveSerakkiUserDataPathsFx({
					steamRequired: true,
				}),
			),
		).toThrow("Steam user data requires an available Steam account");
		expect(() =>
			Effect.runSync(
				resolveSerakkiUserDataPathsFx({
					steamRequired: true,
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
