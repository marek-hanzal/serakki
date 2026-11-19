// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import {
	cleanupGameDirectorySelectorTests,
	renderGameDirectorySelector,
} from "~test/game-selector/ui/GameDirectorySelector.test/fixture";

afterEach(async () => {
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});

const catalog: GameDirectoryCatalog = {
	awaitIdleFx: Effect.void,
	state: Effect.runSync(
		SubscriptionRef.make<GameDirectoryCatalog.State>({
			type: "ready",
			games: [],
		}),
	),
	refreshFx: Effect.void,
	importFileFx: () => Effect.die("Unexpected import."),

	removeFx: () => Effect.die("Unexpected removal."),
};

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
			catalog,
			loadProjectsFn: () => projects,
		});
		Object.defineProperty(readTestRendererApiFn(), "studio", {
			configurable: true,
			value: {
				importJsonDirectoryFn,
			},
		});
		const openFolder = container.querySelector<HTMLButtonElement>(
			'[data-action="open project folder"]',
		);
		if (openFolder === null) throw new Error("Missing Studio folder action.");

		await act(async () => {
			openFolder.click();
			await Promise.resolve();
		});

		await vi.waitFor(() => {
			expect(importJsonDirectoryFn).toHaveBeenCalledOnce();
			expect(container.querySelector('[data-row-kind="project"]')).not.toBeNull();
			expect(openFolder.disabled).toBe(false);
		});
		expect(router.state.location.pathname).toBe("/desktop/projects");
		const projectLink = container.querySelector<HTMLAnchorElement>(
			'a[href="/desktop/studio/project-existing"]',
		);
		if (projectLink === null) throw new Error("Missing imported project.");
		await act(async () => projectLink.click());
		expect(router.state.location.pathname).toBe("/desktop/studio/project-existing");
	});
});
