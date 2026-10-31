import { constantConditions } from "~test/condition/support/constantConditions";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createHash } from "node:crypto";
import { Effect, Fiber } from "effect";
import { describe, expect, it, vi } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readGamePackFx } from "~/game-pack/fx/readGamePackFx";

const pack = {
	projectId: "fixture",
	version: "1.0",
	serakki: SerakkiAppVersion,
	projectRevision: 0,
	config: GameConfigSchema.parse({
		...constantConditions,
		materials: [],
		atmospheres: [
			{
				lighting: {
					type: "off",
					maxBrightness: 0.9,
					shadowCapacity: 1,
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {},
		meta: {
			id: "fixture",
			title: "Fixture",
			board: {
				width: 1,
				height: 1,
			},
		},
		items: {},
		resources: {
			hero: "hero",
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "initial",
				title: "Initial",
				width: 1,
				height: 1,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "initial",
			initialSpaceUids: [
				"initial",
			],
		},
	}),
	resources: [
		{
			uid: "hero",
			type: "image",
			title: "Hero",
			size: 1,
			version: "a".repeat(64),
		},
	],
};
const body = JSON.stringify(pack);
const expectedHash = createHash("sha256").update(body).digest("hex");

describe("immutable game pack admission", () => {
	it("admits the exact manifest and rejects changed bytes or another project before game input escapes", async () => {
		const fetchFn = vi.fn<typeof fetch>(async () => new Response(body));
		const props = {
			url: "https://pack.test/public/fixture/pack.json",
			expectedHash,
			expectedProjectId: "fixture",
			fetchFn,
		};
		expect(await Effect.runPromise(readGamePackFx(props))).toEqual(pack);
		await expect(
			Effect.runPromise(
				readGamePackFx({
					...props,
					expectedHash: "a".repeat(64),
				}),
			),
		).rejects.toThrow();
		await expect(
			Effect.runPromise(
				readGamePackFx({
					...props,
					expectedProjectId: "different",
				}),
			),
		).rejects.toThrow();
		fetchFn.mockImplementationOnce(async () => new Response(`${body}\n`));
		await expect(Effect.runPromise(readGamePackFx(props))).rejects.toThrow();
	});

	it("bounds an untrusted manifest body and retires the stream on rejection", async () => {
		const cancelFn = vi.fn();
		const fetchFn = vi.fn<typeof fetch>(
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
		await expect(
			Effect.runPromise(
				readGamePackFx({
					url: "https://pack.test/pack.json",
					expectedHash,
					expectedProjectId: "fixture",
					fetchFn,
				}),
			),
		).rejects.toThrow();
		expect(cancelFn).toHaveBeenCalledOnce();
	});

	it("cancels pending manifest I/O when the owning game admission retires", async () => {
		let startedFn: () => void = () => {};
		const started = new Promise<void>((resolve) => {
			startedFn = resolve;
		});
		let signal: AbortSignal | null | undefined;
		const fetchFn = vi.fn<typeof fetch>(
			(_url, init) =>
				new Promise((_resolve, reject) => {
					signal = init?.signal;
					signal?.addEventListener("abort", () => reject(new Error("retired")), {
						once: true,
					});
					startedFn();
				}),
		);
		const fiber = Effect.runFork(
			readGamePackFx({
				url: "https://pack.test/pack.json",
				expectedHash,
				expectedProjectId: "fixture",
				fetchFn,
			}),
		);
		await started;
		await Effect.runPromise(Fiber.interrupt(fiber));
		expect(signal?.aborted).toBe(true);
	});
});
