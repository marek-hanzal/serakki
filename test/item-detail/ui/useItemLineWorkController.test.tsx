import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";

import { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";

import { base, runtime, state, renderController } from "./useItemLineWorkController.test/fixture";

it.each([
	"clear",
	"one",
	"abort",
] as const)(
	"excludes duplicate and opposite commands in the same stack after %s",
	async (first) => {
		const ready = Effect.runSync(Deferred.make<void>());
		const interruptedFn = vi.fn();
		const firstFx = first === "abort" ? state.cancelFx : state.clearFx;
		const otherFx = first === "abort" ? state.clearFx : state.cancelFx;
		firstFx.mockReturnValue(
			Deferred.await(ready).pipe(Effect.onInterrupt(() => Effect.sync(interruptedFn))),
		);
		const { readFn } = await renderController();
		await act(async () => {
			const output = readFn();
			if (first === "one") output.removeOneFn();
			else (first === "clear" ? output.clearFn : output.cancelJobFn)();
			output.clearFn();
			output.removeOneFn();
			output.cancelJobFn();
		});
		expect(firstFx).toHaveBeenCalledTimes(1);
		expect(otherFx).not.toHaveBeenCalled();
		expect(interruptedFn).not.toHaveBeenCalled();
		expect(readFn().clearDisabled).toBe(true);
		expect(readFn().cancelJobDisabled).toBe(true);
		await act(async () => {
			Effect.runSync(Deferred.succeed(ready, undefined));
		});
		await act(async () => (first === "abort" ? readFn().clearFn : readFn().cancelJobFn)());
		expect(otherFx).toHaveBeenCalledTimes(1);
	},
);

it("reads canonical eligibility before React catches up and keeps Clear-only Simple controls", async () => {
	const { readFn, publishFn, renderFn } = await renderController();
	await act(async () => {
		const old = readFn();
		publishFn({
			...runtime,
			jobQueue: [
				...runtime.jobQueue,
				{
					id: "latest",
					ownerItemId: "owner:a",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "production:a",
					}),
				},
				{
					id: "foreign-owner",
					ownerItemId: "owner:b",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "production:a",
					}),
				},
				{
					id: "other-line",
					ownerItemId: "owner:a",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "production:b",
					}),
				},
			],
		});
		old.removeOneFn();
	});
	expect(state.clearFx).toHaveBeenCalledExactlyOnceWith({
		ownerItemId: "owner:a",
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "production:a",
		}),
		requestId: "latest",
	});
	state.clearFx.mockClear();
	await act(async () => publishFn(runtime));
	await act(async () => readFn().cancelJobFn());
	expect(state.cancelFx).toHaveBeenCalledExactlyOnceWith({
		ownerItemId: "owner:a",
		jobId: "first",
	});
	await act(async () => {
		const old = readFn();
		publishFn({
			...runtime,
			jobs: [
				{
					...runtime.jobs[0]!,
					id: "next",
				},
			],
			jobQueue: [],
		});
		old.clearFn();
		old.removeOneFn();
		old.cancelJobFn();
	});
	expect(state.clearFx).not.toHaveBeenCalled();
	expect(state.cancelFx).toHaveBeenCalledTimes(1);
	await act(async () => publishFn(runtime));
	await act(async () => {
		const old = readFn();
		publishFn({
			...runtime,
			jobs: runtime.jobs.map((job) => ({
				...job,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "other",
				}),
			})),
			jobQueue: runtime.jobQueue.map((request) => ({
				...request,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "other",
				}),
			})),
		});
		old.clearFn();
		old.removeOneFn();
		old.cancelJobFn();
	});
	expect(state.clearFx).not.toHaveBeenCalled();
	expect(state.cancelFx).toHaveBeenCalledTimes(1);
	await act(async () => publishFn(runtime));
	await act(async () => {
		const old = readFn();
		publishFn({
			...runtime,
			items: [
				{
					id: "owner:a",
					location: {
						scope: "job",
					},
				},
			],
		});
		old.clearFn();
		old.removeOneFn();
		old.cancelJobFn();
	});
	expect(state.clearFx).not.toHaveBeenCalled();
	expect(state.cancelFx).toHaveBeenCalledTimes(1);
	await act(async () => publishFn(runtime));
	await renderFn({
		...base,
		jobId: undefined,
	});
	await act(async () => {
		readFn().clearFn();
		readFn().cancelJobFn();
	});
	expect(state.clearFx).toHaveBeenCalledExactlyOnceWith({
		ownerItemId: "owner:a",
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "production:a",
		}),
	});
	expect(state.cancelFx).toHaveBeenCalledTimes(1);
});

