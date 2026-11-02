// @vitest-environment jsdom

import { Effect, Layer } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	close,
	completeEnter,
	completeExit,
	openItemDetail,
	renderProvider,
} from "../support/ItemDetailProviderFixture";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());

it("retains Detail across a Game wrapper change without replaying a historical Space reset", async () => {
	const { game, readControl, render, playSfxEventFn, publishViewFn } = await renderProvider({
		config: prepareGameConfigFn(studioTestPayload.config),
	});
	const board = {
		boardEpoch: 1,
		navigationNotice: null,
		space: "space",
		spaceUid: "initial",
		actors: [],
		deliveries: [],
		environment: {
			atmosphereUid: null,
			assignmentRevision: 0,
		},
	};
	await act(async () =>
		publishViewFn({
			...game.getViewFn().view,
			board,
		}),
	);
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: "item",
		}),
	);
	const entering = readControl().state;
	if (entering.phase !== "entering") throw new Error("Detail did not enter.");
	await act(async () => completeEnter(readControl(), entering.generation));
	const opened = readControl().state;
	playSfxEventFn.mockClear();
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
			board: {
				...board,
				boardEpoch: 2,
			},
		}),
	);
	expect(readControl().state).toMatchObject({
		phase: "exiting",
		restoreFocus: false,
		exitDelayMs: 360,
	});
	expect(playSfxEventFn).toHaveBeenCalledOnce();
	const closing = close(readControl(), {
		restoreFocus: false,
		exitDelayMs: 360,
	});
	await act(async () => completeExit(readControl(), entering.generation));
	await closing;
});
