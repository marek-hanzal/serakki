import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { configFn, dropFn, untargetedDropFn, tableFn } from "./PositionedItemDrop.test/fixture";

const runFn = (
	config: ReturnType<typeof configFn>,
	outcomes: OutcomeSchema.Type[],
	targetX: number | undefined,
) =>
	Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				config.start.initialSpaceUids =
					targetX === undefined
						? [
								U.home,
							]
						: [
								U.home,
								U.remote,
							];
				config.items[U.blocker].production = {
					lines: [
						{
							uid: 701,
							title: "Positioned output",
							runtimeMs: 0,
							input: [],
							ui: "default",
							outcome: tableFn(outcomes),
						},
					],
				};
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initialized = engine.readCheckpointFn();
				const home = initialized.state.spaces.find(
					({ creatingDef, ownerId }) => ownerId === 0 && creatingDef === U.home,
				);
				const remote = initialized.state.spaces.find(
					({ creatingDef, ownerId }) => ownerId === 0 && creatingDef === U.remote,
				);
				if (home === undefined) throw new Error("Positioned fixture lost its home.");
				if (targetX !== undefined) {
					if (remote === undefined)
						throw new Error("Positioned fixture lost its target Board.");
					expect(
						engine.commandFn({
							op: "cheat.spawnItem",
							payload: {
								itemUid: U.target,
								origin: {
									space: remote.id,
									position: {
										x: targetX,
										y: 0,
									},
								},
							},
						}).outcome.kind,
					).toBe("ok");
				}
				expect(
					engine.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: U.blocker,
							origin: {
								space: home.id,
								position: {
									x: 0,
									y: 0,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				const actor = before.state.items.find(({ itemUid }) => itemUid === U.blocker);
				const target = before.state.items.find(({ itemUid }) => itemUid === U.target);
				if (actor === undefined) throw new Error("Positioned fixture lost its actor.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: actor.id,
							productionUid: 701,
						},
					}).outcome.kind,
				).toBe("ok");
				const reply = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				return {
					before,
					actor,
					target,
					remote: remote?.id,
					after: engine.readCheckpointFn(),
					events: z
						.array(
							z
								.object({
									type: z.string(),
								})
								.catchall(z.unknown()),
						)
						.parse(reply.events),
				};
			}),
		),
	);

it("places the complete cohort around an occupied coordinate without invoking matching Apply or Receive", async () => {
	const base = configFn();
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[U.target]: {
				...base.items[U.target],
				interactions: [
					{
						uid: 502,
						on: "receive",
						selector: {
							type: "any",
						},
						dragged: {
							type: "sequence",
							outcome: [
								{
									type: "remove",
								},
							],
						},
						receiver: {
							type: "sequence",
							outcome: [
								{
									type: "replace",
									itemUid: U.result,
								},
							],
						},
					},
				],
			},
		},
	});
	const result = await runFn(
		config,
		[
			dropFn(2),
			{
				...dropFn(),
				itemUid: U.output,
			},
		],
		1,
	);
	expect(result.after.state.currentSpace).toBe(result.actor.location.space);
	expect(result.after.state.items.find(({ id }) => id === result.target?.id)).toEqual(
		result.target,
	);
	expect(result.after.state.items.find(({ id }) => id === result.actor.id)).toEqual(result.actor);
	expect(result.after.state.items.map(({ itemUid }) => itemUid)).toEqual([
		U.target,
		U.blocker,
		U.source,
		U.source,
		U.output,
	]);
	const placed = result.after.state.items.filter(
		({ location, id }) => location.space === result.remote && id !== result.target?.id,
	);
	expect(placed.map(({ itemUid }) => itemUid)).toEqual([
		U.source,
		U.source,
		U.output,
	]);
	expect(placed.map(({ location }) => location.position.x)).toEqual([
		0,
		2,
		3,
	]);
	expect(
		result.events.filter(({ type }) => type.startsWith("item:")).map(({ type }) => type),
	).toEqual([
		"item:spawned",
		"item:spawned",
		"item:spawned",
	]);
});
it("uses the free addressed coordinate without searching for nearby interaction targets", async () => {
	const result = await runFn(
		configFn(),
		[
			dropFn(),
		],
		2,
	);
	expect(result.after.state.items.find(({ id }) => id === result.target?.id)).toEqual(
		result.target,
	);
	expect(result.after.state.items.find(({ itemUid }) => itemUid === U.source)?.location).toEqual({
		space: result.remote,
		position: {
			x: 1,
			y: 0,
		},
	});
	expect(result.after.state.items.find(({ id }) => id === result.actor.id)).toEqual(result.actor);
	expect(
		result.events.filter(({ type }) => type.startsWith("item:")).map(({ type }) => type),
	).toEqual([
		"item:spawned",
	]);
});
it("requires ordinary capacity for the whole quantity before publishing any Item", async () => {
	const result = await runFn(
		configFn(2),
		[
			dropFn(2),
		],
		1,
	);
	expect(result.after.state.items).toEqual(result.before.state.items);
	expect(result.after.state.jobs).toMatchObject([
		{
			ownerItemId: result.actor.id,
			remainingMs: 0,
		},
	]);
	expect(result.events).toEqual([]);
});
it("rolls back earlier Outcomes and fresh destination initialization when the complete quantity cannot fit", async () => {
	const result = await runFn(
		configFn(),
		[
			{
				...untargetedDropFn(1, U.home),
				itemUid: U.output,
			},
			dropFn(5),
		],
		undefined,
	);
	expect(result.before.state.spaces.some(({ creatingDef }) => creatingDef === U.remote)).toBe(
		false,
	);
	expect(result.after.state.spaces).toEqual(result.before.state.spaces);
	expect(result.after.state.items).toEqual(result.before.state.items);
	expect(result.after.state.jobs).toMatchObject([
		{
			ownerItemId: result.actor.id,
			remainingMs: 0,
		},
	]);
	expect(result.events).toEqual([]);
});
