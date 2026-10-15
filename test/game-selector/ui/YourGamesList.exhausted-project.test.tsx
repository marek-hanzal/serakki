// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, expect, it } from "vitest";

import { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import {
	cleanupGameDirectorySelectorTests,
	renderGameDirectorySelector,
} from "~test/game-selector/ui/GameDirectorySelector.test/fixture";

afterEach(cleanupGameDirectorySelectorTests);

it("keeps a schema-admitted exhausted project openable when its timestamp exceeds Date's range", async () => {
	const candidate = ProjectCandidateSchema.parse({
		type: "valid",
		ownership: "external",
		project: {
			projectId: "exhausted-project",
			title: "Exhausted project",
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: Number.MAX_SAFE_INTEGER,
		},
	});
	const catalog: GameDirectoryCatalog = {
		state: Effect.runSync(
			SubscriptionRef.make<GameDirectoryCatalog.State>({
				type: "ready",
				games: [],
			}),
		),
		awaitIdleFx: Effect.void,
		refreshFx: Effect.void,
		importFileFx: () => Effect.die("Unused import"),
		installFx: () => Effect.die("Unused install"),
		removeFx: () => Effect.die("Unused remove"),
	};
	const { container, router, caughtFn } = await renderGameDirectorySelector({
		catalog,
		projects: [
			candidate,
		],
	});
	const switchButton = container.querySelector<HTMLButtonElement>(
		'[data-ui="YourGamesPanelSwitch"]',
	);
	if (switchButton === null) throw new Error("Project panel switch is missing.");
	await act(async () => switchButton.click());
	expect(caughtFn).not.toHaveBeenCalled();
	const card = container.querySelector<HTMLAnchorElement>('[data-ui="YourGamesCardOpen"]');
	if (card === null) throw new Error("Exhausted project card is missing.");
	await act(async () => card.click());
	expect(router.state.location.pathname).toBe(
		"/desktop/studio/exhausted-project/editor/items/list",
	);
	expect(caughtFn).not.toHaveBeenCalled();
});

it("opens an exact surrogate project identity without crashing or aliasing the Projects panel", async () => {
	const projectId = "\ud800";
	const projects = [
		projectId,
		"\ufffd",
	].map((id) =>
		ProjectCandidateSchema.parse({
			type: "valid",
			ownership: "external",
			project: {
				projectId: id,
				title: "Exact identity",
				version: {
					major: 1,
					minor: 0,
				},
				createdAtMs: 1,
				updatedAtMs: 1,
			},
		}),
	);
	const catalog: GameDirectoryCatalog = {
		state: Effect.runSync(
			SubscriptionRef.make<GameDirectoryCatalog.State>({
				type: "ready",
				games: [],
			}),
		),
		awaitIdleFx: Effect.void,
		refreshFx: Effect.void,
		importFileFx: () => Effect.die("Unused import"),
		installFx: () => Effect.die("Unused install"),
		removeFx: () => Effect.die("Unused remove"),
	};
	const { container, router, caughtFn } = await renderGameDirectorySelector({
		catalog,
		projects,
	});
	const switchButton = container.querySelector<HTMLButtonElement>(
		'[data-ui="YourGamesPanelSwitch"]',
	);
	if (switchButton === null) throw new Error("Project panel switch is missing.");
	await act(async () => switchButton.click());
	expect(caughtFn).not.toHaveBeenCalled();
	const card = container.querySelector<HTMLAnchorElement>('[data-ui="YourGamesCardOpen"]');
	if (card === null) throw new Error("Exact project card is missing.");
	await act(async () => card.click());
	expect(router.state.matches.at(-1)?.params).toMatchObject({
		projectId,
	});
	expect(caughtFn).not.toHaveBeenCalled();
});
