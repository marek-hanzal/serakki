// @vitest-environment jsdom

import { Effect } from "effect";
import { act, createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
	afterEachSpotlightTest,
	beforeEachSpotlightTest,
	changeSearchQuery,
	createGame,
	readSearchInput,
	renderSpotlight,
	spotlightState,
	setCheatAvailability,
	toggleSpotlight,
} from "./CheatItemSpotlight.test/harness";

const retained = vi.hoisted<{
	selectFn?: (itemUid: string) => void;
	closeFn?: () => void;
	queryFn?: (query: string) => void;
}>(() => ({}));
vi.mock("~/ui/ui/ItemSpotlight", async (importOriginal) => {
	const original = await importOriginal<typeof import("~/ui/ui/ItemSpotlight")>();
	return {
		ItemSpotlight: (props: Parameters<typeof original.ItemSpotlight>[0]) => {
			retained.selectFn = props.onSelectItemFn;
			retained.closeFn = props.onCloseFn;
			retained.queryFn = props.onQueryChangeFn;
			return createElement(original.ItemSpotlight, props);
		},
	};
});

beforeEach(beforeEachSpotlightTest);
afterEach(afterEachSpotlightTest);

const dispatchToggleFn = () =>
	document.dispatchEvent(
		new KeyboardEvent("keydown", {
			key: "p",
			code: "KeyP",
			ctrlKey: true,
			bubbles: true,
			cancelable: true,
		}),
	);

it.each([
	"menu",
	"detail",
] as const)("rejects a same-tick shortcut when %s takes admission", async (higher) => {
	const onBeforeOpenFn = vi.fn();
	const { game, container, readMenu, readDetail } = await renderSpotlight({
		onBeforeOpenFn,
	});
	await act(async () => {
		if (higher === "menu") readMenu().openFn();
		else {
			const itemUid = game.config.itemById.keys().next().value;
			if (itemUid === undefined) throw new Error("Missing definition.");
			Effect.runSync(
				readDetail().openItemDefinitionDetailFx({
					itemUid,
				}),
			);
		}
		dispatchToggleFn();
	});
	expect(onBeforeOpenFn).not.toHaveBeenCalled();
	expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
});

it.each([
	"menu",
	"detail",
] as const)(
	"preempts open Spotlight synchronously under %s without admitting a retained selection or stealing focus",
	async (higher) => {
		const { game, container, readMenu, readDetail } = await renderSpotlight();
		const origin = document.createElement("button");
		const higherFocus = document.createElement("button");
		document.body.append(origin, higherFocus);
		origin.focus();
		await toggleSpotlight();
		const selectFn = retained.selectFn;
		if (selectFn === undefined) throw new Error("Missing selection callback.");
		await act(async () => {
			if (higher === "menu") readMenu().openFn();
			else {
				const itemUid = game.config.itemById.keys().next().value;
				if (itemUid === undefined) throw new Error("Missing definition.");
				Effect.runSync(
					readDetail().openItemDefinitionDetailFx({
						itemUid,
					}),
				);
			}
			higherFocus.focus();
			selectFn("item:alpha");
		});
		expect(spotlightState.spawn).not.toHaveBeenCalled();
		expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
		expect(document.activeElement).toBe(higherFocus);
		await act(async () => {
			if (higher === "menu") {
				readMenu().completeEnterFn();
				readMenu().closeFn();
				selectFn("item:alpha");
			} else {
				const state = readDetail().state;
				if (state.phase === "closed") throw new Error("Missing Detail.");
				const closing = Effect.runPromise(readDetail().closeFx());
				Effect.runSync(readDetail().completeExitFx(state.generation));
				await closing;
			}
			selectFn("item:alpha");
		});
		if (higher === "menu") await act(async () => readMenu().completeExitFn());
		expect(spotlightState.spawn).not.toHaveBeenCalled();
		expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
	},
);

it("preserves the draft across a metadata wrapper but retires it and retained callbacks on session replacement", async () => {
	const { container, game, render } = await renderSpotlight();
	const origin = document.createElement("button");
	document.body.append(origin);
	origin.focus();
	const restoreFn = vi.spyOn(origin, "focus");
	await toggleSpotlight();
	await changeSearchQuery(readSearchInput(container), "beta");
	await render(true, {
		...game,
	});
	expect(readSearchInput(container).value).toBe("beta");
	const oldSelectFn = retained.selectFn;
	const oldCloseFn = retained.closeFn;
	const oldQueryFn = retained.queryFn;
	if (oldSelectFn === undefined || oldCloseFn === undefined || oldQueryFn === undefined)
		throw new Error("Missing old callbacks.");
	const successor = await createGame();
	await render(true, successor);
	expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
	expect(restoreFn).not.toHaveBeenCalled();
	await toggleSpotlight();
	expect(readSearchInput(container).value).toBe("");
	await act(async () => {
		oldSelectFn("item:beta");
		oldQueryFn("stale");
		oldCloseFn();
	});
	expect(spotlightState.spawn).not.toHaveBeenCalled();
	expect(readSearchInput(container).value).toBe("");
	await render(true, game);
	expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
	await act(async () => oldSelectFn("item:alpha"));
	expect(spotlightState.spawn).not.toHaveBeenCalled();
});

it("retains a spawn accepted and closed in the same tick until its first reopen", async () => {
	const { container } = await renderSpotlight();
	await toggleSpotlight();
	spotlightState.mode = "pending";
	const selectFn = retained.selectFn;
	const closeFn = retained.closeFn;
	if (selectFn === undefined || closeFn === undefined) throw new Error("Missing callbacks.");
	await act(async () => {
		selectFn("item:alpha");
		closeFn();
	});
	const completeFn = spotlightState.complete;
	if (completeFn === undefined) throw new Error("Missing pending spawn.");
	await act(async () => completeFn());
	await toggleSpotlight();
	expect(
		container
			.querySelector('[data-ui="CheatItemSpotlightStatus"]')
			?.getAttribute("data-ui-status"),
	).toBe("success");
	await toggleSpotlight();
	await toggleSpotlight();
	expect(
		container
			.querySelector('[data-ui="CheatItemSpotlightStatus"]')
			?.getAttribute("data-ui-status"),
	).toBe("idle");
});

it("rechecks admission after the Board's before-open callback", async () => {
	let preemptFn: () => void = () => undefined;
	const { container, readMenu } = await renderSpotlight({
		onBeforeOpenFn: () => preemptFn(),
	});
	preemptFn = readMenu().openFn;
	await toggleSpotlight();
	expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
});

it("checks the canonical preference before a retained selection and never reopens automatically", async () => {
	const { container } = await renderSpotlight();
	await toggleSpotlight();
	const selectFn = retained.selectFn;
	if (selectFn === undefined) throw new Error("Missing selection callback.");
	await act(async () => {
		setCheatAvailability(false);
		selectFn("item:alpha");
	});
	expect(spotlightState.spawn).not.toHaveBeenCalled();
	expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
	await act(async () => setCheatAvailability(true));
	expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
	await toggleSpotlight();
	expect(readSearchInput(container).value).toBe("");
});
