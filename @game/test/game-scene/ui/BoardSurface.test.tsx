// @vitest-environment jsdom

import { Cause, Deferred, Effect } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";

import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { createGameFn, observers, renderBoardFn } from "./BoardSurface.test/fixture";

it("keeps overlapping Menu and Detail admission blocked until both owners finish leaving", async () => {
	const { runtimes, readMenuFn, readDetailFn } = await renderBoardFn();
	const itemId = 1;
	const runtime = runtimes[0];
	if (runtime === undefined) throw new Error("Missing scene.");
	await act(async () => {
		expect(
			await Effect.runPromise(
				readDetailFn().openItemDetailFx({
					itemId,
				}),
			),
		).toBe(true);
		expect(runtime.blocks.at(-1)).toBe(true);
	});
	const entering = readDetailFn().state;
	if (entering.phase !== "entering") throw new Error("Missing Detail.");
	await act(async () => {
		Effect.runSync(readDetailFn().completeEnterFx(entering.generation));
		expect(runtime.blocks.at(-1)).toBe(true);
		readMenuFn().openForSystemPauseFn();
	});
	await act(async () => {
		readMenuFn().completeEnterFn();
		readMenuFn().closeFn();
	});
	await act(async () => {
		readMenuFn().completeExitFn();
		expect(runtime.blocks.at(-1)).toBe(true);
	});
	expect(readDetailFn().state.phase).toBe("exiting");
	await act(async () => {
		Effect.runSync(readDetailFn().completeExitFx(entering.generation));
		expect(runtime.blocks.at(-1)).toBe(false);
	});
	await act(async () => {
		expect(readMenuFn().beginActionFn("load")).toBe(true);
		expect(runtime.blocks.at(-1)).toBe(true);
		readMenuFn().completeActionFn("load");
		expect(runtime.blocks.at(-1)).toBe(false);
	});
	expect(runtimes).toHaveLength(1);
});

it("reads current admission after delayed scene acquisition and observes later changes", async () => {
	const acquisition = Effect.runSync(Deferred.make<void>());
	const { runtimes, readMenuFn, readyFn } = await renderBoardFn({
		acquisition,
	});
	const runtime = runtimes[0];
	if (runtime === undefined) throw new Error("Missing pending scene.");
	await act(async () => {
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				cancelable: true,
			}),
		);
	});
	expect(runtime.blocks).toEqual([]);
	await act(async () => {
		Effect.runSync(Deferred.succeed(acquisition, undefined));
	});
	expect(runtime.blocks).toEqual([
		true,
	]);
	expect(readyFn).toHaveBeenCalledOnce();
	await act(async () => readMenuFn().closeFn());
	await act(async () => {
		readMenuFn().completeExitFn();
		expect(runtime.blocks.at(-1)).toBe(false);
	});
});

it("publishes the exact live blocking failure into the owning Game", async () => {
	const { runtimes, game } = await renderBoardFn();
	const runtime = runtimes[0];
	if (runtime === undefined) throw new Error("Missing scene.");
	const defect = new Error("Native admission update failed");
	const reportFn = vi.spyOn(game, "reportCriticalFailureFn");
	runtime.blockFailure.cause = defect;
	await act(async () => {
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				cancelable: true,
			}),
		);
	});
	expect(reportFn).toHaveBeenCalledOnce();
	const cause: unknown = reportFn.mock.calls[0]?.[1];
	expect(Cause.isCause(cause)).toBe(true);
	if (Cause.isCause(cause))
		expect(cause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect)).toEqual([
			defect,
		]);
});

it("retires saved notifications when runtime-ready failure rolls back a still-mounted scene", async () => {
	const readyDefect = new Error("Runtime ready failed");
	const { runtimes, game } = await renderBoardFn({
		readyDefect,
	});
	const runtime = runtimes[0];
	if (runtime === undefined) throw new Error("Missing scene.");
	await vi.waitFor(() => expect(runtime.closeFn).toHaveBeenCalledOnce());
	const blocks = [
		...runtime.blocks,
	];
	await act(async () => {
		observers.callbacks.forEach((notifyFn) => notifyFn());
	});
	expect(runtime.blocks).toEqual(blocks);
	await vi.waitFor(() => expect(game.failStopFn).toHaveBeenCalled());
	const cause: unknown = vi.mocked(game.failStopFn).mock.calls[0]?.[1];
	expect(Cause.isCause(cause)).toBe(true);
	if (Cause.isCause(cause))
		expect(cause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect)).toEqual([
			readyDefect,
		]);
});

it("retires an acquiring scene before parent release and never publishes its readiness", async () => {
	const acquisition = Deferred.makeUnsafe<void>();
	const { runtimes, readyFn, interaction, renderFn } = await renderBoardFn({
		acquisition,
	});
	await act(async () => {
		await Effect.runPromise(interaction.closeFx);
	});
	expect(readyFn).not.toHaveBeenCalled();
	expect(runtimes).toHaveLength(1);
	const successor = await createGameFn();
	await act(async () => renderFn(successor));
	expect(runtimes).toHaveLength(1);
	expect(readyFn).not.toHaveBeenCalled();
});

it("interrupts pending Board acquisition when its mounted surface retires", async () => {
	const { runtimes, registration, unmountFn } = await renderBoardFn({
		acquisition: Deferred.makeUnsafe<void>(),
	});
	const runtime = runtimes[0];
	if (runtime === undefined) throw new Error("Missing pending scene.");
	await act(async () => unmountFn());
	await vi.waitFor(() => expect(runtime.interruptedFn).toHaveBeenCalledOnce());
	await vi.waitFor(() => expect(registration.unregistered).toBe(1));
	expect(registration.registered).toBe(1);
	expect(runtime.closeFn).not.toHaveBeenCalled();
});

it("passes exact identity and Open feedback to canonical activation", async () => {
	const { runtimes, activations, readDetailFn } = await renderBoardFn();
	const runtime = runtimes[0];
	if (runtime === undefined) throw new Error("Missing scene.");
	const producer = {
		id: 1,
		itemUid: 1033,
		location: {
			space: 9001,
			position: {
				x: 0,
				y: 0,
			},
		},
		shortcutAvailable: false,
		running: true,
		artworkScale: 0.8,
		material: createTestArtworkMaterial({
			materialUid: 301,
			artworkUid: 302,
			albedo: "resource:producer",
		}),
	} satisfies TileActorItem;
	await act(async () => runtime.props.onActivateFn(producer));
	expect(activations).toHaveLength(1);
	const command = activations[0];
	expect(command).toMatchObject({
		item: {
			itemId: producer.id,
			itemUid: producer.itemUid,
			location: producer.location,
		},
	});
	if (command === undefined) throw new Error("Missing activation.");
	expect(readDetailFn().state.phase).toBe("closed");
	await act(async () => Effect.runPromise(command.onOpenFx));
	expect(readDetailFn().state).toMatchObject({
		phase: "entering",
		target: {
			itemId: producer.id,
		},
	});
});
