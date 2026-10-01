// @vitest-environment jsdom

import { Effect } from "effect";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { scheduleTask } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it, vi, beforeAll, afterAll } from "vitest";

import { CompletionCommandAtom } from "~/application-settings/atom/CompletionCommandAtom";

let registry: AtomRegistry.AtomRegistry | undefined;

afterEach(() => {
	registry?.dispose();
	registry = undefined;
	Reflect.deleteProperty(window, "serakki");
});

describe("Settings CLI completion command", () => {
	it("loads and installs generated completion through one admitted sequence", async () => {
		const install = vi.fn(() =>
			Promise.resolve({
				type: "installed" as const,
				completionPath: "/tmp/_serakki-cli",
				shell: "zsh" as const,
			}),
		);
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				cli: {
					completion: {
						statusFn: () =>
							Promise.resolve({
								type: "not-installed" as const,
								completionPath: "/tmp/_serakki-cli",
								shell: "zsh" as const,
							}),
						installFn: install,
						replaceFn: vi.fn(),
						uninstallFn: vi.fn(),
					},
				},
			},
		});
		registry = AtomRegistry.make({
			scheduleTask,
		});
		registry.mount(CompletionCommandAtom);
		registry.set(CompletionCommandAtom, "read");
		await vi.waitFor(() =>
			expect(registry?.get(CompletionCommandAtom)).toMatchObject({
				kind: "ready",
				status: {
					type: "not-installed",
				},
			}),
		);
		registry.set(CompletionCommandAtom, "install");
		await vi.waitFor(() => expect(install).toHaveBeenCalledOnce());
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
