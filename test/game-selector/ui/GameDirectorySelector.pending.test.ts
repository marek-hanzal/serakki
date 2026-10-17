// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import {
	buttonByText,
	cleanupGameDirectorySelectorTests,
	renderGameDirectorySelector,
} from "~test/game-selector/ui/GameDirectorySelector.test/fixture";

afterEach(async () => {
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});

describe("GameDirectorySelector pending actions", () => {
	it("blocks removal, card navigation, and panel shortcuts while an exact removal is pending", async () => {
		let finishRemove!: () => void;
		const removal = new Promise<void>((resolve) => {
			finishRemove = resolve;
		});
		const importFileFx = vi.fn<GameDirectoryCatalog["importFileFx"]>(() =>
			Effect.die("Unexpected import."),
		);
		const removeFx = vi.fn(() => Effect.promise(() => removal));
		const catalogState = {
			type: "ready" as const,
			games: [
				{
					packageId: "package:local",
					contentHash: "b".repeat(64),
					title: "Local package",
					runtime: "mini" as const,
					version: "1.0",
					serakki: "1",
					projectRevision: 1,
					source: "user" as const,
					overridesBundled: false,
					filename: "local.directory",
				},
			],
		};
		const catalog: GameDirectoryCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(SubscriptionRef.make<GameDirectoryCatalog.State>(catalogState)),
			refreshFx: Effect.void,
			importFileFx,
			installFx: () => Effect.die("unused"),
			removeFx,
		};
		const { container, router } = await renderGameDirectorySelector({
			catalog,
		});
		const removeButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="YourGamesRow"] button',
		);
		const playLink = container.querySelector<HTMLAnchorElement>(
			'a[href="/desktop/action/load-game/package%3Alocal"]',
		);
		const importButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="YourGamesGameDirectoryImport"]',
		);
		if (removeButton === null || playLink === null || importButton === null) {
			throw new Error("Missing GameDirectory selector controls.");
		}

		await act(async () => {
			removeButton.click();
			playLink.click();
			importButton.click();
			buttonByText(container, "Back").click();
			document.body.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "e",
					bubbles: true,
				}),
			);
			container.querySelector<HTMLButtonElement>('[data-ui="YourGamesPanelSwitch"]')?.click();
			await Promise.resolve();
		});

		expect(router.state.location.pathname).toBe("/desktop/games");
		expect(removeFx).toHaveBeenCalledTimes(1);
		expect(removeButton.disabled).toBe(true);
		expect(playLink.getAttribute("data-ui-disabled")).toBe("true");
		expect(importButton.disabled).toBe(true);
		expect(
			container
				.querySelector('[data-ui="YourGamesPanel"][data-ui-active="true"]')
				?.getAttribute("data-ui-collection"),
		).toBe("games");
		await act(async () => {
			document.body.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "e",
					bubbles: true,
				}),
			);
		});
		expect(
			container
				.querySelector('[data-ui="YourGamesPanel"][data-ui-active="true"]')
				?.getAttribute("data-ui-collection"),
		).toBe("games");

		await act(async () => {
			removeButton.click();
			playLink.click();
			importButton.click();
			await Promise.resolve();
		});
		expect(removeFx).toHaveBeenCalledTimes(1);
		expect(importFileFx).not.toHaveBeenCalled();
		expect(router.state.location.pathname).toBe("/desktop/games");

		await act(async () => {
			finishRemove();
			await removal;
			await Promise.resolve();
			await Promise.resolve();
		});
		expect(removeButton.disabled).toBe(false);
		expect(playLink.getAttribute("data-ui-disabled")).toBe("false");
		expect(importButton.disabled).toBe(false);
	});
});
