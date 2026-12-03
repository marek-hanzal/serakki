import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	createSessionConfigFn,
	createSessionFixtureFx,
	createSessionOpenFn,
} from "~test/engine-worker/support/createSessionFixtureFx";

it("keeps each completion at its event-time Space after portal transport and owner removal", async () => {
	const config = createSessionConfigFn(0);
	const producer = config.items[1]!;
	producer.production!.lines[0]!.outcome = {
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
	producer.production!.lines.push({
		uid: 31,
		title: "Final work",
		ui: "default",
		input: [],
		runtimeMs: 100,
		outcome: {
			type: "sequence",
			outcome: [
				{
					type: "remove",
				},
			],
		},
	});
	config.items[2]!.interactions = [
		{
			uid: 70,
			on: "receive",
			selector: {
				type: "any",
			},
			dragged: {
				type: "sequence",
				outcome: [
					{
						type: "item",
						subject: "self",
						placement: "drop",
						destination: {
							type: "space",
							spaceUid: 11,
						},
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
	config.spaces.push({
		...config.spaces[0]!,
		uid: 11,
		title: "Remote",
		board: [],
	});
	config.start.currentSpaceUid = 11;
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createSessionFixtureFx({
					open: createSessionOpenFn(
						withTestSpaceEntrancesFn(
							config,
							[
								10,
							],
						),
					),
				});
				const before = yield* fixture.inspectFx;
				const moving = before.state.items.find(({ itemUid }) => itemUid === 1)!;
				const remote = before.state.spaces.find(
					({ creatingDef }) => creatingDef === 11,
				)!.id;
				expect(before.state.currentSpace).toBe(remote);
				fixture.execution.setSelectionFn({
					viewRevision: 1,
					boardObservationRevision: 1,
					detail: null,
				});
				const baseline = yield* fixture.execution.readProjectionFx(null);
				if (baseline === null) throw new Error("Missing observed Board baseline.");
				fixture.execution.projectionPublishedFn(baseline);
				yield* fixture.commandFx({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: moving.id,
						productionUid: 30,
					},
				});
				yield* fixture.commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				const transported = yield* fixture.inspectFx;
				expect(
					transported.state.items.find(({ id }) => id === moving.id)?.location.space,
				).toBe(remote);
				const arrived = yield* fixture.execution.readProjectionFx(baseline.view.board);
				if (arrived === null) throw new Error("Missing portal publication.");
				// The owner now lives on the observed Board, but its earlier completion belongs to Home.
				expect(
					arrived.view.hints.filter(
						(hint) => hint.kind === "audio" && hint.event === "job:completed",
					),
				).toEqual([]);
				fixture.execution.projectionPublishedFn(arrived);
				yield* fixture.commandFx({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: moving.id,
						productionUid: 31,
					},
				});
				yield* fixture.commandFx({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				const after = yield* fixture.inspectFx;
				expect(after.state.currentSpace).toBe(remote);
				expect(after.state.items.some(({ id }) => id === moving.id)).toBe(false);
				const completed = yield* fixture.execution.readProjectionFx(arrived.view.board);
				expect(
					completed?.view.hints.filter(
						(hint) => hint.kind === "audio" && hint.event === "job:completed",
					),
				).toEqual([
					{
						kind: "audio",
						sequence: after.sequence,
						space: remote,
						event: "job:completed",
						strengthQuarters: 8,
					},
				]);
			}),
		),
	);
});
