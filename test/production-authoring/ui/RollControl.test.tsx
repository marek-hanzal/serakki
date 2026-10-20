// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ChanceRollSchema } from "~/outcome/schema/ChanceRollSchema";

vi.mock("~/item-authoring/ui/useFormValidationIssues", () => ({
	useFormValidationIssues: () => [],
}));
vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (text: string) => text,
	}),
}));
vi.mock("~/translation/ui/Mx", () => ({
	Mx: () => null,
}));
vi.mock("~/production-authoring/ui/OutcomeList", () => ({
	OutcomeList: () => null,
}));

import { RollControl } from "~/production-authoring/ui/RollControl";

Object.assign(globalThis, {
	IS_REACT_ACT_ENVIRONMENT: true,
});

it("preserves a fractional percent when authoring a rare outcome roll", async () => {
	const percent = 0.125;
	const initial = ChanceRollSchema.parse({
		type: "chance",
		chance: 0.5,
		outcome: [
			{
				type: "space",
				space: 1,
				rules: [],
			},
		],
	});
	const onChangeFn = vi.fn();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		await act(async () =>
			root.render(
				<RollControl
					value={initial}
					onChangeFn={onChangeFn}
				/>,
			),
		);
		const input = container.querySelector<HTMLInputElement>('input[type="number"]');
		if (input === null) throw new Error("Missing chance percentage control.");
		const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
		if (setter === undefined) throw new Error("Missing native input value setter.");
		await act(async () => {
			setter.call(input, String(percent));
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		const edited = ChanceRollSchema.parse(onChangeFn.mock.lastCall?.[0]);
		expect(edited.chance).toBe(percent / 100);
		expect(edited.outcome).toEqual(initial.outcome);
		await act(async () =>
			root.render(
				<RollControl
					value={edited}
					onChangeFn={onChangeFn}
				/>,
			),
		);
		expect(input.value).toBe(String(percent));
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
