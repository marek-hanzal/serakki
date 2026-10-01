// @vitest-environment jsdom

import { Effect } from "effect";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { act } from "react";
import { describe, expect, it, vi, beforeAll, afterAll } from "vitest";

import { buttonByText, renderSettings } from "./Settings.test/fixture";

describe("Settings CLI integration", () => {
	it("wires explicit replacement for a conflicting command", async () => {
		const { container, replaceCli } = await renderSettings(
			[
				"/settings/dev",
			],
			{
				cliStatus: {
					type: "conflict",
					commandPath: "/tmp/serakki-cli",
					message: "Another file already exists at /tmp/serakki-cli.",
					replaceable: true,
				},
			},
		);

		await vi.waitFor(() => expect(buttonByText(container, "Replace").disabled).toBe(false));
		await act(async () => buttonByText(container, "Replace").click());
		await vi.waitFor(() => expect(replaceCli).toHaveBeenCalledOnce());
	});

	it("allows managed completion cleanup without the command shim", async () => {
		const { container, uninstallCompletion } = await renderSettings(
			[
				"/settings/dev",
			],
			{
				cliStatus: {
					type: "not-installed",
					commandPath: "/tmp/serakki-cli",
				},
				completionStatus: {
					type: "installed",
					completionPath: "/tmp/_serakki-cli",
					shell: "zsh",
				},
			},
		);

		await vi.waitFor(() => expect(buttonByText(container, "Uninstall").disabled).toBe(false));
		await act(async () => buttonByText(container, "Uninstall").click());
		await vi.waitFor(() => expect(uninstallCompletion).toHaveBeenCalledOnce());
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
