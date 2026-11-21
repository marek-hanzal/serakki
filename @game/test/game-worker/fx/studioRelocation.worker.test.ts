// long-file: 318 lines; studio.relocateItem scenarios on one Worker server fixture; the main proof walks paid work, clocks, Counters and nested Inventory through one relocation.
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createGameWorkerServerFixtureFx } from "~test/game-worker/support/createGameWorkerServerFixtureFx";
import {
	config,
	checkpoint,
	forgeId,
	toolId,
	firstBagId,
	nestedBagId,
	cargoId,
	travelerId,
	home,
	remote,
	firstRoom,
	secondRoom,
	nestedRoom,
	locationFn,
} from "./studioRelocation.worker.test/fixture";

// This boundary proof protects fixture commands from gameplay contact, state loss and exact-instance misbinding.
it("relocates exact live owners without losing paid work, clocks, Counters or Inventory trees", async () => {
	const fixture = await Effect.runPromise(createGameWorkerServerFixtureFx());
	const authored = structuredClone(config);
	try {
		await fixture.openFn({
			config: compileGameConfigFn(config),
			initial: {
				kind: "restore",
				checkpoint,
			},
		});
		await fixture.requestFn({
			op: "session.activate",
			payload: {},
		});
		const worldFn = async () => {
			const result = await fixture.requestFn({
				op: "studio.inspectState",
				payload: {
					focus: {
						kind: "world",
					},
				},
			});
			if (result.op !== "studio.inspectState" || result.value.value.kind !== "world")
				throw new Error("Missing world read.");
			return result.value.value.value;
		};
		const relocateFn = (itemId: number, space: number, x = 0, y = 0) =>
			fixture.requestFn({
				op: "studio.relocateItem",
				payload: {
					itemId,
					location: locationFn(space, x, y),
				},
			});
		await fixture.requestFn({
			op: "production.start",
			payload: {
				origin: {
					kind: "tool",
				},
				ownerItemId: forgeId,
				productionUid: U.line,
			},
		});
		await fixture.requestFn({
			op: "simulation.advance",
			payload: {
				steps: 1,
			},
		});
		const before = await worldFn();
		expect(before.items.filter(({ itemUid }) => itemUid === U.water)).toHaveLength(2);
		expect(before.jobs).toHaveLength(1);
		expect(before.jobs[0]?.remainingMs).toBe(9900);
		const source = before.items.find(({ id }) => id === forgeId)!;
		expect(source.counters).toEqual(checkpoint.state.items[0]?.counters);
		const receipt = await relocateFn(forgeId, remote);
		expect(receipt).toMatchObject({
			op: "studio.relocateItem",
			value: {
				itemId: forgeId,
				itemUid: U.forge,
				previousLocation: locationFn(home),
				location: locationFn(remote),
			},
		});
		const after = await worldFn();
		const moved = after.items.find(({ id }) => id === forgeId)!;
		expect(moved).toEqual({
			...source,
			revision: expect.any(Number),
			location: locationFn(remote),
		});
		expect(moved.revision).not.toBe(source.revision);
		expect(after.jobs).toEqual(before.jobs);
		expect(after.items).toHaveLength(before.items.length);
		expect(after.time).toBe(before.time);
		expect(after.currentSpace).toBe(before.currentSpace);
		expect(after.previousSpace).toBe(before.previousSpace);
		const status = await fixture.requestFn({
			op: "studio.productionStatus",
			payload: {
				ownerItemId: forgeId,
			},
		});
		expect(status).toMatchObject({
			op: "studio.productionStatus",
			value: {
				value: {
					jobs: [
						{
							canContinue: false,
						},
					],
				},
			},
		});
		await fixture.requestFn({
			op: "simulation.advance",
			payload: {
				steps: 10,
			},
		});
		expect((await worldFn()).jobs).toEqual(before.jobs);
		await relocateFn(toolId, remote, 1);
		await fixture.requestFn({
			op: "simulation.advance",
			payload: {
				steps: 10,
			},
		});
		expect((await worldFn()).jobs[0]?.remainingMs).toBeLessThan(9900);
		const treeBefore = await worldFn();
		await relocateFn(firstBagId, remote, 2);
		const treeAfter = await worldFn();
		expect(treeAfter.spaces).toEqual(treeBefore.spaces);
		expect(treeAfter.spaces.filter(({ ownerId }) => ownerId === firstBagId)).toEqual([
			{
				id: firstRoom,
				ownerId: firstBagId,
				creatingDef: U.room7,
				activeDef: U.room7,
			},
		]);
		for (const id of [
			nestedBagId,
			cargoId,
			travelerId,
		])
			expect(treeAfter.items.find((item) => item.id === id)).toEqual(
				treeBefore.items.find((item) => item.id === id),
			);
		await relocateFn(travelerId, secondRoom, 1);
		expect((await worldFn()).items.find(({ id }) => id === travelerId)?.location).toEqual(
			locationFn(secondRoom, 1),
		);
		const selected = await fixture.requestFn({
			op: "studio.instances",
			payload: {
				itemUids: [
					U.forge,
					U.water,
				],
			},
		});
		if (selected.op !== "studio.instances") throw new Error("Missing instances.");
		const current = await worldFn();
		expect(selected.value.value.instances.map(({ itemId }) => itemId)).toEqual(
			current.items
				.filter(({ itemUid }) => itemUid === U.forge || itemUid === U.water)
				.map(({ id }) => id),
		);
		const intersected = await fixture.requestFn({
			op: "studio.instances",
			payload: {
				itemUids: [
					U.forge,
					U.water,
				],
				itemIds: [
					travelerId,
					forgeId,
				],
				space: secondRoom,
			},
		});
		expect(intersected.op === "studio.instances" ? intersected.value : undefined).toMatchObject(
			{
				value: {
					instances: [
						{
							itemId: travelerId,
						},
					],
					missingItemIds: [],
				},
			},
		);
		for (const [id, space, x, y] of [
			[
				travelerId,
				remote,
				1,
				0,
			], // Tool has a valid Receive that removes Water; fixture must not run it.
			[
				travelerId,
				Number.MAX_SAFE_INTEGER,
				0,
				0,
			],
			[
				travelerId,
				remote,
				4,
				1,
			],
			[
				travelerId,
				remote,
				99,
				0,
			],
			[
				firstBagId,
				firstRoom,
				1,
				0,
			],
			[
				firstBagId,
				nestedRoom,
				1,
				0,
			],
		] as const) {
			const unchanged = await worldFn();
			await expect(relocateFn(id, space, x, y)).rejects.toMatchObject({
				code: "admission-rejected",
			});
			expect(await worldFn()).toEqual(unchanged);
		}
		expect(config).toEqual(authored);
		expect(fixture.messages.some((message) => message.kind === "host-request")).toBe(false);
	} finally {
		await fixture.disposeFn();
	}
});

