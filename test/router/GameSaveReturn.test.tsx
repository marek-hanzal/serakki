// @vitest-environment jsdom
import { Effect } from "effect";
import { act, forwardRef, type MouseEventHandler } from "react";
import { createRoot } from "react-dom/client";
import type { ButtonAnchor } from "~/ui/type/ButtonAnchor";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import {
	createGame,
	createGameFxMock,
	createHarness,
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "./GameLoadRouteLifecycle.test/fixture";

let latestReturnFn: MouseEventHandler<HTMLAnchorElement> | undefined;
vi.mock("~/ui/ui/createButtonAnchorFn", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/ui/ui/createButtonAnchorFn")>();
	return {
		createButtonAnchorFn: (...args: Parameters<typeof original.createButtonAnchorFn>) => {
			const Anchor = original.createButtonAnchorFn(...args);
			return forwardRef<HTMLAnchorElement, ButtonAnchor.Props>((props, ref) => {
				if ("data-action" in props && props["data-action"] === "return to game")
					latestReturnFn = props.onClick;
				return (
					<Anchor
						{...props}
						ref={ref}
					/>
				);
			});
		},
	};
});
// Replay the complete native Link callback through a real React event.
const replayReturnFn = async (onClickFn: MouseEventHandler<HTMLAnchorElement>) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		await act(async () => root.render(<a onClick={onClickFn}>Retained return</a>));
		await act(async () => container.querySelector("a")?.click());
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
};
const mountFailureFn = async () => {
	latestReturnFn = undefined;
	const disposedFn = vi.fn();
	const invalidSave = new Error("Invalid selected save");
	createGameFxMock.mockReturnValue(
		Effect.succeed({
			...createGame(),
			disposeFx: Effect.sync(disposedFn),
			prepareRestoreFx: () => Effect.fail(invalidSave),
		}),
	);
	const f = createHarness(`/desktop/game/${packageId}/action/load?slot=manual`);
	vi.useRealTimers();
	const service = f.rendererRuntime.runSync(GameEngineResourceFx);
	const resource = await f.rendererRuntime.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const lease = yield* service.acquireLeaseFx({
					packageId,
				});
				return yield* service.adoptLeaseFx(lease);
			}),
		),
	);
	vi.useFakeTimers();
	const loading = f.router.load();
	await vi.advanceTimersByTimeAsync(0);
	await vi.advanceTimersByTimeAsync(2500);
	await loading;
	const container = await renderRouter(f.router);
	expect(container.textContent).toContain("This save could not be loaded");
	if (!latestReturnFn) throw new Error("Missing Return to game callback.");
	return {
		...f,
		container,
		service,
		resource,
		disposedFn,
		returnFn: latestReturnFn,
	};
};
beforeEach(setUpGameLoadRouteTest);
afterEach(async () => {
	await act(async () => vi.advanceTimersByTimeAsync(2500));
	await tearDownGameLoadRouteTest();
});

it("rejects Return to game during pending departure and after leaving", async () => {
	const f = await mountFailureFn();
	const gate = Promise.withResolvers<void>();
	const route = f.router.routesById["/desktop/_launcher/settings/common"];
	const beforeLoadFn = vi.fn(() => gate.promise);
	const previous = route.options.beforeLoad;
	route.options.beforeLoad = beforeLoadFn;
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.router.navigate({
				to: "/desktop/settings/common",
			});
		});
		await vi.waitFor(() => expect(beforeLoadFn).toHaveBeenCalledOnce());
		const navigating = vi.spyOn(f.router, "navigate");
		await act(async () =>
			f.container.querySelector<HTMLAnchorElement>('[data-action="return to game"]')?.click(),
		);
		expect(navigating).not.toHaveBeenCalled();
		await replayReturnFn(f.returnFn);
		expect(navigating).not.toHaveBeenCalled();
	} finally {
		route.options.beforeLoad = previous;
		await act(async () => {
			gate.resolve();
			await vi.advanceTimersByTimeAsync(2500);
		});
	}
	await act(async () => {
		await departure;
	});
	const navigating = vi.spyOn(f.router, "navigate");
	navigating.mockClear();
	await replayReturnFn(f.returnFn);
	expect(navigating).not.toHaveBeenCalled();
});

it("rejects the previous Game's Return callback after canonical same-package replacement", async () => {
	const f = await mountFailureFn();
	vi.useRealTimers();
	await f.rendererRuntime.runPromise(
		f.service.releaseFx({
			resource: f.resource,
		}),
	);
	createGameFxMock.mockReturnValue(Effect.succeed(createGame()));
	const successor = await f.rendererRuntime.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const lease = yield* f.service.acquireLeaseFx({
					packageId,
				});
				return yield* f.service.adoptLeaseFx(lease);
			}),
		),
	);
	vi.useFakeTimers();
	expect(successor).not.toBe(f.resource);
	expect(f.resource.getCriticalFailureFn()).toBeNull();
	const navigating = vi.spyOn(f.router, "navigate");
	await replayReturnFn(f.returnFn);
	expect(navigating).not.toHaveBeenCalled();
	expect(f.rendererRuntime.runSync(f.service.currentFx)).toBe(successor);
});

it("admits one current return and lets an overlapping departure own settlement", async () => {
	const f = await mountFailureFn();
	const gate = Promise.withResolvers<void>();
	const route = f.router.routesById["/desktop/game/$packageId/_scene/board"];
	const previous = route.options.beforeLoad;
	const beforeLoadFn = vi.fn(() => gate.promise);
	route.options.beforeLoad = beforeLoadFn;
	const navigating = vi.spyOn(f.router, "navigate");
	try {
		await act(async () => {
			const control = f.container.querySelector<HTMLAnchorElement>(
				'[data-action="return to game"]',
			);
			if (!control) throw new Error("Missing current Return to game.");
			control.click();
			control.click();
		});
		expect(navigating).toHaveBeenCalledOnce();
		expect(navigating).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "/desktop/game/$packageId/board",
				params: {
					packageId,
				},
				replace: true,
			}),
		);
		await vi.waitFor(() => expect(beforeLoadFn).toHaveBeenCalledOnce());
		const accepted = navigating.mock.results[0];
		if (!accepted || accepted.type !== "return")
			throw new Error("Missing admitted return navigation.");
		await act(async () => {
			await f.router.navigate({
				to: "/desktop/settings/common",
			});
		});
		await act(async () => {
			gate.resolve();
			await accepted.value;
		});
		expect(f.router.state.location.pathname).toBe("/desktop/settings/common");
		expect(f.rendererRuntime.runSync(f.service.currentFx)).toBe(f.resource);
		expect(f.disposedFn).not.toHaveBeenCalled();
		expect(createGameFxMock).toHaveBeenCalledOnce();
	} finally {
		route.options.beforeLoad = previous;
		await act(async () => {
			gate.resolve();
		});
	}
});
