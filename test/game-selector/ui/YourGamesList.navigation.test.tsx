// @vitest-environment jsdom

import { act } from "react";
import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { YourGamesList } from "~/game-selector/ui/YourGamesList";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

it("opens game and project identities through their host's independent links without requiring desktop routes", async () => {
	const id = "~same identity/?&東京\ud800";
	const game: GameDirectoryDescriptor = {
		packageId: id,
		contentHash: "a".repeat(64),
		title: "Game",
		runtime: "mini",
		version: "1.0",
		serakki: "1",
		projectRevision: 0,
		source: "bundled",
	};
	const project = ProjectCandidateSchema.parse({
		type: "valid",
		ownership: "managed",
		project: {
			projectId: id,
			title: "Project",
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	});
	const navigation: YourGamesList.Navigation = {
		gameHrefFn: vi.fn(
			(packageId: string) =>
				`https://game.example/?${new URLSearchParams({
					packageId: encodeRouteIdFn(packageId),
				})}`,
		),
		projectHrefFn: vi.fn(
			(projectId: string) =>
				`https://studio.example/?${new URLSearchParams({
					projectId: encodeRouteIdFn(projectId),
				})}`,
		),
	};
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const renderFn = (collection: "games" | "projects", blocked = false) =>
		root.render(
			<TranslationTestProvider>
				<YourGamesList
					collection={collection}
					blocked={blocked}
					projects={[
						project,
					]}
					state={{
						type: "ready",
						games: [
							game,
						],
					}}
					actionCards={null}
					importCard={null}
					navigation={navigation}
				/>
			</TranslationTestProvider>,
		);
	const readLinkFn = () => {
		const link = container.querySelector<HTMLAnchorElement>('[data-ui="YourGamesCardOpen"]');
		if (link === null) throw new Error("Expected a catalog link.");
		return link;
	};
	await act(() => renderFn("games"));
	expect(navigation.gameHrefFn).toHaveBeenCalledWith(id);
	expect(new URL(readLinkFn().href).origin).toBe("https://game.example");
	expect(decodeRouteIdFn(new URL(readLinkFn().href).searchParams.get("packageId") ?? "")).toEqual(
		Result.succeed(id),
	);
	await act(() => renderFn("projects"));
	expect(navigation.projectHrefFn).toHaveBeenCalledWith(id);
	expect(new URL(readLinkFn().href).origin).toBe("https://studio.example");
	expect(decodeRouteIdFn(new URL(readLinkFn().href).searchParams.get("projectId") ?? "")).toEqual(
		Result.succeed(id),
	);
	await act(() => renderFn("projects", true));
	expect(readLinkFn().hasAttribute("href")).toBe(false);
});
