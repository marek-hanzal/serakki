// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import {
	buttonByText,
	linkByText,
	registries,
	renderSettings,
	roots,
	settingsOptionByValue,
} from "./Settings.test/fixture";

describe("Settings mutation authority", () => {
	it("publishes and persists application-wide sound levels", async () => {
		const { container, registry, writeSound } = await renderSettings([
			"/desktop/settings/sound",
		]);
		const master = container.querySelector<HTMLButtonElement>(
			'[data-ui="SoundLevelControl"][data-ui-label="Master"]',
		);
		if (master === null) throw new Error("Expected Master sound control.");
		const track = master.querySelector<HTMLElement>('[data-ui="RangeControlTrack"]');
		if (track === null) throw new Error("Expected Master sound track.");
		vi.spyOn(track, "getBoundingClientRect").mockReturnValue(
			DOMRect.fromRect({
				x: 0,
				width: 100,
			}),
		);
		await act(async () => {
			master.dispatchEvent(
				new MouseEvent("mousedown", {
					bubbles: true,
					clientX: 20,
				}),
			);
			master.dispatchEvent(
				new MouseEvent("mousemove", {
					bubbles: true,
					buttons: 1,
					clientX: 35,
				}),
			);
		});
		await vi.waitFor(() => expect(writeSound).toHaveBeenLastCalledWith("master", 35));
		expect(registry.get(SoundSettingsAtom).master).toBe(35);
	});

	it("blocks same-tick Back admission until the settings mutation settles", async () => {
		const { container, deferred, router, writeWindowMode } = await renderSettings(
			[
				"/desktop/main-menu",
				"/desktop/settings",
			],
			{
				deferWindowMode: true,
			},
		);
		const fullscreen = await settingsOptionByValue(
			container,
			"SettingsWindowModeOptions",
			"fullscreen",
		);
		const back = buttonByText(container, "Back");

		await act(async () => {
			fullscreen.click();
			back.click();
		});

		expect(writeWindowMode).toHaveBeenCalledOnce();
		expect(router.state.location.pathname).toBe("/desktop/settings/game");

		await act(async () => deferred.resolve());
		await vi.waitFor(() => expect(back.disabled).toBe(false));
		await act(async () => back.click());
		await vi.waitFor(() => expect(router.state.location.pathname).toBe("/desktop/main-menu"));
	});

	it("releases the command authority after a failed write", async () => {
		const { container, deferred, writeCheatAvailability } = await renderSettings(
			[
				"/desktop/settings",
			],
			{
				deferWindowMode: true,
			},
		);
		const fullscreen = await settingsOptionByValue(
			container,
			"SettingsWindowModeOptions",
			"fullscreen",
		);

		await act(async () => fullscreen.click());
		await act(async () => deferred.reject(new Error("window mode write rejected")));
		await vi.waitFor(() => expect(container.textContent).toContain("Window update failed:"));

		await act(async () => linkByText(container, "Game").click());
		const toggle = container.querySelector<HTMLInputElement>(
			'[data-ui="SettingsCheatAvailability"] input[type="checkbox"]',
		);
		if (toggle === null) throw new Error("Expected Cheat tools control.");
		expect(toggle.matches(":disabled")).toBe(false);
		await act(async () => toggle.click());
		await vi.waitFor(() => expect(writeCheatAvailability).toHaveBeenCalledOnce());
	});

	it("allows registry disposal before React cleans up a pending settings command", async () => {
		const { container, registry, root, writeWindowMode, deferred } = await renderSettings(
			[
				"/desktop/settings",
			],
			{
				deferWindowMode: true,
			},
		);
		const fullscreen = await settingsOptionByValue(
			container,
			"SettingsWindowModeOptions",
			"fullscreen",
		);

		await act(async () => fullscreen.click());
		expect(writeWindowMode).toHaveBeenCalledOnce();

		registry.dispose();
		registries.splice(registries.indexOf(registry), 1);
		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);

		expect(registry.getNodes().size).toBe(0);
		const failure = new Error("The native test write failed after disposal.");
		deferred.reject(failure);
		await expect(writeWindowMode.mock.results[0]?.value).rejects.toBe(failure);
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
