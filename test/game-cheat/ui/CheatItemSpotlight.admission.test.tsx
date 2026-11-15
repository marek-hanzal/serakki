// @vitest-environment jsdom

import { Effect } from "effect";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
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
	selectFn?: (itemUid: number) => void;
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
afterEach(async () => {
	await afterEachSpotlightTest();
	vi.useRealTimers();
});

it.each([
	"menu",
	"detail",
	"load",
	"retirement",
] as const)(
	"preempts open Spotlight synchronously under %s without admitting a retained selection or stealing focus",
	async (higher) => {
		const { game, container, readMenu, readDetail } = await renderSpotlight({
			alwaysAvailable: higher === "retirement",
		});
		const itemId = Effect.runSync(
			Effect.flatMap(makeRuntimeIdAllocatorFx(), (allocator) => allocator.issue),
		);
		const origin = document.createElement("button");
		const higherFocus = document.createElement("button");
		document.body.append(origin, higherFocus);
		origin.focus();
		await toggleSpotlight();
		const selectFn = retained.selectFn;
		if (selectFn === undefined) throw new Error("Missing selection callback.");
		await act(async () => {
			if (higher === "menu") readMenu().openForSystemPauseFn();
			else if (higher === "load") expect(readMenu().beginActionFn("load")).toBe(true);
			else if (higher === "retirement") Effect.runSync(game.presentation.retireFx);
			else {
				expect(
					await Effect.runPromise(
						readDetail().openItemDetailFx({
							itemId,
						}),
					),
				).toBe(true);
			}
			higherFocus.focus();
			selectFn(201);
		});
		expect(spotlightState.spawn).not.toHaveBeenCalled();
		expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
		expect(document.activeElement).toBe(higherFocus);
		await toggleSpotlight();
		expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
		if (higher === "detail") {
			await act(async () =>
				higherFocus.dispatchEvent(
					new KeyboardEvent("keydown", {
						key: "Escape",
						bubbles: true,
						cancelable: true,
					}),
				),
			);
		}
		await act(async () => {
			if (higher === "menu") {
				readMenu().completeEnterFn();
				readMenu().closeFn();
				selectFn(201);
			} else if (higher === "detail") {
				const state = readDetail().state;
				if (state.phase !== "exiting") throw new Error("Expected Escape to close Detail.");
				Effect.runSync(readDetail().completeExitFx(state.generation));
			}
			selectFn(201);
		});
		if (higher === "menu") await act(async () => readMenu().completeExitFn());
		expect(spotlightState.spawn).not.toHaveBeenCalled();
		expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
		if (higher === "load") {
			await act(async () => readMenu().completeActionFn("load"));
			await toggleSpotlight();
			expect(readSearchInput(container)).not.toBeNull();
		}
	},
);

it("preserves localized search and exact selection across language and metadata changes, but retires them on session replacement", async () => {
	const { container, game, render } = await renderSpotlight({
		language: "cs",
	});
	vi.useFakeTimers();
	const origin = document.createElement("button");
	document.body.append(origin);
	origin.focus();
	const restoreFn = vi.spyOn(origin, "focus");
	await toggleSpotlight();
	await changeSearchQuery(readSearchInput(container), "Hruška");
	await act(async () => vi.advanceTimersByTime(250));
	await render(true, {
		...game,
	});
	expect(readSearchInput(container).value).toBe("Hruška");
	expect(
		container.querySelector('[data-ui="ItemSpotlightOption"]')?.getAttribute("data-item-uid"),
	).toBe("202");
	await render(true, game, "zh-Hans");
	await changeSearchQuery(readSearchInput(container), "梨");
	await act(async () => vi.advanceTimersByTime(250));
	const selected = container.querySelector<HTMLButtonElement>('[data-ui="ItemSpotlightOption"]');
	if (selected === null) throw new Error("Missing localized result.");
	await act(async () => selected.click());
	expect(spotlightState.spawn).toHaveBeenCalledExactlyOnceWith(202);
	spotlightState.spawn.mockClear();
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
		oldSelectFn(202);
		oldQueryFn("stale");
		oldCloseFn();
	});
	expect(spotlightState.spawn).not.toHaveBeenCalled();
	expect(readSearchInput(container).value).toBe("");
	await render(true, game);
	expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
	await act(async () => oldSelectFn(201));
	expect(spotlightState.spawn).not.toHaveBeenCalled();
});

it("checks the canonical preference before a retained selection and never reopens automatically", async () => {
	const { container } = await renderSpotlight();
	await toggleSpotlight();
	const selectFn = retained.selectFn;
	if (selectFn === undefined) throw new Error("Missing selection callback.");
	await act(async () => {
		setCheatAvailability(false);
		selectFn(201);
	});
	expect(spotlightState.spawn).not.toHaveBeenCalled();
	expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
	await act(async () => setCheatAvailability(true));
	expect(container.querySelector('[data-ui="CheatItemSpotlight"]')).toBeNull();
	await toggleSpotlight();
	expect(readSearchInput(container).value).toBe("");
});
