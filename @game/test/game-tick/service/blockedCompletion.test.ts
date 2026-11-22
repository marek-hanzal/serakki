import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { z } from "zod";
import { JobTestUids as U, outputJobConfigFn } from "~test/production-job/support/jobTestConfig";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

const B = {
	blocker: 201,
	ingot: 202,
	freeForge: 204,
	freeLine: 302,
	daytime: 1001,
} as const;

it.effect("keeps paid work until both placement and availability permit completion", () =>
	Effect.gen(function* () {
		const config = outputJobConfigFn({
			items: [
				{
					uid: B.blocker,
				},
				{
					uid: B.ingot,
				},
				{
					uid: B.freeForge,
					production: {
						lines: [
							{
								uid: B.freeLine,
								title: "Free",
								input: [],
								outcome: {
									type: "sequence",
									outcome: [],
								},
								runtimeMs: 1_000,
							},
						],
					},
				},
			],
			line: {
				input: [
					{
						type: "materials",
						query: {
							distance: "far",
							selector: {
								type: "item",
								itemUid: U.water,
							},
						},
						quantity: 3,
					},
				],
				runWhile: B.daytime,
				outcome: {
					type: "sequence",
					outcome: [
						{
							subject: "item",
							type: "item",
							itemUid: B.ingot,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
						},
					],
				},
			},
		});
		const home = config.spaces.find(({ uid }) => uid === U.home);
		if (home === undefined) throw new Error("Blocked completion fixture lost its Board.");
		home.board = [
			{
				itemUid: U.forge,
				x: 0,
				y: 0,
			},
			{
				itemUid: B.freeForge,
				x: 1,
				y: 0,
			},
			...[
				2,
				3,
				4,
			].map((x) => ({
				itemUid: U.water,
				x,
				y: 0,
			})),
			{
				itemUid: U.tool,
				x: 3,
				y: 1,
			},
		];
		const prepared = prepareGameConfigFn(config);
		const initial = yield* createStartedEngineFixtureFx({
			config: prepared,
		});
		const born = initial.readCheckpointFn();
		const blockedOwner = born.state.items.find(({ itemUid }) => itemUid === U.forge);
		const freeOwner = born.state.items.find(({ itemUid }) => itemUid === B.freeForge);
		const tool = born.state.items.find(({ itemUid }) => itemUid === U.tool);
		if (blockedOwner === undefined || freeOwner === undefined || tool === undefined)
			throw new Error("Blocked completion fixture lost its owners.");
		initial.resultFn(initial.startLineFn(blockedOwner.id, U.line));
		initial.resultFn(initial.startLineFn(freeOwner.id, B.freeLine));
		for (let y = 0; y < 2; y++)
			for (let x = 0; x < 5; x++) {
				// biome-ignore lint/plugin/review-long-condition: These three exempt coordinates define the fixture free cells; every remaining cell receives a blocker.
				if ((y === 0 && (x === 0 || x === 1)) || (y === 1 && x === 3)) continue;
				initial.spawnFn(B.blocker, x, y, blockedOwner.location.space);
			}
		initial.resultFn(initial.advanceFn(10));
		const blocked = initial.readCheckpointFn();
		expect(blocked.state.jobs).toMatchObject([
			{
				ownerItemId: blockedOwner.id,
				remainingMs: 0,
			},
		]);
		expect(blocked.state.jobs.some(({ ownerItemId }) => ownerItemId === freeOwner.id)).toBe(
			false,
		);
		expect(
			blocked.state.items.some(({ itemUid }) => itemUid === U.water || itemUid === B.ingot),
		).toBe(false);
		const engine = yield* createEngineFixtureFx({
			config: prepared,
			initial: {
				kind: "restore",
				checkpoint: blocked,
			},
		});
		expect(engine.readCheckpointFn()).toEqual(blocked);
		const retried = engine.advanceFn();
		engine.resultFn(retried);
		expect(retried.events).toEqual([]);
		expect(engine.readCheckpointFn().state.jobs).toEqual(blocked.state.jobs);
		const setTimeFn = (time: number) =>
			engine.resultFn(
				engine.commandFn({
					op: "cheat.setWorldTime",
					payload: {
						timeOfDayMs: time,
					},
				}),
			);
		setTimeFn(0);
		for (const item of blocked.state.items
			.filter(({ itemUid }) => itemUid === B.blocker)
			.slice(0, 2))
			engine.resultFn(engine.removeFn(item.id));
		const cleared = engine.readCheckpointFn();
		const paused = engine.advanceFn();
		expect(paused.outcome.kind).toBe("ok");
		expect(engine.readCheckpointFn().state.jobs).toEqual(blocked.state.jobs);
		expect(engine.readCheckpointFn().state.items).toEqual(cleared.state.items);
		expect(paused.events).toEqual([]);
		setTimeFn(43_200_000);
		const recovered = engine.advanceFn(2);
		expect(recovered.outcome.kind).toBe("ok");
		const final = engine.readCheckpointFn();
		expect(final.state.jobs).toEqual([]);
		expect(final.state.items.some(({ itemUid }) => itemUid === U.water)).toBe(false);
		expect(final.state.items.filter(({ itemUid }) => itemUid === U.tool)).toHaveLength(1);
		expect(final.state.items.find(({ id }) => id === tool.id)).toEqual(tool);
		expect(final.state.items.filter(({ itemUid }) => itemUid === B.ingot)).toHaveLength(1);
		const facts = z
			.array(
				z
					.object({
						type: z.string(),
					})
					.catchall(z.unknown()),
			)
			.parse(recovered.events);
		expect(facts.filter(({ type }) => type === "job:completed")).toMatchObject([
			{
				jobId: blocked.state.jobs[0]?.id,
			},
		]);
		expect(facts.some(({ type }) => type === "item:consumed")).toBe(false);
	}),
);
