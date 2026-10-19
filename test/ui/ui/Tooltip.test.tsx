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

it("publishes current help while open without taking ownership of the trigger's accepted action", async () => {
	const completion = Promise.withResolvers<void>();
	const settledFn = vi.fn();
	const actionFn = vi.fn(async () => {
		await completion.promise;
		settledFn();
	});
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
	expect(settledFn).not.toHaveBeenCalled();
	await act(async () => root.render(null));
	expect(document.querySelector("[data-help]")).toBeNull();
	await act(async () => completion.resolve());
	expect(settledFn).toHaveBeenCalledOnce();
});

it("moves an open tooltip to the current trigger and retires the old trigger's native hover listeners", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const renderFn = (replacement: boolean) =>
		root.render(
			<Tooltip
				content={
					<span data-help>{replacement ? "Current source" : "Original source"}</span>
				}
			>
				{replacement ? (
					<span key="replacement">Disabled control wrapper</span>
				) : (
					<button key="original">Control</button>
				)}
			</Tooltip>,
		);
	await act(async () => renderFn(false));
	const original = container.querySelector("button");
	if (original === null) throw new Error("Missing original trigger.");
	await act(async () => original.dispatchEvent(new MouseEvent("mouseenter")));
	expect(document.querySelector("[data-help]")?.textContent).toBe("Original source");
	await act(async () => renderFn(true));
	const current = container.querySelector("span");
	if (current === null) throw new Error("Missing replacement trigger.");
	expect(original.isConnected).toBe(false);
	expect(document.querySelector("[data-help]")?.textContent).toBe("Current source");
	await act(async () => original.dispatchEvent(new MouseEvent("mouseleave")));
	expect(document.querySelector("[data-help]")?.textContent).toBe("Current source");
	await act(async () => current.dispatchEvent(new MouseEvent("mouseleave")));
	expect(document.querySelector("[data-help]")).toBeNull();
	await act(async () => original.dispatchEvent(new MouseEvent("mouseenter")));
	expect(document.querySelector("[data-help]")).toBeNull();
	await act(async () => current.dispatchEvent(new MouseEvent("mouseenter")));
	expect(document.querySelector("[data-help]")?.textContent).toBe("Current source");
	await act(async () => root.render(null));
	expect(document.querySelector("[data-help]")).toBeNull();
	await act(async () => current.dispatchEvent(new MouseEvent("mouseenter")));
	expect(document.querySelector("[data-help]")).toBeNull();
});
