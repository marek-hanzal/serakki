// @vitest-environment jsdom
import type { z } from "zod";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

const form = vi.hoisted(
	(): {
		session: unknown;
	} => ({
		session: undefined,
	}),
);
vi.mock("~studio/item-authoring/ui/useFormSession", () => ({
	useFormSession: () => form.session,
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
import { OutcomeFields } from "~studio/production-authoring/ui/OutcomeFields";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

type ItemOutcome = Extract<
	z.infer<typeof OutcomeSchema>,
	{
		type: "item";
	}
>;

/** Renders one Item Outcome inside the Production Line of its owning Item draft. */
const mountFn = async (initial: ItemOutcome) => {
	let current: z.infer<typeof OutcomeSchema> = initial;
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const renderFn = async () => {
		form.session = {
			value: {
				uid: 102,
				title: "Producer",
				conditions: timeConditions({
					daytime: 1001,
					daytimeRuleSet: 1002,
					nighttime: 1003,
					nighttimeRuleSet: 1004,
				}).conditions,
				production: {
					lines: [
						{
							uid: 1,
							title: "",
							input: [],
							runtimeMs: 0,
							outcome: {
								type: "sequence",
								outcome: [
									current,
								],
							},
						},
					],
				},
			},
			validationIssues: [],
			submission: {
				attempt: 0,
				issues: [],
			},
			selection: {},
		};
		await act(async () =>
			root.render(
				<OutcomeFields
					path={[
						"production",
						"lines",
						0,
						"outcome",
						"outcome",
						0,
					]}
					value={current}
					onChangeFn={(value) => {
						current = value;
					}}
				/>,
			),
		);
	};
	const chooseFn = async (label: string, option: string) => {
		const trigger = container.querySelector<HTMLButtonElement>(
			`[data-action="choose ${label}"]`,
		);
		if (trigger === null) throw new Error(`Missing ${label} choice.`);
		await act(async () => trigger.click());
		const choice = document.querySelector<HTMLButtonElement>(
			`[data-action="select ${label} ${option}"]`,
		);
		if (choice === null) throw new Error(`Missing ${label} ${option} option.`);
		await act(async () => choice.click());
		await renderFn();
	};
	await renderFn();
	return {
		container,
		currentFn: () => current,
		renderFn,
		chooseFn,
		unmountFn: async () => {
			await act(async () => root.unmount());
			container.remove();
		},
	};
};

const spaceUid = 201;
const spawn: ItemOutcome = {
	subject: "item",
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

it("authors a positioned Drop in Target and restores the chosen Space for ordinary placement", async () => {
	const { container, currentFn, renderFn, chooseFn, unmountFn } = await mountFn(spawn);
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
		await chooseFn("target", "position");
		const { destination: _destination, ...positioned } = spawn;
		expect(currentFn()).toEqual({
			...positioned,
			target: {
				type: "position",
				spaceUid,
				x: 0,
				y: 0,
			},
		});

		await changeFn("Drop origin Y", "");
		await changeFn("Drop origin X", "2");
		expect(currentFn()).toMatchObject({
			target: {
				x: 2,
				y: Number.NaN,
			},
		});
		expect(OutcomeSchema.safeParse(currentFn()).success).toBe(false);

		await changeFn("Drop origin Y", "3");
		expect(currentFn()).toEqual({
			...positioned,
			target: {
				type: "position",
				spaceUid,
				x: 2,
				y: 3,
			},
		});
		expect(OutcomeSchema.safeParse(currentFn()).success).toBe(true);

		await chooseFn("target", "none");
		expect(currentFn()).toEqual(spawn);
	} finally {
		await unmountFn();
	}
});

it("keeps the Outcome's Available Condition when its Place subject changes", async () => {
	const { currentFn, chooseFn, unmountFn } = await mountFn({
		...spawn,
		available: 1001,
	});
	try {
		await chooseFn("place", "self");
		expect(currentFn()).toMatchObject({
			subject: "self",
			available: 1001,
		});
		await chooseFn("place", "item");
		expect(currentFn()).toMatchObject({
			subject: "item",
			available: 1001,
		});
	} finally {
		await unmountFn();
	}
});
