// @vitest-environment jsdom
import { Effect } from "effect";
import { act, forwardRef, type MouseEventHandler } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import type { ButtonAnchor } from "~/ui/type/ButtonAnchor";
import {
	clearSaveMock,
	createGameFxMock,
	createHarness,
	loadRoute,
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "./GameLoadRouteLifecycle.test/fixture";

let latestClickFn: MouseEventHandler<HTMLAnchorElement> | undefined;
vi.mock("~/ui/ui/createButtonAnchorFn", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/ui/ui/createButtonAnchorFn")>();
	return {
		createButtonAnchorFn: (...args: Parameters<typeof original.createButtonAnchorFn>) => {
			const Anchor = original.createButtonAnchorFn(...args);
			return forwardRef<HTMLAnchorElement, ButtonAnchor.Props>((props, ref) => {
				if (
					"data-action" in props &&
					(props["data-action"] === "exit to main menu" ||
						props["data-action"] === "clear failed save and exit")
				)
					latestClickFn = props.onClick;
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

const readClickFn = () => {
	if (!latestClickFn) throw new Error("Missing native failure Link click handler.");
	return latestClickFn;
};
// Replay the actual native Link closure through a React event, including its Router navigation.
const replayClickFn = async (onClickFn: MouseEventHandler<HTMLAnchorElement>) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		await act(async () => root.render(<a onClick={onClickFn}>Retained action</a>));
		await act(async () => container.querySelector("a")?.click());
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
};
const mountFailureFn = async (saveFailure: boolean) => {
	latestClickFn = undefined;
	createGameFxMock.mockReturnValue(
		Effect.fail(
			saveFailure
				? new GameSaveBootstrapError({
						cause: new Error("Synthetic invalid save"),
						saveKey: {
							packageId,
						},
					})
				: new Error("Synthetic bootstrap failed"),
		),
	);
	const f = createHarness(`/desktop/action/load-game/${packageId}`);
	await loadRoute(f.router);
	const container = await renderRouter(f.router);
	const action = saveFailure ? "clear failed save and exit" : "exit to main menu";
	return {
		...f,
		container,
		action,
		clickFn: readClickFn(),
	};
};

beforeEach(setUpGameLoadRouteTest);
afterEach(async () => {
	await act(async () => vi.advanceTimersByTimeAsync(2500));
	await tearDownGameLoadRouteTest();
});

it.each([
	false,
	true,
])(
	"blocks load-failure actions during pending departure and after leaving (save=%s)",
	async (saveFailure) => {
		const f = await mountFailureFn(saveFailure);
		const gate = Promise.withResolvers<void>();
		const route = f.router.routesById["/desktop/_launcher/main-menu"];
		const previous = route.options.beforeLoad;
		const beforeLoadFn = vi.fn(() => gate.promise);
		route.options.beforeLoad = beforeLoadFn;
		let departure: Promise<void> | undefined;
		try {
			await act(async () => {
				departure = f.router.navigate({
					to: "/desktop/main-menu",
				});
			});
			await vi.waitFor(() => expect(beforeLoadFn).toHaveBeenCalledOnce());
			const navigating = vi.spyOn(f.router, "navigate");
			await act(async () => {
				f.container
					.querySelector<HTMLAnchorElement>(`[data-action="${f.action}"]`)
					?.click();
			});
			expect(navigating).not.toHaveBeenCalled();
			await replayClickFn(f.clickFn);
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
		await replayClickFn(f.clickFn);
		expect(navigating).not.toHaveBeenCalled();
		expect(f.router.state.location.pathname).toBe("/desktop/main-menu");
		expect(clearSaveMock).not.toHaveBeenCalled();
	},
);

it.each([
	false,
	true,
])(
	"retires a replaced package's Link while preserving the current exact exit target (save=%s)",
	async (saveFailure) => {
		const f = await mountFailureFn(saveFailure);
		await act(async () => {
			const replacement = f.router.navigate({
				to: "/desktop/action/load-game/$packageId",
				params: {
					packageId: "replacement",
				},
			});
			await vi.advanceTimersByTimeAsync(0);
			await vi.advanceTimersByTimeAsync(2500);
			await replacement;
		});
		const navigating = vi.spyOn(f.router, "navigate");
		await replayClickFn(f.clickFn);
		expect(navigating).not.toHaveBeenCalled();
		await act(async () => {
			const control = f.container.querySelector<HTMLAnchorElement>(
				`[data-action="${f.action}"]`,
			);
			if (!control) throw new Error("Missing current exit action.");
			control.click();
			control.click();
		});
		expect(navigating).toHaveBeenCalledOnce();
		expect(navigating).toHaveBeenCalledWith(
			expect.objectContaining({
				to: saveFailure
					? "/desktop/action/recover-game-save"
					: "/desktop/action/discard-failed-game",
				search: {
					packageId: saveFailure ? packageId : "replacement",
				},
				replace: true,
			}),
		);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(0);
			await vi.advanceTimersByTimeAsync(2500);
		});
		if (saveFailure)
			expect(clearSaveMock).toHaveBeenCalledExactlyOnceWith({
				packageId,
			});
		else expect(clearSaveMock).not.toHaveBeenCalled();
	},
);
