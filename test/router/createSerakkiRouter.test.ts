// @vitest-environment jsdom

import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/createSerakkiRouterFx";
import {
	createTestRendererRuntime,
	UnavailableEditorProjectRepository,
} from "~test/support/createTestRendererRuntime";
import { resolveRouteViewTransitionTypesFx } from "~/application-shell/fx/resolveRouteViewTransitionTypesFx";

const originalStartViewTransition = document.startViewTransition;
const originalCss = window.CSS;
const originalUrl = window.location.href;
const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];

const createRouter = () => {
	const { rendererRuntime } = createTestRendererRuntime({
		createResourceFx: () => Effect.never,
		editorProjectRepository: {
			...UnavailableEditorProjectRepository,
			readProjectFx: () => Effect.succeed(null),
		},
	});
	runtimes.push(rendererRuntime);
	return Effect.runSync(
		createSerakkiRouterFx({
			rendererRuntime,
		}),
	);
};

const resolveTypes = (fromPathname: string | undefined, toPathname: string) => {
	const router = createRouter();
	return Effect.runSync(
		resolveRouteViewTransitionTypesFx({
			fromMatches: fromPathname === undefined ? undefined : router.matchRoutes(fromPathname),
			toMatches: router.matchRoutes(toPathname),
			pathChanged: fromPathname !== toPathname,
		}),
	);
};

afterEach(async () => {
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
	vi.restoreAllMocks();
	window.history.replaceState(null, "", originalUrl);
	if (originalCss === undefined) {
		Reflect.deleteProperty(window, "CSS");
	} else {
		Object.defineProperty(window, "CSS", {
			configurable: true,
			value: originalCss,
		});
	}
	if (originalStartViewTransition === undefined) {
		Reflect.deleteProperty(document, "startViewTransition");
		return;
	}

	Object.defineProperty(document, "startViewTransition", {
		configurable: true,
		value: originalStartViewTransition,
	});
});

