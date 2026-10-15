// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import {
	cleanupGameDirectorySelectorTests,
	renderGameDirectorySelector,
} from "~test/game-selector/ui/GameDirectorySelector.test/fixture";

afterEach(async () => {
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});

describe("GameDirectorySelector import settlement", () => {
	it("keeps game cards visible beside one pending import card and blocks overlapping actions", async () => {
		let finishSelection!: (sourcePath: string) => void;
		const selection = new Promise<string>((resolve) => {
			finishSelection = resolve;
		});
		const selectImportFileFn = vi.fn(() => selection);
		let finishImport!: (directory: GameDirectoryDescriptor) => void;
		const imported: GameDirectoryDescriptor = {
			packageId: "package:imported",
			contentHash: "c".repeat(64),
			title: "Imported package",
			runtime: "mini" as const,
			version: "1.0",
			serakki: "1",
			projectRevision: 1,
			source: "user",
			overridesBundled: false,
			filename: "imported.directory",
		};
		const importing = new Promise<GameDirectoryDescriptor>((resolve) => {
			finishImport = resolve;
		});
		const existing = {
			...imported,
			packageId: "package:local",
			title: "Existing package",
		};
		const catalogState = Effect.runSync(
			SubscriptionRef.make<GameDirectoryCatalog.State>({
				type: "ready",
				games: [
					existing,
				],
			}),
		);
		const importFileFx = vi.fn(() =>
			Effect.promise(() => importing).pipe(
				Effect.tap((directory) =>
					SubscriptionRef.set(catalogState, {
						type: "ready",
						games: [
							existing,
							directory,
						],
					}),
				),
			),
		);
		const removeFx = vi.fn(() => Effect.void);
		const catalog: GameDirectoryCatalog = {
			awaitIdleFx: Effect.void,
			state: catalogState,
			refreshFx: Effect.void,
			importFileFx,
			installFx: () => Effect.die("unused"),
			removeFx,
		};
		const { container, router } = await renderGameDirectorySelector({
			catalog,
			selectImportFileFn,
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
			importButton.click();
			await Promise.resolve();
		});
		expect(selectImportFileFn).toHaveBeenCalledTimes(1);
		expect(importFileFx).not.toHaveBeenCalled();
		expect(container.querySelector('[data-ui="YourGamesImportPending"]')).toBeNull();
		expect(importButton.disabled).toBe(true);
		await act(async () => {
			importButton.click();
			finishSelection("/selected/game");
			await selection;
		});
		expect(selectImportFileFn).toHaveBeenCalledTimes(1);
		expect(importFileFx).toHaveBeenCalledWith("/selected/game");
		expect(importFileFx).toHaveBeenCalledTimes(1);
		expect(container.querySelectorAll('[data-ui="YourGamesImportPending"]')).toHaveLength(1);
		const pendingCard = container.querySelector('[data-ui="YourGamesImportPending"]');
		expect(container.querySelectorAll('[data-row-kind="directory"]')).toHaveLength(1);
		expect(removeButton.disabled).toBe(true);
		expect(playLink.getAttribute("data-ui-disabled")).toBe("true");
		expect(importButton.disabled).toBe(true);

		await act(async () => {
			importButton.click();
			removeButton.click();
			playLink.click();
			await Promise.resolve();
		});
		expect(importFileFx).toHaveBeenCalledTimes(1);
		expect(removeFx).not.toHaveBeenCalled();
		expect(router.state.location.pathname).toBe("/desktop/games");

		await act(async () => {
			await Effect.runPromise(
				SubscriptionRef.set(catalogState, {
					type: "ready",
					games: [
						existing,
						imported,
					],
				}),
			);
		});
		expect(container.querySelectorAll('[data-row-kind="directory"]')).toHaveLength(1);
		expect(container.querySelector('[data-ui="YourGamesImportPending"]')).toBe(pendingCard);

		await act(async () => {
			finishImport(imported);
			await importing;
			await Promise.resolve();
			await Promise.resolve();
		});
		expect(router.state.location.pathname).toBe("/desktop/games");
		expect(container.querySelector('[data-ui="YourGamesImportPending"]')).toBeNull();
		expect(container.querySelectorAll('[data-row-kind="directory"]')).toHaveLength(2);
		const importedLink = container.querySelector<HTMLAnchorElement>(
			'a[href="/desktop/action/load-game/package%3Aimported"]',
		);
		if (importedLink === null) throw new Error("Missing imported game card.");
		expect(importedLink.closest('[data-ui="YourGamesRow"]')).toBe(pendingCard);
		expect(importButton.disabled).toBe(false);
		let finishReimport!: () => void;
		const reimporting = new Promise<void>((resolve) => {
			finishReimport = resolve;
		});
		importFileFx.mockImplementationOnce(() =>
			Effect.promise(() => reimporting).pipe(Effect.as(imported)),
		);
		await act(async () => {
			importButton.click();
		});
		const secondPendingCard = container.querySelector('[data-ui="YourGamesImportPending"]');
		expect(secondPendingCard).not.toBeNull();
		expect(secondPendingCard).not.toBe(pendingCard);
		expect(container.querySelectorAll('[data-row-kind="directory"]')).toHaveLength(2);
		await act(async () => {
			finishReimport();
			await reimporting;
		});
		const reimportedLink = container.querySelector<HTMLAnchorElement>(
			'a[href="/desktop/action/load-game/package%3Aimported"]',
		);
		if (reimportedLink === null) throw new Error("Missing reimported game card.");
		expect(reimportedLink.closest('[data-ui="YourGamesRow"]')).toBe(secondPendingCard);
		expect(container.querySelectorAll('[data-row-kind="directory"]')).toHaveLength(2);
		expect(router.state.location.pathname).toBe("/desktop/games");
		await act(async () => {
			reimportedLink.click();
		});
		expect(router.state.location.pathname).toBe("/desktop/action/load-game/package%3Aimported");
	});
});
