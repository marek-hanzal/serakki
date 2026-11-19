// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { expect, it, vi } from "vitest";
import { CameraEvent } from "~/game-scene/constant/CameraEvent";
import { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";
import { failedCreationProject as project } from "~test/studio-board/fx/createStudioBoardGameResourceFx.release.test/failedCreationProject";
import { createFixtureFn } from "./createClientStudioCommandBridgeFx.board.test/fixture";
import { createBoardDirectionFx } from "~studio/studio-command/fx/createBoardDirectionFx";
import { LocateEvent } from "~/game-scene/constant/LocateEvent";
import { LocateRequestSchema } from "~/game-scene/schema/LocateRequestSchema";

it("cancels a held directed gesture on interruption without releasing it as a drop", async () => {
	const fixture = await createFixtureFn();
	const canvas = document.createElement("canvas");
	document.body.append(canvas);
	const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
	vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 1200, 800));
	Object.defineProperty(document, "elementFromPoint", {
		configurable: true,
		value: () => canvas,
	});
	const events: string[] = [];
	let pressedFn: () => void = () => {};
	const pressed = new Promise<void>((resolveFn) => {
		pressedFn = resolveFn;
	});
	for (const type of [
		"pointerdown",
		"pointerup",
		"pointercancel",
	])
		canvas.addEventListener(type, () => {
			events.push(type);
			if (type === "pointerdown") pressedFn();
		});
	const camera: unknown[] = [];
	canvas.addEventListener(CameraEvent, (event) => {
		if (event instanceof CustomEvent) camera.push(event.detail);
	});
	const state = await Effect.runPromise(SubscriptionRef.get(fixture.owner.state));
	if (state.type !== "ready") throw new Error("Missing live Board.");
	const unobserveFn = state.resource.game.observeBoardFn();
	await state.resource.game.requestFn({
		op: "session.activate",
		payload: {},
	});
	await vi.waitFor(() => expect(state.resource.game.getViewFn().view.board).not.toBeNull());
	const board = state.resource.game.getViewFn().view.board;
	const definition = state.resource.game.config.spaces.find(
		(space) => space.uid === board?.spaceUid,
	);
	if (definition === undefined) throw new Error("Missing Space definition.");
	const unregisterFn = fixture.owner.registerSceneCaptureFn(
		state.resource.game,
		Effect.succeed("unused"),
		() => Effect.void,
		canvas,
	);
	const commands = BoardCommandSchema.parse({
		commands: [
			{
				id: "camera",
				atMs: 0,
				type: "camera",
				data: {
					kind: "pose",
					x: 0.5,
					y: 0.5,
					zoom: 0.2,
				},
			},
			{
				id: "pointer",
				atMs: 0,
				type: "pointer",
				data: {
					x: definition.width / 2,
					y: definition.height / 2,
				},
			},
			{
				id: "press",
				atMs: 0,
				type: "button",
				data: {
					down: true,
				},
			},
			{
				id: "release",
				atMs: 10000,
				type: "button",
				data: {
					down: false,
				},
			},
		],
	}).commands;
	const controller = new AbortController();
	const running = Effect.runPromiseExit(fixture.owner.runCommandsFx(project, commands), {
		signal: controller.signal,
	});
	try {
		await pressed;
		controller.abort();
		expect((await running)._tag).toBe("Failure");
		expect(events).toEqual([
			"pointerdown",
			"pointercancel",
		]);
		expect(camera.at(-1)).toBeNull();
	} finally {
		controller.abort();
		await running;
		unregisterFn();
		unobserveFn();
		canvas.remove();
		focus.mockRestore();
		await fixture.closeFn();
	}
});

it("departs from the last confirmed position after an interaction consumes its previous anchor", async () => {
	const fixture = await createFixtureFn();
	const state = await Effect.runPromise(SubscriptionRef.get(fixture.owner.state));
	if (state.type !== "ready") throw new Error("Missing live Board.");
	const game = state.resource.game;
	const unobserveFn = game.observeBoardFn();
	const canvas = document.createElement("canvas");
	document.body.append(canvas);
	vi.spyOn(document, "hasFocus").mockReturnValue(true);
	vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 1200, 800));
	let retired = false;
	let staleQueries = 0;
	canvas.addEventListener(LocateEvent, (event) => {
		if (!(event instanceof CustomEvent)) return;
		const query = LocateRequestSchema.parse(event.detail);
		if (retired) staleQueries++;
		query.replyFn(
			retired
				? null
				: {
						itemId: 42,
						itemUid: 1,
						x: 0.5,
						y: 0.5,
						cell: {
							x: 0,
							y: 0,
						},
						moving: false,
					},
		);
	});
	try {
		await game.requestFn({
			op: "session.activate",
			payload: {},
		});
		await vi.waitFor(() => expect(game.getViewFn().view.board).not.toBeNull());
		const direction = await Effect.runPromise(
			createBoardDirectionFx({
				canvas,
				game,
				isCurrentFn: () => true,
				commands: BoardCommandSchema.parse({
					commands: [
						{
							id: "camera",
							atMs: 0,
							type: "camera",
							data: {
								kind: "pose",
								x: 0.5,
								y: 0.5,
								zoom: 0.2,
							},
						},
						{
							id: "source",
							atMs: 0,
							type: "pointer",
							data: {
								x: 0.5,
								y: 0.5,
								itemUid: 1,
							},
						},
						{
							id: "contact",
							atMs: 100,
							type: "pointer",
							data: {
								x: 0.5,
								y: 0.5,
								itemUid: 1,
							},
						},
						{
							id: "away",
							atMs: 200,
							type: "pointer",
							data: {
								x: 0.6,
								y: 0.6,
							},
						},
					],
				}).commands,
			}),
		);
		try {
			await Effect.runPromise(direction.frameFx(0));
			await Effect.runPromise(direction.frameFx(100));
			retired = true;
			await Effect.runPromise(direction.frameFx(150));
			expect(staleQueries).toBe(0);
		} finally {
			await Effect.runPromise(direction.closeFx);
		}
	} finally {
		unobserveFn();
		canvas.remove();
		await fixture.closeFn();
	}
});
