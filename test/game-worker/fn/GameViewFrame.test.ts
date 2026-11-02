import { expect, it } from "vitest";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { createGameViewFrameFn } from "~/game-worker/fn/createGameViewFrameFn";
import { applyGameViewFrameFn } from "~/game-worker/fn/applyGameViewFrameFn";
import {
	createGameWorkerClientFixture,
	createDetailProjectionFn,
} from "~test/game-presentation/support/createGameWorkerClientFixture";

const boardFn = (count: number): GameViewSchema.Board => ({
	boardEpoch: 1,
	space: "space",
	spaceUid: "space",
	navigationNotice: null,
	deliveries: [],
	environment: {
		atmosphereUid: null,
		assignmentRevision: 0,
	},
	actors: Array.from(
		{
			length: count,
		},
		(_, index) => ({
			id: `actor:${index}`,
			revision: "r:1",
			itemUid: "item",
			position: {
				x: index,
				y: 0,
			},
			materialUid: "art",
			running: false,
			shortcutAvailable: false,
		}),
	),
});
const baseFn = (count = 1000): GameWorkerClient.View => ({
	...createGameWorkerClientFixture().client.getViewFn(),
	publicationId: 10,
	viewRevision: 2,
	throughSequence: 100,
	simulationStep: 10,
	view: {
		board: boardFn(count),
		detail: createDetailProjectionFn("item", "actor:0"),
		drag: null,
		hints: [],
	},
});
const frameFn = (
	previous: GameWorkerClient.View | null,
	view: GameViewSchema.Type,
	reset = false,
) =>
	createGameViewFrameFn({
		previous,
		view,
		session: previous?.session ?? createGameWorkerClientFixture().client.getStatusFn(),
		publicationId: 11,
		viewRevision: 3,
		throughSequence: 999,
		simulationStep: 900,
		reset,
	});

it("coalesces a large skipped interval into only changed identities and preserves unchanged actors by reference", () => {
	const previous = baseFn();
	const board = previous.view.board;
	if (board === null) throw new Error("Missing fixture board.");
	const view = {
		...previous.view,
		board: {
			...board,
			actors: board.actors
				.filter((actor) => actor.id !== "actor:0")
				.map((actor) =>
					actor.id === "actor:1"
						? {
								...actor,
								revision: "r:2",
								running: true,
								progressRatio: 0.5,
							}
						: actor,
				),
		},
	};
	const frame = frameFn(previous, view);
	if (frame.mode !== "update" || frame.board?.kind !== "patch")
		throw new Error("Expected a patch.");
	expect(frame.board.actors?.remove).toEqual([
		"actor:0",
	]);
	expect(frame.board.actors?.upsert.map((actor) => actor.id)).toEqual([
		"actor:1",
	]);
	expect(frame.detail).toBeUndefined();
	expect(frame.board.environment).toBeUndefined();
	expect(JSON.stringify(frame).length).toBeLessThan(JSON.stringify(view).length / 20);
	const applied = applyGameViewFrameFn({
		previous,
		frame,
	});
	if (applied.kind !== "applied") throw new Error("Unexpected resync.");
	expect(applied.value.view).toEqual(view);
	expect(applied.value.simulationStep).toBe(900);
	expect(applied.value.view.board?.actors[1]).toBe(board.actors[2]);
	expect(previous.view.board?.actors).toHaveLength(1000);
});

it("replaces a Board epoch and clears Detail explicitly without replaying cosmetic history", () => {
	const previous = baseFn(2);
	const view: GameViewSchema.Type = {
		board: {
			...boardFn(1),
			boardEpoch: 2,
		},
		detail: null,
		drag: null,
		hints: [],
	};
	const frame = frameFn(previous, view, true);
	expect(frame).toMatchObject({
		mode: "update",
		board: {
			kind: "replace",
		},
		detail: null,
		presentation: "reset",
		hints: [],
	});
	const applied = applyGameViewFrameFn({
		previous,
		frame,
	});
	if (applied.kind !== "applied") throw new Error("Unexpected resync.");
	expect(applied.value.view).toEqual(view);
});

it("rejects a missing delta base or malformed entity patch and accepts an independent resync snapshot", () => {
	const previous = baseFn(2);
	const update = frameFn(previous, previous.view);
	if (update.mode !== "update") throw new Error("Expected update.");
	const actor = previous.view.board?.actors[0];
	if (actor === undefined) throw new Error("Missing actor.");
	const malformed: GameWorkerProtocolSchema.BoardPatch[] = [
		{
			kind: "patch",
			boardEpoch: 2,
		},
		{
			kind: "patch",
			boardEpoch: 1,
			actors: {
				upsert: [
					actor,
					actor,
				],
				remove: [],
			},
		},
		{
			kind: "patch",
			boardEpoch: 1,
			actors: {
				upsert: [
					actor,
				],
				remove: [
					actor.id,
				],
			},
		},
	];
	for (const board of malformed)
		expect(
			applyGameViewFrameFn({
				previous,
				frame: {
					...update,
					board,
				},
			}),
		).toEqual({
			kind: "resync",
			failedPublicationId: 11,
		});
	expect(
		applyGameViewFrameFn({
			previous,
			frame: {
				...update,
				basePublicationId: 9,
			},
		}),
	).toEqual({
		kind: "resync",
		failedPublicationId: 11,
	});
	const snapshot = frameFn(null, previous.view, true);
	expect(
		applyGameViewFrameFn({
			previous,
			frame: snapshot,
		}).kind,
	).toBe("applied");
});
