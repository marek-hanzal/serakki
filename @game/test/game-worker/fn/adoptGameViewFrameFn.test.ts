import { expect, it } from "vitest";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { adoptGameViewFrameFn } from "~/game-worker/fn/adoptGameViewFrameFn";
import {
	createGameWorkerClientFixture,
	createDetailProjectionFn,
} from "~test/game-presentation/support/createGameWorkerClientFixture";

const boardFn = (count: number, boardEpoch = 1): GameViewSchema.Board => ({
	boardEpoch,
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
const previousFn = (): GameWorkerClient.View => ({
	...createGameWorkerClientFixture().client.getViewFn(),
	publicationId: 10,
	view: {
		board: boardFn(200),
		detail: createDetailProjectionFn(11, 1),
		interaction: null,
		hints: [],
	},
});
// Structured cloning reproduces what crosses the Worker port: equal values, fresh objects.
const frameFn = (
	previous: GameWorkerClient.View,
	view: GameViewSchema.Type,
): GameWorkerProtocolSchema.Frame =>
	structuredClone({
		publicationId: previous.publicationId + 1,
		viewRevision: previous.viewRevision,
		throughSequence: previous.throughSequence + 1,
		simulationStep: previous.simulationStep + 1,
		presentation: "continue",
		liveCurrentSpaceChanged: null,
		session: previous.session,
		board: view.board,
		detail: view.detail,
		interaction: view.interaction,
		hints: view.hints,
	});

it("keeps every unchanged view object across an equal snapshot", () => {
	const previous = previousFn();
	const adopted = adoptGameViewFrameFn({
		previous,
		frame: frameFn(previous, previous.view),
	});
	expect(adopted.publicationId).toBe(11);
	expect(adopted.view.board).toBe(previous.view.board);
	expect(adopted.view.board?.actors).toBe(previous.view.board?.actors);
	expect(adopted.view.detail).toBe(previous.view.detail);
});

it("replaces only changed actors and Detail while survivors keep their identity", () => {
	const previous = previousFn();
	const board = previous.view.board;
	if (board === null) throw new Error("Missing fixture Board.");
	const added = {
		...board.actors[0]!,
		id: 1001,
	};
	const view: GameViewSchema.Type = {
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
		detail: {
			...createDetailProjectionFn(11, 1),
			canMake: true,
		},
	};
	const adopted = adoptGameViewFrameFn({
		previous,
		frame: frameFn(previous, view),
	});
	expect(adopted.view).toEqual(view);
	const actors = adopted.view.board?.actors ?? [];
	expect(actors).not.toBe(board.actors);
	expect(actors[0]).not.toBe(board.actors[1]);
	expect(actors.slice(1, -1).every((actor, index) => actor === board.actors[index + 2])).toBe(
		true,
	);
	expect(actors.at(-1)).not.toBe(added);
	expect(adopted.view.board?.environment).toBe(board.environment);
	expect(adopted.view.detail).not.toBe(previous.view.detail);

	// The next equal snapshot settles back on the adopted objects.
	const settled = adoptGameViewFrameFn({
		previous: adopted,
		frame: frameFn(adopted, view),
	});
	expect(settled.view.board).toBe(adopted.view.board);
	expect(settled.view.detail).toBe(adopted.view.detail);
});

it("replaces the whole Board for a new epoch even when its actors are equal", () => {
	const previous = previousFn();
	const view: GameViewSchema.Type = {
		...previous.view,
		board: boardFn(200, 2),
	};
	const adopted = adoptGameViewFrameFn({
		previous,
		frame: frameFn(previous, view),
	});
	expect(adopted.view.board).toEqual(view.board);
	expect(adopted.view.board).not.toBe(previous.view.board);
	expect(adopted.view.board?.actors[0]).not.toBe(previous.view.board?.actors[0]);
	expect(adopted.view.board?.environment).not.toBe(previous.view.board?.environment);
});
