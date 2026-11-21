import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	TemporaryMaterialTestUids as U,
	createTemporaryMaterialLifecycleTestConfig,
} from "./temporaryMaterialLifecycle.test/createTemporaryMaterialLifecycleTestConfig";

const findFn = <
	Item extends {
		readonly itemUid: number;
	},
>(
	items: readonly Item[],
	uid: number,
) => {
	const item = items.find(({ itemUid }) => itemUid === uid);
	if (item === undefined) throw new Error(`Lifetime participant ${uid} is absent.`);
	return item;
};

it.effect("rolls back a blocked interval while Production keeps earning time", () =>
	Effect.gen(function* () {
		const config = createTemporaryMaterialLifecycleTestConfig(
			[
				[
					U.owner,
					0,
				],
				[
					U.temporary,
					1,
				],
				[
					U.blocker,
					2,
				],
			],
			2,
		);
		config.items[U.owner].production!.lines[0].input = [];
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(config),
		});
		const initial = engine.readCheckpointFn();
		const owner = findFn(initial.state.items, U.owner);
		const material = findFn(initial.state.items, U.temporary);
		expect(engine.startLineFn(owner.id, U.line).outcome.kind).toBe("ok");
		expect(engine.advanceFn(6).outcome.kind).toBe("ok");
		const blocked = engine.readCheckpointFn();
		expect(blocked.state.jobs).toMatchObject([
			{
				remainingMs: 400,
			},
		]);
		expect(engine.advanceFn(2).outcome.kind).toBe("ok");
		const later = engine.readCheckpointFn();
		expect(later.state.jobs).toMatchObject([
			{
				remainingMs: 200,
			},
		]);
		expect(later.state.items.find(({ id }) => id === material.id)?.schedule).toEqual({
			[U.phase]: {
				remainingMs: 400,
			},
		});
		expect(later.state.items.some(({ itemUid }) => itemUid === U.residue)).toBe(false);
		expect(blocked.state.items.find(({ id }) => id === material.id)?.schedule).toEqual({
			[U.phase]: {
				remainingMs: 600,
			},
		});
	}),
);

it.effect("explicitly removes a Board Clock owner without relocating its independent peers", () =>
	Effect.gen(function* () {
		const config = createTemporaryMaterialLifecycleTestConfig([
			[
				U.owner,
				0,
			],
			[
				U.temporary,
				1,
			],
			[
				U.residue,
				2,
			],
		]);
		config.items[U.temporary].production = {
			lines: [
				{
					uid: U.buffer,
					title: "Buffer",
					input: [
						{
							type: "materials",
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: U.residue,
								},
							},
							quantity: 1,
						},
					],
					outcome: {
						type: "sequence",
						outcome: [],
					},
					runtimeMs: 0,
					ui: "default",
				},
			],
		};
		config.items[U.temporary].interval = [
			{
				uid: U.phase,
				intervalMs: 100,
				type: "sequence",
				outcome: [
					{
						type: "remove",
					},
				],
			},
		];
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(config),
		});
		const material = findFn(engine.readCheckpointFn().state.items, U.temporary);
		expect(engine.advanceFn().outcome.kind).toBe("ok");
		const final = engine.readCheckpointFn();
		expect(final.state.items.some(({ id }) => id === material.id)).toBe(false);
		expect(final.state.items.find(({ itemUid }) => itemUid === U.residue)?.location).toEqual({
			space: material.location.space,
			position: {
				x: 2,
				y: 0,
			},
		});
	}),
);
