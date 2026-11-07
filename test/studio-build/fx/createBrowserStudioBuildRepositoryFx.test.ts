import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "vitest";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { serializeProjectSnapshotFn } from "~/project-authoring/fn/serializeProjectSnapshotFn";

import { createBuildFixtureFn } from "./createBrowserStudioBuildRepositoryFx.test/createBuildFixtureFn";

describe("browser Studio Build preparation", () => {
	it("prepares native-equivalent config and selected source identities", async () => {
		const fixture = createBuildFixtureFn();
		const authored = JSON.stringify(serializeProjectSnapshotFn(fixture.project, []));
		const artifact = await Effect.runPromise(fixture.buildFx);
		const native = await Effect.runPromise(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const root = yield* fs.makeTempDirectoryScoped();
				yield* fs.writeFileString(path.join(root, "project.json"), authored);
				for (const resource of fixture.project.resources) {
					yield* fs.makeDirectory(path.join(root, resource.type), {
						recursive: true,
					});
					const extension = readResourceExtensionFn(resource.type, resource.uid);
					yield* fs.writeFile(
						path.join(root, resource.type, `${resource.uid}.${extension}`),
						new Uint8Array(resource.size),
					);
					if (resource.pack !== undefined)
						yield* fs.writeFile(
							path.join(root, resource.type, `${resource.uid}.pack.avif`),
							new Uint8Array(resource.pack.size),
						);
				}
				const built = yield* buildGameDirectoryFx({
					input: root,
				});
				const pack = GamePackSchema.parse(
					JSON.parse(yield* fs.readFileString(path.join(built.build, "pack.json"))),
				);
				return {
					built,
					pack,
					source: yield* fs.readFileString(path.join(root, "project.json")),
				};
			}).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
		);
		const { resources: nativeResources, ...nativePack } = native.pack;
		expect(artifact.pack).toEqual(nativePack);
		expect(artifact.pack.config.items.water.reactions?.[0].type).toBe("sequence");
		expect(artifact.pack.config.spaces[0].reactions?.[0].type).toBe("sequence");
		expect(JSON.stringify(serializeProjectSnapshotFn(fixture.project, []))).toBe(authored);
		expect(native.source).toBe(authored);
		expect(artifact.resources).toEqual([
			{
				uid: "hero",
				type: "image",
				title: "Hero",
				size: 5,
				version: "hero-pack",
			},
			{
				uid: "item-water",
				type: "artwork",
				title: "Water",
				size: 8,
				version: "water-pack",
			},
			{
				uid: "theme",
				type: "music",
				title: "Theme",
				size: 3,
				version: "theme-source",
			},
			{
				uid: "detail",
				type: "music",
				title: "Detail",
				size: 4,
				version: "detail-source",
			},
			{
				uid: "night-theme",
				type: "music",
				title: "Night theme",
				size: 6,
				version: "night-theme-source",
			},
			{
				uid: "unassigned",
				type: "sfx",
				title: "Unassigned",
				size: 2,
				version: "sfx-source",
			},
		]);
		expect(artifact.resources.map(({ uid }) => uid)).toEqual(
			nativeResources.map(({ uid }) => uid),
		);
		expect(artifact.size).toBe(native.built.bytes);
		expect(artifact.contentHash).toBeUndefined();
		expect(artifact.pack.config).not.toHaveProperty("$schema");
		expect(artifact.resources.every((resource) => resource.hash === undefined)).toBe(true);
	});

	it("rejects a visual resource without prepared body metadata", async () => {
		const fixture = createBuildFixtureFn();
		fixture.state.current = {
			...fixture.project,
			resources: fixture.project.resources.map((resource) => ({
				...resource,
				pack: undefined,
			})),
		};
		await expect(Effect.runPromise(fixture.buildFx)).rejects.toThrow("has no prepared body");
	});

	it("rejects portable source-body aliases before accepting a cloud plan", async () => {
		const fixture = createBuildFixtureFn();
		fixture.state.current = {
			...fixture.project,
			resources: [
				...fixture.project.resources,
				{
					uid: "hero.pack",
					type: "image",
					title: "Colliding original",
					size: 1,
					version: "other-source",
					pack: {
						size: 1,
						version: "other-pack",
					},
				},
			],
		};
		const failure = await Effect.runPromise(Effect.flip(fixture.buildFx));
		expect(failure.diagnostics?.[0]).toMatchObject({
			code: "source:schema-invalid",
			issueCode: "resource-path-collision",
			source: "project.json",
			path: [
				"resources",
				fixture.project.resources.length,
				"uid",
			],
		});
	});

	it("rejects a same-revision config replacement before publishing the prepared artifact", async () => {
		const fixture = createBuildFixtureFn();
		fixture.readProjectFx.mockImplementationOnce(() => Effect.succeed(fixture.project));
		fixture.state.current = {
			...fixture.project,
			config: {
				...fixture.project.config,
				meta: {
					...fixture.project.config.meta,
					title: "Changed during Build",
				},
			},
		};
		await expect(Effect.runPromise(fixture.buildFx)).rejects.toThrow("The project changed");
	});
});
