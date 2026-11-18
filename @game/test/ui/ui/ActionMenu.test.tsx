// @vitest-environment jsdom

import { act } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";
import { ActionMenu } from "~/ui/ui/ActionMenu";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const mountFn = async (options: readonly ActionMenuOption[]) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const renderFn = (current: readonly ActionMenuOption[]) =>
		root.render(
			<ActionMenu
				options={current}
				renderTriggerFn={(props) => <button {...props}>Actions</button>}
			/>,
		);
	await act(async () => renderFn(options));
	const trigger = container.querySelector("button");
	if (trigger === null) throw new Error("Missing menu trigger.");
	return {
		root,
		renderFn,
		trigger,
	};
};

it.each([
	"replace callback",
	"unmount",
] as const)("rejects an already queued action when its composed icon causes %s", async (change) => {
	const oldFn = vi.fn();
	const currentFn = vi.fn();
	let publishFn = () => {};
	const retained = {
		id: "keep",
		label: "Keep",
		description: "Still available",
		icon: null,
		onSelectFn: currentFn,
	};
	const target = {
		id: "write",
		label: "Write",
		description: "Write draft",
		onSelectFn: oldFn,
		icon: (
			<span
				data-publish
				onClick={() => flushSync(publishFn)}
			>
				Publish
			</span>
		),
	};
	const menu = await mountFn([
		retained,
		target,
	]);
	await act(async () => menu.trigger.click());
	publishFn = () =>
		change === "unmount"
			? menu.root.render(null)
			: menu.renderFn([
					retained,
					{
						...target,
						icon: null,
						onSelectFn: currentFn,
					},
				]);
	const icon = document.querySelector<HTMLElement>("[data-publish]");
	if (icon === null) throw new Error("Missing composed action icon.");
	// Both bubble handlers are already queued before the icon publishes the new actions.
	await act(async () => icon.click());
	expect(oldFn).not.toHaveBeenCalled();
	expect(currentFn).not.toHaveBeenCalled();
	if (change === "unmount") {
		expect(document.querySelector('[data-ui="ActionMenu"]')).toBeNull();
		return;
	}
	const keep = document.querySelector<HTMLButtonElement>('[data-ui-id="keep"]');
	if (keep === null) throw new Error("Missing retained action.");
	await act(async () => keep.click());
	expect(currentFn).toHaveBeenCalledOnce();
	expect(document.querySelector('[data-ui="ActionMenu"]')).toBeNull();
});

it("requires a fresh activation press to choose while arrow keys can repeat", async () => {
	const activationKey = "Enter";
	const chooseFirstFn = vi.fn();
	const chooseSecondFn = vi.fn();
	const { trigger } = await mountFn([
		{
			id: "first",
			label: "First",
			description: "",
			icon: null,
			onSelectFn: chooseFirstFn,
		},
		{
			id: "second",
			label: "Second",
			description: "",
			icon: null,
			onSelectFn: chooseSecondFn,
		},
	]);
	const pressKeyFn = async (key: string, repeat = false) => {
		const event = new KeyboardEvent("keydown", {
			key,
			repeat,
			bubbles: true,
			cancelable: true,
		});
		await act(async () => trigger.dispatchEvent(event));
		return event.defaultPrevented;
	};

	await act(async () => trigger.focus());
	await pressKeyFn(activationKey);
	expect(document.querySelector('[data-ui="ActionMenu"]')).not.toBeNull();
	expect(await pressKeyFn(activationKey, true)).toBe(true);
	expect(chooseFirstFn).not.toHaveBeenCalled();
	expect(chooseSecondFn).not.toHaveBeenCalled();
	expect(document.querySelector('[data-ui="ActionMenu"]')).not.toBeNull();

	await pressKeyFn("ArrowDown");
	expect(document.querySelector('[data-ui-id="second"][data-ui-active="true"]')).not.toBeNull();
	await pressKeyFn("ArrowDown", true);
	await pressKeyFn(activationKey);
	expect(chooseFirstFn).toHaveBeenCalledOnce();
	expect(chooseSecondFn).not.toHaveBeenCalled();
	expect(document.querySelector('[data-ui="ActionMenu"]')).toBeNull();
});
