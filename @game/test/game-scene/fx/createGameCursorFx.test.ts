// @vitest-environment jsdom
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, expect, it, vi } from "vitest";

import { createGameCursorFx } from "~/game-scene/fx/createGameCursorFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	SyntheticConfigUids as U,
	syntheticGameConfig,
} from "~test/game-config/support/syntheticConfig";

afterEach(() => {
	vi.restoreAllMocks();
	Reflect.deleteProperty(document, "elementFromPoint");
	document.body.replaceChildren();
});

it("tracks captured pointer movement through Board transitions and shell retirement", async () => {
	const registry = AtomRegistry.make();
	const host = document.createElement("main");
	const canvas = document.createElement("canvas");
	host.append(canvas);
	document.body.append(host);
	let hit: Element = canvas;
	Object.defineProperty(document, "elementFromPoint", {
		configurable: true,
		value: () => hit,
	});
	vi.spyOn(host, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 600, 800));
	vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(64);
	vi.spyOn(HTMLImageElement.prototype, "src", "set").mockImplementation(function (
		this: HTMLImageElement,
	) {
		queueMicrotask(() => this.dispatchEvent(new Event("load")));
	});
	const cursor = await Effect.runPromise(
		createGameCursorFx({
			host,
			game: {
				config: prepareGameConfigFn({
					...syntheticGameConfig,
					cursors: {
						default: {
							artwork: U.waterArtwork,
							hotspotX: 25,
							hotspotY: 50,
						},
					},
				}),
				getResourceUrlFn: () => "/cursor.avif",
			},
		}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
	);
	const image = document.querySelector('[data-ui="GameCursor"]');
	if (!(image instanceof HTMLElement)) throw new Error("The cursor anchor did not mount.");
	const stopGestureFn = (event: Event) => event.stopImmediatePropagation();
	window.addEventListener("pointermove", stopGestureFn, true);
	const moveFn = (x: number, y: number, target: HTMLElement = canvas, type = "pointermove") => {
		hit = target;
		const event = new MouseEvent(type, {
			bubbles: true,
			clientX: x,
			clientY: y,
		});
		Object.defineProperty(event, "pointerType", {
			value: "mouse",
		});
		target.dispatchEvent(event);
	};
	try {
		moveFn(100, 120);
		expect(image.hidden).toBe(false);
		canvas.dataset.uiBoardTransition = "true";
		await Promise.resolve();
		expect(image.hidden).toBe(true);
		expect(document.documentElement.style.getPropertyValue("--ak-board-cursor-visible")).toBe(
			"0",
		);
		moveFn(210, 230);
		expect(image.hidden).toBe(true);
		delete canvas.dataset.uiBoardTransition;
		await Promise.resolve();
		expect(image.hidden).toBe(false);
		moveFn(250, 270, host, "pointerleave");
		expect(image.hidden).toBe(false);
		moveFn(700, 900);
		expect(image.hidden).toBe(true);
		expect(document.documentElement.hasAttribute("data-game-cursor")).toBe(false);
		moveFn(400, 420);
		expect(image.hidden).toBe(false);
		await Effect.runPromise(cursor.closeFx);
		expect(image.isConnected).toBe(false);
		expect(document.documentElement.hasAttribute("data-game-cursor")).toBe(false);
		moveFn(500, 520);
		expect(image.hidden).toBe(true);
	} finally {
		await Effect.runPromise(cursor.closeFx);
		registry.dispose();
		window.removeEventListener("pointermove", stopGestureFn, true);
	}
});
