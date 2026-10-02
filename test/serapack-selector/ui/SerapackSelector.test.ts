// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectCandidate } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { SerapackDescriptor } from "~/serapack-catalog/type/SerapackDescriptor";
import type { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";
import {
	cleanupSerapackSelectorTests,
	renderSerapackSelector,
} from "~test/serapack-selector/ui/SerapackSelector.test/fixture";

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
	await cleanupSerapackSelectorTests();
	vi.restoreAllMocks();
});

describe("SerapackSelector", () => {
	it("keeps Mini catalog switching available without admitting authoring controls", async () => {
		build.SERAKKI_MODE = "mini";
		const catalog: SerapackCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<SerapackCatalog.State>({
					type: "ready",
					serapacks: [],
				}),
			),
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("unused"),
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const { container, router } = await renderSerapackSelector({
			catalog,
		});
		expect(container.querySelector('[data-ui="YourGamesSerapackImport"]')).not.toBeNull();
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
		expect(router.state.location.pathname).toBe("/serapacks");
		await act(async () => {
			document.body.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "g",
					bubbles: true,
				}),
			);
		});
		expect(container.querySelector('[data-ui="YourGamesSerapackImport"]')).not.toBeNull();
	});

	it("keeps full packages visible after playable community games in Mini and blocks their navigation", async () => {
		build.SERAKKI_MODE = "mini";
		const descriptorFn = (
			packageId: string,
			runtime: SerapackDescriptor["runtime"],
			provenance: SerapackDescriptor["provenance"],
		): SerapackDescriptor => ({
			packageId,
			runtime,
			provenance,
			title: packageId,
			contentHash: "a".repeat(64),
			version: "1.0",
			serakki: "1",
			projectRevision: 1,
			source: "user",
		});
		const catalog: SerapackCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<SerapackCatalog.State>({
					type: "ready",
					serapacks: [
						descriptorFn("a-full-official", "game", {
							type: "official",
						}),
						descriptorFn("z-mini-community", "mini", {
							type: "community",
						}),
						descriptorFn("b-full-community", "game", {
							type: "community",
						}),
					],
				}),
			),
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("unused"),
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const { container, router } = await renderSerapackSelector({
			catalog,
		});
		const cards = Array.from(
			container.querySelectorAll<HTMLAnchorElement>('[data-ui="YourGamesCardOpen"]'),
		);
		expect(cards.map((card) => new URL(card.href).pathname)).toEqual([
			"/action/load-game/z-mini-community",
			"/action/load-game/a-full-official",
			"/action/load-game/b-full-community",
		]);
		for (const card of cards.slice(1)) {
			expect(card.dataset.uiDisabled).toBe("true");
			await act(async () => card.click());
			expect(router.state.location.pathname).toBe("/serapacks");
		}
		await act(async () => cards[0]?.click());
		expect(router.state.location.pathname).toBe("/action/load-game/z-mini-community");
	});

	it("keeps Editor projects available when the Serapack catalog fails", async () => {
		const catalog: SerapackCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<SerapackCatalog.State>({
					type: "failed",
					error: new Error("Package scan failed"),
				}),
			),
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("unused"),
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const { container, router } = await renderSerapackSelector({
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
		expect(router.state.location.pathname).toBe("/editor/game%3Aeditor-only/editor/items/list");
	});

	it("keeps a shared package and project independently reachable through their own panels", async () => {
		const projects: ReadonlyArray<ProjectCandidate> = [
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
		const catalog: SerapackCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(
				SubscriptionRef.make<SerapackCatalog.State>({
					type: "ready",
					serapacks: [
						{
							packageId: "game:shared",
							contentHash: "a".repeat(64),
							title: "Packaged title",
							runtime: "mini" as const,
							version: "1.0",
							serakki: "1",
							projectRevision: 1,
							provenance: {
								type: "community",
							},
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
							provenance: {
								type: "community",
							},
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
		const { container, router } = await renderSerapackSelector({
			catalog,
			projects,
		});
		const packageRows = Array.from(
			container.querySelectorAll<HTMLElement>('[data-ui="YourGamesRow"]'),
		);
		expect(packageRows).toHaveLength(2);
		expect(packageRows.every((row) => row.dataset.rowKind === "serapack")).toBe(true);
		expect(container.querySelector('a[href="/action/load-game/game%3Ashared"]')).not.toBeNull();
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
			container.querySelector('a[href="/editor/game%3Ashared/editor/items/list"]'),
		).not.toBeNull();
		expect(container.querySelector('a[href="/action/load-game/game%3Ashared"]')).toBeNull();
		await act(async () =>
			container.querySelector<HTMLButtonElement>('[data-ui="YourGamesPanelSwitch"]')?.click(),
		);
		const card = container.querySelector<HTMLAnchorElement>(
			'a[href="/action/load-game/game%3Ashared"]',
		);
		if (card === null) throw new Error("Missing package card.");
		await act(async () => card.click());
		expect(router.state.location.pathname).toBe("/action/load-game/game%3Ashared");
	});

	it("shows catalog provenance and returns to the main menu", async () => {
		const catalogState = {
			type: "ready" as const,
			serapacks: [
				{
					packageId: "package:built-in",
					contentHash: "a".repeat(64),
					title: "Serakki",
					runtime: "mini" as const,
					version: "1.0",
					serakki: "1",
					projectRevision: 1,
					provenance: {
						type: "official",
					} as const,
					source: "bundled" as const,
					overridesBundled: false,
				},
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
		};
		const catalog: SerapackCatalog = {
			awaitIdleFx: Effect.void,
			state: Effect.runSync(SubscriptionRef.make<SerapackCatalog.State>(catalogState)),
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("unused"),
			installFx: () => Effect.die("unused"),
			removeFx: () => Effect.die("unused"),
		};
		const { container, router } = await renderSerapackSelector({
			catalog,
		});

		const layout = container.querySelector('[data-ui="SerapackSelector"]');
		const catalogList = container.querySelector<HTMLElement>('[data-ui="YourGamesList"]');
		const catalogRows = Array.from(
			catalogList?.querySelectorAll<HTMLElement>('[data-ui="YourGamesRow"]') ?? [],
		);
		expect(catalogRows).toHaveLength(2);
		expect(catalogRows[0]?.textContent).toContain("Community");
		expect(catalogRows[1]?.textContent).toContain("Official");
		const returnButton = layout?.lastElementChild?.querySelector("button");

		await act(async () => returnButton?.click());
		expect(router.state.location.pathname).toBe("/main-menu");
	});
});
