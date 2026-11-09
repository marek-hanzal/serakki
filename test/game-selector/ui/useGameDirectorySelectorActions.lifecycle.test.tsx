// @vitest-environment jsdom
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Deferred, Effect, Layer, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as Reactivity from "effect/reactivity/Reactivity";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { useGameDirectorySelectorActions } from "~/game-selector/ui/useGameDirectorySelectorActions";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";

const navigation = vi.hoisted(() => ({
	navigateFn: vi.fn(() => Promise.resolve()),
	invalidateFn: vi.fn(() => Promise.resolve()),
}));
const runtime = vi.hoisted(
	(): {
		completeFn: () => void;
	} => ({
		completeFn: () => undefined,
	}),
);
vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => navigation.navigateFn,
	useRouter: () => ({
		invalidate: navigation.invalidateFn,
		state: {
			status: "idle",
		},
	}),
	useRouterState: () => false,
}));
// Process retirement has its own suite; this fixture isolates the mounted command Scope.
vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/application-runtime/service/RendererRuntime")>();
	return {
		...original,
		RendererRuntime: {
			contextEffect: original.RendererRuntime.contextEffect,
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => {
				const completeFn = runtime.completeFn;
				return effect.pipe(Effect.ensuring(Effect.sync(completeFn)));
			},
		},
	};
});
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	navigation.navigateFn.mockClear();
	navigation.invalidateFn.mockClear();
	runtime.completeFn = () => undefined;
});

const descriptor = (packageId: string): GameDirectoryDescriptor => ({
	packageId,
	contentHash: "a".repeat(64),
	title: packageId,
	version: "1.0",
	serakki: "1",
	projectRevision: 1,
	source: "user",
	overridesBundled: false,
	filename: "game.directory",
});
const createCatalogFn = (overrides: Partial<GameDirectoryCatalog> = {}): GameDirectoryCatalog => ({
	state: Effect.runSync(
		SubscriptionRef.make<GameDirectoryCatalog.State>({
			type: "ready",
			games: [],
		}),
	),
	awaitIdleFx: Effect.void,
	refreshFx: Effect.void,
	importFileFx: () => Effect.die("Unexpected import"),
	installFx: () => Effect.die("Unexpected install"),
	removeFx: () => Effect.die("Unexpected remove"),
	...overrides,
});
const renderFn = async (catalog: GameDirectoryCatalog, selection: GameDirectorySelection = {}) => {
	const registry = AtomRegistry.make({
		scheduleTask,
		initialValues: [
			[
				RendererCommandRuntime.layer,
				Layer.mergeAll(
					Layer.succeed(GameDirectoryCatalog, catalog),
					Layer.succeed(GameDirectorySelection, selection),
				).pipe(Layer.provideMerge(Reactivity.layer)),
			],
		],
	});
	registries.push(registry);
	registry.set(GameDirectoryCatalogOwnerAtom, catalog);
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	let actions: useGameDirectorySelectorActions.Output | undefined;
	const Probe = () => {
		actions = useGameDirectorySelectorActions();
		return null;
	};
	const mountFn = () =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<Probe />
				</RegistryContext.Provider>,
			),
		);
	await mountFn();
	const readFn = () => {
		if (actions === undefined) throw new Error("Missing selector");
		return actions;
	};
	return {
		registry,
		mountFn,
		readFn,
		unmountFn: () => act(async () => root.render(null)),
	};
};

it("retires an uncancellable picker before a fresh mount can import its own exact selection", async () => {
	let finishOldFn: (path: string) => void = () => undefined;
	const oldSelection = new Promise<string>((resolveFn) => {
		finishOldFn = resolveFn;
	});
	let selectionFx: Effect.Effect<string | null> = Effect.promise(() => oldSelection);
	const importFileFx = vi.fn((sourcePath: string) => Effect.succeed(descriptor(sourcePath)));
	const view = await renderFn(
		createCatalogFn({
			importFileFx,
		}),
		{
			selectImportDirectoryFx: Effect.suspend(() => selectionFx),
		},
	);
	await act(async () => view.readFn().uploadFn());
	await view.unmountFn();
	selectionFx = Effect.succeed("/fresh/game");
	await view.mountFn();
	await act(async () => view.readFn().uploadFn());
	await vi.waitFor(() => expect(view.readFn().blocked).toBe(false));
	await act(async () => {
		finishOldFn("/retired/game");
		await oldSelection;
	});
	expect(importFileFx).toHaveBeenCalledExactlyOnceWith("/fresh/game");
	expect(view.readFn().importCard).toMatchObject({
		type: "complete",
		packageId: "/fresh/game",
	});
});

