// @vitest-environment jsdom

// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("GameMenuProvider", () => {
	it("serializes same-tick lifecycle and action claims", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		let menu: GameMenuControl | undefined;
		const Probe = () => {
			menu = useGameMenuControl();
			return null;
		};
		await act(async () => {
			root.render(createElement(GameMenuProvider, null, createElement(Probe)));
		});
		if (menu === undefined) throw new Error("Expected game menu control.");

		await act(async () => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					cancelable: true,
				}),
			);
			expect(menu?.beginActionFn("save")).toBe(false);
		});
		await act(async () => {
			menu?.completeEnterFn();
			expect(menu?.beginActionFn("save")).toBe(true);
			expect(menu?.beginActionFn("settings")).toBe(false);
			menu?.closeFn();
		});
		expect(menu.phase).toBe("open");
		expect(menu.activeAction).toBe("save");

		await act(async () => {
			menu?.completeActionFn("settings");
			expect(menu?.beginActionFn("settings")).toBe(false);
			menu?.completeActionFn("save");
			menu?.closeFn();
		});
		expect(menu.phase).toBe("exiting");
		expect(menu.activeAction).toBeNull();
	});
});
