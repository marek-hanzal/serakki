import { Effect } from "effect";
import { expect, it } from "vitest";
import { createGameWorkerServerFixtureFx } from "~test/game-worker/support/createGameWorkerServerFixtureFx";
import {
	config,
	state,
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
			config,
			initial: {
				kind: "restore",
				state,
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
		const relocateFn = (itemId: string, space: string, x = 0, y = 0) =>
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
				ownerItemId: "forge",
				productionUid: "line:forge:run",
			},
		});
		await fixture.requestFn({
			op: "simulation.advance",
			payload: {
				steps: 1,
			},
		});
		const before = await worldFn();
		expect(before.items.filter(({ itemUid }) => itemUid === "water")).toHaveLength(2);
		expect(before.jobs).toHaveLength(1);
		expect(before.jobs[0]?.remainingMs).toBe(9900);
		const source = before.items.find(({ id }) => id === "forge")!;
		expect(source.counters).toEqual(state.items[0]?.counters);
		const receipt = await relocateFn("forge", remote);
		expect(receipt).toMatchObject({
			op: "studio.relocateItem",
			value: {
				itemId: "forge",
				itemUid: "forge",
				previousLocation: locationFn(home),
				location: locationFn(remote),
			},
		});
		const after = await worldFn();
		const moved = after.items.find(({ id }) => id === "forge")!;
		expect(moved).toEqual({
			...source,
			revision: expect.any(String),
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
				ownerItemId: "forge",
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
		await relocateFn("tool", remote, 1);
		await fixture.requestFn({
			op: "simulation.advance",
			payload: {
				steps: 10,
			},
		});
		expect((await worldFn()).jobs[0]?.remainingMs).toBeLessThan(9900);
		const treeBefore = await worldFn();
		await relocateFn("bag:first", remote, 2);
		const treeAfter = await worldFn();
		expect(treeAfter.spaceUidByInstance).toEqual(treeBefore.spaceUidByInstance);
		expect(treeAfter.items.find(({ id }) => id === "bag:first")?.inventories).toEqual({
			"room-7": firstRoom,
		});
		for (const id of [
			"bag:nested",
			"cargo",
			"traveler",
		])
			expect(treeAfter.items.find((item) => item.id === id)).toEqual(
				treeBefore.items.find((item) => item.id === id),
			);
		await relocateFn("traveler", secondRoom, 1);
		expect((await worldFn()).items.find(({ id }) => id === "traveler")?.location).toEqual(
			locationFn(secondRoom, 1),
		);
		const selected = await fixture.requestFn({
			op: "studio.instances",
			payload: {
				itemUids: [
					"forge",
					"water",
				],
			},
		});
		if (selected.op !== "studio.instances") throw new Error("Missing instances.");
		const current = await worldFn();
		expect(selected.value.value.instances.map(({ itemId }) => itemId)).toEqual(
			current.items
				.filter(({ itemUid }) => itemUid === "forge" || itemUid === "water")
				.map(({ id }) => id),
		);
		const intersected = await fixture.requestFn({
			op: "studio.instances",
			payload: {
				itemUids: [
					"forge",
					"water",
				],
				itemIds: [
					"traveler",
					"forge",
				],
				space: secondRoom,
			},
		});
		expect(intersected.op === "studio.instances" ? intersected.value : undefined).toMatchObject(
			{
				value: {
					instances: [
						{
							itemId: "traveler",
						},
					],
					missingItemIds: [],
				},
			},
		);
		for (const [id, space, x, y] of [
			[
				"traveler",
				remote,
				1,
				0,
			], // Tool has a valid Receive that removes Water; fixture must not run it.
			[
				"traveler",
				"missing-space",
				0,
				0,
			],
			[
				"traveler",
				remote,
				4,
				1,
			],
			[
				"traveler",
				remote,
				99,
				0,
			],
			[
				"bag:first",
				firstRoom,
				1,
				0,
			],
			[
				"bag:first",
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
				config,
				initial: {
					kind: "restore",
					state,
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
						itemId: "forge",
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
						"forge",
					],
				},
			});
			expect(read.op === "studio.instances" ? read.value : undefined).toMatchObject({
				value: {
					instances: [
						{
							itemId: "forge",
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
