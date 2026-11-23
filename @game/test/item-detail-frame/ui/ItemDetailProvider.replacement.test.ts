// @vitest-environment jsdom

import { Effect, Layer } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it } from "vitest";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { createDetailProjectionFn } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { completeExit, openItemDetail, renderProvider } from "../support/ItemDetailProviderFixture";

const board = (boardEpoch: number): GameViewSchema.Board => ({
	boardEpoch,
	navigationNotice: null,
	space: 1,
	spaceUid: 21,
	actors: [],
	environment: {
		atmosphereUid: null,
	},
});

it("applies a Worker-selected successor and terminal target without replaying open motion or sound", async () => {
	const { readControl, publishDetailFn, game, playSfxEventFn } = await renderProvider();
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: 9021,
		}),
	);
	const opened = game.getViewFn().view.detail;
	if (opened === null) throw new Error("Missing watched detail.");
	await act(async () => {
		publishDetailFn({
			...opened,
			target: {
				kind: "live",
				itemId: 9023,
				itemUid: 103,
				location: {
					space: 1,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		});
		publishDetailFn({
			...opened,
			target: {
				kind: "removed",
				itemId: 9023,
				itemUid: 103,
				removedAtSequence: 4,
			},
		});
	});
	expect(readControl().state).toMatchObject({
		phase: "entering",
		target: {
			itemId: 9023,
			itemUid: 103,
			removedAtSequence: 4,
		},
	});
	expect(playSfxEventFn).toHaveBeenCalledTimes(1);
	// Unrelated Board updates keep the current terminal projection; UI does not search cells.
	await act(async () => publishDetailFn(game.getViewFn().view.detail));
	expect(readControl().state).toMatchObject({
		target: {
			itemId: 9023,
			removedAtSequence: 4,
		},
	});
});

it("ignores another watch and follows its own watch until a manual target change", async () => {
	const { readControl, publishDetailFn, game } = await renderProvider();
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: 9021,
		}),
	);
	const opened = game.getViewFn().view.detail;
	if (opened === null) throw new Error("Missing watched detail.");
	await act(async () =>
		publishDetailFn({
			...opened,
			watchId: opened.watchId + 1,
			target: {
				kind: "live",
				itemId: 9041,
				itemUid: 104,
				location: {
					space: 1,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		}),
	);
	expect(readControl().state).toMatchObject({
		target: {
			itemId: 9021,
		},
	});
	await act(async () =>
		publishDetailFn({
			...opened,
			target: {
				kind: "live",
				itemId: 9042,
				itemUid: 105,
				location: {
					space: 1,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		}),
	);
	expect(readControl().state).toMatchObject({
		target: {
			itemId: 9042,
		},
	});
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: 9043,
		}),
	);
	const manual = readControl().state;
	if (manual.phase === "closed") throw new Error("Missing manual detail.");
	expect(manual.target).toMatchObject({
		itemId: 9043,
	});
});

it("closes on Board epoch change and never revives an exiting detail from a later projection", async () => {
	const { close, readControl, render, playSfxEventFn, publishViewFn, publishDetailFn, game } =
		await renderProvider();
	await act(async () =>
		publishViewFn({
			...game.getViewFn().view,
			board: board(1),
		}),
	);
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: 9021,
		}),
	);
	const opened = readControl().state;
	playSfxEventFn.mockClear();
	// A metadata-only Game wrapper change neither resets nor replays the open Detail.
	await act(async () =>
		render({
			...game,
			config: {
				...game.config,
				meta: {
					...game.config.meta,
					title: "Changed wrapper metadata",
				},
			},
		}),
	);
	expect(readControl().state).toBe(opened);
	expect(playSfxEventFn).not.toHaveBeenCalled();
	await act(async () =>
		publishViewFn({
			...game.getViewFn().view,
			board: board(2),
		}),
	);
	expect(readControl().state).toMatchObject({
		phase: "exiting",
		exitDelayMs: 360,
		target: {
			itemId: 9021,
		},
	});
	const exiting = readControl().state;
	if (exiting.phase !== "exiting") throw new Error("Expected exiting detail.");
	await act(async () => completeExit(readControl(), exiting.generation));
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: 9044,
		}),
	);
	const { closing } = await act(async () => ({
		closing: close(readControl()),
	}));
	expect(readControl().readPhaseFn()).toBe("exiting");
	await act(async () =>
		publishDetailFn({
			...createDetailProjectionFn(9045, 9045),
			watchId: 2,
		}),
	);
	expect(readControl().state).toMatchObject({
		phase: "exiting",
		target: {
			itemId: 9044,
		},
	});
	const nextExit = readControl().state;
	if (nextExit.phase !== "exiting") throw new Error("Expected exiting detail.");
	await act(async () => completeExit(readControl(), nextExit.generation));
	await closing;
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());
