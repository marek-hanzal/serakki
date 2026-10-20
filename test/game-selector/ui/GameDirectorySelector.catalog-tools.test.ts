import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import {
	cleanupGameDirectorySelectorTests,
	renderGameDirectorySelector,
} from "~test/game-selector/ui/GameDirectorySelector.test/fixture";

afterEach(async () => {
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});

const createCatalog = ({
	refreshFx = Effect.void,
}: {
	readonly refreshFx?: GameDirectoryCatalog["refreshFx"];
} = {}): GameDirectoryCatalog => ({
	awaitIdleFx: Effect.void,
	state: Effect.runSync(
		SubscriptionRef.make<GameDirectoryCatalog.State>({
			type: "ready",
			games: [
				{
					packageId: "serakki",
					contentHash: "a".repeat(64),
					title: "Custom Serakki",
					runtime: "mini" as const,
					version: "1.0",
					serakki: "1",
					projectRevision: 1,
					source: "user",
					overridesBundled: true,
					filename: "serakki.directory",
				},
			],
		}),
	),
	refreshFx,
	importFileFx: () => Effect.die("Unexpected import."),
	installFx: () => Effect.die("Unexpected install."),
	removeFx: () => Effect.die("Unexpected removal."),
});

describe("GameDirectorySelector catalog tools", () => {
	it("refreshes the authoritative project list after folder import and stays in the catalog", async () => {
		let projects: ReadonlyArray<ProjectCandidateSchema.Type> = [];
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
		const { container, router } = await renderGameDirectorySelector({
			catalog: createCatalog(),
			loadProjectsFn: () => projects,
		});
		Object.defineProperty(readTestRendererApiFn(), "editor", {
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
		expect(router.state.location.pathname).toBe("/desktop/games");
		expect(container.querySelector('[data-ui="YourGamesOpenProjectFolder"]')).toBe(openFolder);
		const projectLink = container.querySelector<HTMLAnchorElement>(
			'a[href="/desktop/studio/project-existing/editor/items/list"]',
		);
		if (projectLink === null) throw new Error("Missing imported project.");
		await act(async () => projectLink.click());
		expect(router.state.location.pathname).toBe(
			"/desktop/studio/project-existing/editor/items/list",
		);
	});
});
