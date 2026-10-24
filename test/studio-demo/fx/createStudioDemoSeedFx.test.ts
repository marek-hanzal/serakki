import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { readHostedResourceUrlFn } from "~/hosted-publication/fn/readHostedResourceUrlFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { createStudioDemoSeedFx } from "~/studio-demo/fx/createStudioDemoSeedFx";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const readPackFx = vi.hoisted(() => vi.fn());
vi.mock("~/game-pack/fx/readGamePackFx", () => ({
	readGamePackFx: readPackFx,
}));
vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {
		packUrl: "https://example.test/demo/pack.json",
		packHash: "a".repeat(64),
		projectId: "studio-test",
	},
}));

it("admits compiled demo visuals as both authoring bodies while keeping audio source-only", async () => {
	const pack = GamePackSchema.parse({
		projectId: studioTestConfig.meta.id,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		config: studioTestConfig,
		resources: [
			{
				uid: "hero",
				type: "image",
				title: "Hero",
				size: 10,
				version: "b".repeat(64),
			},
			{
				uid: "item-water",
				type: "artwork",
				title: "Water",
				size: 20,
				version: "c".repeat(64),
			},
			{
				uid: "theme",
				type: "music",
				title: "Theme",
				size: 30,
				version: "d".repeat(64),
			},
		],
	});
	readPackFx.mockReturnValue(Effect.succeed(pack));
	const seed = await Effect.runPromise(createStudioDemoSeedFx());
	const repository = await Effect.runPromise(createMemoryProjectRepositoryFx(seed));
	const snapshot = await Effect.runPromise(repository.readSnapshotFx(pack.projectId));
	if (snapshot === null) throw new Error("The demo project was not admitted.");
	expect(snapshot.project.resources.slice(0, 2).map((resource) => resource.pack)).toEqual(
		pack.resources.slice(0, 2).map((resource) => ({
			size: resource.size,
			version: resource.version,
		})),
	);
	expect(snapshot.sources.map((resource) => resource.source)).toEqual(
		pack.resources.map((resource) => ({
			url: readHostedResourceUrlFn("https://example.test/demo/pack.json", resource),
		})),
	);
	expect(snapshot.sources.map((resource) => resource.pack)).toEqual([
		snapshot.sources[0]?.source,
		snapshot.sources[1]?.source,
		undefined,
	]);
});
