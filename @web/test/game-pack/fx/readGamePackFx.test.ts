import * as NodeServices from "@effect/platform-node/NodeServices";
import { Layer } from "effect";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import { loadNodeWasmGameEngineFx } from "~test/engine-worker/support/loadNodeWasmGameEngineFx";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { createHash } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { readGamePackFx } from "~web/game-pack/fx/readGamePackFx";

const pack = {
	projectId: "fixture",
	version: "1.0",
	serakki: SerakkiAppVersion,
	projectRevision: 0,
	config: compileGameConfigFn(
		GameConfigSchema.parse({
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
			cursors: {},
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
				time: 720,
				currentSpaceUid: 21,
				initialSpaceUids: [
					21,
				],
			},
		}),
	),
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
const expectedHash = createHash("sha256").update(body).digest("hex");

const TestEngineImageLayer = Layer.succeed(EngineImage, {
	loadFx: loadNodeWasmGameEngineFx().pipe(Effect.provide(NodeServices.layer)),
});

describe("immutable game pack admission", () => {
	it("admits the exact manifest and rejects changed bytes or another project before game input escapes", async () => {
		const fetchFn = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => new Response(body));
		onTestFinished(() => {
			fetchFn.mockRestore();
		});
		const props = {
			url: "https://pack.test/public/fixture/pack.json",
			expectedHash,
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
					expectedHash: "a".repeat(64),
				}).pipe(Effect.provide(TestEngineImageLayer)),
			),
		).rejects.toThrow();
		await expect(
			Effect.runPromise(
				readGamePackFx({
					...props,
					expectedProjectId: "different",
				}).pipe(Effect.provide(TestEngineImageLayer)),
			),
		).rejects.toThrow();
		fetchFn.mockImplementationOnce(async () => new Response(`${body}\n`));
		await expect(
			Effect.runPromise(readGamePackFx(props).pipe(Effect.provide(TestEngineImageLayer))),
		).rejects.toThrow();
	});

	it("bounds an untrusted manifest body and retires the stream on rejection", async () => {
		const cancelFn = vi.fn();
		const fetchFn = vi.spyOn(globalThis, "fetch").mockImplementation(
			async () =>
				new Response(
					new ReadableStream({
						start(controller) {
							controller.enqueue(new Uint8Array(32 * 1024 * 1024 + 1));
						},
						cancel: cancelFn,
					}),
				),
		);
		onTestFinished(() => {
			fetchFn.mockRestore();
		});
		await expect(
			Effect.runPromise(
				readGamePackFx({
					url: "https://pack.test/pack.json",
					expectedHash,
					expectedProjectId: "fixture",
				}).pipe(Effect.provide(TestEngineImageLayer)),
			),
		).rejects.toThrow();
		expect(cancelFn).toHaveBeenCalledOnce();
	});
});
