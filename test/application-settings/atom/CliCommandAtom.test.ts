import type { InstallationStatus } from "~electron/contract/cli/InstallationStatus";
// @vitest-environment jsdom

import { scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from "vitest";

import { CliCommandAtom } from "~/application-settings/atom/CliCommandAtom";
import { createCliCommandAtomFx } from "~/application-settings/fx/createCliCommandAtomFx";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

let registry: AtomRegistry.AtomRegistry | undefined;

afterEach(() => {
	registry?.dispose();
	registry = undefined;
	Reflect.deleteProperty(window, "serakki");
});

describe("Settings CLI command", () => {
	it("loads and installs the packaged CLI through one admitted command sequence", async () => {
		const install = vi.fn(() =>
			Promise.resolve({
				type: "installed" as const,
				commandPath: "/tmp/serakki-cli",
			}),
		);
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				cli: {
					statusFn: () =>
						Promise.resolve({
							type: "not-installed" as const,
							commandPath: "/tmp/serakki-cli",
						}),
					installFn: install,
					replaceFn: vi.fn(),
					uninstallFn: vi.fn(),
				},
			},
		});
		registry = AtomRegistry.make({
			scheduleTask,
		});
		registry.mount(CliCommandAtom);
		registry.set(CliCommandAtom, "read");
		await vi.waitFor(() =>
			expect(registry?.get(CliCommandAtom)).toMatchObject({
				kind: "ready",
				status: {
					type: "not-installed",
				},
			}),
		);
		registry.set(CliCommandAtom, "install");
		await vi.waitFor(() => expect(install).toHaveBeenCalledOnce());
		await vi.waitFor(() =>
			expect(registry?.get(CliCommandAtom)).toMatchObject({
				kind: "ready",
				status: {
					type: "installed",
				},
			}),
		);
	});

	it("requires the explicit replace command for a conflicting path", async () => {
		const replace = vi.fn(() =>
			Promise.resolve({
				type: "installed" as const,
				commandPath: "/tmp/serakki-cli",
			}),
		);
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				cli: {
					statusFn: () =>
						Promise.resolve({
							type: "conflict" as const,
							commandPath: "/tmp/serakki-cli",
							message: "Another file already exists.",
							replaceable: true,
						}),
					installFn: vi.fn(),
					replaceFn: replace,
					uninstallFn: vi.fn(),
				},
			},
		});
		registry = AtomRegistry.make({
			scheduleTask,
		});
		registry.mount(CliCommandAtom);
		registry.set(CliCommandAtom, "read");
		await vi.waitFor(() =>
			expect(registry?.get(CliCommandAtom)).toMatchObject({
				kind: "ready",
				status: {
					type: "conflict",
				},
			}),
		);
		registry.set(CliCommandAtom, "install");
		registry.set(CliCommandAtom, "replace");
		await vi.waitFor(() => expect(replace).toHaveBeenCalledOnce());
	});
	it("retains mutation admission across remounts and preserves prior status for a failed install retry", async () => {
		let rejectInstallFn: (cause: Error) => void = () => undefined;
		const installFn = vi.fn(
			() =>
				new Promise<InstallationStatus>((_resolveFn, rejectFn) => {
					rejectInstallFn = rejectFn;
				}),
		);
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				cli: {
					statusFn: () =>
						Promise.resolve({
							type: "not-installed",
							commandPath: "/tmp/serakki-cli",
						} satisfies InstallationStatus),
					installFn,
					replaceFn: vi.fn(),
					uninstallFn: vi.fn(),
				},
			},
		});
		registry = AtomRegistry.make({
			scheduleTask,
		});
		const releaseFn = registry.mount(CliCommandAtom);
		registry.set(CliCommandAtom, "read");
		await vi.waitFor(() => expect(registry?.get(CliCommandAtom).kind).toBe("ready"));
		registry.set(CliCommandAtom, "install");
		registry.set(CliCommandAtom, "install");
		await vi.waitFor(() => expect(installFn).toHaveBeenCalledOnce());
		expect(registry.get(CliCommandAtom)).toEqual({
			kind: "pending",
			action: "install",
			status: {
				type: "not-installed",
				commandPath: "/tmp/serakki-cli",
			},
		});
		releaseFn();
		registry.mount(CliCommandAtom);
		registry.set(CliCommandAtom, "install");
		expect(installFn).toHaveBeenCalledOnce();
		rejectInstallFn(new Error("Install denied"));
		await vi.waitFor(() =>
			expect(registry?.get(CliCommandAtom)).toEqual({
				kind: "error",
				message: "Install denied",
				status: {
					type: "not-installed",
					commandPath: "/tmp/serakki-cli",
				},
			}),
		);
		installFn.mockResolvedValueOnce({
			type: "installed",
			commandPath: "/tmp/serakki-cli",
		});
		registry.set(CliCommandAtom, "install");
		await vi.waitFor(() =>
			expect(registry?.get(CliCommandAtom)).toMatchObject({
				kind: "ready",
				status: {
					type: "installed",
				},
			}),
		);
		expect(installFn).toHaveBeenCalledTimes(2);
	});

	it("keeps installation dormant until admission and interrupts it on registry disposal", async () => {
		let interrupted = false;
		const status = {
			type: "not-installed",
		} as const;
		const readFn = vi.fn(() => Effect.succeed(status));
		const installFn = vi.fn(() =>
			Effect.never.pipe(
				Effect.onInterrupt(() =>
					Effect.sync(() => {
						interrupted = true;
					}),
				),
			),
		);
		const command = Effect.runSync(
			createCliCommandAtomFx(RendererCommandRuntime, {
				readFx: readFn,
				installFx: installFn,
				replaceFx: () => Effect.succeed(status),
				uninstallFx: () => Effect.succeed(status),
			}),
		);
		registry = AtomRegistry.make({
			scheduleTask,
		});
		registry.mount(command);
		expect(registry.get(command)).toEqual({
			kind: "uninitialized",
		});
		expect(readFn).not.toHaveBeenCalled();
		registry.set(command, "install");
		expect(installFn).not.toHaveBeenCalled();
		registry.set(command, "read");
		await vi.waitFor(() => expect(registry?.get(command).kind).toBe("ready"));
		registry.set(command, "read");
		expect(readFn).toHaveBeenCalledOnce();
		registry.set(command, "install");
		await vi.waitFor(() => expect(installFn).toHaveBeenCalledOnce());
		registry.dispose();
		await vi.waitFor(() => expect(interrupted).toBe(true));
		expect(registry.getNodes().size).toBe(0);
	});
});
