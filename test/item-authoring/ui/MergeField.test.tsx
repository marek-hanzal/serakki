// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { MergeSchema } from "~/item-merge/schema/MergeSchema";

vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			templates: [
				{
					uid: "interior",
					title: "Interior",
					width: 2,
					height: 2,
					board: [],
				},
			],
		},
	}),
}));

vi.mock("~/template-authoring/ui/TemplateSelector", () => ({
	TemplateSelector: ({ onChangeFn }: { onChangeFn: (uid: string) => void }) => (
		<button
			data-template="other"
			onClick={() => onChangeFn("other")}
		>
			Select other
		</button>
	),
}));

vi.mock("~/item-authoring/ui/useFormValidationIssues", () => ({
	useFormValidationIssues: () => [],
}));

vi.mock("~/production-authoring/ui/SelectorControl", () => ({
	SelectorControl: () => createElement("span"),
}));

vi.mock("~/authoring-form/ui/StudioItemReferenceControl", () => ({
	StudioItemReferenceControl: () => createElement("span"),
}));

vi.mock("~/production-authoring/ui/OutcomeControl", () => ({
	OutcomeControl: () => createElement("span"),
}));

import { MergeField } from "~/item-authoring/ui/MergeField";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (key: string) => key,
	}),
}));

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("MergeField", () => {
	it("selects an instance-owned destination and changes its exact template without losing receiver effects", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const onChangeFn = vi.fn();
		const transport = {
			action: "space",
			effect: "replace",
			result: "replacement",
			space: 17,
		} satisfies MergeSchema.Type;
		const renderFn = async (value: MergeSchema.Type) => {
			await act(async () =>
				root.render(
					<MergeField
						merge={value}
						onChangeFn={onChangeFn}
						sourceUnitsEnabled={false}
						targetUnitsEnabled={false}
					/>,
				),
			);
		};
		await renderFn(transport);
		await act(async () =>
			container.querySelector<HTMLButtonElement>('button[data-ui-value="space"]')!.click(),
		);
		await act(async () =>
			document
				.querySelector<HTMLButtonElement>(
					'button[data-ui="ActionMenuOption"][data-ui-id="inventory"]',
				)!
				.click(),
		);
		const inventory = {
			...transport,
			space: {
				type: "inventory" as const,
				templateUid: "interior",
			},
		};
		expect(onChangeFn).toHaveBeenLastCalledWith(inventory);
		await renderFn(inventory);
		await act(async () =>
			container.querySelector<HTMLButtonElement>('button[data-template="other"]')!.click(),
		);
		expect(onChangeFn).toHaveBeenLastCalledWith({
			...inventory,
			space: {
				type: "inventory",
				templateUid: "other",
			},
		});
	});

	it("retains replacement effect and result when transport changes into an Item action", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const onChangeFn = vi.fn();
		const transport = {
			action: "space",
			space: 17,
			effect: "replace",
			result: "replacement",
		} satisfies MergeSchema.Type;
		await act(async () =>
			root.render(
				<MergeField
					merge={transport}
					onChangeFn={onChangeFn}
					sourceUnitsEnabled={false}
					targetUnitsEnabled={false}
				/>,
			),
		);
		await act(async () =>
			container.querySelector<HTMLButtonElement>('button[data-ui-value="consume"]')!.click(),
		);
		expect(onChangeFn).toHaveBeenCalledWith({
			action: "consume",
			target: {
				type: "item",
				itemUid: "",
			},
			effect: "replace",
			result: "replacement",
			outcome: undefined,
		});
	});
});
