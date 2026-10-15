/// <reference path="../../web/site/src/playground/type/generated.d.ts" />
import { createHash } from "node:crypto";
import { Effect, Result } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const playground = vi.hoisted(() => ({
	projectId: "website-fixture",
	packUrl: "https://pack.example.test/public/website-fixture/releases/release/pack.json",
	packHash: "",
}));

vi.mock("../../web/site/src/playground/config/websitePlayground", () => ({
	websitePlayground: playground,
}));

import { createDemoGameFx } from "../../web/site/src/demo-game/fx/createDemoGameFx";
import { createEditorDemoSeedFx } from "../../web/site/src/editor-demo/fx/createEditorDemoSeedFx";

const pack = GamePackSchema.parse({
	projectId: playground.projectId,
	version: "3.2",
	serakki: SerakkiAppVersion,
	projectRevision: 7,
	config: GameConfigSchema.parse({
		meta: {
			runtime: "mini",
			id: playground.projectId,
			title: "Website fixture",
			board: {
				width: 1,
				height: 1,
			},
		},
		resources: {
			hero: "hero",
		},
		templates: [
			{
				uid: "authored-start",
				title: "Initial",
				width: 1,
				height: 1,
				board: [],
			},
			{
				uid: "website-demo",
				title: "Demo",
				width: 2,
				height: 1,
				board: [],
			},
		],
		start: {
			currentSpace: 0,
			spaces: [
				{
					space: 0,
					templateUid: "authored-start",
				},
			],
		},
		items: {},
	}),
	resources: [
		{
			uid: "hero",
			type: "image",
			title: "Hero",
			size: 4,
			version: "a".repeat(64),
		},
	],
});
const manifest = `${JSON.stringify(pack)}\n`;
playground.packHash = createHash("sha256").update(manifest).digest("hex");

afterEach(() => vi.unstubAllGlobals());

describe("website pack admission", () => {
	it("starts Game and seeds Editor from the admitted shared manifest", async () => {
		const fetchFn = vi.fn<typeof fetch>(async () => new Response(manifest));
		vi.stubGlobal("fetch", fetchFn);
		const demo = await Effect.runPromise(
			createDemoGameFx({
				templateUid: "website-demo",
				onFailureFn: vi.fn(),
			}),
		);
		try {
			expect(demo.game.config.meta.board.width).toBe(2);
			expect(demo.game.config.start.spaces[0]?.templateUid).toBe("website-demo");
			expect(demo.game.getResourceUrlFn("hero")).toBe(
				"https://pack.example.test/public/website-fixture/releases/release/hero.avif",
			);
			expect(demo.game.resources).toEqual(pack.resources);
			const seed = await Effect.runPromise(createEditorDemoSeedFx());
			expect(seed.projects[0]?.revision).toBe(7);
			expect(seed.projects[0]?.version).toEqual({
				major: 3,
				minor: 2,
			});
			expect(seed.projects[0]?.config.start.spaces[0]?.templateUid).toBe("authored-start");
			expect(seed.resources[0]?.source).toEqual({
				url: "https://pack.example.test/public/website-fixture/releases/release/hero.avif",
			});
			expect(fetchFn.mock.calls.map(([url]) => url)).toEqual([
				playground.packUrl,
				playground.packUrl,
			]);
		} finally {
			await Effect.runPromise(demo.closeFx);
		}
	});

	it("rejects unavailable pack admission instead of starting an embedded fallback", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn<typeof fetch>(
				async () =>
					new Response(null, {
						status: 404,
					}),
			),
		);
		const game = await Effect.runPromise(
			Effect.result(
				createDemoGameFx({
					templateUid: "website-demo",
					onFailureFn: vi.fn(),
				}),
			),
		);
		const editor = await Effect.runPromise(Effect.result(createEditorDemoSeedFx()));
		expect(Result.isFailure(game)).toBe(true);
		expect(Result.isFailure(editor)).toBe(true);
	});
});
