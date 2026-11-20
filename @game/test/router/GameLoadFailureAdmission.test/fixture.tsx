import { Effect } from "effect";
import { act, forwardRef, type MouseEventHandler } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, vi } from "vitest";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import type { ButtonAnchor } from "~/primitive/type/ButtonAnchor";
import {
	createGameFxMock,
	createHarness,
	loadRoute,
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "~test/router/GameLoadRouteLifecycle.test/fixture";
let latestClickFn: MouseEventHandler<HTMLAnchorElement> | undefined;
vi.mock("~/primitive/ui/createButtonAnchorFn", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/primitive/ui/createButtonAnchorFn")>();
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
export const replayClickFn = async (onClickFn: MouseEventHandler<HTMLAnchorElement>) => {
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
export const mountFailureFn = async (saveFailure: boolean) => {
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
	const f = createHarness(`/action/load-game/${packageId}`);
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