describe("createSerakkiRouterFx", () => {
	it("normalizes managed Auth errors to dedicated account documents while retaining the return destination", async () => {
		const destination = "/my/claim/serakki-mini";
		for (const entry of [
			"/register",
			"/login",
			"/register/link-expired",
		]) {
			window.history.replaceState(
				null,
				"",
				`${entry}?error=INVALID_TOKEN&error_description=provider-message&return=${encodeURIComponent(destination)}`,
			);
			const router = createRouter();
			await router.load();
			await vi.waitFor(() =>
				expect(router.state.location.pathname).toBe(
					entry.startsWith("/register")
						? "/register/link-expired"
						: "/login/link-expired",
				),
			);
			expect(router.state.location.search).toEqual({
				return: destination,
			});
		}
	});

	it("animates only public document changes, including account outcomes, without crossing product admission", () => {
		for (const [from, to] of [
			[
				"/register",
				"/",
			],
			[
				"/",
				"/login",
			],
			[
				"/register/check-email",
				"/legal/terms",
			],
		]) {
			expect(resolveTypes(from, to)).toEqual([
				"serakki-site",
			]);
		}
		for (const [from, to] of [
			[
				undefined,
				"/",
			],
			[
				"/",
				"/",
			],
			[
				"/",
				"/my/dashboard",
			],
			[
				"/register",
				"/desktop/_launcher/main-menu",
			],
		] as const) {
			expect(resolveTypes(from, to)).toBe(false);
		}
	});

	it("keeps the shared account scene stationary while changing login, registration or their outcomes", () => {
		for (const [from, to] of [
			[
				"/register",
				"/login",
			],
			[
				"/login",
				"/register",
			],
			[
				"/login",
				"/login/check-email",
			],
			[
				"/register/check-email",
				"/login",
			],
		]) {
			expect(resolveTypes(from, to)).toEqual([
				"serakki-site",
				"serakki-account",
			]);
		}
	});

	it.each([
		"/editor-demo/",
		"/%65ditor-demo/",
	])("keeps tool navigation inside the physical demo entry %s", async (entryPath) => {
		window.history.replaceState(null, "", entryPath);
		const entryUrl = window.location.href;
		const router = createRouter();
		router.update({
			context: {
				...router.options.context,
				editorDemoActivationFx: Effect.succeed({
					demoProjectId: "project",
					rendererRuntime: router.options.context.rendererRuntime,
				}),
			},
		});
		await router.load();
		expect(router.state.location.pathname).toBe(
			"/editor-demo/studio/project/editor/items/list",
		);
		await router.navigate({
			to: "/editor-demo/studio/$projectId/images",
			params: {
				projectId: "project",
			},
		});
		expect(router.state.location.pathname).toBe("/editor-demo/studio/project/images");
		expect(window.location.href).toBe(entryUrl);
	});

	it("retains browser history for ordinary document routes", async () => {
		window.history.replaceState(null, "", "/login");
		const router = createRouter();
		await router.navigate({
			to: "/register",
		});
		await vi.waitFor(() => expect(window.location.pathname).toBe("/register"));
		expect(router.state.location.pathname).toBe("/register");
	});

	it("skips artwork section transitions only within the same resource", () => {
		expect(
			resolveTypes(
				"/desktop/studio/project/artwork/first/detail/overview",
				"/desktop/studio/project/artwork/first/detail/notes",
			),
		).toBe(false);
		expect(
			resolveTypes(
				"/desktop/studio/project/artwork/first/detail/overview",
				"/desktop/studio/project/artwork/second/detail/overview",
			),
		).not.toBe(false);
		expect(
			resolveTypes(
				"/desktop/studio/project/artwork/first/detail/overview",
				"/desktop/studio/other-project/artwork/first/detail/overview",
			),
		).not.toBe(false);
		expect(
			resolveTypes(
				"/desktop/studio/project/artwork/fi%72st/detail/overview",
				"/desktop/studio/project/artwork/first/detail/notes",
			),
		).toBe(false);
	});

	it("uses the typed TanStack policy only when the renderer supports transition types", () => {
		Object.defineProperty(window, "CSS", {
			configurable: true,
			value: {
				supports: vi.fn(() => true),
			},
		});
		const router = createRouter();
		expect(router.options.defaultViewTransition).toEqual({
			types: expect.any(Function),
		});
	});

	it("disables route transitions rather than falling back to blanket animation", () => {
		Object.defineProperty(window, "CSS", {
			configurable: true,
			value: {
				supports: vi.fn(() => false),
			},
		});
		const router = createRouter();
		expect(router.options.defaultViewTransition).toBe(false);
	});

	it("falls back to a normal update when the browser API is unavailable", async () => {
		const router = createRouter();
		const update = vi.fn(async () => undefined);

		Reflect.deleteProperty(document, "startViewTransition");
		router.startViewTransition(update);
		await vi.waitFor(() => expect(update).toHaveBeenCalledOnce());
	});

	it("retains the native update acknowledgement so route loading waits for the transition commit", async () => {
		let settleUpdateFn: (() => void) | undefined;
		const updateCallbackDone = new Promise<void>((resolve) => {
			settleUpdateFn = resolve;
		});
		Object.defineProperty(document, "startViewTransition", {
			configurable: true,
			value: vi.fn(() => ({
				finished: Promise.resolve(),
				ready: Promise.resolve(),
				updateCallbackDone,
			})),
		});
		const router = createRouter();
		router.options.defaultViewTransition = true;
		const acknowledgement = router.startViewTransition(async () => undefined);
		expect(acknowledgement).toBe(updateCallbackDone);
		settleUpdateFn?.();
		await acknowledgement;
	});

	it.each([
		[
			"AbortError",
			"Transition was skipped",
		],
		[
			"InvalidStateError",
			"Transition was aborted because of invalid state",
		],
		[
			"TimeoutError",
			"Transition was aborted because of timeout in DOM update. DOM update timed out",
		],
	])("handles the expected %s when a view transition is skipped", async (name, message) => {
		Object.defineProperty(window, "CSS", {
			configurable: true,
			value: {
				supports: vi.fn(() => true),
			},
		});
		const ready = Promise.reject(new DOMException(message, name));
		const catchReady = vi.spyOn(ready, "catch");
		Object.defineProperty(document, "startViewTransition", {
			configurable: true,
			value: vi.fn(() => ({
				finished: Promise.resolve(),
				ready,
				skipTransition: vi.fn(),
				types: new Set<string>(),
				updateCallbackDone: Promise.resolve(),
			})),
		});
		const router = createRouter();
		router.options.defaultViewTransition = true;

		router.startViewTransition(async () => undefined);
		await Promise.resolve();

		expect(catchReady).toHaveBeenCalledOnce();
	});
});
