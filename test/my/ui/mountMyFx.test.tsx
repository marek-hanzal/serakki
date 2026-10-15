// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MyDocument } from "../../../web/my/src/launcher/ui/MyDocument";
import { mountMyFx } from "../../../web/my/src/launcher/ui/mountMyFx";

const lifecycle = vi.hoisted(() => {
	const events: string[] = [];
	return {
		events,
	};
});
vi.mock("@tanstack/react-router", async (importOriginal) => {
	const original = await importOriginal<typeof import("@tanstack/react-router")>();
	return {
		...original,
		createHashHistory: (...args: Parameters<typeof original.createHashHistory>) => {
			const history = original.createHashHistory(...args);
			return {
				...history,
				destroy: () => {
					lifecycle.events.push("history");
					history.destroy();
				},
			};
		},
	};
});
vi.mock("../../../web/my/src/launcher/ui/My", async () => {
	const { createElement, useLayoutEffect } = await import("react");
	const { Outlet } = await import("@tanstack/react-router");
	return {
		My: () => {
			useLayoutEffect(() => {
				lifecycle.events.push("mounted");
				return () => {
					lifecycle.events.push("view");
				};
			}, []);
			return createElement(Outlet);
		},
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("joins the real React view cleanup before destroying history on viewport retirement and document unmount", async () => {
	let desktop = true;
	const listeners = new Set<() => void>();
	vi.stubGlobal("matchMedia", () => ({
		matches: desktop,
		addEventListener: (_type: string, notifyFn: () => void) => listeners.add(notifyFn),
		removeEventListener: (_type: string, notifyFn: () => void) => listeners.delete(notifyFn),
	}));
	vi.stubGlobal(
		"fetch",
		vi.fn<typeof fetch>(async () =>
			Response.json({
				id: "player",
				email: "player@example.test",
			}),
		),
	);
	const errorFn = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const mountFx = (target: HTMLElement) =>
		mountMyFx({
			element: target,
			apiUrl: "https://api.example.test/api",
			myUrl: "https://my.example.test",
		});
	const flushFn = () => new Promise((resolveFn) => setTimeout(resolveFn, 0));
	try {
		await act(async () => {
			root.render(<MyDocument mountFx={mountFx} />);
			await flushFn();
		});
		expect(lifecycle.events).toEqual([
			"mounted",
		]);
		await act(async () => {
			desktop = false;
			for (const notifyFn of listeners) notifyFn();
			await flushFn();
		});
		expect(lifecycle.events).toEqual([
			"mounted",
			"view",
			"history",
		]);
		await act(async () => {
			desktop = true;
			for (const notifyFn of listeners) notifyFn();
			await flushFn();
		});
		expect(lifecycle.events.at(-1)).toBe("mounted");
		await act(async () => {
			root.unmount();
			await flushFn();
		});
		expect(lifecycle.events).toEqual([
			"mounted",
			"view",
			"history",
			"mounted",
			"view",
			"history",
		]);
		expect(errorFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			root.unmount();
			await flushFn();
		});
		element.remove();
		errorFn.mockRestore();
		vi.unstubAllGlobals();
	}
});
