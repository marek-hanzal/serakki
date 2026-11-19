// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { StudioBoardTimeControl } from "~studio/studio-board/ui/StudioBoardTimeControl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("commits an entered time on blur or dismissal and sends only a chosen preset", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const changeTimeFn = vi.fn();
	try {
		await act(async () =>
			root.render(
				<StudioBoardTimeControl
					time={720}
					disabled={false}
					onChangeFn={changeTimeFn}
				/>,
			),
		);
		const input = container.querySelector<HTMLInputElement>('[data-ui="StudioBoardTimeInput"]');
		const trigger = container.querySelector<HTMLButtonElement>(
			'[data-action="choose studio board time phase"]',
		);
		const setInputValueFn = Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set;
		if (input === null || trigger === null || setInputValueFn === undefined)
			throw new Error("Missing live Board time controls.");

		const typeTimeFn = (text: string) =>
			act(async () => {
				input.focus();
				setInputValueFn.call(input, text);
				input.dispatchEvent(
					new Event("input", {
						bubbles: true,
					}),
				);
			});
		const pressTriggerFn = () =>
			act(async () => {
				// JSDOM leaves default pointer focus to the test.
				const movesFocus = trigger.dispatchEvent(
					new MouseEvent("mousedown", {
						button: 0,
						bubbles: true,
						cancelable: true,
					}),
				);
				if (movesFocus) trigger.focus();
			});

		await act(async () => input.focus());
		await act(async () =>
			root.render(
				<StudioBoardTimeControl
					time={721}
					disabled={false}
					onChangeFn={changeTimeFn}
				/>,
			),
		);
		expect(input.value).toBe("12:00");
		await act(async () => input.blur());
		expect(input.value).toBe("12:01");
		expect(changeTimeFn).not.toHaveBeenCalled();

		await typeTimeFn("14:25");
		await act(async () => trigger.focus());
		expect(changeTimeFn.mock.calls).toEqual([
			[
				865,
			],
		]);
		expect(document.querySelector('[data-ui="ActionMenu"]')).toBeNull();

		await typeTimeFn("14:26");
		await pressTriggerFn();
		expect(document.activeElement).toBe(input);
		expect(changeTimeFn.mock.calls).toEqual([
			[
				865,
			],
		]);
		await act(async () => trigger.click());
		expect(document.activeElement).toBe(trigger);
		expect(document.querySelector('[data-ui="ActionMenu"]')).not.toBeNull();
		expect(input.value).toBe("14:26");
		expect(changeTimeFn.mock.calls).toEqual([
			[
				865,
			],
		]);
		await act(async () =>
			trigger.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		expect(document.querySelector('[data-ui="ActionMenu"]')).toBeNull();
		expect(changeTimeFn.mock.calls).toEqual([
			[
				865,
			],
			[
				866,
			],
		]);

		await typeTimeFn("14:27");
		await pressTriggerFn();
		await act(async () => trigger.click());
		const dusk = document.querySelector<HTMLButtonElement>('[data-action="choose dusk"]');
		if (dusk === null) throw new Error("Missing Dusk shortcut.");
		await act(async () => dusk.click());
		expect(document.querySelector('[data-ui="ActionMenu"]')).toBeNull();
		expect(changeTimeFn.mock.calls).toEqual([
			[
				865,
			],
			[
				866,
			],
			[
				1080,
			],
		]);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
