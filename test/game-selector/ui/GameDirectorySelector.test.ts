// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import {
	cleanupGameDirectorySelectorTests,
	renderGameDirectorySelector,
} from "~test/game-selector/ui/GameDirectorySelector.test/fixture";

const build = vi.hoisted(
	(): {
		mode: "game" | "mini";
	} => ({
		mode: "game",
	}),
);
vi.mock("~/application-build/constant/SerakkiBuild", () => ({
	SerakkiBuild: build,
}));

afterEach(async () => {
	build.mode = "game";
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});

describe("GameDirectorySelector", () => {
	it("keeps Editor projects available when the GameDirectory catalog fails", async () => {
		const catalog: GameDirectoryCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<GameDirectoryCatalog.State>({
					type: "failed",
					error: new Error("Package scan failed"),
				}),
			),
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("unused"),
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const { container, router } = await renderGameDirectorySelector({
			catalog,
			projects: [
				{
					type: "valid",
					ownership: "managed",
					project: {
						projectId: "game:editor-only",
						title: "Editor game",
						version: {
							major: 1,
							minor: 0,
						},
						createdAtMs: 1,
						updatedAtMs: 2,
					},
				},
			],
		});

		expect(container.textContent).toContain("Package scan failed");
		await act(async () =>
			container.querySelector<HTMLButtonElement>('[data-ui="YourGamesPanelSwitch"]')?.click(),
		);
		expect(container.querySelector('[data-ui="YourGamesRow"]')?.textContent).toContain(
			"Editor game",
		);
		const card = container.querySelector<HTMLAnchorElement>('[data-ui="YourGamesCardOpen"]');
		if (card === null) throw new Error("Missing project card.");
		await act(async () => card.click());
		expect(router.state.location.pathname).toBe(
			"/desktop/studio/game%3Aeditor-only/editor/items/list",
		);
	});
});
