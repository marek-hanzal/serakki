import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { GameCompilationResultSchema } from "~/game-config-compiler/schema/GameCompilationResultSchema";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import { GameSourceFileSchema } from "~/game-config-source/schema/GameSourceFileSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import {
	createRootSource,
	createProducerItem,
	createOutput,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

const createProductionSource = (target: string, defined: boolean) => {
	const producer = createProducerItem({
		id: "producer",
		outcome: createOutput([
			{
				itemUid: target,
			},
		]),
	});
	return createRootSource({
		items: {
			producer,
			...(defined
				? {
						[target]: createSimpleItem(target),
					}
				: {}),
		},
		templates: [
			{
				uid: "initial",
				title: "Initial",
				width: 3,
				height: 3,
				board: [
					{
						itemUid: "producer",
						x: 1,
						y: 1,
					},
				],
			},
		],
	});
};

describe("compiled Item catalog admission", () => {
	it.each([
		"missing-item",
		"constructor",
		"toString",
		"__proto__",
	])("rejects a missing output definition before session creation: %s", async (target) => {
		const compilation = await Effect.runPromise(
			compileGameSourcesFx([
				createProductionSource(target, false),
			]),
		);
		const error = await Effect.runPromise(
			assertGameConfigValidFx(compilation).pipe(Effect.flip),
		);
		expect(error).toBeInstanceOf(GameValidationError);
		expect(error.diagnostics).toContainEqual(
			expect.objectContaining({
				code: "config:missing-reference",
				referenceId: target,
			}),
		);
		expect(GameCompilationResultSchema.safeParse(compilation).success).toBe(true);
	});

	it.each([
		"real-item",
		"constructor",
		"toString",
	])("produces only the own definition and preserves save/hydration: %s", async (target) => {
		const compilation = await Effect.runPromise(
			compileGameSourcesFx([
				createProductionSource(target, true),
			]),
		);
		expect(GameCompilationResultSchema.safeParse(compilation).success).toBe(true);
		const config = prepareGameConfigFn(
			await Effect.runPromise(assertGameConfigValidFx(compilation)),
		);
		const session = await Effect.runPromise(
			createGameSessionFx({
				config,
				startPaused: true,
			}),
		);
		try {
			await session.runFn(startFx());
			const owner = session
				.getSnapshotFn()
				.items.find((item) => item.item.uid === "producer");
			if (owner === undefined)
				throw new Error("The admitted template must spawn the producer.");
			await session.runFn(
				enqueueLineFx({
					ownerItemId: owner.id,
					lineUid: "line:test",
				}),
			);
			await session.runFn(
				advanceRuntimeElapsedFx({
					elapsedMs: SimulationStepMs * 2,
				}),
			);
			const transition = session.getTransitionSnapshotFn();
			const produced = transition.runtime.items.find((item) => item.item.uid === target);
			expect(produced).toBeDefined();
			expect(produced?.item).toBe(config.itemById.get(target));
			expect(
				transition.events.every((event) => GameEventSchema.safeParse(event).success),
			).toBe(true);
			const state = StateSchema.parse(
				fromRuntimeFn({
					runtime: transition.runtime,
				}),
			);
			const decoded = await Effect.runPromise(
				decodeSerakkiSaveFx(
					encodeSerakkiSaveFn({
						version: "1.0",
						state,
					}),
				),
			);
			expect(decoded.state).toEqual(state);
			const restored = await Effect.runPromise(
				createGameSessionFx({
					config,
					state: decoded.state,
					startPaused: true,
				}),
			);
			try {
				expect(
					restored.getSnapshotFn().items.find((item) => item.item.uid === target)?.item,
				).toBe(config.itemById.get(target));
				expect(
					fromRuntimeFn({
						runtime: restored.getSnapshotFn(),
					}),
				).toEqual(state);
			} finally {
				await Effect.runPromise(restored.disposeWithoutSaveFx);
			}
		} finally {
			await Effect.runPromise(session.disposeWithoutSaveFx);
		}
	});

	it.each([
		"constructor",
		"toString",
	])("keeps exact real duplicate providers for %s", async (uid) => {
		const item = createSimpleItem(uid);
		const compilation = await Effect.runPromise(
			compileGameSourcesFx([
				createRootSource({
					path: "/game/first.json",
					items: {
						[uid]: item,
					},
				}),
				GameSourceFileSchema.parse({
					path: "/game/second.json",
					value: {
						items: {
							[uid]: item,
						},
					},
				}),
			]),
		);
		const duplicates = compilation.diagnostics.filter(
			(diagnostic) => diagnostic.code === "source:duplicate-record",
		);
		expect(duplicates).toEqual([
			expect.objectContaining({
				key: uid,
				sources: [
					"/game/first.json",
					"/game/second.json",
				],
			}),
		]);
		expect(GameCompilationResultSchema.safeParse(compilation).success).toBe(true);
	});
});
