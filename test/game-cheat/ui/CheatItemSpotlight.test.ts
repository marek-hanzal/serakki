// @vitest-environment jsdom

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";

import {
	afterEachSpotlightTest,
	beforeEachSpotlightTest,
	readSearchInput,
	renderSpotlight,
	setCheatAvailability,
	spotlightState,
	toggleSpotlight,
} from "./CheatItemSpotlight.test/harness";

beforeEach(beforeEachSpotlightTest);
afterEach(async () => {
	await afterEachSpotlightTest();
	vi.useRealTimers();
});

describe("CheatItemSpotlight", () => {
	it("allows an editor-owned override of the global player preference", async () => {
		setCheatAvailability(false);
		const { container } = await renderSpotlight({
			alwaysAvailable: true,
		});

		await toggleSpotlight();

		expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).not.toBeNull();
	});

	it("opens through Mod+P and spawns the keyboard-selected catalog item", async () => {
		const onBeforeOpenFn = vi.fn(() => {
			expect(document.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
		});
		const { container } = await renderSpotlight({
			onBeforeOpenFn,
		});

		await toggleSpotlight();
		expect(onBeforeOpenFn).toHaveBeenCalledOnce();
		const input = readSearchInput(container);
		await act(async () => {
			input.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "ArrowDown",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		await vi.waitFor(() =>
			expect(
				container.querySelector<HTMLButtonElement>('button[data-ui-selected="true"]')
					?.dataset.itemUid,
			).toBe("item:beta"),
		);
		await act(async () => {
			input.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Enter",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(spotlightState.spawn).toHaveBeenCalledWith("item:beta");
	});

	it("admits every same-tick keyboard and pointer spawn action", async () => {
		const { container } = await renderSpotlight();
		await toggleSpotlight();
		const input = readSearchInput(container);
		const selected = container.querySelector<HTMLButtonElement>(
			'[data-ui="CheatItemSpotlightResults"] button[data-ui-selected="true"]',
		);
		if (selected === null) throw new Error("Expected selected Spotlight result.");

		await act(async () => {
			input.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Enter",
					bubbles: true,
					cancelable: true,
				}),
			);
			selected.click();
		});

		expect(spotlightState.spawn).toHaveBeenCalledTimes(2);
	});

	it("preserves a typed Board-full rejection while presenting its reason and admitting a retry", async () => {
		const { container, readSpawnState } = await renderSpotlight();
		const failure = new PlacementUnavailableError({
			itemUid: "item:alpha",
			placement: PlacementSchema.enum.Drop,
			quantity: 1,
			reason: PlacementUnavailableError.Reason.BoardFull,
			remainingQuantity: 1,
		});
		spotlightState.failure = failure;
		await toggleSpotlight();
		const option = container.querySelector<HTMLButtonElement>('[data-item-uid="item:alpha"]');
		if (option === null) throw new Error("Expected Alpha spawn option.");
		await act(async () => option.click());
		const status = container.querySelector('[data-ui="CheatItemSpotlightStatus"]');
		expect(status?.getAttribute("data-ui-status")).toBe("error");
		const state = readSpawnState();
		if (state.kind !== "error") throw new Error("Expected recoverable spawn rejection.");
		expect(state.error).toBe(failure);

		spotlightState.failure = undefined;
		await act(async () => option.click());
		expect(status?.getAttribute("data-ui-status")).toBe("success");
	});
});
