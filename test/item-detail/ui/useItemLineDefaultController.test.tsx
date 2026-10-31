import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";

import { LineRunUnavailableError } from "~/line-execution/error/LineRunUnavailableError";
import {
	base,
	runtime,
	state,
	renderController,
} from "./useItemLineDefaultController.test/fixture";

it("toggles the current canonical Default before React renders it, even with a full queue", async () => {
	const { readFn, publishFn } = await renderController();
	expect(readFn().selected).toBe(true);
	expect(readFn().disabled).toBe(false);
	await act(async () => {
		const toggleFn = readFn().toggleFn;
		publishFn({
			...runtime,
			defaultProductionByOwnerItemId: {
				"owner:a": "production:b",
			},
		});
		toggleFn();
	});
	expect(state.selectFx).toHaveBeenLastCalledWith({
		ownerItemId: "owner:a",
		productionUid: "production:a",
		selection: "default",
	});
	expect(readFn().selected).toBe(false);
	await act(async () => {
		const toggleFn = readFn().toggleFn;
		publishFn(runtime);
		toggleFn();
	});
	expect(state.selectFx).toHaveBeenLastCalledWith({
		ownerItemId: "owner:a",
		productionUid: null,
		selection: "default",
	});
	expect(readFn().selected).toBe(true);
});

it("blocks missing and off-Board owners even while their previous controls are still rendered", async () => {
	const { readFn, publishFn } = await renderController();
	for (const items of [
		[],
		runtime.items.map((item) => ({
			...item,
			location: {
				scope: "job",
			},
		})),
	]) {
		await act(async () => publishFn(runtime));
		await act(async () => {
			const toggleFn = readFn().toggleFn;
			publishFn({
				...runtime,
				items,
			});
			toggleFn();
		});
		expect(readFn().disabled).toBe(true);
	}
	expect(state.selectFx).not.toHaveBeenCalled();
});

it("admits one toggle before render and never replaces its accepted command", async () => {
	const ready = Effect.runSync(Deferred.make<void>());
	const interruptedFn = vi.fn();
	state.selectFx.mockReturnValue(
		Deferred.await(ready).pipe(Effect.onInterrupt(() => Effect.sync(interruptedFn))),
	);
	const { readFn } = await renderController();
	await act(async () => {
		const toggleFn = readFn().toggleFn;
		toggleFn();
		toggleFn();
	});
	expect(state.selectFx).toHaveBeenCalledExactlyOnceWith({
		ownerItemId: "owner:a",
		productionUid: null,
		selection: "default",
	});
	expect(readFn().disabled).toBe(true);
	expect(interruptedFn).not.toHaveBeenCalled();
	await act(async () => {
		Effect.runSync(Deferred.succeed(ready, undefined));
	});
	expect(readFn().disabled).toBe(false);
});

it("retains accepted selection through live/metadata/disabled changes and allows retry after typed rejection", async () => {
	const ready = Effect.runSync(Deferred.make<void, LineRunUnavailableError>());
	const interruptedFn = vi.fn();
	state.selectFx.mockReturnValueOnce(
		Deferred.await(ready).pipe(Effect.onInterrupt(() => Effect.sync(interruptedFn))),
	);
	const { game, readFn, renderFn, publishFn } = await renderController();
	await renderFn({
		...base,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "production:b",
		}),
		productionUid: "production:b",
		authoredDefault: false,
	});
	await act(async () => readFn().toggleFn());
	await act(async () =>
		publishFn({
			...runtime,
			defaultProductionByOwnerItemId: {
				"owner:a": "production:b",
			},
		}),
	);
	expect(readFn().selected).toBe(true);
	state.game = {
		...game,
	};
	await renderFn({
		...base,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "production:b",
		}),
		productionUid: "production:b",
		authoredDefault: false,
		disabled: true,
	});
	await renderFn({
		...base,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "production:b",
		}),
		productionUid: "production:b",
		authoredDefault: false,
	});
	expect(readFn().disabled).toBe(true);
	await act(async () => readFn().toggleFn());
	expect(state.selectFx).toHaveBeenCalledExactlyOnceWith({
		ownerItemId: "owner:a",
		productionUid: "production:b",
		selection: "default",
	});
	expect(interruptedFn).not.toHaveBeenCalled();
	await act(async () => {
		Effect.runSync(
			Deferred.fail(
				ready,
				new LineRunUnavailableError({
					ownerItemId: "owner:a",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "production:b",
					}),
				}),
			),
		);
	});
	expect(readFn().disabled).toBe(false);
	await act(async () => readFn().toggleFn());
	expect(state.selectFx).toHaveBeenCalledTimes(2);
	expect(state.selectFx).toHaveBeenLastCalledWith({
		ownerItemId: "owner:a",
		productionUid: null,
		selection: "default",
	});
	expect(interruptedFn).not.toHaveBeenCalled();
});

it("retires stored callbacks on line, owner, disabled and session changes and unmount", async () => {
	const { game, createGameFn, readFn, renderFn, unmountFn } = await renderController();
	for (const props of [
		{
			...base,
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: "production:b",
			}),
			productionUid: "production:b",
			authoredDefault: false,
		},
		{
			...base,
			ownerItemId: "owner:b",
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
		const retiredFn = readFn().toggleFn;
		await renderFn(props);
		await act(async () => retiredFn());
		expect(state.selectFx).not.toHaveBeenCalled();
		await renderFn(base);
	}
	const retiredFn = readFn().toggleFn;
	const nextGame = createGameFn();
	state.game = nextGame;
	await renderFn();
	game.getSnapshotFn.mockClear().mockImplementation(() => {
		throw new Error("Disposed Game read");
	});
	await act(async () => retiredFn());
	expect(game.getSnapshotFn).not.toHaveBeenCalled();
	expect(state.selectFx).not.toHaveBeenCalled();
	await act(async () => readFn().toggleFn());
	expect(state.selectFx).toHaveBeenCalledTimes(1);
	expect(nextGame.runFx).toHaveBeenCalledTimes(1);
	const lastFn = readFn().toggleFn;
	await unmountFn();
	await act(async () => lastFn());
	expect(state.selectFx).toHaveBeenCalledTimes(1);
});

it("does not let actual late old-session settlement unlock a successor toggle", async () => {
	const oldReady = Effect.runSync(Deferred.make<void>());
	const newReady = Effect.runSync(Deferred.make<void>());
	const settledFn = vi.fn();
	state.selectFx.mockReturnValueOnce(
		Deferred.await(oldReady).pipe(
			Effect.tap(() => Effect.sync(settledFn)),
			Effect.uninterruptible,
		),
	);
	state.selectFx.mockReturnValueOnce(Deferred.await(newReady));
	const { game, createGameFn, readFn, renderFn } = await renderController();
	await act(async () => readFn().toggleFn());
	const nextGame = createGameFn();
	state.game = nextGame;
	await renderFn();
	await act(async () => readFn().toggleFn());
	await act(async () => {
		Effect.runSync(Deferred.succeed(oldReady, undefined));
	});
	expect(settledFn).toHaveBeenCalledTimes(1);
	expect(readFn().disabled).toBe(true);
	await act(async () => readFn().toggleFn());
	expect(state.selectFx).toHaveBeenCalledTimes(2);
	expect(game.runFx).toHaveBeenCalledTimes(1);
	expect(nextGame.runFx).toHaveBeenCalledTimes(1);
	await act(async () => {
		Effect.runSync(Deferred.succeed(newReady, undefined));
	});
	expect(readFn().disabled).toBe(false);
});
