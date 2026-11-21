// long-file: 303 lines; one face-priority scenario whose synthetic config and checkpoint enumerate every live material face.
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import {
	createSessionConfigFn,
	createSessionOpenFn,
	createSessionFixtureFx,
} from "~test/engine-worker/support/createSessionFixtureFx";

it("selects each live face in priority order from committed facts without changing Item state", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createSessionConfigFn();
				const item = config.items[1];
				if (item?.production === undefined) throw new Error("Missing producer.");
				item.ui = "detail";
				item.trigger = "open";
				item.artwork = {
					scale: 0.8,
					materialUid: 1301,
					alternatives: [
						{
							conditionUid: 1101,
							materialUid: 1302,
						},
						{
							conditionUid: 1111,
							materialUid: 1303,
						},
					],
				};
				item.counters = [
					{
						uid: 1201,
						initial: 10,
						min: 0,
						max: 10,
					},
				];
				item.conditions = ConditionSchema.array().parse([
					{
						uid: 1101,
						title: "Sick",
						root: {
							type: "group",
							uid: 1102,
							title: "Sick",
							operator: "and",
							not: false,
							children: [
								{
									type: "counter",
									counterUid: 1201,
									max: 2,
								},
							],
						},
					},
					{
						uid: 1111,
						title: "Night",
						root: {
							type: "group",
							uid: 1112,
							title: "Night",
							operator: "and",
							not: false,
							children: [
								{
									type: "time",
									min: 66_000_000,
									max: 18_000_000,
								},
							],
						},
					},
				]);
				const line = item.production.lines[0];
				if (line === undefined) throw new Error("Missing line.");
				line.runtimeMs = 0;
				line.input = [];
				line.outcome = {
					type: "sequence",
					outcome: [
						{
							type: "counter",
							counterUid: 1201,
							delta: 1,
						},
					],
				};
				config.items = {
					1: item,
				};
				config.counters = [
					{
						uid: 1201,
						title: "Health",
					},
				];
				config.materials = [
					createTestMaterial(1301, 1401, "base"),
					createTestMaterial(1302, 1402, "sick"),
					createTestMaterial(1303, 1403, "night"),
				];
				const checkpoint = CheckpointSchema.parse({
					sequence: 0,
					identityCursor: 5,
					random: [
						1,
						2,
						3,
						4,
					],
					state: {
						timeOfDayMs: 72_000_000,
						currentSpace: 1,
						cheats: {
							everEnabled: true,
							speedUpGameplay: false,
						},
						spaces: [
							{
								id: 1,
								ownerId: 0,
								creatingDef: 10,
								activeDef: 10,
							},
						],
						items: [
							{
								id: 2,
								revision: 3,
								health: 1,
								x: 0,
							},
							{
								id: 4,
								revision: 5,
								health: 10,
								x: 1,
							},
						].map(({ id, revision, health, x }) => ({
							id,
							revision,
							itemUid: 1,
							location: {
								space: 1,
								position: {
									x,
									y: 0,
								},
							},
							counters: {
								1201: {
									value: health,
									min: 0,
									max: 10,
								},
							},
						})),
						jobs: [],
					},
				});
				const fixture = yield* createSessionFixtureFx({
					open: {
						...createSessionOpenFn(config),
						initial: {
							kind: "restore",
							checkpoint,
						},
					},
				});
				const boardFx = Effect.gen(function* () {
					const result = yield* fixture.commandFx({
						op: "board.read",
						payload: {},
					});
					if (result.op !== "board.read" || result.value.value.kind !== "ready")
						throw new Error("Missing native Board.");
					return result.value.value.board;
				});
				const beforeRead = yield* fixture.inspectFx;
				expect(beforeRead.state.entrySeen).toBe(false);
				const actors = (yield* boardFx).actors;
				expect(
					actors.map(({ id, materialUid }) => [
						id,
						materialUid,
					]),
				).toEqual([
					[
						2,
						1302,
					],
					[
						4,
						1303,
					],
				]);
				expect(yield* fixture.inspectFx).toEqual(beforeRead);
				yield* fixture.commandFx({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: 2,
						productionUid: 30,
					},
				});
				yield* fixture.commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect((yield* boardFx).actors).toEqual(actors);
				fixture.execution.setSelectionFn({
					viewRevision: 1,
					boardObservationRevision: 1,
					detail: {
						watchId: 1,
						target: {
							kind: "instance",
							itemId: 2,
						},
					},
				});
				const detail = (yield* fixture.execution.readProjectionFx(null))?.view.detail;
				expect(detail?.materialUid).toBe(actors[0]?.materialUid);
				yield* fixture.commandFx({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: 2,
						productionUid: 30,
					},
				});
				yield* fixture.commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				yield* fixture.commandFx({
					op: "cheat.setWorldTime",
					payload: {
						timeOfDayMs: 43_200_000,
					},
				});
				expect(
					(yield* boardFx).actors.map(({ id, materialUid }) => [
						id,
						materialUid,
					]),
				).toEqual([
					[
						2,
						1301,
					],
					[
						4,
						1301,
					],
				]);
				yield* fixture.commandFx({
					op: "cheat.setWorldTime",
					payload: {
						timeOfDayMs: 72_000_000,
					},
				});
				const current = yield* fixture.inspectFx;
				const subject = current.state.items.find((item) => item.id === 2);
				if (subject === undefined) throw new Error("Missing live subject.");
				yield* fixture.commandFx({
					op: "cheat.removeItem",
					payload: {
						origin: {
							kind: "tool",
						},
						item: {
							itemId: subject.id,
							revision: subject.revision,
						},
					},
				});
				const terminal = (yield* fixture.execution.readProjectionFx(null))?.view.detail;
				expect(terminal?.target).toMatchObject({
					kind: "removed",
					itemId: subject.id,
				});
				expect(terminal?.materialUid).toBe(1301);
			}),
		),
	);
});
