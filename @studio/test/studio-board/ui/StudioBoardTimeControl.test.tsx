// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { StudioBoardTimeControl } from "~studio/studio-board/ui/StudioBoardTimeControl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("commits an entered time on blur or when focus leaves the presets, and sends only a chosen preset", async () => {
	const container = document.createElement("div");
	const outside = document.createElement("button");
	document.body.append(container, outside);
	const root = createRoot(container);
	const changeTimeFn = vi.fn();
	try {
		await act(async () =>
			root.render(
				<StudioBoardTimeControl
					time={43_200_000}
					disabled={false}
					onChangeFn={changeTimeFn}
				/>,
			),
		);
		const input = container.querySelector<HTMLInputElement>('[data-ui="StudioBoardTimeInput"]');
		const dusk = container.querySelector<HTMLButtonElement>('[data-action="choose dusk"]');
		const setInputValueFn = Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set;
		if (input === null || dusk === null || setInputValueFn === undefined)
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

		await act(async () => input.focus());
		await act(async () =>
			root.render(
				<StudioBoardTimeControl
					time={43_260_000}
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
		await act(async () => outside.focus());
		expect(changeTimeFn.mock.calls).toEqual([
			[
				51_900_000,
			],
		]);

		// A press that never becomes a click leaves the typed time held until focus leaves the presets.
		await typeTimeFn("14:26");
		await act(async () => dusk.focus());
		expect(input.value).toBe("14:26");
		expect(changeTimeFn.mock.calls).toEqual([
			[
				51_900_000,
			],
		]);
		await act(async () => outside.focus());
		expect(changeTimeFn.mock.calls).toEqual([
			[
				51_900_000,
			],
			[
				51_960_000,
			],
		]);

		await typeTimeFn("14:27");
		await act(async () => dusk.focus());
		await act(async () => dusk.click());
		await act(async () => outside.focus());
		expect(changeTimeFn.mock.calls).toEqual([
			[
				51_900_000,
			],
			[
				51_960_000,
			],
			[
				64_800_000,
			],
		]);
	} finally {
		await act(async () => root.unmount());
		container.remove();
		outside.remove();
	}
});
