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

describe("SerapackSelector action recovery", () => {
	it("releases removal ownership after a rejected mutation so the action can retry", async () => {
		const removeFx = vi
			.fn<SerapackCatalog["removeFx"]>()
			.mockReturnValueOnce(Effect.fail(new Error("removal rejected")))
			.mockReturnValue(Effect.void);
		const catalog: SerapackCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<SerapackCatalog.State>({
					type: "ready",
					serapacks: [
						{
							packageId: "package:local",
							contentHash: "b".repeat(64),
							title: "Local package",
							runtime: "mini" as const,
							version: "1.0",
							serakki: "1",
							projectRevision: 1,
							provenance: {
								type: "community",
							} as const,
							source: "user" as const,
							overridesBundled: false,
							filename: "local.serapack",
						},
					],
				}),
			),
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("Unexpected import."),
			installFx: () => Effect.die("unused"),
			removeFx,
		};
		const { container } = await renderSerapackSelector({
			catalog,
		});
		const removeButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="YourGamesRow"] button',
		);
		if (removeButton === null) throw new Error("Missing Remove action.");

		await act(async () => {
			removeButton.click();
			removeButton.click();
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(removeFx).toHaveBeenCalledTimes(1);
		await vi.waitFor(() => expect(container.textContent).toContain("removal rejected"));
		expect(removeButton.disabled).toBe(false);

		await act(async () => {
			removeButton.click();
			await Promise.resolve();
			await Promise.resolve();
		});
		expect(removeFx).toHaveBeenCalledTimes(2);
		expect(removeButton.disabled).toBe(false);
	});

	it("deduplicates import and releases it after a rejected mutation for retry", async () => {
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
		const importFileFx = vi
			.fn<SerapackCatalog["importFileFx"]>()
			.mockReturnValueOnce(Effect.fail(new Error("import rejected")))
			.mockReturnValue(Effect.succeed(imported));
		const catalog: SerapackCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<SerapackCatalog.State>({
					type: "ready",
					serapacks: [
						imported,
					],
				}),
			),
			refreshFx: Effect.void,
			importFileFx,
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("Unexpected removal."),
		};
		const { container, router } = await renderSerapackSelector({
			catalog,
		});
		const navigate = vi.spyOn(router, "navigate");
		const importButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="YourGamesSerapackImport"]',
		);
		if (importButton === null) throw new Error("Missing Serapack import control.");

		await act(async () => {
			importButton.click();
			importButton.click();
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(importFileFx).toHaveBeenCalledTimes(1);
		expect(navigate).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(container.textContent).toContain("import rejected"));
		expect(importButton.disabled).toBe(false);
		await vi.waitFor(() =>
			expect(container.querySelector('[data-ui="YourGamesImportPending"]')).toBeNull(),
		);
		expect(router.state.location.pathname).toBe("/serapacks");

		await act(async () => {
			importButton.click();
			await Promise.resolve();
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(importButton.disabled).toBe(false));
		expect(router.state.location.pathname).toBe("/serapacks");
		expect(importFileFx).toHaveBeenCalledTimes(2);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("cancels selection without importing and clears the pending card after import failure", async () => {
		let finishSelection!: (sourcePath: string | null) => void;
		const selection = new Promise<string | null>((resolve) => {
			finishSelection = resolve;
		});
		const selectImportFileFn = vi
			.fn<() => Promise<string | null>>()
			.mockReturnValueOnce(selection)
			.mockResolvedValueOnce("/selected/game.serapack")
			.mockResolvedValue(null);
		const importFileFx = vi.fn<SerapackCatalog["importFileFx"]>(() =>
			Effect.fail(new Error("import rejected")),
		);
		const catalog: SerapackCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<SerapackCatalog.State>({
					type: "ready",
					serapacks: [],
				}),
			),
			refreshFx: Effect.void,
			importFileFx,
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const { container, router } = await renderSerapackSelector({
			catalog,
			selectImportFileFn,
		});
		const importButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="YourGamesSerapackImport"]',
		);
		if (importButton === null) throw new Error("Missing Serapack import control.");
		await act(async () => {
			importButton.click();
		});
		await vi.waitFor(() =>
			expect(container.querySelector('[data-ui="YourGamesImportPending"]')).toBeNull(),
		);
		await act(async () => {
			finishSelection(null);
			await selection;
		});
		await vi.waitFor(() => expect(importButton.disabled).toBe(false));
		expect(importFileFx).not.toHaveBeenCalled();
		await act(async () => {
			importButton.click();
		});
		await vi.waitFor(() => expect(container.textContent).toContain("import rejected"));
		await vi.waitFor(() =>
			expect(container.querySelector('[data-ui="YourGamesImportPending"]')).toBeNull(),
		);
		expect(importButton.disabled).toBe(false);
		await act(async () => {
			importButton.click();
		});
		await vi.waitFor(() => expect(importButton.disabled).toBe(false));
		expect(selectImportFileFn).toHaveBeenCalledTimes(3);
		expect(importFileFx).toHaveBeenCalledTimes(1);
		expect(router.state.location.pathname).toBe("/serapacks");
	});
});
