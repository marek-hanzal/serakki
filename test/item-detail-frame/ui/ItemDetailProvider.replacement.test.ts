// @vitest-environment jsdom

import { Effect, Layer } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { createDetailProjectionFn } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { completeExit, openItemDetail, renderProvider } from "../support/ItemDetailProviderFixture";

const board = (boardEpoch: number): GameViewSchema.Board => ({
	boardEpoch,
	navigationNotice: null,
	space: "space",
	spaceUid: "space",
	actors: [],
	environment: {
		atmosphereUid: null,
	},
});

it("applies a Worker-selected successor and terminal target without replaying open motion or sound", async () => {
	const { readControl, publishDetailFn, game, playSfxEventFn } = await renderProvider();
	const origin = document.createElement("button");
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: "first",
			origin,
		}),
	);
	const opened = game.getViewFn().view.detail;
	if (opened === null) throw new Error("Missing watched detail.");
	await act(async () => {
		publishDetailFn({
			...opened,
			target: {
				kind: "live",
				itemId: "third",
				itemUid: "definition:third",
				location: {
					space: "space",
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
				itemId: "third",
				itemUid: "definition:third",
				removedAtSequence: 4,
			},
		});
	});
	expect(readControl().state).toMatchObject({
		phase: "entering",
		target: {
			itemId: "third",
			itemUid: "definition:third",
			origin,
			removedAtSequence: 4,
			preserveScroll: true,
		},
	});
	expect(playSfxEventFn).toHaveBeenCalledTimes(1);
	// Unrelated Board updates keep the current terminal projection; UI does not search cells.
	await act(async () => publishDetailFn(game.getViewFn().view.detail));
	expect(readControl().state).toMatchObject({
		target: {
			itemId: "third",
			removedAtSequence: 4,
		},
	});
});

it("ignores another watch and resets scroll policy on a manual target change", async () => {
	const { readControl, publishDetailFn, game } = await renderProvider();
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: "first",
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
				itemId: "stale",
				itemUid: "definition:stale",
				location: {
					space: "space",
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
			itemId: "first",
		},
	});
	await act(async () =>
		publishDetailFn({
			...opened,
			target: {
				kind: "live",
				itemId: "successor",
				itemUid: "definition:next",
				location: {
					space: "space",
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
			itemId: "successor",
			preserveScroll: true,
		},
	});
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: "manual",
		}),
	);
	const manual = readControl().state;
	if (manual.phase === "closed") throw new Error("Missing manual detail.");
	expect(manual.target).toMatchObject({
		itemId: "manual",
	});
	expect(manual.target).not.toHaveProperty("preserveScroll");
});

it("closes on Board epoch change and never revives an exiting detail from a later projection", async () => {
	const { close, readControl, publishViewFn, publishDetailFn, game } = await renderProvider();
	await act(async () =>
		publishViewFn({
			...game.getViewFn().view,
			board: board(1),
		}),
	);
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: "first",
		}),
	);
	await act(async () =>
		publishViewFn({
			...game.getViewFn().view,
			board: board(2),
		}),
	);
	expect(readControl().state).toMatchObject({
		phase: "exiting",
		target: {
			itemId: "first",
		},
	});
	const exiting = readControl().state;
	if (exiting.phase !== "exiting") throw new Error("Expected exiting detail.");
	await act(async () => completeExit(readControl(), exiting.generation));
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: "next",
		}),
	);
	const { closing } = await act(async () => ({
		closing: close(readControl()),
	}));
	expect(readControl().readPhaseFn()).toBe("exiting");
	await act(async () =>
		publishDetailFn({
			...createDetailProjectionFn("later", "later"),
			watchId: 2,
		}),
	);
	expect(readControl().state).toMatchObject({
		phase: "exiting",
		target: {
			itemId: "next",
		},
	});
	const nextExit = readControl().state;
	if (nextExit.phase !== "exiting") throw new Error("Expected exiting detail.");
	await act(async () => completeExit(readControl(), nextExit.generation));
	await closing;
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());
