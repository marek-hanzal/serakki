// @vitest-environment jsdom
import { act } from "react";
import { Deferred, Effect, Fiber, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted<{
	events: string[];
	scope?: Scope.Closeable;
	retirementFx?: Effect.Effect<void, unknown>;
	installed: boolean;
	recoveries: unknown[];
	registries: unknown[];
	hydrationDefect?: Error;
}>(() => ({
	events: [],
	installed: false,
	recoveries: [],
	registries: [],
}));
vi.mock("@tanstack/react-start", () => ({
	getRouterInstance: async () => ({
		options: {
			context: {
				documentRetirementFx: state.retirementFx,
			},
		},
	}),
}));
vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	return {
		RendererRuntime: {
			isInstalledFn: () => state.installed,
			disposeEffect: Effect.sync(() => state.events.push("dispose-host")),
		},
	};
});
vi.mock("@tanstack/react-start/client", async () => {
	const { RegistryContext } = await import("@effect/atom-react");
	const { useContext } = await import("react");
	return {
		StartClient: () => {
			state.registries.push(useContext(RegistryContext));
			return (
				<html lang="en">
					<head />
					<body>
						<main>Start document probe</main>
					</body>
				</html>
			);
		},
	};
});
vi.mock("react-dom/client", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("react-dom/client")>();
	return {
		...original,
		hydrateRoot: (...args: Parameters<typeof original.hydrateRoot>) => {
			if (state.hydrationDefect) throw state.hydrationDefect;
			state.events.push("root");
			const root = original.hydrateRoot(args[0], args[1], {
				onRecoverableError: (cause) => state.recoveries.push(cause),
			});
			const unmountFn = root.unmount.bind(root);
			root.unmount = () => {
				state.events.push("unmount");
				unmountFn();
			};
			return root;
		},
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const discardFn = () =>
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
beforeEach(() => {
	vi.resetModules();
	state.events.length = 0;
	state.recoveries.length = 0;
	state.registries.length = 0;
	state.installed = false;
	state.hydrationDefect = undefined;
	state.scope = Scope.makeUnsafe();
	document.documentElement.lang = "en";
	document.documentElement.innerHTML =
		"<head></head><body><main>Start document probe</main></body>";
});
afterEach(async () => {
	await act(async () => {
		discardFn();
		await Promise.resolve();
	});
});

const observeRegistryFn = async () => {
	const { disposeRendererDocumentFx } = await import(
		"~/application-runtime/fx/disposeRendererDocumentFx"
	);
	if (!state.scope) throw new Error("Missing document Scope.");
	state.retirementFx = Effect.runSync(
		Effect.cached(Effect.forkDetach(disposeRendererDocumentFx(state.scope))),
	).pipe(Effect.flatMap(Fiber.join));
	const { RendererAtomRegistry } = await import(
		"~/application-runtime/atom/RendererAtomRegistry"
	);
	const originalFn = RendererAtomRegistry.dispose.bind(RendererAtomRegistry);
	const disposeFn = vi.spyOn(RendererAtomRegistry, "dispose");
	disposeFn.mockImplementation(() => {
		state.events.push("dispose-registry");
		originalFn();
	});
	return {
		registry: RendererAtomRegistry,
		disposeFn,
	};
};

it("hydrates a public document with the canonical registry, retains bfcache and discards without selecting a product host", async () => {
	const { registry, disposeFn } = await observeRegistryFn();
	await act(async () => {
		await import("~/client");
		await vi.waitFor(() => expect(state.events).toContain("root"));
	});
	expect(state.recoveries).toEqual([]);
	expect(state.registries.length).toBeGreaterThan(0);
	expect(state.registries.every((current) => current === registry)).toBe(true);
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: true,
		}),
	);
	await Promise.resolve();
	expect(state.events).toEqual([
		"root",
	]);
	await act(async () => {
		discardFn();
		await vi.waitFor(() => expect(disposeFn).toHaveBeenCalledOnce());
	});
	expect(state.events).toEqual([
		"root",
		"unmount",
		"dispose-registry",
	]);
});

it.each([
	"settled",
	"defect",
] as const)(
	"joins document producers and Board before host and registry release after %s cleanup",
	async (mode) => {
		const scope = state.scope;
		if (scope === undefined) throw new Error("Missing document scope.");
		state.installed = true;
		const releaseBoard = Deferred.makeUnsafe<void>();
		Effect.runSync(
			Scope.addFinalizer(
				scope,
				Effect.sync(() => state.events.push("board")).pipe(
					Effect.andThen(Deferred.await(releaseBoard)),
					Effect.andThen(
						mode === "defect"
							? Effect.die(new Error("Board release failed"))
							: Effect.void,
					),
				),
			),
		);
		const { disposeFn } = await observeRegistryFn();
		const logFn = vi.spyOn(console, "error").mockImplementation(() => undefined);
		try {
			await act(async () => {
				await import("~/client");
				await vi.waitFor(() => expect(state.events).toContain("root"));
			});
			await act(async () => {
				discardFn();
				await vi.waitFor(() => expect(state.events).toContain("board"));
			});
			expect(state.events).toEqual([
				"root",
				"unmount",
				"board",
			]);
			expect(disposeFn).not.toHaveBeenCalled();
			discardFn();
			await act(async () => {
				Effect.runSync(Deferred.succeed(releaseBoard, undefined));
				await vi.waitFor(() => expect(disposeFn).toHaveBeenCalledOnce());
			});
			expect(state.events).toEqual([
				"root",
				"unmount",
				"board",
				"dispose-host",
				"dispose-registry",
			]);
			if (mode === "defect")
				await vi.waitFor(() =>
					expect(logFn).toHaveBeenCalledWith(
						"Serakki document failed.",
						expect.anything(),
					),
				);
		} finally {
			Effect.runSync(Deferred.succeed(releaseBoard, undefined));
		}
	},
);

it("releases document owners after hydration fails without mounting a second React root", async () => {
	state.installed = true;
	state.hydrationDefect = new Error("Start hydration failed");
	const { disposeFn } = await observeRegistryFn();
	const logFn = vi.spyOn(console, "error").mockImplementation(() => undefined);
	await import("~/client");
	await vi.waitFor(() =>
		expect(logFn).toHaveBeenCalledWith("Serakki document failed.", expect.anything()),
	);
	expect(state.events).toEqual([
		"dispose-host",
		"dispose-registry",
	]);
	expect(disposeFn).toHaveBeenCalledOnce();
});
