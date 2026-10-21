// @vitest-environment jsdom

import { act } from "react";
import { flushSync } from "react-dom";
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
	await keyFn(picker.input, "ArrowUp");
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
	expect(picker.onChangeFn).toHaveBeenCalledExactlyOnceWith("beta");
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
			"beta",
		],
		[
			"alpha",
		],
	]);
});

it("rejects a queued option click after its consumer publishes a catalog without that identity", async () => {
	const picker = await mountFn({
		renderOptionContentFn: (option) => (
			<span
				onClick={() =>
					flushSync(() =>
						picker.renderFn({
							options: [
								options[0]!,
							],
						}),
					)
				}
			>
				{option.label}
			</span>
		),
	});
	await act(async () => picker.input.click());
	const beta = optionButtonsFn()
		.find((option) => option.textContent === "Beta")
		?.querySelector("span");
	if (beta === undefined || beta === null) throw new Error("Missing nested Beta consumer.");
	await act(async () => beta.click());
	expect(picker.onChangeFn).not.toHaveBeenCalled();
});
