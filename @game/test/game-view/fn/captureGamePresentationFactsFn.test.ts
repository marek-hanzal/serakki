import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import {
	createSessionConfigFn,
	createSessionOpenFn,
	createSessionFixtureFx,
} from "~test/game-session/fx/createGameSession.test/fixture";

it("retains the exact movement contact when Apply/Receive retires the target before publication", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createSessionConfigFn(0);
				const source = config.items[1],
					receiver = config.items[2];
				if (source?.production === undefined || receiver === undefined)
					throw new Error("Missing fixture Items.");
				source.production.lines[0]!.outcome = {
					type: "sequence",
					outcome: [
						{
							type: "move",
							target: {
								type: "item",
								itemUid: 2,
							},
						},
					],
				};
				receiver.interactions = [
					{
						uid: 71,
						on: "receive",
						selector: {
							type: "any",
						},
						receiver: {
							type: "sequence",
							outcome: [
								{
									type: "remove",
								},
							],
						},
					},
				];
				config.spaces[0]!.board.push({
					itemUid: 2,
					x: 1,
					y: 0,
				});
				const fixture = yield* createSessionFixtureFx({
					open: createSessionOpenFn(config),
				});
				const initial = yield* fixture.checkpointFx;
				const beforeSource = initial.state.items.find(({ itemUid }) => itemUid === 1);
				const beforeTarget = initial.state.items.find(({ itemUid }) => itemUid === 2);
				if (beforeSource === undefined || beforeTarget === undefined)
					throw new Error("Missing exact contact identities.");
				fixture.execution.setSelectionFn({
					viewRevision: 1,
					boardObservationRevision: 1,
					detail: null,
				});
				const baseline = yield* fixture.execution.readProjectionFx(null);
				if (baseline === null) throw new Error("Missing initial publication.");
				fixture.execution.projectionPublishedFn(baseline);
				yield* fixture.startFx;
				yield* fixture.commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				const after = yield* fixture.checkpointFx;
				expect(after.state.items.find(({ id }) => id === beforeTarget.id)).toBeUndefined();
				const projection = yield* fixture.execution.readProjectionFx(baseline.view.board);
				expect(projection?.view.hints.find(({ kind }) => kind === "move-contact")).toEqual({
					kind: "move-contact",
					sequence: after.sequence,
					space: beforeSource.location.space,
					source: {
						itemId: beforeSource.id,
						appearance: {
							itemUid: 1,
							materialUid: 40,
						},
						location: beforeSource.location,
					},
					target: {
						itemId: beforeTarget.id,
						appearance: {
							itemUid: 2,
							materialUid: 40,
						},
						location: beforeTarget.location,
					},
				});
				expect(GameViewSchema.parse(projection?.view)).toEqual(projection?.view);
			}),
		),
	);
});

it("captures a watched zero-duration start even when no active Job survives the publication", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createSessionConfigFn(0);
				const producer = config.items[1];
				if (producer?.production === undefined) throw new Error("Missing producer.");
				producer.production.lines[0]!.outcome = {
					type: "sequence",
					outcome: [],
				};
				config.spaces[0]!.board.push({
					itemUid: 2,
					x: 1,
					y: 0,
				});
				const fixture = yield* createSessionFixtureFx({
					open: createSessionOpenFn(config),
				});
				const initial = yield* fixture.checkpointFx;
				const owner = initial.state.items.find(({ itemUid }) => itemUid === 1);
				const other = initial.state.items.find(({ itemUid }) => itemUid === 2);
				if (owner === undefined || other === undefined)
					throw new Error("Missing watch identities.");
				let viewRevision = 0;
				let previousBoard: GameViewSchema.Board | null = null;
				for (const itemId of [
					null,
					other.id,
					owner.id,
				]) {
					fixture.execution.setSelectionFn({
						viewRevision: ++viewRevision,
						boardObservationRevision: 1,
						detail:
							itemId === null
								? null
								: {
										watchId: viewRevision,
										target: {
											kind: "instance",
											itemId,
										},
									},
					});
					const baseline = yield* fixture.execution.readProjectionFx(null);
					if (baseline === null) throw new Error("Missing watch baseline.");
					fixture.execution.projectionPublishedFn(baseline);
					yield* fixture.startFx;
					const startedAt = (yield* fixture.checkpointFx).sequence;
					yield* fixture.commandFx({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					});
					expect((yield* fixture.checkpointFx).state.jobs).toEqual([]);
					const projection = yield* fixture.execution.readProjectionFx(
						baseline.view.board,
					);
					expect(
						projection?.view.hints.filter(({ kind }) => kind === "production-started"),
					).toEqual(
						itemId === owner.id
							? [
									{
										kind: "production-started",
										sequence: startedAt,
										space: owner.location.space,
										ownerItemId: owner.id,
										productionUid: 30,
									},
								]
							: [],
					);
					if (projection === null) throw new Error("Missing completed publication.");
					expect(
						GameViewSchema.shape.hints.parse(structuredClone(projection.view.hints)),
					).toEqual(projection.view.hints);
					fixture.execution.projectionPublishedFn(projection);
					previousBoard = projection.view.board;
				}
				// Each watched Job emits its start, start sound and completion sound.
				for (let index = 0; index < 42; index++) {
					yield* fixture.startFx;
					yield* fixture.commandFx({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					});
				}
				yield* fixture.startFx;
				const full = yield* fixture.execution.readProjectionFx(previousBoard);
				expect(full?.reset).toBe(false);
				const hints = GameViewSchema.shape.hints.parse(full?.view.hints);
				expect(hints).toHaveLength(128);
				expect(hints.slice(-2).map(({ kind }) => kind)).toEqual([
					"production-started",
					"audio",
				]);
				// Reading leaves the batch pending. The next completion is its 129th fact.
				yield* fixture.commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				const overflow = yield* fixture.execution.readProjectionFx(previousBoard);
				expect(overflow?.reset).toBe(true);
				expect(overflow?.view.hints).toEqual([]);
			}),
		),
	);
});
