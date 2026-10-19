// @vitest-environment jsdom

import { act } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ActionMenu } from "~/ui/ui/ActionMenu";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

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
	await act(async () => trigger.click());
	return {
		root,
		renderFn,
		trigger,
	};
};

it("uses the current enabled action after the open menu's actions are replaced", async () => {
	const oldFn = vi.fn();
	const currentFn = vi.fn();
	const original = {
		id: "write",
		label: "Write",
		description: "Write draft",
		icon: null,
		onSelectFn: oldFn,
	};
	const menu = await mountFn([
		original,
	]);
	const oldButton = document.querySelector<HTMLButtonElement>('[data-ui="ActionMenuOption"]');
	if (oldButton === null) throw new Error("Missing write action.");
	await act(async () =>
		menu.renderFn([
			{
				...original,
				disabled: true,
				onSelectFn: currentFn,
			},
		]),
	);
	await act(async () => oldButton.click());
	expect(oldFn).not.toHaveBeenCalled();
	expect(currentFn).not.toHaveBeenCalled();
	await act(async () => menu.renderFn([]));
	await act(async () => oldButton.click());
	expect(currentFn).not.toHaveBeenCalled();
	await act(async () =>
		menu.renderFn([
			{
				...original,
				onSelectFn: currentFn,
			},
		]),
	);
	const currentButton = document.querySelector<HTMLButtonElement>('[data-ui="ActionMenuOption"]');
	if (currentButton === null) throw new Error("Missing current write action.");
	await act(async () => currentButton.click());
	expect(oldFn).not.toHaveBeenCalled();
	expect(currentFn).toHaveBeenCalledOnce();
	expect(document.querySelector('[data-ui="ActionMenu"]')).toBeNull();
});

it.each([
	"remove",
	"disable",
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
	publishFn = () =>
		change === "unmount"
			? menu.root.render(null)
			: menu.renderFn([
					retained,
					...(change === "remove"
						? []
						: [
								{
									...target,
									disabled: change === "disable",
									icon: null,
									onSelectFn: currentFn,
								},
							]),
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

it("leaves accepted asynchronous settlement with the action owner after the menu unmounts", async () => {
	const completion = Promise.withResolvers<void>();
	const settledFn = vi.fn();
	const actionFn = vi.fn(async () => {
		await completion.promise;
		settledFn();
	});
	const menu = await mountFn([
		{
			id: "save",
			label: "Save",
			description: "Save draft",
			icon: null,
			onSelectFn: actionFn,
		},
	]);
	const button = document.querySelector<HTMLButtonElement>('[data-ui="ActionMenuOption"]');
	if (button === null) throw new Error("Missing save action.");
	await act(async () => button.click());
	expect(actionFn).toHaveBeenCalledOnce();
	expect(settledFn).not.toHaveBeenCalled();
	expect(document.querySelector('[data-ui="ActionMenu"]')).toBeNull();
	await act(async () => menu.trigger.click());
	await act(async () => menu.root.render(null));
	expect(document.querySelector('[data-ui="ActionMenu"]')).toBeNull();
	await act(async () => button.click());
	expect(actionFn).toHaveBeenCalledOnce();
	await act(async () => completion.resolve());
	expect(settledFn).toHaveBeenCalledOnce();
});
