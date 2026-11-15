// @vitest-environment jsdom

import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import { Cause, Deferred, Effect, Exit } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";

import { createGameFn, observers, renderBoardFn } from "./useBoardRuntime.test/fixture";

it("keeps overlapping Menu and Detail admission blocked until both owners finish leaving", async () => {
	const { runtimes, readMenuFn, readDetailFn } = await renderBoardFn();
	const itemId = Effect.runSync(
		Effect.flatMap(makeRuntimeIdAllocatorFx(), (allocator) => allocator.issue),
	);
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

it.each([
	"concurrent",
	"unmount-first",
] as const)(
	"retires exact notifications and preserves failed scene teardown through %s parent retirement",
	async (ordering) => {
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
		const defect = new Error("Scene teardown failed");
		const closeCause = Cause.combine(Cause.interrupt(123), Cause.die(defect));
		const reportFn = vi.spyOn(successor, "reportCriticalFailureFn");
		current.closing.waitFx = Deferred.await(closeGate).pipe(
			Effect.andThen(Effect.failCause(closeCause)),
		);
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		await act(async () => unmountFn());
		if (ordering === "unmount-first") {
			await act(async () => {
				Effect.runSync(Deferred.succeed(closeGate, undefined));
			});
			await vi.waitFor(() => expect(reportFn).toHaveBeenCalledOnce());
		}
		const releaseTexturesFn = vi.fn();
		Effect.runSync(successor.presentation.registerFx(Effect.sync(releaseTexturesFn)));
		Effect.runSync(successor.presentation.registerFx(interaction.closeFx));
		const parentClose = Effect.runPromiseExit(successor.disposeWithoutSaveFx);
		await act(async () => {
			await Promise.resolve();
		});
		if (ordering === "concurrent") expect(releaseTexturesFn).not.toHaveBeenCalled();
		await act(async () => {
			callbacks.forEach((notifyFn) => notifyFn());
			Effect.runSync(Deferred.succeed(closeGate, undefined));
		});
		const retirement = await parentClose;
		expect(Exit.isFailure(retirement)).toBe(ordering === "concurrent");
		if (Exit.isFailure(retirement)) {
			expect(
				retirement.cause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect),
			).toEqual([
				defect,
			]);
			expect(
				retirement.cause.reasons
					.filter(Cause.isInterruptReason)
					.map((reason) => reason.fiberId),
			).toContain(123);
		}
		expect(reportFn).toHaveBeenCalledOnce();
		const reportedCause: unknown = reportFn.mock.calls[0]?.[1];
		expect(successor.failStopFn).toHaveBeenCalledWith("presentation", reportedCause);
		expect(Cause.isCause(reportedCause)).toBe(true);
		// biome-ignore lint/plugin/review-if-heavy-block: The checks narrow distinct observed states as the test advances from failed presentation to retirement.
		if (Cause.isCause(reportedCause)) {
			expect(
				reportedCause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect),
			).toEqual([
				defect,
			]);
			expect(
				reportedCause.reasons
					.filter(Cause.isInterruptReason)
					.map((reason) => reason.fiberId),
			).toContain(123);
		}
		expect(releaseTexturesFn).toHaveBeenCalledOnce();
		expect(successor.presentation.isRetirementCompleteFn()).toBe(true);
		expect(old.blocks).toEqual(oldBlocks);
		expect(current.blocks).toEqual(currentBlocks);
		expect(current.closeFn).toHaveBeenCalledOnce();
	},
);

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
