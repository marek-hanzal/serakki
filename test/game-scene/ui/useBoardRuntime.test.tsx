// @vitest-environment jsdom

import { Cause, Deferred, Effect } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";

import { createGameFn, observers, renderBoardFn } from "./useBoardRuntime.test/fixture";

it("keeps overlapping Menu and Detail admission blocked until both owners finish leaving", async () => {
	const { runtimes, readMenuFn, readDetailFn } = await renderBoardFn();
	const runtime = runtimes[0];
	if (runtime === undefined) throw new Error("Missing scene.");
	await act(async () => {
		Effect.runSync(
			readDetailFn().openItemDefinitionDetailFx({
				itemUid: "water",
			}),
		);
		expect(runtime.blocks.at(-1)).toBe(true);
	});
	const entering = readDetailFn().state;
	if (entering.phase !== "entering") throw new Error("Missing Detail.");
	await act(async () => {
		Effect.runSync(readDetailFn().completeEnterFx(entering.generation));
		expect(runtime.blocks.at(-1)).toBe(true);
		readMenuFn().openFn();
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
	await act(async () => readMenuFn().openFn());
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

it("retires exact notifications before replacement and joins scene teardown before parent release", async () => {
	const { runtimes, renderFn, unmountFn, interaction } = await renderBoardFn();
	const oldCallbacks = [
		...observers.callbacks,
	];
	const old = runtimes[0];
	if (old === undefined) throw new Error("Missing first scene.");
	const successor = await createGameFn();
	await act(async () => renderFn(successor));
	const current = runtimes[1];
	if (current === undefined) throw new Error("Missing successor scene.");
	const oldBlocks = [
		...old.blocks,
	];
	const currentBlocks = [
		...current.blocks,
	];
	await act(async () => {
		oldCallbacks.forEach((notifyFn) => notifyFn());
	});
	expect(old.blocks).toEqual(oldBlocks);
	expect(current.blocks).toEqual(currentBlocks);
	expect(old.closeFn).toHaveBeenCalledOnce();
	const callbacks = [
		...observers.callbacks,
	];
	const closeGate = Deferred.makeUnsafe<void>();
	current.closing.waitFx = Deferred.await(closeGate);
	await act(async () => unmountFn());
	const releaseTexturesFn = vi.fn();
	const parentClose = Effect.runPromise(
		interaction.closeFx.pipe(Effect.andThen(Effect.sync(releaseTexturesFn))),
	);
	await act(async () => {
		await Promise.resolve();
	});
	expect(releaseTexturesFn).not.toHaveBeenCalled();
	await act(async () => {
		callbacks.forEach((notifyFn) => notifyFn());
		Effect.runSync(Deferred.succeed(closeGate, undefined));
		await parentClose;
	});
	expect(releaseTexturesFn).toHaveBeenCalledOnce();
	expect(old.blocks).toEqual(oldBlocks);
	expect(current.blocks).toEqual(currentBlocks);
	expect(current.closeFn).toHaveBeenCalledOnce();
});

it("publishes the exact live blocking failure into the owning Game", async () => {
	const { runtimes, readMenuFn, game } = await renderBoardFn();
	const runtime = runtimes[0];
	if (runtime === undefined) throw new Error("Missing scene.");
	const defect = new Error("Native admission update failed");
	const reportFn = vi.spyOn(game, "reportCriticalFailureFn");
	runtime.blockFailure.cause = defect;
	await act(async () => readMenuFn().openFn());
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
	await vi.waitFor(() => expect(game.getFatalErrorFn()?.source).toBe("presentation"));
	const cause = game.getFatalErrorFn()?.cause;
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
