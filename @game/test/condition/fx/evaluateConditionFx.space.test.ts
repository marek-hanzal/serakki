import { Effect } from "effect";
import { expect, it } from "vitest";
import type { z } from "zod";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { ConditionTestUids as U } from "~test/condition/support/conditionTestConfig";
import { createConditionWorldFx } from "~test/condition/support/createConditionWorldFx";

const inSpaceFn = (uid: number, spaceUid: number): z.input<typeof ConditionSchema> => ({
	uid,
	title: `In ${spaceUid}`,
	root: {
		type: "in-space",
		spaceUid,
	},
});
const phaseFn = (
	uid: number,
	space:
		| {
				readonly type: "origin";
		  }
		| {
				readonly type: "space";
				readonly spaceUid: number;
		  },
	atmosphereUid: number,
	not = false,
): z.input<typeof ConditionSchema> => ({
	uid,
	title: `Atmosphere ${uid}`,
	root: {
		type: "atmosphere-phase",
		space,
		atmosphereUid,
		not,
	},
});

it("matches in-space against the origin instance's active definition, not its creation or the viewed Space", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const world = yield* createConditionWorldFx({
					conditions: [
						inSpaceFn(500, U.home),
						inSpaceFn(501, U.room),
					],
					spaces: [
						{
							id: 1,
							def: U.home,
						},
						{
							id: 2,
							def: U.room,
						},
						{
							id: 3,
							def: U.home,
							ownerId: 4,
						},
					],
					currentSpace: 2,
					items: [
						{
							id: 4,
							itemUid: U.owner,
							space: 1,
							x: 0,
							y: 0,
						},
						{
							id: 5,
							itemUid: U.owner,
							space: 2,
							x: 0,
							y: 0,
						},
						{
							id: 6,
							itemUid: U.owner,
							space: 3,
							x: 0,
							y: 0,
						},
					],
				});
				const home = {
					500: true,
					501: false,
				};
				const room = {
					500: false,
					501: true,
				};
				const readFn = () =>
					[
						4,
						5,
						6,
					].map(world.enabledFn);
				expect(readFn()).toEqual([
					home,
					room,
					home,
				]);
				world.arrangeFn({
					op: "studio.showSpace",
					payload: {
						space: 1,
					},
				});
				expect(readFn()).toEqual([
					home,
					room,
					home,
				]);
				world.arrangeFn({
					op: "studio.resetSpace",
					payload: {
						space: 3,
						spaceUid: U.room,
					},
				});
				// Reset retires the Inventory's Items, so a fresh owner observes the reset instance.
				world.arrangeFn({
					op: "cheat.spawnItem",
					payload: {
						itemUid: U.owner,
						origin: {
							space: 3,
							position: {
								x: 0,
								y: 0,
							},
						},
					},
				});
				const reset = world
					.readCheckpointFn()
					.state.items.find(({ location }) => location.space === 3);
				if (reset === undefined) throw new Error("Reset Inventory has no spawned owner.");
				expect(world.enabledFn(reset.id)).toEqual(room);
			}),
		),
	);
});

it("exposes the Atmosphere handoff target without advancing it and keeps named Spaces global", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const atmosphereBySpace = {
					3: {
						atmosphereUid: U.bare,
						transition: {
							fromAtmosphereUid: U.atmosphere,
							duration: 2,
							elapsed: 0,
						},
					},
				};
				const world = yield* createConditionWorldFx({
					conditions: [
						phaseFn(
							504,
							{
								type: "origin",
							},
							U.atmosphere,
						),
						phaseFn(
							505,
							{
								type: "origin",
							},
							U.bare,
						),
						phaseFn(
							506,
							{
								type: "origin",
							},
							U.bare,
							true,
						),
						phaseFn(
							507,
							{
								type: "space",
								spaceUid: U.home,
							},
							U.atmosphere,
						),
						phaseFn(
							508,
							{
								type: "space",
								spaceUid: U.wide,
							},
							U.atmosphere,
						),
					],
					spaces: [
						{
							id: 1,
							def: U.home,
						},
						{
							id: 3,
							def: U.home,
							ownerId: 4,
						},
					],
					items: [
						{
							id: 4,
							itemUid: U.stock,
							space: 1,
							x: 0,
							y: 0,
						},
						{
							id: 5,
							itemUid: U.owner,
							space: 3,
							x: 0,
							y: 0,
						},
					],
					atmosphereBySpace,
				});
				expect(world.enabledFn(5)).toEqual({
					504: false,
					505: true,
					506: false,
					507: true,
					508: false,
				});
				expect(world.readCheckpointFn().state.atmosphereBySpace).toEqual(atmosphereBySpace);
			}),
		),
	);
});