it("retains exact Abort settlement and mutual admission across job, metadata and disabled changes", async () => {
	const ready = Effect.runSync(Deferred.make<void, ItemNotOnBoardError>());
	const interruptedFn = vi.fn();
	state.cancelFx.mockReturnValue(
		Deferred.await(ready).pipe(Effect.onInterrupt(() => Effect.sync(interruptedFn))),
	);
	const { game, readFn, renderFn, publishFn } = await renderController();
	await act(async () => readFn().cancelJobFn());
	await act(async () =>
		publishFn({
			...runtime,
			jobs: [
				{
					...runtime.jobs[0]!,
					id: "next",
				},
			],
		}),
	);
	state.game = {
		...game,
	};
	await renderFn({
		...base,
		jobId: "next",
		disabled: true,
	});
	await renderFn({
		...base,
		jobId: "next",
	});
	expect(readFn().clearDisabled).toBe(true);
	expect(readFn().cancelJobDisabled).toBe(true);
	await act(async () => {
		readFn().clearFn();
		readFn().cancelJobFn();
	});
	expect(state.clearFx).not.toHaveBeenCalled();
	expect(state.cancelFx).toHaveBeenCalledExactlyOnceWith({
		ownerItemId: "owner:a",
		jobId: "first",
	});
	expect(interruptedFn).not.toHaveBeenCalled();
	await act(async () => {
		Effect.runSync(
			Deferred.fail(
				ready,
				new ItemNotOnBoardError({
					itemId: "owner:a",
					location: {
						scope: "job",
						jobId: "first",
						inputIndex: 0,
					},
				}),
			),
		);
	});
	expect(readFn().clearDisabled).toBe(false);
	await act(async () => readFn().clearFn());
	expect(state.clearFx).toHaveBeenCalledExactlyOnceWith({
		ownerItemId: "owner:a",
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "production:a",
		}),
	});
	expect(interruptedFn).not.toHaveBeenCalled();
});

it("retires stored callbacks on owner, line, job, disabled and session replacement and unmount", async () => {
	const { game, createGameFn, readFn, renderFn, unmountFn } = await renderController();
	for (const props of [
		{
			...base,
			ownerItemId: "owner:b",
		},
		{
			...base,
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: "production:b",
			}),
		},
		{
			...base,
			jobId: "next",
		},
		{
			...base,
			disabled: true,
		},
		{
			...base,
			ownerItemId: undefined,
		},
	]) {
		const retired = readFn();
		await renderFn(props);
		await act(async () => {
			retired.clearFn();
			retired.removeOneFn();
			retired.cancelJobFn();
		});
		expect(state.clearFx).not.toHaveBeenCalled();
		expect(state.cancelFx).not.toHaveBeenCalled();
		await renderFn(base);
	}
	const retired = readFn();
	state.game = createGameFn();
	await renderFn();
	game.getSnapshotFn.mockClear().mockImplementation(() => {
		throw new Error("Disposed Game read");
	});
	await act(async () => {
		retired.clearFn();
		retired.removeOneFn();
		retired.cancelJobFn();
	});
	expect(game.getSnapshotFn).not.toHaveBeenCalled();
	expect(state.clearFx).not.toHaveBeenCalled();
	expect(state.cancelFx).not.toHaveBeenCalled();
	await act(async () => readFn().clearFn());
	expect(state.clearFx).toHaveBeenCalledTimes(1);
	const last = readFn();
	await unmountFn();
	await act(async () => {
		last.clearFn();
		last.removeOneFn();
		last.cancelJobFn();
	});
	expect(state.clearFx).toHaveBeenCalledTimes(1);
	expect(state.cancelFx).not.toHaveBeenCalled();
});

it("does not let late old-session settlement unlock a successor command", async () => {
	const oldReady = Effect.runSync(Deferred.make<void>());
	const newReady = Effect.runSync(Deferred.make<void>());
	const settledFn = vi.fn();
	state.cancelFx.mockReturnValueOnce(
		Deferred.await(oldReady).pipe(
			Effect.tap(() => Effect.sync(settledFn)),
			Effect.uninterruptible,
		),
	);
	state.clearFx.mockReturnValueOnce(Deferred.await(newReady));
	const { createGameFn, readFn, renderFn } = await renderController();
	await act(async () => readFn().cancelJobFn());
	state.game = createGameFn();
	await renderFn();
	await act(async () => readFn().clearFn());
	await act(async () => {
		Effect.runSync(Deferred.succeed(oldReady, undefined));
	});
	expect(settledFn).toHaveBeenCalledTimes(1);
	expect(readFn().clearDisabled).toBe(true);
	expect(readFn().cancelJobDisabled).toBe(true);
	await act(async () => {
		readFn().cancelJobFn();
		readFn().clearFn();
		readFn().removeOneFn();
	});
	expect(state.cancelFx).toHaveBeenCalledTimes(1);
	expect(state.clearFx).toHaveBeenCalledTimes(1);
	await act(async () => {
		Effect.runSync(Deferred.succeed(newReady, undefined));
	});
	expect(readFn().clearDisabled).toBe(false);
});
