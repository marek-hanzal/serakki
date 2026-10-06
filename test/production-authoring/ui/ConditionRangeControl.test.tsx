// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { RangeSchema } from "~/production-condition/schema/RangeSchema";

vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (text: string) => text,
	}),
}));

import { ConditionRangeControl } from "~/production-authoring/ui/ConditionRangeControl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("removes bounds instead of turning cleared inputs into zero and can recover from an empty draft", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const onChangeFn = vi.fn<(value: RangeSchema.Type) => void>();
	const initial = RangeSchema.parse({
		type: "range",
		min: 2,
		max: 10,
		query: {
			distance: "far",
			selector: {
				type: "item",
				itemUid: "apple",
			},
		},
	});
	const renderFn = async (value: RangeSchema.Type) =>
		act(async () =>
			root.render(
				<ConditionRangeControl
					value={value}
					onChangeFn={onChangeFn}
				/>,
			),
		);
	const clearFn = async (index: number) => {
		const clear = container.querySelectorAll<HTMLButtonElement>('button[title="Clear"]')[index];
		if (clear === undefined) throw new Error("Missing count-bound clear button.");
		await act(async () => clear.click());
	};
	try {
		await renderFn(initial);
		await clearFn(1);
		const minimumOnly = onChangeFn.mock.lastCall![0];
		expect(minimumOnly).toEqual({
			type: "range",
			query: initial.query,
			min: 2,
		});
		expect(initial.max).toBe(10);
		await renderFn(minimumOnly);
		await clearFn(0);
		const empty = onChangeFn.mock.lastCall![0];
		expect(empty).toEqual({
			type: "range",
			query: initial.query,
		});
		await renderFn(empty);
		const maximum = container.querySelectorAll<HTMLInputElement>('input[type="number"]')[1];
		const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
		if (maximum === undefined || setValue === undefined)
			throw new Error("Missing maximum count input.");
		await act(async () => {
			setValue.call(maximum, "0");
			maximum.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		const maximumOnly = onChangeFn.mock.lastCall![0];
		expect(maximumOnly).toMatchObject({
			type: "range",
			query: initial.query,
			max: 0,
		});
		expect(maximumOnly.min).toBeUndefined();
		await renderFn(maximumOnly);
		await clearFn(1);
		expect(onChangeFn.mock.lastCall![0]).toEqual(empty);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
