import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readSpaceInstanceIdFn } from "~test/space/fn/readSpaceInstanceIdFn";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { InventoryTestUids as U } from "~test/space/support/inventoryTestConfig";
import { fixtureFn, runOutputFx, ItemOutcomeSpaceUids as S } from "./itemOutcomeSpace.test/fixture";

it.effect(
	"uses an occupied authored origin in the owner's own Space after navigation while rules retain the physical source",
	() =>
		Effect.gen(function* () {
			const spaceUid = U.home;
			const { config, checkpoint } = fixtureFn();
			const state = checkpoint.state;
			const owner = state.items[0]!;
			const receiver = state.items[1]!;
			const blocker = state.items[2]!;
			const space = readSpaceInstanceIdFn({
				spaces: state.spaces,
				spaceUid,
			});
			if (space === undefined) throw new Error("Missing initial addressed room");
			config.meta.defaultSpaceSize = {
				width: 9,
				height: 5,
			};
			for (const space of config.spaces) Object.assign(space, config.meta.defaultSpaceSize);
			Object.assign(config.spaces[0]!, config.meta.defaultSpaceSize);
			config.items[U.warehouse]!.interactions = [
				{
					uid: 304,
					on: "receive",
					selector: {
						type: "any",
					},
					dragged: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "item",
												subject: "self",
												placement: "drop",
												destination: {
													type: "space",
													spaceUid: U.home,
												},
											},
										],
									},
								],
							},
						],
					},
				},
			];
			for (const item of state.items) {
				if (item.id === owner.id) continue;
				item.itemUid = item.id === receiver.id ? U.warehouse : U.upgrade;
				item.location = {
					space,
					position:
						item.id === receiver.id
							? {
									x: 1,
									y: 0,
								}
							: {
									x: 8,
									y: 4,
								},
				};
			}
			const output = readOutcomeRollsFn(
				readOutcomeSetsFn(config.items[U.warehouse]!.production!.lines[0]!.outcome!)[0]!,
			)[0]!.outcome;
			output.shift();
			const positioned = output[0]!;
			if (positioned.type !== "item" || positioned.subject !== "item")
				throw new Error("Expected Item outcome");
			const { destination: _, ...spawn } = positioned;
			output[0] = {
				...spawn,
				placement: "drop",
				target: {
					type: "position",
					spaceUid,
					x: 8,
					y: 4,
				},
				available: S.atOrigin,
			};
			output.unshift({
				type: "space",
				space: {
					type: "space",
					spaceUid: U.room9,
				},
			});
			const runtime = yield* runOutputFx(config, checkpoint, owner.id);
			expect(runtime.currentSpace).toBe(
				readSpaceInstanceIdFn({
					spaces: runtime.spaces,
					spaceUid: U.room9,
				}),
			);
			expect(runtime.jobs).toEqual([]);
			expect(runtime.items.find(({ id }) => id === blocker.id)?.location).toEqual({
				space,
				position: {
					x: 8,
					y: 4,
				},
			});
			expect(
				runtime.items
					.filter(({ itemUid }) => itemUid === U.token)
					.map(({ location }) => location),
			).toEqual([
				{
					space,
					position: {
						x: 8,
						y: 3,
					},
				},
				{
					space,
					position: {
						x: 7,
						y: 4,
					},
				},
			]);
		}),
);

it.effect(
	"uses ordinary placement when an earlier Space outcome shrinks the target past the authored origin",
	() =>
		Effect.gen(function* () {
			const { config, checkpoint } = fixtureFn();
			const owner = checkpoint.state.items[0]!;
			const room = config.spaces[0]!;
			room.width = 9;
			room.height = 5;
			config.start.initialSpaceUids = [
				U.home,
				U.room,
			];
			config.spaces.push({
				atmosphereUid: U.atmosphere,
				uid: 28,
				mask: [],
				title: "Small",
				width: 3,
				height: 1,
				board: [],
			});
			checkpoint.state.items = checkpoint.state.items.filter(({ id }) => id === owner.id);
			const output = readOutcomeRollsFn(
				readOutcomeSetsFn(config.items[U.warehouse]!.production!.lines[0]!.outcome!)[0]!,
			)[0]!.outcome;
			output.shift();
			const positioned = output[0]!;
			if (positioned.type !== "item" || positioned.subject !== "item")
				throw new Error("Expected Item outcome");
			const { destination: _, ...spawn } = positioned;
			output[0] = {
				...spawn,
				placement: "drop",
				target: {
					type: "position",
					spaceUid: U.room,
					x: 8,
					y: 4,
				},
				quantity: {
					min: 1,
					max: 1,
				},
			};
			output.unshift({
				type: "space-reset",
				spaceUid: 28,
				targetSpaceUid: U.room,
			});
			const runtime = yield* runOutputFx(config, checkpoint, owner.id);
			expect(runtime.jobs).toEqual([]);
			const instance = readSpaceInstanceIdFn({
				spaces: runtime.spaces,
				spaceUid: U.room,
			});
			expect(runtime.spaces.find(({ id }) => id === instance)).toEqual({
				id: instance,
				ownerId: 0,
				creatingDef: U.room,
				activeDef: 28,
			});
			expect(runtime.items.filter(({ itemUid }) => itemUid === U.token)).toMatchObject([
				{
					location: {
						space: instance,
						position: {
							x: 2,
							y: 0,
						},
					},
				},
			]);
		}),
);
