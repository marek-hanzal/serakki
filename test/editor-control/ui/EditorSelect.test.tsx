// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EditorSelect } from "~/editor-control/ui/EditorSelect";
import type { useEditorSelectController } from "~/editor-control/ui/useEditorSelectController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("EditorSelect", () => {
	it("applies changed option admission while open and retires the menu on unmount", async () => {
		const onChange = vi.fn();
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const renderFn = (disabled: boolean) =>
			act(async () => {
				root.render(
					<EditorSelect
						label="Version"
						onChangeFn={onChange}
						options={[
							{
								label: "Working copy",
								value: "current",
							},
							{
								disabled,
								label: "Old game version",
								value: "old",
							},
						]}
						value="current"
					/>,
				);
			});
		await renderFn(false);

		const trigger = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorSelectTrigger"]',
		);
		if (trigger === null) throw new Error("Missing editor select trigger.");
		await act(async () => trigger.click());
		const disabledOption = Array.from(
			document.querySelectorAll<HTMLButtonElement>('[data-ui="EditorSelectOption"]'),
		).find((option) => option.textContent?.includes("Old game version"));
		if (disabledOption === undefined) throw new Error("Missing disabled editor select option.");

		expect(disabledOption.disabled).toBe(false);
		await renderFn(true);
		expect(disabledOption.disabled).toBe(true);
		await act(async () => disabledOption.click());
		expect(onChange).not.toHaveBeenCalled();
		await renderFn(false);
		await act(async () => disabledOption.click());
		expect(onChange).toHaveBeenCalledExactlyOnceWith("old");
		expect(document.querySelector('[data-ui="EditorSelectMenu"]')).toBeNull();
		await act(async () => trigger.click());
		expect(document.querySelector('[data-ui="EditorSelectMenu"]')).not.toBeNull();
		await act(async () => root.render(null));
		expect(document.querySelector('[data-ui="EditorSelectMenu"]')).toBeNull();
		await act(async () => disabledOption.click());
		expect(onChange).toHaveBeenCalledOnce();
	});

	it("projects changed options and controlled value without mirroring ignored choices or selecting a fallback", async () => {
		const oldChangeFn = vi.fn();
		const newChangeFn = vi.fn();
		const options = [
			{
				label: "Alpha",
				value: "alpha",
			},
			{
				label: "Beta",
				value: "beta",
			},
		];
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const renderFn = (
			currentOptions: readonly useEditorSelectController.Option<string>[],
			value = "alpha",
			onChangeFn = oldChangeFn,
		) =>
			act(async () =>
				root.render(
					<EditorSelect
						label="Connection type"
						options={currentOptions}
						value={value}
						onChangeFn={onChangeFn}
					/>,
				),
			);
		await renderFn(options);
		const trigger = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorSelectTrigger"]',
		);
		if (trigger === null) throw new Error("Missing select trigger.");
		await act(async () => trigger.click());
		const beta = document.querySelectorAll<HTMLButtonElement>(
			'[data-ui="EditorSelectOption"]',
		)[1];
		if (beta === undefined) throw new Error("Missing Beta option.");
		await act(async () => beta.click());
		expect(oldChangeFn).toHaveBeenCalledExactlyOnceWith("beta");
		expect(trigger.textContent).toBe("Alpha");
		expect(document.querySelector('[data-ui="EditorSelectMenu"]')).toBeNull();

		await renderFn(
			[
				{
					label: "Published Alpha",
					trailingLabel: "3",
					value: "alpha",
				},
			],
			"alpha",
			newChangeFn,
		);
		expect(trigger.textContent).toBe("Published Alpha3");
		await act(async () => trigger.click());
		await renderFn([], "alpha", newChangeFn);
		expect(trigger.textContent).toBe("alpha");
		expect(document.querySelectorAll('[data-ui="EditorSelectOption"]')).toHaveLength(0);
		expect(newChangeFn).not.toHaveBeenCalled();
		await act(async () => beta.click());
		expect(oldChangeFn).toHaveBeenCalledOnce();
		expect(newChangeFn).not.toHaveBeenCalled();

		const replacement = [
			{
				label: "Gamma",
				value: "gamma",
			},
		];
		await renderFn(replacement, "alpha", newChangeFn);
		const gamma = document.querySelector<HTMLButtonElement>('[data-ui="EditorSelectOption"]');
		if (gamma === null) throw new Error("Missing current Gamma option.");
		await act(async () => gamma.click());
		expect(newChangeFn).toHaveBeenCalledExactlyOnceWith("gamma");
		expect(trigger.textContent).toBe("alpha");
		await renderFn(replacement, "gamma", newChangeFn);
		expect(trigger.textContent).toBe("Gamma");
		expect(newChangeFn).toHaveBeenCalledOnce();
	});
});