it("rejects fixture relocation outside a Manual ephemeral session before mutation", async () => {
	for (const overrides of [
		{
			simulation: {
				mode: "automatic" as const,
				speedUpMultiplier: 25,
			},
		},
		{
			persistence: {
				kind: "host" as const,
				autosaveIntervalMs: 60_000,
			},
		},
	]) {
		const fixture = await Effect.runPromise(createGameWorkerServerFixtureFx());
		try {
			await fixture.openFn({
				config: compileGameConfigFn(config),
				initial: {
					kind: "restore",
					checkpoint,
				},
				...overrides,
			});
			await fixture.requestFn({
				op: "session.activate",
				payload: {},
			});
			await expect(
				fixture.requestFn({
					op: "studio.relocateItem",
					payload: {
						itemId: forgeId,
						location: locationFn(remote),
					},
				}),
			).rejects.toMatchObject({
				code: "control-unavailable",
			});
			const read = await fixture.requestFn({
				op: "studio.instances",
				payload: {
					itemIds: [
						forgeId,
					],
				},
			});
			expect(read.op === "studio.instances" ? read.value : undefined).toMatchObject({
				value: {
					instances: [
						{
							itemId: forgeId,
							location: locationFn(home),
						},
					],
				},
			});
		} finally {
			await fixture.disposeFn();
		}
	}
});
