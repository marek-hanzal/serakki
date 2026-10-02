// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";
import type { ProjectCandidate } from "~/project-authoring/schema/ProjectCandidateSchema";
import {
	buttonByText,
	cleanupSerapackSelectorTests,
	renderSerapackSelector,
} from "~test/serapack-selector/ui/SerapackSelector.test/fixture";

afterEach(async () => {
	await cleanupSerapackSelectorTests();
	vi.restoreAllMocks();
});

const createCatalog = ({
	refreshFx = Effect.void,
}: {
	readonly refreshFx?: SerapackCatalog["refreshFx"];
} = {}): SerapackCatalog => ({
	awaitIdleFx: Effect.void,
	state: Effect.runSync(
		SubscriptionRef.make<SerapackCatalog.State>({
			type: "ready",
			serapacks: [
				{
					packageId: "serakki",
					contentHash: "a".repeat(64),
					title: "Custom Serakki",
					runtime: "mini" as const,
					version: "1.0",
					serakki: "1",
					projectRevision: 1,
					provenance: {
						type: "community",
					},
					source: "user",
					overridesBundled: true,
					filename: "serakki.serapack",
				},
			],
		}),
	),
	refreshFx,
	importFileFx: () => Effect.die("Unexpected import."),
	installFx: () => Effect.die("Unexpected install."),
	removeFx: () => Effect.die("Unexpected removal."),
});

describe("SerapackSelector catalog tools", () => {
	it("labels a user override and exposes folder and refresh operations", async () => {
		const refresh = vi.fn();
		const openUserDirectory = vi.fn(() => Promise.resolve());
		const { container } = await renderSerapackSelector({
			catalog: createCatalog({
				refreshFx: Effect.sync(refresh),
			}),
			openUserDirectory,
		});

		expect(container.textContent).toContain("Community");
		expect(container.textContent).toContain("User override");
		expect(buttonByText(container, "Remove")).toBeInstanceOf(HTMLButtonElement);

		await act(async () => {
			buttonByText(container, "Open Serapack folder").click();
			await Promise.resolve();
			await Promise.resolve();
		});
		expect(openUserDirectory).toHaveBeenCalledOnce();

		await act(async () => {
			buttonByText(container, "Refresh").click();
			await Promise.resolve();
			await Promise.resolve();
		});
		expect(refresh).toHaveBeenCalledOnce();
	});

	it("blocks overlapping catalog actions until a manual refresh settles", async () => {
		let finishRefresh!: () => void;
		const refreshing = new Promise<void>((resolve) => {
			finishRefresh = resolve;
		});
		const openUserDirectory = vi.fn(() => Promise.resolve());
		const { container } = await renderSerapackSelector({
			catalog: createCatalog({
				refreshFx: Effect.promise(() => refreshing),
			}),
			openUserDirectory,
		});
		const refreshButton = buttonByText(container, "Refresh");
		const folderButton = buttonByText(container, "Open Serapack folder");

		await act(async () => {
			refreshButton.click();
			await Promise.resolve();
		});
		expect(container.textContent).not.toContain("Refreshing packages…");
		expect(container.textContent).toContain("Custom Serakki");
		expect(refreshButton.disabled).toBe(true);
		expect(folderButton.disabled).toBe(true);
		folderButton.click();
		expect(openUserDirectory).not.toHaveBeenCalled();

		await act(async () => {
			finishRefresh();
			await refreshing;
			await Promise.resolve();
			await Promise.resolve();
		});
		expect(refreshButton.disabled).toBe(false);
		expect(folderButton.disabled).toBe(false);
	});

	it("refreshes the authoritative project list after folder import and stays in the catalog", async () => {
		let projects: ReadonlyArray<ProjectCandidate> = [];
		const project = {
			projectId: "project-existing",
			title: "Existing project",
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 2,
		};
		const importJsonDirectoryFn = vi.fn(async () => {
			projects = [
				{
					type: "valid",
					ownership: "external",
					project,
				},
			];
			return {
				type: "success" as const,
				value: project,
			};
		});
		const { container, router } = await renderSerapackSelector({
			catalog: createCatalog(),
			loadProjectsFn: () => projects,
		});
		Object.defineProperty(window.serakki, "editor", {
			configurable: true,
			value: {
				importJsonDirectoryFn,
			},
		});
		await act(async () =>
			container.querySelector<HTMLButtonElement>('[data-ui="YourGamesPanelSwitch"]')?.click(),
		);
		const openFolder = container.querySelector<HTMLButtonElement>(
			'[data-ui="YourGamesOpenProjectFolder"]',
		);
		if (openFolder === null) throw new Error("Missing Editor folder action.");

		await act(async () => {
			openFolder.click();
			await Promise.resolve();
		});

		await vi.waitFor(() => {
			expect(importJsonDirectoryFn).toHaveBeenCalledOnce();
			expect(container.querySelector('[data-row-kind="project"]')).not.toBeNull();
			expect(openFolder.disabled).toBe(false);
		});
		expect(router.state.location.pathname).toBe("/serapacks");
		expect(container.querySelector('[data-ui="YourGamesOpenProjectFolder"]')).toBe(openFolder);
		const projectLink = container.querySelector<HTMLAnchorElement>(
			'a[href="/editor/project-existing/editor/items/list"]',
		);
		if (projectLink === null) throw new Error("Missing imported project.");
		await act(async () => projectLink.click());
		expect(router.state.location.pathname).toBe("/editor/project-existing/editor/items/list");
	});
});
