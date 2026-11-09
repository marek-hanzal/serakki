// @vitest-environment jsdom
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { Deferred, Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { RootContext } from "~/application-shell/context/RootContext";

const probes = vi.hoisted<{
	desktopFx?: RootContext["desktopActivationFx"];
	studioDemoFx?: RootContext["studioDemoActivationFx"];
	desktopFn: ReturnType<typeof vi.fn<() => void>>;
	studioDemoFn: ReturnType<typeof vi.fn<() => void>>;
}>(() => ({
	desktopFn: vi.fn(),
	studioDemoFn: vi.fn(),
}));

vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "",
}));
vi.mock("~/site-playground/fn/readWebsiteResourceUrlFn", () => ({
	readWebsiteResourceUrlFn: () => "",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));
vi.mock("~/site-home/ui/Home", () => ({
	Home: () => null,
}));
vi.mock("~/renderer-bootstrap/fx/activateDesktopDocumentFx", () => ({
	activateDesktopDocumentFx: () => {
		probes.desktopFn();
		return probes.desktopFx ?? Effect.die("Desktop activation fixture missing.");
	},
}));
vi.mock("~/renderer-bootstrap/fx/activateStudioDemoDocumentFx", () => ({
	activateStudioDemoDocumentFx: () => {
		probes.studioDemoFn();
		return probes.studioDemoFx ?? Effect.die("Demo activation fixture missing.");
	},
}));

it.each([
	"desktop",
	"studio-demo",
] as const)(
	"retains the document-owned %s activation when a route waiter aborts, then reentry joins the same host",
	async (host) => {
		const scope = Scope.makeUnsafe();
		const started = Deferred.makeUnsafe<void>();
		const ready = Deferred.makeUnsafe<void>();
		const retiredFn = vi.fn();
		const output = {
			demoProjectId: "demo.project",
			rendererRuntime: RendererRuntime,
		};
		const activationFx = Effect.acquireRelease(Effect.void, () => Effect.sync(retiredFn)).pipe(
			Effect.andThen(Deferred.succeed(started, undefined)),
			Effect.andThen(Deferred.await(ready)),
			Effect.as(output),
			Effect.provideService(Scope.Scope, scope),
		);
		probes.desktopFx = activationFx;
		probes.studioDemoFx = activationFx;
		const router = Effect.runSync(
			createSerakkiRouterFx({
				pendingComponent: LoadingScreen,
				rendererRuntime: RendererRuntime,
				documentScope: scope,
			}),
		);
		const operationFx = {
			desktop: router.options.context.desktopActivationFx,
			"studio-demo": router.options.context.studioDemoActivationFx,
		}[host];
		const controller = new AbortController();
		try {
			const first = Effect.runPromiseExit(operationFx, {
				signal: controller.signal,
			});
			await Effect.runPromise(Deferred.await(started));
			controller.abort();
			expect(Exit.isFailure(await first)).toBe(true);
			expect(retiredFn).not.toHaveBeenCalled();
			const second = Effect.runPromise(operationFx);
			Effect.runSync(Deferred.succeed(ready, undefined));
			expect(await second).toBe(output);
			expect(await Effect.runPromise(operationFx)).toBe(output);
			expect(
				{
					desktop: probes.desktopFn,
					"studio-demo": probes.studioDemoFn,
				}[host],
			).toHaveBeenCalledOnce();
		} finally {
			await Effect.runPromise(Scope.close(scope, Exit.void));
			router.history.destroy();
		}
		expect(retiredFn).toHaveBeenCalledOnce();
	},
);

it("document retirement interrupts pending activation and never installs its late host", async () => {
	const scope = Scope.makeUnsafe();
	const started = Deferred.makeUnsafe<void>();
	const interruptedFn = vi.fn();
	const installFn = vi.fn();
	let completeFn: (() => void) | undefined;
	probes.desktopFx = Deferred.succeed(started, undefined).pipe(
		Effect.andThen(
			Effect.promise(
				() =>
					new Promise<void>((resolveFn) => {
						completeFn = resolveFn;
					}),
			),
		),
		Effect.andThen(Effect.sync(installFn)),
		Effect.as({
			rendererRuntime: RendererRuntime,
		}),
		Effect.onInterrupt(() => Effect.sync(interruptedFn)),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			documentScope: scope,
		}),
	);
	const waiting = Effect.runPromiseExit(router.options.context.desktopActivationFx);
	await Effect.runPromise(Deferred.await(started));
	await Effect.runPromise(Scope.close(scope, Exit.void));
	expect(Exit.isFailure(await waiting)).toBe(true);
	completeFn?.();
	await Promise.resolve();
	expect(interruptedFn).toHaveBeenCalledOnce();
	expect(installFn).not.toHaveBeenCalled();
	router.history.destroy();
});
