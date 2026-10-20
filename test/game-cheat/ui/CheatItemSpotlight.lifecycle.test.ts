// @vitest-environment jsdom

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	afterEachSpotlightTest,
	beforeEachSpotlightTest,
	readSearchInput,
	renderSpotlight,
	spotlightState,
	toggleSpotlight,
} from "./CheatItemSpotlight.test/harness";

beforeEach(beforeEachSpotlightTest);
afterEach(afterEachSpotlightTest);

describe("CheatItemSpotlight command lifecycle", () => {
	it("retains spawn admission while the Board-local Spotlight unmounts and remounts", async () => {
		const { container, render } = await renderSpotlight();
		await toggleSpotlight();
		spotlightState.mode = "pending";
		const input = readSearchInput(container);
		await act(async () => {
			input.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Enter",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(spotlightState.spawn).toHaveBeenCalledOnce();

		await render(false);
		await render(true);
		await toggleSpotlight();
		const remounted = readSearchInput(container);
		expect(remounted.readOnly).toBe(false);
		await act(async () => {
			remounted.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Enter",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(spotlightState.spawn).toHaveBeenCalledTimes(2);
	});
});
