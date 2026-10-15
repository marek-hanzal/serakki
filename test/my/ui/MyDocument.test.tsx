// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Deferred, Effect } from "effect";
import { expect, it, vi } from "vitest";
import { MyDocument } from "../../../web/my/src/launcher/ui/MyDocument";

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
	const mountFx = vi.fn(() =>
		Effect.scoped(
			Effect.gen(function* () {
				const admission = pending[started];
				if (admission === undefined) throw new Error("Unexpected desktop startup.");
				started += 1;
				yield* Effect.acquireRelease(Effect.void, () =>
					Effect.sync(() => {
						retired += 1;
					}),
				);
				yield* Deferred.await(admission);
				admitted += 1;
				yield* Effect.never;
			}),
		),
	);
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const resizeFn = async (next: boolean) =>
		act(async () => {
			desktop = next;
			for (const notifyFn of listeners) notifyFn();
			await new Promise((resolveFn) => setTimeout(resolveFn, 0));
		});
	try {
		await act(() => root.render(<MyDocument mountFx={mountFx} />));
		expect(mountFx).not.toHaveBeenCalled();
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
		await resizeFn(true);
		expect(started).toBe(2);
		await act(async () => {
			Effect.runSync(Deferred.succeed(second, undefined));
		});
		expect(admitted).toBe(1);
	} finally {
		await act(() => root.unmount());
		element.remove();
		vi.unstubAllGlobals();
	}
	expect(retired).toBe(2);
});
