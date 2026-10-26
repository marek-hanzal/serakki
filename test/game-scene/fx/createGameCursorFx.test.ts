// @vitest-environment jsdom
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { createGameCursorFx } from "~/game-scene/fx/createGameCursorFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

afterEach(() => {
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

it("keeps one hotspot across shell controls and captured gestures, then retires all ownership", async () => {
	const host = document.createElement("main");
	const canvas = document.createElement("canvas");
	const button = document.createElement("button");
	host.append(canvas, button);
	document.body.append(host);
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
					...studioTestConfig,
					cursors: {
						default: {
							artwork: "item-water",
							hotspotX: 25,
							hotspotY: 50,
						},
					},
				}),
				getResourceUrlFn: () => "/cursor.avif",
			},
		}),
	);
	const image = document.querySelector('[data-ui="GameCursor"]');
	if (!(image instanceof HTMLImageElement)) throw new Error("The cursor image did not mount.");
	const stopGestureFn = (event: Event) => event.stopImmediatePropagation();
	window.addEventListener("pointermove", stopGestureFn, true);
	const moveFn = (x: number, y: number, target: HTMLElement = canvas, type = "pointermove") => {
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
		expect(image.style.transform).toBe("translate3d(88px, 96px, 0)");
		moveFn(200, 220, button);
		expect(image.hidden).toBe(false);
		expect(image.style.transform).toBe("translate3d(188px, 196px, 0)");
		moveFn(250, 270, host, "pointerleave");
		expect(image.hidden).toBe(false);
		moveFn(700, 900);
		expect(image.hidden).toBe(true);
		expect(document.documentElement.hasAttribute("data-game-cursor")).toBe(false);
		moveFn(400, 420, button);
		expect(image.hidden).toBe(false);
		await Effect.runPromise(cursor.closeFx);
		expect(image.isConnected).toBe(false);
		expect(document.documentElement.hasAttribute("data-game-cursor")).toBe(false);
		moveFn(500, 520);
		expect(image.hidden).toBe(true);
	} finally {
		await Effect.runPromise(cursor.closeFx);
		window.removeEventListener("pointermove", stopGestureFn, true);
	}
});
