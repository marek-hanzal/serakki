// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { Tooltip } from "~/ui/ui/Tooltip";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

it("updates open help while retaining the trigger click handler", async () => {
	const actionFn = vi.fn();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const renderFn = (content: string) =>
		root.render(
			<Tooltip content={<span data-help>{content}</span>}>
				<button onClick={actionFn}>Save</button>
			</Tooltip>,
		);
	await act(async () => renderFn("Original job"));
	const trigger = container.querySelector("button");
	if (trigger === null) throw new Error("Missing trigger.");
	await act(async () => trigger.dispatchEvent(new MouseEvent("mouseenter")));
	expect(document.querySelector("[data-help]")?.textContent).toBe("Original job");
	await act(async () => renderFn("Current job"));
	expect(document.querySelector("[data-help]")?.textContent).toBe("Current job");
	await act(async () => trigger.click());
	expect(actionFn).toHaveBeenCalledOnce();
	await act(async () => root.render(null));
	expect(document.querySelector("[data-help]")).toBeNull();
});
