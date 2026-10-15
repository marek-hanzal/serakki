// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import {
	cleanupGameDirectorySelectorTests,
	renderGameDirectorySelector,
} from "~test/game-selector/ui/GameDirectorySelector.test/fixture";

const build = vi.hoisted(
	(): {
		SERAKKI_MODE: "game" | "mini";
	} => ({
		SERAKKI_MODE: "game",
	}),
);
vi.mock("~/application-build/constant/SerakkiBuild", () => ({
	SerakkiBuild: build,
}));

afterEach(async () => {
	build.SERAKKI_MODE = "game";
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});

describe("GameDirectorySelector", () => {
	it("keeps Mini catalog switching available without admitting authoring controls", async () => {
		build.SERAKKI_MODE = "mini";
		const catalog: GameDirectoryCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<GameDirectoryCatalog.State>({
					type: "ready",
					games: [],
				}),
			),
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("unused"),
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const { container, router } = await renderGameDirectorySelector({
			catalog,
		});
		expect(container.querySelector('[data-ui="YourGamesGameDirectoryImport"]')).not.toBeNull();
		await act(async () => {
			document.body.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "e",
					bubbles: true,
				}),
			);
		});
		expect(container.querySelector('[data-ui="YourGamesEditorStatus"]')).not.toBeNull();
		expect(container.querySelector('[data-ui="YourGamesProjectCreateOpen"]')).toBeNull();
		expect(container.querySelector('[data-ui="YourGamesOpenProjectFolder"]')).toBeNull();
		expect(router.state.location.pathname).toBe("/desktop/games");
		await act(async () => {
			document.body.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "g",
					bubbles: true,
				}),
			);
		});
		expect(container.querySelector('[data-ui="YourGamesGameDirectoryImport"]')).not.toBeNull();
	});

	it("keeps full packages visible after playable Mini games and blocks their navigation", async () => {
		build.SERAKKI_MODE = "mini";
		const descriptorFn = (
			packageId: string,
			runtime: GameDirectoryDescriptor["runtime"],
		): GameDirectoryDescriptor => ({
			packageId,
			runtime,
			title: packageId,
			contentHash: "a".repeat(64),
			version: "1.0",
			serakki: "1",
			projectRevision: 1,
			source: "user",
		});
		const catalog: GameDirectoryCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<GameDirectoryCatalog.State>({
					type: "ready",
					games: [
						descriptorFn("a-full", "game"),
						descriptorFn("z-mini", "mini"),
					],
				}),
			),
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("unused"),
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const { container, router } = await renderGameDirectorySelector({
			catalog,
		});
		const cards = Array.from(
			container.querySelectorAll<HTMLAnchorElement>('[data-ui="YourGamesCardOpen"]'),
		);
		expect(cards.map((card) => new URL(card.href).pathname)).toEqual([
			"/desktop/action/load-game/z-mini",
			"/desktop/action/load-game/a-full",
		]);
		for (const card of cards.slice(1)) {
			expect(card.dataset.uiDisabled).toBe("true");
			await act(async () => card.click());
			expect(router.state.location.pathname).toBe("/desktop/games");
		}
		await act(async () => cards[0]?.click());
		expect(router.state.location.pathname).toBe("/desktop/action/load-game/z-mini");
	});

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

	it("keeps a shared package and project independently reachable through their own panels", async () => {
		const projects: ReadonlyArray<ProjectCandidateSchema.Type> = [
			{
				type: "valid",
				ownership: "managed",
				project: {
					projectId: "game:shared",
					title: "Editor title",
					version: {
						major: 1,
						minor: 0,
					},
					createdAtMs: 1,
					updatedAtMs: 30,
				},
			},
			{
				type: "valid",
				ownership: "external",
				project: {
					projectId: "game:project-only",
					title: "Project only",
					version: {
						major: 1,
						minor: 0,
					},
					createdAtMs: 1,
					updatedAtMs: 20,
				},
			},
		];
		const catalog: GameDirectoryCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<GameDirectoryCatalog.State>({
					type: "ready",
					games: [
						{
							packageId: "game:shared",
							contentHash: "a".repeat(64),
							title: "Packaged title",
							runtime: "mini" as const,
							version: "1.0",
							serakki: "1",
							projectRevision: 1,
							source: "user",
							overridesBundled: false,
						},
						{
							packageId: "game:package-only",
							contentHash: "b".repeat(64),
							title: "Package only",
							runtime: "mini" as const,
							version: "1.0",
							serakki: "1",
							projectRevision: 1,
							source: "user",
							overridesBundled: false,
						},
					],
				}),
			),
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("unused"),
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const { container, router } = await renderGameDirectorySelector({
			catalog,
			projects,
		});
		const packageRows = Array.from(
			container.querySelectorAll<HTMLElement>('[data-ui="YourGamesRow"]'),
		);
		expect(packageRows).toHaveLength(2);
		expect(packageRows.every((row) => row.dataset.rowKind === "directory")).toBe(true);
		expect(
			container.querySelector('a[href="/desktop/action/load-game/game%3Ashared"]'),
		).not.toBeNull();
		expect(packageRows.map((row) => row.textContent).join(" ")).toContain("Packaged title");
		await act(async () =>
			container.querySelector<HTMLButtonElement>('[data-ui="YourGamesPanelSwitch"]')?.click(),
		);
		const projectRows = Array.from(
			container.querySelectorAll<HTMLElement>('[data-ui="YourGamesRow"]'),
		);
		expect(projectRows).toHaveLength(2);
		expect(projectRows.every((row) => row.dataset.rowKind === "project")).toBe(true);
		expect(projectRows[0]?.textContent).toContain("Editor title");
		expect(
			container.querySelector('a[href="/desktop/studio/game%3Ashared/editor/items/list"]'),
		).not.toBeNull();
		expect(
			container.querySelector('a[href="/desktop/action/load-game/game%3Ashared"]'),
		).toBeNull();
		await act(async () =>
			container.querySelector<HTMLButtonElement>('[data-ui="YourGamesPanelSwitch"]')?.click(),
		);
		const card = container.querySelector<HTMLAnchorElement>(
			'a[href="/desktop/action/load-game/game%3Ashared"]',
		);
		if (card === null) throw new Error("Missing package card.");
		await act(async () => card.click());
		expect(router.state.location.pathname).toBe("/desktop/action/load-game/game%3Ashared");
	});

	it("returns from the catalog to the main menu", async () => {
		const catalog: GameDirectoryCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<GameDirectoryCatalog.State>({
					type: "ready",
					games: [],
				}),
			),
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("unused"),
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const { container, router } = await renderGameDirectorySelector({
			catalog,
		});

		const layout = container.querySelector('[data-ui="GameDirectorySelector"]');
		const returnButton = layout?.lastElementChild?.querySelector("button");

		await act(async () => returnButton?.click());
		expect(router.state.location.pathname).toBe("/desktop/main-menu");
	});
});
