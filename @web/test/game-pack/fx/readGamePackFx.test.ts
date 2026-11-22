import * as NodeServices from "@effect/platform-node/NodeServices";
import { Layer } from "effect";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import { loadNodeWasmGameEngineFx } from "~test/engine-worker/support/loadNodeWasmGameEngineFx";
import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";
import { Effect } from "effect";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readGamePackFx } from "~web/game-pack/fx/readGamePackFx";

const pack = {
	projectId: "fixture",
	version: "1.0",
	serakki: SerakkiAppVersion,
	projectRevision: 0,
	config: GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: 31,
				title: "Default",
			},
		],
		meta: {
			id: "fixture",
			title: "Fixture",
			defaultSpaceSize: {
				width: 1,
				height: 1,
			},
		},
		items: {},
		resources: {
			hero: 41,
		},
		spaces: [
			{
				atmosphereUid: 31,
				uid: 21,
				title: "Initial",
				width: 1,
				height: 1,
				board: [],
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: 21,
			initialSpaceUids: [
				21,
			],
		},
	}),
	resources: [
		{
			uid: 41,
			type: "image",
			title: "Hero",
			size: 1,
			version: "a".repeat(64),
		},
	],
};
const body = JSON.stringify(pack);

const TestEngineImageLayer = Layer.succeed(EngineImage, {
	loadFx: loadNodeWasmGameEngineFx().pipe(Effect.provide(NodeServices.layer)),
});

describe("game pack admission", () => {
	it("admits the site pack and rejects another project or an unavailable pack before game input escapes", async () => {
		const fetchFn = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => new Response(body));
		onTestFinished(() => {
			fetchFn.mockRestore();
		});
		const props = {
			url: "https://pack.test/public/fixture/pack.json",
			expectedProjectId: "fixture",
		};
		expect(
			await Effect.runPromise(
				readGamePackFx(props).pipe(Effect.provide(TestEngineImageLayer)),
			),
		).toEqual(pack);
		await expect(
			Effect.runPromise(
				readGamePackFx({
					...props,
					expectedProjectId: "different",
				}).pipe(Effect.provide(TestEngineImageLayer)),
			),
		).rejects.toThrow();
		fetchFn.mockImplementationOnce(
			async () =>
				new Response("Not found", {
					status: 404,
				}),
		);
		await expect(
			Effect.runPromise(readGamePackFx(props).pipe(Effect.provide(TestEngineImageLayer))),
		).rejects.toThrow();
	});
});
