// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";

vi.mock("~/item-authoring/ui/useFormValidationIssues", () => ({
	useFormValidationIssues: () => [],
}));

vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			spaces: [],
		},
	}),
}));
vi.mock("~/authoring-form/ui/StudioItemReferenceControl", () => ({
	StudioItemReferenceControl: () => null,
}));
vi.mock("~/production-authoring/ui/QuantityControl", () => ({
	QuantityControl: () => null,
}));
vi.mock("~/condition/ui/ConditionControl", () => ({
	ConditionControl: () => null,
}));

import { constantConditions } from "~test/condition/support/constantConditions";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { OutcomeFields } from "~/production-authoring/ui/OutcomeFields";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retains partial origin edits until both coordinates validate and removes the origin with its target space", async () => {
	const initial: ItemOutcomeSchema.Type = {
		subject: "item" as const,
		type: "item",
		itemUid: "ore",
		placement: "drop",
		destination: {
			type: "space",
			spaceUid: "room-4",
		},
		quantity: {
			min: 1,
			max: 1,
		},
		enable: "condition:always",
		disable: "condition:never",
	};
	let current: OutcomeSchema.Type = initial;
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const renderFn = async () =>
		act(async () =>
			root.render(
				<LineAuthoringContext
					value={{
						definitions: {
							uid: "author",
							ruleSets: constantConditions.ruleSets,
							conditions: constantConditions.conditions,
						},
						values: current,
						validationIssues: [],
						submissionAttempts: 0,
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
	try {
		await renderFn();
		await changeFn("Drop origin X", "2");
		expect(current).toMatchObject({
			position: {
				x: 2,
				y: Number.NaN,
			},
		});
		await changeFn("Drop origin Y", "3");
		expect(current).toEqual({
			...initial,
			position: {
				x: 2,
				y: 3,
			},
		});

		await changeFn("Drop origin X", "");
		expect(current).toMatchObject({
			position: {
				x: Number.NaN,
				y: 3,
			},
		});
		await changeFn("Drop origin Y", "");
		expect(current).toEqual(initial);

		await changeFn("Drop origin X", "0");
		await changeFn("Drop origin Y", "0");
		const destination = container.querySelector<HTMLButtonElement>(
			'[data-action="choose destination"]',
		);
		if (destination === null) throw new Error("Missing Destination choice.");
		await act(async () => destination.click());
		const anchor = document.querySelector<HTMLButtonElement>(
			'[data-action="select destination origin"]',
		);
		if (anchor === null) throw new Error("Missing Placement anchor choice.");
		await act(async () => anchor.click());
		const { destination: _space, ...withoutTarget } = initial;
		expect(current).toEqual(withoutTarget);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
