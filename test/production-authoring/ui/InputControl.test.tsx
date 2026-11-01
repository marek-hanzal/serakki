// @vitest-environment jsdom
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";

import { act, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";

const state = vi.hoisted(
	(): {
		items: Record<string, ItemSchema.Type>;
	} => ({
		items: {},
	}),
);

vi.mock("~/authoring-session/ui/useStudioProject", () => {
	const useStudioProject = () =>
		useMemo(
			() =>
				({
					resources: [],
					config: prepareGameConfigFn({
						...studioTestConfig,
						items: state.items,
					}),
				}) as const,
			[
				state.items,
			],
		);
	return {
		useStudioProject,
	};
});
vi.mock("~/authoring-session/ui/useStudioProjectSearch", () => {
	const useStudioProject = () =>
		useMemo(
			() =>
				({
					resources: [],
					config: prepareGameConfigFn({
						...studioTestConfig,
						items: state.items,
					}),
				}) as const,
			[
				state.items,
			],
		);
	return {
		useStudioProjectSearch: () => useTestStudioProjectSearch(useStudioProject()),
	};
});

vi.mock("~/authoring-form/ui/StudioItemSearchThumbnail", () => ({
	StudioItemSearchThumbnail: () => null,
}));

vi.mock("~/production-authoring/ui/SelectorControl", () => ({
	SelectorControl: () => null,
}));

import { InputControl } from "~/production-authoring/ui/InputControl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

beforeEach(() => {
	state.items = {};
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const createContainer = () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	return {
		container,
		root,
	};
};

const renderInput = async (
	root: ReturnType<typeof createRoot>,
	input: MaterialSchema.Type,
	onChangeFn: (input: MaterialSchema.Type) => void = () => undefined,
) => {
	await act(async () => {
		root.render(
			<InputControl
				input={input}
				onChangeFn={onChangeFn}
			/>,
		);
	});
};

const changeInput = async (input: HTMLInputElement, value: string) => {
	const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
	if (valueSetter === undefined) throw new Error("Expected native input value setter.");
	await act(async () => {
		valueSetter.call(input, value);
		input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};

describe("InputControl", () => {
	it("keeps material quantity bounds ordered when either bound crosses the other", async () => {
		const { container, root } = createContainer();
		const onChangeFn = vi.fn();
		await renderInput(
			root,
			{
				type: "materials",
				mode: "consume",
				quantity: {
					min: 5,
					max: 10,
				},
				query: {
					distance: "far",
					selector: {
						type: "item",
						itemUid: "stone",
					},
				},
			},
			onChangeFn,
		);
		const bounds = container.querySelectorAll<HTMLInputElement>('input[type="number"]');
		if (bounds.length < 2) throw new Error("Expected material quantity bounds.");

		await changeInput(bounds[0], "12");
		expect(onChangeFn).toHaveBeenLastCalledWith(
			expect.objectContaining({
				quantity: {
					min: 12,
					max: 12,
				},
			}),
		);

		await changeInput(bounds[1], "3");
		expect(onChangeFn).toHaveBeenLastCalledWith(
			expect.objectContaining({
				quantity: {
					min: 3,
					max: 3,
				},
			}),
		);
	});
});
