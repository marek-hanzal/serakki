// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

import { buttonByText, linkByText, renderSettings } from "./Settings.test/fixture";

describe("Settings", () => {
	it("routes section tabs without adding Settings pages to Back history", async () => {
		const { container, router } = await renderSettings([
			"/desktop/main-menu",
			"/desktop/settings",
		]);

		expect(router.state.location.pathname).toBe("/desktop/settings/common");
		await act(async () => linkByText(container, "Game").click());
		expect(router.state.location.pathname).toBe("/desktop/settings/game");
		await act(async () => linkByText(container, "Sound").click());
		expect(router.state.location.pathname).toBe("/desktop/settings/sound");

		await act(async () => buttonByText(container, "Back").click());
		await vi.waitFor(() => expect(router.state.location.pathname).toBe("/desktop/main-menu"));
	});

	it("loads developer capabilities only after the Dev section mounts", async () => {
		const { container, readCliStatus, readCompletionStatus } = await renderSettings([
			"/desktop/settings/common",
		]);

		await act(async () => Promise.resolve());
		expect(readCliStatus).not.toHaveBeenCalled();
		expect(readCompletionStatus).not.toHaveBeenCalled();

		await act(async () => linkByText(container, "Dev").click());
		await vi.waitFor(() => expect(readCliStatus).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(readCompletionStatus).toHaveBeenCalledOnce());
	});

	it("falls back to the main menu when Settings was opened directly", async () => {
		const { container, router } = await renderSettings([
			"/desktop/settings",
		]);

		await act(async () => buttonByText(container, "Back").click());
		await vi.waitFor(() => expect(router.state.location.pathname).toBe("/desktop/main-menu"));
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
