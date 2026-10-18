// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { applyBoardTemplateFx } from "~/board-template/fx/applyBoardTemplateFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	close,
	completeEnter,
	completeExit,
	openItemDetail,
	renderProvider,
} from "../support/ItemDetailProviderFixture";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

it("retains Detail across a Game wrapper change without replaying a historical Template reset", async () => {
	const { game, readControl, render, playSfxEventFn } = await renderProvider({
		config: prepareGameConfigFn(editorTestPayload.config),
	});
	const resetFx = game.runFx(
		applyBoardTemplateFx({
			templateUid: "initial",
		}),
	);
	await act(async () => {
		await Effect.runPromise(resetFx);
	});
	const item = game.getSnapshotFn().items[0];
	if (item === undefined) throw new Error("Template item is missing.");
	await act(async () => {
		openItemDetail(readControl(), {
			itemId: item.id,
		});
	});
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
	await act(async () => {
		await Effect.runPromise(resetFx);
	});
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
