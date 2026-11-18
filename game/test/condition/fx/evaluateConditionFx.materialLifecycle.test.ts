import { Effect } from "effect";
import { expect, it } from "vitest";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import {
	createSessionConfigFn,
	createSessionOpenFn,
	createSessionFixtureFx,
} from "~test/game-session/fx/createGameSession.test/fixture";

it.each([
	"any",
	"spaces",
] as const)(
	"observes %s material absence after Board consumption and pauses already-paid work",
	async (distance) => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const config = createSessionConfigFn(1000);
					const owner = config.items[1];
					if (owner?.production === undefined) throw new Error("Missing producer.");
					const line = owner.production.lines[0];
					if (line === undefined) throw new Error("Missing recipe.");
					owner.conditions = [
						ConditionSchema.parse({
							uid: 70,
							title: "Stock present",
							root: {
								type: "range",
								min: 1,
								query: {
									distance,
									selector: {
										type: "item",
										itemUid: 2,
									},
								},
							},
						}),
					];
					line.runWhile = 70;
					line.input = [
						{
							type: "materials",
							quantity: 1,
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: 2,
								},
							},
						},
					];
					line.outcome = {
						type: "sequence",
						outcome: [],
					};
					config.spaces.push({
						...config.spaces[0]!,
						uid: 11,
						title: "Remote",
						board: [],
					});
					config.start.initialSpaceUids.push(11);
					const fixture = yield* createSessionFixtureFx({
						open: createSessionOpenFn(config),
					});
					const initial = yield* fixture.checkpointFx;
					const subject = initial.state.items[0];
					if (subject === undefined) throw new Error("Missing producer instance.");
					fixture.execution.setSelectionFn({
						viewRevision: 1,
						boardObservationRevision: null,
						detail: {
							watchId: 1,
							target: {
								kind: "instance",
								itemId: subject.id,
							},
						},
					});
					const readyFx = fixture.execution
						.readProjectionFx(null)
						.pipe(
							Effect.map((projection) => projection?.view.detail?.lines[0]?.enabled),
						);
					expect(yield* readyFx).toBe(false);
					yield* fixture.commandFx({
						op: "cheat.spawnItem",
						payload: {
							itemUid: 2,
							origin: {
								space: subject.location.space,
								position: {
									x: 1,
									y: 0,
								},
							},
						},
					});
					expect(yield* readyFx).toBe(true);
					yield* fixture.startFx;
					yield* fixture.commandFx({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					});
					const paid = yield* fixture.checkpointFx;
					expect(paid.state.items.map(({ itemUid }) => itemUid)).toEqual([
						1,
					]);
					expect(paid.state.jobs).toHaveLength(1);
					expect(paid.state.jobs[0]?.remainingMs).toBe(1000);
					expect(yield* readyFx).toBe(false);
					yield* fixture.commandFx({
						op: "simulation.advance",
						payload: {
							steps: 20,
						},
					});
					const later = yield* fixture.checkpointFx;
					expect(later.state.jobs).toEqual(paid.state.jobs);
					expect(later.state.items).toEqual(paid.state.items);
					expect(yield* readyFx).toBe(false);
				}),
			),
		);
	},
);
