// @vitest-environment jsdom
import type { z } from "zod";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

vi.mock("~studio/item-authoring/ui/useFormValidationIssues", () => ({
	useFormValidationIssues: () => [],
}));

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			spaces: [],
		},
	}),
}));
vi.mock("~studio/authoring-form/ui/StudioItemReferenceControl", () => ({
	StudioItemReferenceControl: () => null,
}));
vi.mock("~studio/production-authoring/ui/QuantityControl", () => ({
	QuantityControl: () => null,
}));
vi.mock("~studio/condition/ui/ConditionControl", () => ({
	ConditionControl: () => null,
}));

import { timeConditions } from "~test/condition/support/timeConditions";
import { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";
import { OutcomeFields } from "~studio/production-authoring/ui/OutcomeFields";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("authors a positioned Drop in Target and restores the chosen Space for ordinary placement", async () => {
	const spaceUid = 201;
	const initial: Extract<
		z.infer<typeof OutcomeSchema>,
		{
			type: "item";
		}
	> = {
		subject: "item" as const,
		type: "item",
		itemUid: 101,
		placement: "drop",
		destination: {
			type: "space",
			spaceUid,
		},
		quantity: {
			min: 1,
			max: 1,
		},
	};
	let current: z.infer<typeof OutcomeSchema> = initial;
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const renderFn = async () =>
		act(async () =>
			root.render(
				<LineAuthoringContext
					value={{
						definitions: {
							uid: 102,
							conditions: timeConditions({
								daytime: 1001,
								daytimeRuleSet: 1002,
								nighttime: 1003,
								nighttimeRuleSet: 1004,
							}).conditions,
						},
						values: current,
						validationIssues: [],
						submission: {
							attempt: 0,
							issues: [],
						},
						selection: {},
					}}
				>
					<OutcomeFields
						value={current}
						onChangeFn={(value) => {
							current = value;
						}}
					/>
				</LineAuthoringContext>,
			),
		);
	const readInputFn = (label: string) => {
		const input = Array.from(container.querySelectorAll<HTMLInputElement>("input")).find(
			(input) =>
				input.closest('[data-ui="StudioValueField"]')?.textContent?.startsWith(label),
		);
		if (input === undefined) throw new Error(`Missing ${label} input.`);
		return input;
	};
	const changeFn = async (label: string, value: string) => {
		const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
		if (setter === undefined) throw new Error("Missing native input value setter.");
		await act(async () => {
			const input = readInputFn(label);
			setter.call(input, value);
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		await renderFn();
	};
	const chooseTargetFn = async (target: "position" | "none") => {
		const trigger = container.querySelector<HTMLButtonElement>('[data-action="choose target"]');
		if (trigger === null) throw new Error("Missing Target choice.");
		await act(async () => trigger.click());
		const option = document.querySelector<HTMLButtonElement>(
			`[data-action="select target ${target}"]`,
		);
		if (option === null) throw new Error(`Missing ${target} Target option.`);
		await act(async () => option.click());
		await renderFn();
	};
	try {
		await renderFn();
		await chooseTargetFn("position");
		const { destination: _destination, ...spawn } = initial;
		expect(current).toEqual({
			...spawn,
			target: {
				type: "position",
				spaceUid,
				x: 0,
				y: 0,
			},
		});

		await changeFn("Drop origin Y", "");
		await changeFn("Drop origin X", "2");
		expect(current).toMatchObject({
			target: {
				x: 2,
				y: Number.NaN,
			},
		});
		expect(OutcomeSchema.safeParse(current).success).toBe(false);

		await changeFn("Drop origin Y", "3");
		expect(current).toEqual({
			...spawn,
			target: {
				type: "position",
				spaceUid,
				x: 2,
				y: 3,
			},
		});
		expect(OutcomeSchema.safeParse(current).success).toBe(true);

		await chooseTargetFn("none");
		expect(current).toEqual(initial);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
