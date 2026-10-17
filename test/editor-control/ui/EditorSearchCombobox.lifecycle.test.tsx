// @vitest-environment jsdom

import { act } from "react";
import { flushSync } from "react-dom";
import { expect, it, vi } from "vitest";
import {
	options,
	mountFn,
	typeFn,
	keyFn,
	optionButtonsFn,
} from "./EditorSearchCombobox.lifecycle.test/fixture";

it.each([
	"value",
	"selected title",
] as const)("shows a canonical %s publication in the first closed commit", async (publication) => {
	const picker = await mountFn();
	picker.commits.length = 0;
	await act(async () =>
		picker.renderFn(
			publication === "value"
				? {
						value: "beta",
					}
				: {
						options: options.map((option) =>
							option.id === "alpha"
								? {
										...option,
										label: "Renamed Alpha",
									}
								: option,
						),
					},
		),
	);
	expect(picker.commits[0]).toBe(publication === "value" ? "Beta" : "Renamed Alpha");
	expect(picker.onChangeFn).not.toHaveBeenCalled();
});

it("retains an open typed query through canonical value, title and catalog publication until dismissal", async () => {
	vi.useFakeTimers();
	const picker = await mountFn();
	await act(async () => picker.input.click());
	await typeFn(picker.input, "be");
	await act(async () =>
		picker.renderFn({
			value: "beta",
			options: [
				...options.map((option) =>
					option.id === "beta"
						? {
								...option,
								label: "Published Beta",
							}
						: option,
				),
				{
					id: "delta",
					label: "Delta",
					terms: [
						"delta",
					],
				},
			],
		}),
	);
	expect(picker.input.value).toBe("be");
	await keyFn(picker.input, "Escape");
	expect(picker.input.value).toBe("Published Beta");
	expect(optionButtonsFn()).toHaveLength(0);
	expect(picker.onChangeFn).not.toHaveBeenCalled();
});

it("displays only the parent's accepted value when a choice is ignored or accepted later", async () => {
	const picker = await mountFn();
	await act(async () => picker.input.click());
	const beta = optionButtonsFn().find((option) => option.textContent === "Beta");
	if (beta === undefined) throw new Error("Missing Beta option.");
	await act(async () => beta.click());
	expect(picker.onChangeFn).toHaveBeenCalledExactlyOnceWith("beta");
	expect(picker.input.value).toBe("Alpha");
	expect(optionButtonsFn()).toHaveLength(0);
	await act(async () =>
		picker.renderFn({
			value: "beta",
		}),
	);
	expect(picker.input.value).toBe("Beta");
});

it.each([
	"Escape",
	"disable",
	"unmount",
] as const)("retires a pending query on %s before it can search or choose", async (retirement) => {
	vi.useFakeTimers();
	const searchFn = vi.fn((_query: string) => options.map(({ id }) => id));
	const picker = await mountFn({
		searchFn,
	});
	if (retirement === "Escape") await act(async () => picker.input.focus());
	await act(async () => picker.input.click());
	await typeFn(picker.input, "deferred");
	await keyFn(picker.input, "Enter");
	await act(async () => optionButtonsFn()[0]?.click());
	expect(picker.onChangeFn).not.toHaveBeenCalled();
	let nativeEscapeClears = false;
	await act(async () => {
		if (retirement === "Escape") {
			nativeEscapeClears = picker.input.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			);
		} else if (retirement === "disable") {
			picker.renderFn({
				disabled: true,
			});
		} else {
			picker.unmountFn();
		}
	});
	// A native search input clears after Escape unless the picker claims that default action.
	if (nativeEscapeClears) await typeFn(picker.input, "");
	await act(async () => vi.advanceTimersByTime(300));
	expect(searchFn.mock.calls.some(([query]) => query === "deferred")).toBe(false);
	expect(picker.onChangeFn).not.toHaveBeenCalled();
	if (retirement === "unmount") return;
	expect(picker.input.value).toBe("Alpha");
	if (retirement === "Escape") {
		await act(async () => {
			nativeEscapeClears = picker.input.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		if (nativeEscapeClears) await typeFn(picker.input, "");
		expect(picker.input.value).toBe("Alpha");
		expect(optionButtonsFn()).toHaveLength(0);
		expect(picker.onChangeFn).not.toHaveBeenCalled();
	}
	await act(async () =>
		picker.renderFn({
			disabled: false,
		}),
	);
	expect(optionButtonsFn()).toHaveLength(0);
	await act(async () => picker.input.click());
	expect(picker.input.value).toBe("");
	expect(optionButtonsFn()).toHaveLength(options.length);
});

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
