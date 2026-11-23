// @vitest-environment jsdom

import { act } from "react";
import { expect, it } from "vitest";
import {
	options,
	mountFn,
	keyFn,
	optionButtonsFn,
} from "./StudioSearchCombobox.lifecycle.test/fixture";

it("retires an old result cursor through catalog shrink and return to an earlier result set", async () => {
	const picker = await mountFn();
	await act(async () => picker.input.click());
	await act(async () =>
		optionButtonsFn()[1]?.dispatchEvent(
			new MouseEvent("mouseover", {
				bubbles: true,
			}),
		),
	);
	await keyFn(picker.input, "ArrowDown");
	expect(
		optionButtonsFn().find((option) => option.dataset.uiActive === "true")?.textContent,
	).toBe("Gamma");
	await act(async () =>
		picker.renderFn({
			options: [
				options[1]!,
			],
		}),
	);
	await keyFn(picker.input, "Enter");
	expect(picker.onChangeFn).toHaveBeenCalledExactlyOnceWith(12);
	await act(async () =>
		picker.renderFn({
			options,
		}),
	);
	await act(async () => picker.input.click());
	await keyFn(picker.input, "ArrowUp");
	await act(async () =>
		picker.renderFn({
			options: [
				options[1]!,
			],
		}),
	);
	await act(async () =>
		picker.renderFn({
			options,
		}),
	);
	await keyFn(picker.input, "Enter");
	expect(picker.onChangeFn.mock.calls).toEqual([
		[
			12,
		],
		[
			11,
		],
	]);
});
