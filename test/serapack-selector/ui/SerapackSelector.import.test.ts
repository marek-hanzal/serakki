// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SerapackDescriptor } from "~/serapack-catalog/type/SerapackDescriptor";
import type { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";
import {
	cleanupSerapackSelectorTests,
	renderSerapackSelector,
} from "~test/serapack-selector/ui/SerapackSelector.test/fixture";

afterEach(async () => {
	await cleanupSerapackSelectorTests();
	vi.restoreAllMocks();
});

describe("SerapackSelector import settlement", () => {
	it("keeps game cards visible beside one pending import card and blocks overlapping actions", async () => {
		let finishSelection!: (sourcePath: string) => void;
		const selection = new Promise<string>((resolve) => {
			finishSelection = resolve;
		});
		const selectImportFileFn = vi.fn(() => selection);
		let finishImport!: (serapack: SerapackDescriptor) => void;
		const imported: SerapackDescriptor = {
			packageId: "package:imported",
			contentHash: "c".repeat(64),
			title: "Imported package",
			runtime: "mini" as const,
			version: "1.0",
			serakki: "1",
			projectRevision: 1,
			provenance: {
				type: "community",
			},
			source: "user",
			overridesBundled: false,
			filename: "imported.serapack",
		};
		const importing = new Promise<SerapackDescriptor>((resolve) => {
			finishImport = resolve;
		});
		const existing = {
			...imported,
			packageId: "package:local",
			title: "Existing package",
		};
		const catalogState = Effect.runSync(
			SubscriptionRef.make<SerapackCatalog.State>({
				type: "ready",
				serapacks: [
					existing,
				],
			}),
		);
		const importFileFx = vi.fn(() =>
			Effect.promise(() => importing).pipe(
				Effect.tap((serapack) =>
					SubscriptionRef.set(catalogState, {
						type: "ready",
						serapacks: [
							existing,
							serapack,
						],
					}),
				),
			),
		);
		const removeFx = vi.fn(() => Effect.void);
		const catalog: SerapackCatalog = {
			awaitIdleFx: Effect.void,
			state: catalogState,
			refreshFx: Effect.void,
			importFileFx,
			installFx: () => Effect.die("unused"),
			removeFx,
		};
		const { container, router } = await renderSerapackSelector({
			catalog,
			selectImportFileFn,
		});
		const removeButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="YourGamesRow"] button',
		);
		const playLink = container.querySelector<HTMLAnchorElement>(
			'a[href="/action/load-game/package%3Alocal"]',
		);
		const importButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="YourGamesSerapackImport"]',
		);
		if (removeButton === null || playLink === null || importButton === null) {
			throw new Error("Missing Serapack selector controls.");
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
			finishSelection("/selected/game.serapack");
			await selection;
		});
		expect(selectImportFileFn).toHaveBeenCalledTimes(1);
		expect(importFileFx).toHaveBeenCalledWith("/selected/game.serapack");
		expect(importFileFx).toHaveBeenCalledTimes(1);
		expect(container.querySelectorAll('[data-ui="YourGamesImportPending"]')).toHaveLength(1);
		const pendingCard = container.querySelector('[data-ui="YourGamesImportPending"]');
		expect(container.querySelectorAll('[data-row-kind="serapack"]')).toHaveLength(1);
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
		expect(router.state.location.pathname).toBe("/serapacks");

		await act(async () => {
			await Effect.runPromise(
				SubscriptionRef.set(catalogState, {
					type: "ready",
					serapacks: [
						existing,
						imported,
					],
				}),
			);
		});
		expect(container.querySelectorAll('[data-row-kind="serapack"]')).toHaveLength(1);
		expect(container.querySelector('[data-ui="YourGamesImportPending"]')).toBe(pendingCard);

		await act(async () => {
			finishImport(imported);
			await importing;
			await Promise.resolve();
			await Promise.resolve();
		});
		expect(router.state.location.pathname).toBe("/serapacks");
		expect(container.querySelector('[data-ui="YourGamesImportPending"]')).toBeNull();
		expect(container.querySelectorAll('[data-row-kind="serapack"]')).toHaveLength(2);
		const importedLink = container.querySelector<HTMLAnchorElement>(
			'a[href="/action/load-game/package%3Aimported"]',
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
		expect(container.querySelectorAll('[data-row-kind="serapack"]')).toHaveLength(2);
		await act(async () => {
			finishReimport();
			await reimporting;
		});
		const reimportedLink = container.querySelector<HTMLAnchorElement>(
			'a[href="/action/load-game/package%3Aimported"]',
		);
		if (reimportedLink === null) throw new Error("Missing reimported game card.");
		expect(reimportedLink.closest('[data-ui="YourGamesRow"]')).toBe(secondPendingCard);
		expect(container.querySelectorAll('[data-row-kind="serapack"]')).toHaveLength(2);
		expect(router.state.location.pathname).toBe("/serapacks");
		await act(async () => {
			reimportedLink.click();
		});
		expect(router.state.location.pathname).toBe("/action/load-game/package%3Aimported");
	});
});
