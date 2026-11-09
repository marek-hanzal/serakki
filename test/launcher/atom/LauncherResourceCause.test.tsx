// @vitest-environment jsdom
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Cause, Effect, Exit, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Reactivity from "effect/reactivity/Reactivity";
import { act, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { Route as AboutRoute } from "~/@routes/desktop/_launcher/about";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { AboutPortraitImagesAtom } from "~/launcher/atom/AboutPortraitImagesAtom";
import { prepareLauncherHeroFx } from "~/launcher/fx/prepareLauncherHeroFx";

// Process supervision and startup contents have owning suites; this boundary retains the real resource Fx and Atom.
vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/application-runtime/service/RendererRuntime")>();
	return {
		...original,
		RendererRuntime: {
			contextEffect: original.RendererRuntime.contextEffect,
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
		},
	};
});
vi.mock("~/launcher/atom/LauncherStartupAtom", async () => {
	const Atom = await import("effect/reactivity/Atom");
	return {
		LauncherStartupAtom: Atom.make(
			AsyncResult.success({
				defaultPackageId: "game:portraits",
			}),
		).pipe(Atom.keepAlive),
	};
});
vi.mock("~/launcher/ui/LauncherPageLayout", () => ({
	LauncherPageLayout: ({ children }: PropsWithChildren) => children,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});
const storageFn = (cause: Cause.Cause<unknown>): GameDirectoryStorage => ({
	...UnusedGameDirectoryStorage,
	listFx: Effect.die("Unexpected list"),
	readFx: () => Effect.failCause(cause),
	removeFx: () => Effect.die("Unexpected removal"),
});

it("uses the Hero fallback only for a sole typed failure and preserves a mixed startup Cause", async () => {
	const decodeFn = vi.fn(async () => undefined);
	class LoadedImage {
		complete = true;
		naturalWidth = 1;
		src = "";
		addEventListener() {}
		removeEventListener() {}
		decode = decodeFn;
	}
	vi.stubGlobal("Image", LoadedImage);
	const failure = new Error("Hero read failed");
	const prepareFx = (cause: Cause.Cause<unknown>) =>
		Effect.scoped(
			prepareLauncherHeroFx({
				fallbackUrl: "fallback.png",
			}).pipe(
				Effect.provideService(LastPlayedPackage, {
					readFx: Effect.succeed("game:hero"),
					writeFx: () => Effect.void,
				}),
				Effect.provideService(GameDirectoryStorage, storageFn(cause)),
			),
		);
	expect(await Effect.runPromise(prepareFx(Cause.fail(failure)))).toEqual({
		url: "fallback.png",
	});
	expect(decodeFn).toHaveBeenCalledOnce();
	const cause = Cause.combine(
		Cause.combine(Cause.fail(failure), Cause.die(new Error("Hero defect"))),
		Cause.interrupt(),
	);
	const exit = await Effect.runPromiseExit(prepareFx(cause));
	expect(Exit.isFailure(exit)).toBe(true);
	if (!Exit.isFailure(exit)) throw new Error("Mixed Hero Cause was hidden by fallback");
	// Effect.fn adds trace annotations while preserving every original reason.
	expect(exit.cause.reasons).toMatchObject(
		cause.reasons.map(({ annotations: _, ...reason }) => reason),
	);
	expect(decodeFn).toHaveBeenCalledOnce();
});

it("keeps optional portrait rejection empty but raises the exact mixed Cause through the About route", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
	const failure = new Error("Portrait read failed");
	const mixed = Cause.combine(
		Cause.combine(Cause.fail(failure), Cause.die(new Error("Portrait defect"))),
		Cause.interrupt(),
	);
	for (const cause of [
		Cause.fail(failure),
		mixed,
	]) {
		const registry = AtomRegistry.make({
			scheduleTask,
			defaultIdleTTL: 400,
			initialValues: [
				[
					RendererCommandRuntime.layer,
					Layer.succeed(GameDirectoryStorage, storageFn(cause)).pipe(
						Layer.provideMerge(Reactivity.layer),
					),
				],
			],
		});
		const caughtFn = vi.fn();
		const rootRoute = createRootRoute({
			component: Outlet,
			errorComponent: ({ error }) => {
				caughtFn(error);
				return <div data-ui="FatalPortrait" />;
			},
		});
		const about = createRoute({
			getParentRoute: () => rootRoute,
			path: "about",
			component: AboutRoute.options.component,
		});
		const router = createRouter({
			routeTree: rootRoute.addChildren([
				about,
			]),
			history: createMemoryHistory({
				initialEntries: [
					"/about",
				],
			}),
		});
		const host = document.createElement("div");
		document.body.append(host);
		const root = createRoot(host);
		cleanups.push(async () => {
			await act(async () => root.unmount());
			host.remove();
			registry.dispose();
			router.history.destroy();
		});
		await router.load();
		await act(async () =>
			root.render(
				<RegistryContext value={registry}>
					<RouterProvider router={router} />
				</RegistryContext>,
			),
		);
		await vi.waitFor(() =>
			expect(AsyncResult.isInitial(registry.get(AboutPortraitImagesAtom))).toBe(false),
		);
		const result = registry.get(AboutPortraitImagesAtom);
		if (cause === mixed) {
			expect(AsyncResult.isFailure(result)).toBe(true);
			if (!AsyncResult.isFailure(result))
				throw new Error("Mixed portrait Cause was hidden by fallback");
			expect(result.cause.reasons).toMatchObject(
				cause.reasons.map(({ annotations: _, ...reason }) => reason),
			);
			await vi.waitFor(() => expect(caughtFn).toHaveBeenCalled());
			expect(caughtFn.mock.calls.every(([error]) => error === result.cause)).toBe(true);
			expect(host.querySelector('[data-ui="FatalPortrait"]')).not.toBeNull();
		} else {
			expect(result).toMatchObject({
				_tag: "Success",
				value: [],
			});
			expect(caughtFn).not.toHaveBeenCalled();
			expect(host.querySelector('[data-ui="About"]')).not.toBeNull();
		}
	}
});
