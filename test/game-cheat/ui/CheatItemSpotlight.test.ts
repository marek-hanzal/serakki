// @vitest-environment jsdom

import { act } from "react";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	afterEachSpotlightTest,
	beforeEachSpotlightTest,
	changeSearchQuery,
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
		const previousFocus = document.createElement("button");
		document.body.append(previousFocus);
		previousFocus.focus();

		await toggleSpotlight();
		expect(onBeforeOpenFn).toHaveBeenCalledOnce();
		const input = readSearchInput(container);
		expect(document.activeElement).toBe(input);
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

		const selectedOption = container.querySelector<HTMLButtonElement>(
			'button[data-ui-selected="true"]',
		);
		await act(async () => {
			selectedOption?.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
		expect(document.activeElement).toBe(previousFocus);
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

	it("waits for the settled query before admitting a search result", async () => {
		vi.useFakeTimers();
		const { container } = await renderSpotlight();
		await toggleSpotlight();
		await changeSearchQuery(readSearchInput(container), "item:beta");
		await act(async () => {
			readSearchInput(container).dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Enter",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(spotlightState.spawn).not.toHaveBeenCalled();
		expect(
			container.querySelectorAll('[data-ui="CheatItemSpotlightResults"] button'),
		).toHaveLength(2);
		await act(async () => vi.advanceTimersByTime(250));

		const options = Array.from(
			container.querySelectorAll<HTMLButtonElement>(
				'[data-ui="CheatItemSpotlightResults"] button',
			),
		);
		expect(options).toHaveLength(1);
		expect(options[0]?.dataset.itemUid).toBe("item:beta");
		await act(async () => options[0]?.click());
		expect(spotlightState.spawn).toHaveBeenCalledExactlyOnceWith("item:beta");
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
		expect(status?.textContent).toMatch(/board.*full/i);

		spotlightState.failure = undefined;
		await act(async () => option.click());
		expect(status?.getAttribute("data-ui-status")).toBe("success");
	});

	it("renders the complete default artwork composition", async () => {
		const { container } = await renderSpotlight();
		await toggleSpotlight();

		const images = container.querySelectorAll('[data-item-uid="item:beta"] img');
		expect(Array.from(images, (image) => image.getAttribute("src"))).toEqual([
			"blob:beta",
			"blob:beta-overlay",
		]);
	});
});
