// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Deferred, Effect } from "effect";
import { expect, it, vi } from "vitest";
import { MyDocument } from "../../../web/my/src/launcher/ui/MyDocument";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";

const lifecycle = vi.hoisted(() => ({
	events: new Array<string>(),
}));
vi.mock("../../../web/my/src/launcher/ui/My", async () => {
	const { useLayoutEffect } = await import("react");
	lifecycle.events.push("import");
	return {
		My: () => {
			useLayoutEffect(() => {
				lifecycle.events.push("view");
				return () => {
					lifecycle.events.push("unmount");
				};
			}, []);
			return <p>Admitted dashboard</p>;
		},
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps mobile public and retires desktop startup before a late admission can mount", async () => {
	let desktop = false;
	const listeners = new Set<() => void>();
	vi.stubGlobal("matchMedia", () => ({
		matches: desktop,
		addEventListener: (_type: string, notifyFn: () => void) => listeners.add(notifyFn),
		removeEventListener: (_type: string, notifyFn: () => void) => listeners.delete(notifyFn),
	}));
	const pending = [
		Effect.runSync(Deferred.make<void>()),
		Effect.runSync(Deferred.make<void>()),
	];
	let started = 0;
	let admitted = 0;
	let retired = 0;
	const admissionFx = Effect.gen(function* () {
		const admission = pending[started];
		if (admission === undefined) throw new Error("Unexpected desktop startup.");
		started += 1;
		yield* Effect.acquireRelease(Effect.void, () =>
			Effect.sync(() => {
				retired += 1;
				lifecycle.events.push("retire");
			}),
		);
		yield* Deferred.await(admission);
		admitted += 1;
		return {
			user: {
				id: "player",
				email: "player@example.test",
			},
			fetchFn: fetch,
			signOutFx: Effect.void,
		};
	});
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	const resizeFn = async (next: boolean) =>
		act(async () => {
			desktop = next;
			for (const notifyFn of listeners) notifyFn();
			await new Promise((resolveFn) => setTimeout(resolveFn, 0));
		});
	try {
		await act(() =>
			root.render(
				<RouterContextProvider router={router}>
					<MyDocument admissionFx={admissionFx} />
				</RouterContextProvider>,
			),
		);
		expect(started).toBe(0);
		expect(lifecycle.events).toEqual([]);
		await resizeFn(true);
		expect(started).toBe(1);
		await resizeFn(false);
		expect(retired).toBe(1);
		const first = pending[0];
		const second = pending[1];
		if (!first || !second) throw new Error("Missing admission gates.");
		await act(async () => {
			Effect.runSync(Deferred.succeed(first, undefined));
		});
		expect(admitted).toBe(0);
		expect(lifecycle.events).toEqual([
			"retire",
		]);
		await resizeFn(true);
		expect(started).toBe(2);
		await act(async () => {
			Effect.runSync(Deferred.succeed(second, undefined));
			await new Promise((resolveFn) => setTimeout(resolveFn, 0));
		});
		expect(admitted).toBe(1);
		expect(lifecycle.events).toEqual([
			"retire",
			"import",
			"view",
		]);
	} finally {
		await act(() => root.unmount());
		element.remove();
		vi.unstubAllGlobals();
	}
	expect(retired).toBe(2);
	expect(lifecycle.events).toEqual([
		"retire",
		"import",
		"view",
		"unmount",
		"retire",
	]);
});
