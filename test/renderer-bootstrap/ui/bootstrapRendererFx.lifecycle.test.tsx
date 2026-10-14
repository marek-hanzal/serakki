// @vitest-environment jsdom

import { Deferred, Effect, Layer, Scope } from "effect";
import { beforeEach, expect, it, vi } from "vitest";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";

const mocks = vi.hoisted(() => ({
	routerFx: vi.fn(),
}));
vi.mock("react-dom/client", () => ({
	createRoot: () => ({
		render: vi.fn(),
	}),
}));
vi.mock("~/translation/fx/bootstrapTranslationFx", () => ({
	bootstrapTranslationFx: () =>
		Effect.succeed({
			locale: "en",
			translator: {},
		}),
}));
vi.mock("~/tile-rendering/fx/readGraphicsAvailabilityFx", () => ({
	readGraphicsAvailabilityFx: () => Effect.succeed(true),
}));
vi.mock("~/game-catalog/fx/bootstrapGameDirectoryCatalogFx", () => ({
	bootstrapGameDirectoryCatalogFx: () => Effect.void,
}));
vi.mock("~/application-runtime/fx/bootstrapRendererLifecycleFx", () => ({
	bootstrapRendererLifecycleFx: () => Effect.void,
}));
vi.mock("~/window-mode/fx/bootstrapWindowModeSyncFx", () => ({
	bootstrapWindowModeSyncFx: () => Effect.void,
}));
vi.mock("~/launcher/fx/bootstrapLauncherFx", () => ({
	bootstrapLauncherFx: () => Effect.void,
}));
vi.mock("~/createSerakkiRouterFx", () => ({
	createSerakkiRouterFx: mocks.routerFx,
}));

beforeEach(() => {
	vi.resetModules();
	document.body.innerHTML = '<div id="root"><a href="/">Drag</a></div>';
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			localization: {},
			lifecycle: {
				forceCloseFn: vi.fn(),
			},
		},
	});
});

it.each([
	"shutdown",
	"failed-admission",
] as const)("retires readiness and native drag before host release after %s", async (mode) => {
	const { RendererRuntime } = await import("~/application-runtime/service/RendererRuntime");
	const { bootstrapRendererFx } = await import("~/renderer-bootstrap/ui/bootstrapRendererFx");
	const { EditorServiceStatusAtom } = await import(
		"~/project-authoring/atom/EditorServiceStatusAtom"
	);
	const { RendererAtomRegistry } = await import(
		"~/application-runtime/atom/RendererAtomRegistry"
	);
	const events: string[] = [];
	const started = Effect.runSync(Deferred.make<void>());
	const completed = Effect.runSync(Deferred.make<void>());
	const host = {
		readServiceStatusFx: Deferred.succeed(started, undefined).pipe(
			Effect.andThen(Deferred.await(completed)),
			Effect.andThen(Effect.sync(() => events.push("read-completed"))),
			Effect.as({
				type: "ready" as const,
			}),
			Effect.onInterrupt(() => Effect.sync(() => events.push("read-interrupted"))),
		),
	};
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.effect(
				EditorProjectHost,
				Effect.acquireRelease(Effect.succeed(host), () =>
					Effect.sync(() => events.push("host-released")),
				),
			),
		),
	);
	mocks.routerFx.mockReturnValue(
		mode === "shutdown"
			? Effect.never
			: Deferred.await(started).pipe(Effect.andThen(Effect.die("Router admission failed"))),
	);
	const before = RendererAtomRegistry.get(EditorServiceStatusAtom);
	const bootstrap = RendererRuntime.runPromiseExit(
		bootstrapRendererFx().pipe(Effect.provideService(Scope.Scope, RendererRuntime.scope)),
	);
	try {
		await Effect.runPromise(Deferred.await(started));
		if (mode === "failed-admission") {
			await bootstrap;
			expect(events).toEqual([
				"read-interrupted",
			]);
		} else {
			const drag = new Event("dragstart", {
				bubbles: true,
				cancelable: true,
			});
			document.querySelector("a")?.dispatchEvent(drag);
			expect(drag.defaultPrevented).toBe(true);
		}
		await RendererRuntime.dispose();
		await bootstrap;
		expect(events).toEqual([
			"read-interrupted",
			"host-released",
		]);
		Effect.runSync(Deferred.succeed(completed, undefined));
		await Promise.resolve();
		expect(events).not.toContain("read-completed");
		expect(RendererAtomRegistry.get(EditorServiceStatusAtom)).toBe(before);
		const drag = new Event("dragstart", {
			bubbles: true,
			cancelable: true,
		});
		document.querySelector("a")?.dispatchEvent(drag);
		expect(drag.defaultPrevented).toBe(false);
	} finally {
		await RendererRuntime.dispose();
	}
});