it("retains same-tick admission even when the accepted catalog operation finishes synchronously", async () => {
	const removeFx = vi.fn((_packageId: string) => Effect.void);
	const refreshFn = vi.fn();
	const view = await renderFn(
		createCatalogFn({
			removeFx,
			refreshFx: Effect.sync(refreshFn),
		}),
	);
	await act(async () => {
		const actions = view.readFn();
		actions.removeGameDirectoryFn("package:exact");
		expect(actions.readBlockedFn()).toBe(true);
		actions.refreshGamesFn();
		actions.requestMainMenuFn();
	});
	await vi.waitFor(() => expect(view.readFn().blocked).toBe(false));
	expect(removeFx).toHaveBeenCalledExactlyOnceWith("package:exact");
	expect(refreshFn).not.toHaveBeenCalled();
	expect(navigation.navigateFn).not.toHaveBeenCalled();
});

it("keeps a new mount's import result separate from an older accepted import still settling", async () => {
	const releaseOld = Effect.runSync(Deferred.make<void>());
	const releaseNew = Effect.runSync(Deferred.make<void>());
	let sourcePath = "/old/game";
	const startedFn = vi.fn();
	const catalog = createCatalogFn({
		importFileFx: (path) =>
			Effect.gen(function* () {
				startedFn(path);
				yield* Deferred.await(path === "/old/game" ? releaseOld : releaseNew);
				return descriptor(path);
			}).pipe(Effect.uninterruptible),
	});
	const view = await renderFn(catalog, {
		selectImportDirectoryFx: Effect.sync(() => sourcePath),
	});
	await act(async () => view.readFn().uploadFn());
	await vi.waitFor(() => expect(startedFn).toHaveBeenCalledWith("/old/game"));
	await view.unmountFn();
	sourcePath = "/new/game";
	await view.mountFn();
	await act(async () => view.readFn().uploadFn());
	await vi.waitFor(() => expect(startedFn).toHaveBeenCalledWith("/new/game"));
	await act(async () => {
		Effect.runSync(Deferred.succeed(releaseOld, undefined));
	});
	expect(view.readFn().blocked).toBe(true);
	expect(view.readFn().importCard?.type).toBe("pending");
	await act(async () => {
		Effect.runSync(Deferred.succeed(releaseNew, undefined));
	});
	await vi.waitFor(() => expect(view.readFn().blocked).toBe(false));
	expect(view.readFn().importCard).toMatchObject({
		type: "complete",
		packageId: "/new/game",
	});
});

it("lets an acquired durable removal converge after its selector and registry retire", async () => {
	const started = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	const interruptedFn = vi.fn();
	const removeFn = vi.fn((_packageId: string) =>
		Deferred.succeed(started, undefined).pipe(
			Effect.andThen(Deferred.await(release)),
			Effect.onInterrupt(() => Effect.sync(interruptedFn)),
		),
	);
	const catalog = Effect.runSync(
		createGameDirectoryCatalogFx().pipe(
			Effect.provideService(GameDirectoryStorage, {
				...UnusedGameDirectoryStorage,
				listFx: Effect.succeed([]),
				removeFx: removeFn,
			}),
		),
	);
	await Effect.runPromise(catalog.refreshFx);
	const view = await renderFn(catalog);
	await act(async () => view.readFn().removeGameDirectoryFn("package:exact"));
	await Effect.runPromise(Deferred.await(started));
	await view.unmountFn();
	view.registry.dispose();
	Effect.runSync(Deferred.succeed(release, undefined));
	await Effect.runPromise(catalog.awaitIdleFx);
	expect(SubscriptionRef.getUnsafe(catalog.state)).toEqual({
		type: "ready",
		games: [],
	});
	expect(removeFn).toHaveBeenCalledExactlyOnceWith("package:exact");
	expect(interruptedFn).not.toHaveBeenCalled();
});

it("does not invalidate a successor route when a retired accepted refresh finishes", async () => {
	const started = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	const refreshFx = Deferred.succeed(started, undefined).pipe(
		Effect.andThen(Deferred.await(release)),
		Effect.uninterruptible,
	);
	const view = await renderFn(
		createCatalogFn({
			refreshFx,
		}),
	);
	const completed = new Promise<void>((resolveFn) => {
		runtime.completeFn = resolveFn;
	});
	await act(async () => view.readFn().refreshGamesFn());
	await Effect.runPromise(Deferred.await(started));
	await view.unmountFn();
	Effect.runSync(Deferred.succeed(release, undefined));
	await completed;
	expect(navigation.invalidateFn).not.toHaveBeenCalled();
});
