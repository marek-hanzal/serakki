// long-file: 318 lines; one view-frame wire contract: createGameViewFrameFn and applyGameViewFrameFn round trips for coalescing, Board epochs, clock-only updates and resync over one large Board fixture.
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
	space: 1,
	spaceUid: 21,
	navigationNotice: null,
	environment: {
		atmosphereUid: null,
	},
	actors: Array.from(
		{
			length: count,
		},
		(_, index) => ({
			id: index + 1,
			itemUid: 11,
			position: {
				x: index,
				y: 0,
			},
			materialUid: 61,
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
		detail: createDetailProjectionFn(11, 1),
		interaction: null,
		hints: [],
	},
});
const frameFn = (
	previous: GameWorkerClient.View | null,
	view: GameViewSchema.Type,
	reset = false,
	session = previous?.session ?? createGameWorkerClientFixture().client.getStatusFn(),
) =>
	createGameViewFrameFn({
		previous,
		view,
		session,
		publicationId: (previous?.publicationId ?? 10) + 1,
		viewRevision: 3,
		throughSequence: 999,
		simulationStep: 900,
		reset,
	});

it("coalesces a large skipped interval into only changed identities and preserves unchanged actors by reference", () => {
	const previous = baseFn();
	const board = previous.view.board;
	if (board === null) throw new Error("Missing fixture board.");
	const first = board.actors[0];
	if (first === undefined) throw new Error("Missing fixture actor.");
	const added = {
		...first,
		id: 1001,
	};
	const view = {
		...previous.view,
		board: {
			...board,
			actors: board.actors
				.filter((actor) => actor.id !== 1)
				.map((actor) =>
					actor.id === 2
						? {
								...actor,
								running: true,
								jobProgress: {
									remainingMs: 500,
									durationMs: 1_000,
								},
							}
						: actor,
				)
				.concat(added),
		},
	};
	const frame = frameFn(previous, view);
	if (frame.mode !== "update" || frame.board?.kind !== "patch")
		throw new Error("Expected a patch.");
	expect(frame.board.actors?.remove).toEqual([
		1,
	]);
	expect(frame.board.actors?.upsert.map((actor) => actor.id)).toEqual([
		2,
		1001,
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

	const nextProgress = structuredClone(view);
	expect(frameFn(applied.value, nextProgress)).not.toHaveProperty("board");
	const work = nextProgress.board.actors.find(({ id }) => id === 2)?.jobProgress;
	if (work === undefined) throw new Error("Missing Job progress.");
	work.remainingMs = 400;
	expect(frameFn(applied.value, nextProgress)).toMatchObject({
		board: {
			kind: "patch",
			actors: {
				upsert: [
					{
						id: 2,
						jobProgress: {
							remainingMs: 400,
							durationMs: 1_000,
						},
					},
				],
			},
		},
	});

	// Return the departed actor ahead of the survivors, then exercise reordered survivors.
	for (const actors of [
		board.actors,
		board.actors.toReversed(),
	]) {
		const target = {
			...previous.view,
			board: {
				...board,
				actors,
			},
		};
		const next = frameFn(applied.value, target);
		expect(next).toMatchObject({
			mode: "update",
			board: {
				kind: "replace",
			},
		});
		const restored = applyGameViewFrameFn({
			previous: applied.value,
			frame: next,
		});
		if (restored.kind !== "applied") throw new Error("Unexpected resync.");
		expect(restored.value.view).toEqual(target);
	}
});

it("replaces a Board epoch and clears Detail explicitly without replaying cosmetic history", () => {
	const previous = baseFn(2);
	const view: GameViewSchema.Type = {
		board: {
			...boardFn(1),
			boardEpoch: 2,
		},
		detail: null,
		interaction: null,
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

it("restores a clock-only update from the acknowledged session and carries coalesced session changes", () => {
	const previous = baseFn(0);
	const tick = {
		...previous.session,
		timeOfDayMs: 42,
	};
	const frame = frameFn(previous, previous.view, false, tick);
	expect(frame.session).toBe(42);
	const applied = applyGameViewFrameFn({
		previous,
		frame,
	});
	if (applied.kind !== "applied") throw new Error("Unexpected resync.");
	expect(applied.value.session).toEqual(tick);

	// Playback may already differ while its independent status publication is still pending.
	for (const changed of [
		{
			...tick,
			currentPlaylistUid: 8,
		},
		{
			...tick,
			playback: {
				...tick.playback,
				revision: tick.playback.revision + 1,
			},
		},
	])
		expect(frameFn(previous, previous.view, false, changed).session).toEqual(changed);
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
	const placeholder = {
		...previous,
		publicationId: 0,
	};
	for (const initial of [
		undefined,
		placeholder,
	]) {
		const result = applyGameViewFrameFn({
			previous: initial,
			frame: {
				...update,
				basePublicationId: 0,
			},
		});
		expect(result.kind).toBe("resync");
	}
	const snapshot = frameFn(null, previous.view, true);
	expect(snapshot.session).toEqual(previous.session);
	expect(
		applyGameViewFrameFn({
			previous: undefined,
			frame: snapshot,
		}).kind,
	).toBe("applied");
});
