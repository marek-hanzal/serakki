// @vitest-environment jsdom

import { Effect } from "effect";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { act } from "react";
import { describe, expect, it, vi, beforeAll, afterAll } from "vitest";

import { buttonByText, linkByText, renderSettings } from "./Settings.test/fixture";

describe("Settings", () => {
	it("routes section tabs without adding Settings pages to Back history", async () => {
		const { container, router } = await renderSettings([
			"/main-menu",
			"/settings",
		]);

		expect(router.state.location.pathname).toBe("/settings/common");
		expect(container.querySelector('[data-ui="SettingsCommon"]')).not.toBeNull();
		await act(async () => linkByText(container, "Game").click());
		expect(router.state.location.pathname).toBe("/settings/game");
		expect(container.querySelector('[data-ui="SettingsGame"]')).not.toBeNull();
		await act(async () => linkByText(container, "Sound").click());
		expect(router.state.location.pathname).toBe("/settings/sound");
		expect(container.querySelector('[data-ui="SettingsSound"]')).not.toBeNull();
		await act(async () => linkByText(container, "Dev").click());
		expect(router.state.location.pathname).toBe("/settings/dev");
		expect(container.querySelector('[data-ui="SettingsDev"]')).not.toBeNull();

		await act(async () => buttonByText(container, "Back").click());
		await vi.waitFor(() => expect(router.state.location.pathname).toBe("/main-menu"));
	});

	it("loads developer capabilities only after the Dev section mounts", async () => {
		const { container, readCliStatus, readCompletionStatus } = await renderSettings([
			"/settings/common",
		]);

		await act(async () => Promise.resolve());
		expect(readCliStatus).not.toHaveBeenCalled();
		expect(readCompletionStatus).not.toHaveBeenCalled();

		await act(async () => linkByText(container, "Dev").click());
		await vi.waitFor(() => expect(readCliStatus).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(readCompletionStatus).toHaveBeenCalledOnce());
	});

	it("changes the window mode, then returns through history with Escape", async () => {
		const { container, deferred, router, writeWindowMode } = await renderSettings(
			[
				"/main-menu",
				"/settings",
			],
			{
				deferWindowMode: true,
			},
		);

		const options = Array.from(
			container.querySelectorAll<HTMLButtonElement>(
				'[data-ui="SettingsWindowModeOptions"] [data-ui="SettingsSegmentedChoiceOption"]',
			),
		);
		expect(options).toHaveLength(3);
		const fullscreen = options.find((option) => option.dataset.uiValue === "fullscreen");
		if (fullscreen === undefined) throw new Error("Expected Fullscreen option.");
		await act(async () => fullscreen.click());
		expect(writeWindowMode).toHaveBeenCalledOnce();
		expect(writeWindowMode).toHaveBeenCalledWith("fullscreen");
		const fieldset = fullscreen.closest("fieldset");
		if (!(fieldset instanceof HTMLFieldSetElement))
			throw new Error("Expected settings fieldset.");
		expect(fieldset.disabled).toBe(true);
		await act(async () => deferred.resolve());
		await act(async () => {
			await vi.waitFor(() => expect(fieldset.disabled).toBe(false));
		});
		await act(async () => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
				}),
			);
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(router.state.location.pathname).toBe("/main-menu"));
	});

	it("returns to the exact game route through the Back action", async () => {
		const { container, router } = await renderSettings([
			"/game/package:menu",
			"/settings",
		]);

		await act(async () => buttonByText(container, "Back").click());
		await vi.waitFor(() => expect(router.state.location.pathname).toBe("/game/package:menu"));
	});

	it("falls back to the main menu when Settings was opened directly", async () => {
		const { container, router } = await renderSettings([
			"/settings",
		]);

		await act(async () => buttonByText(container, "Back").click());
		await vi.waitFor(() => expect(router.state.location.pathname).toBe("/main-menu"));
	});

	it("deduplicates same-tick exits and releases the action after rejected navigation", async () => {
		const { container, router } = await renderSettings([
			"/settings",
		]);
		const navigate = vi
			.spyOn(router, "navigate")
			.mockRejectedValueOnce(new Error("settings navigation rejected"));
		const button = buttonByText(container, "Back");

		await act(async () => {
			button.click();
			button.click();
			await Promise.resolve();
		});

		expect(navigate).toHaveBeenCalledTimes(1);
		expect(container.textContent).toContain("Navigation failed: settings navigation rejected");
		expect(button.disabled).toBe(false);

		await act(async () => button.click());
		await vi.waitFor(() => expect(router.state.location.pathname).toBe("/main-menu"));
		expect(navigate).toHaveBeenCalledTimes(2);
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
