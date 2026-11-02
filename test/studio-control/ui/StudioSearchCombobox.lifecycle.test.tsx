// @vitest-environment jsdom

import { act } from "react";
import { flushSync } from "react-dom";
import { expect, it, vi } from "vitest";
import {
	options,
	mountFn,
	keyFn,
	optionButtonsFn,
	typeFn,
} from "./StudioSearchCombobox.lifecycle.test/fixture";

it("retires an old result cursor through catalog shrink and return to an earlier result set", async () => {
	const picker = await mountFn({
		renderOptionHintFn: (option) => <span>{option.label}</span>,
	});
	await act(async () => picker.input.click());
	await act(async () =>
		optionButtonsFn()[1]?.dispatchEvent(
			new MouseEvent("mouseover", {
				bubbles: true,
			}),
		),
	);
	expect(
		optionButtonsFn().find((option) => option.dataset.uiActive === "true")?.textContent,
	).toBe("Beta");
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

it("rejects queued option clicks after catalog replacement or clearing the selected identity", async () => {
	vi.useFakeTimers();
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
	await act(async () =>
		picker.renderFn({
			clearLabel: "Clear Item",
			options,
			renderOptionContentFn: (option) => (
				<span
					onClick={() => {
						const clear = document.querySelector<HTMLButtonElement>(
							'[data-action="clear item"]',
						);
						if (clear === null) throw new Error("Missing selection clear action.");
						clear.click();
					}}
				>
					{option.label}
				</span>
			),
		}),
	);
	await act(async () => picker.input.click());
	await typeFn(picker.input, "beta");
	await act(async () => vi.advanceTimersByTime(300));
	const queuedBeta = optionButtonsFn()
		.find((option) => option.textContent === "Beta")
		?.querySelector("span");
	if (queuedBeta === undefined || queuedBeta === null)
		throw new Error("Missing nested Beta consumer after search.");
	await act(async () => queuedBeta.click());
	expect(picker.onChangeFn).toHaveBeenCalledExactlyOnceWith("");
	expect(optionButtonsFn()).toHaveLength(0);
	await act(async () =>
		picker.renderFn({
			value: "",
		}),
	);
	await act(async () => vi.advanceTimersByTime(300));
	await keyFn(picker.input, "Enter");
	expect(picker.input.value).toBe("");
	expect(picker.onChangeFn).toHaveBeenCalledExactlyOnceWith("");
});
