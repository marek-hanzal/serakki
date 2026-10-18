// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Deferred, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { JobQueueFullError } from "~/production-job/error/JobQueueFullError";
import { useItemLineMakeController } from "~/item-detail/ui/useItemLineMakeController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const state = vi.hoisted(() => ({
	enqueueFx: vi.fn(),
	game: {
		runFx: vi.fn(),
		committedTransitionAtom: {},
	},
}));
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => state.game,
}));
vi.mock("~/production-job/fx/enqueueLineFx", () => ({
	enqueueLineFx: state.enqueueFx,
}));

beforeEach(() => {
	state.enqueueFx.mockReset().mockReturnValue(Effect.void);
	state.game = {
		runFx: vi.fn((effect) => effect),
		committedTransitionAtom: {},
	};
});
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});
const base: useItemLineMakeController.Props = {
	ownerItemId: "owner:a",
	lineUid: "line:a",
	disabled: false,
};
const renderController = async (initial = base) => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const root = createRoot(document.createElement("div"));
	let output: useItemLineMakeController.Output | undefined;
	const Probe = (props: useItemLineMakeController.Props) => {
		output = useItemLineMakeController(props);
		return null;
	};
	const renderFn = (props = initial) =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<Probe {...props} />
				</RegistryContext.Provider>,
			),
		);
	const unmountFn = () => act(async () => root.render(null));
	cleanups.push(async () => {
		await act(async () => root.unmount());
		registry.dispose();
	});
	await renderFn();
	return {
		readFn: () => {
			if (output === undefined) throw new Error("Missing Make controller.");
			return output;
		},
		renderFn,
		unmountFn,
	};
};

it("queues the exact selected owner/line, blocks unavailable controls and permits retry after typed rejection", async () => {
	const { readFn, renderFn } = await renderController();
	await act(async () => readFn().makeFn());
	expect(state.enqueueFx).toHaveBeenCalledExactlyOnceWith({
		ownerItemId: "owner:a",
		lineUid: "line:a",
	});
	await renderFn({
		...base,
		disabled: true,
	});
	await act(async () => readFn().makeFn());
	await renderFn({
		...base,
		ownerItemId: undefined,
	});
	await act(async () => readFn().makeFn());
	expect(state.enqueueFx).toHaveBeenCalledTimes(1);
	state.enqueueFx.mockReturnValue(
		Effect.fail(
			new JobQueueFullError({
				ownerItemId: "owner:a",
				maxQueueSize: 1,
				queueSize: 1,
			}),
		),
	);
	await renderFn(base);
	await act(async () => readFn().makeFn());
	expect(readFn().pending).toBe(false);
	state.enqueueFx.mockReturnValue(Effect.void);
	await act(async () => readFn().makeFn());
	expect(state.enqueueFx).toHaveBeenCalledTimes(3);
});

it("admits only one same-stack Make while the accepted command is waiting", async () => {
	const ready = Effect.runSync(Deferred.make<void>());
	const interruptedFn = vi.fn();
	state.enqueueFx.mockReturnValue(
		Deferred.await(ready).pipe(Effect.onInterrupt(() => Effect.sync(interruptedFn))),
	);
	const { readFn } = await renderController();
	await act(async () => {
		const makeFn = readFn().makeFn;
		makeFn();
		makeFn();
	});
	expect(state.enqueueFx).toHaveBeenCalledTimes(1);
	expect(readFn().pending).toBe(true);
	expect(interruptedFn).not.toHaveBeenCalled();
	await act(async () => {
		Effect.runSync(Deferred.succeed(ready, undefined));
	});
	expect(readFn().pending).toBe(false);
});

it("retires retained Make callbacks on line, owner, disabled, session changes and unmount", async () => {
	const { readFn, renderFn, unmountFn } = await renderController();
	const retired: Array<() => void> = [];
	for (const props of [
		{
			...base,
			lineUid: "line:b",
		},
		{
			...base,
			ownerItemId: "owner:b",
		},
		{
			...base,
			disabled: true,
		},
		base,
	]) {
		retired.push(readFn().makeFn);
		await renderFn(props);
	}
	retired.push(readFn().makeFn);
	state.game = {
		...state.game,
		committedTransitionAtom: {},
	};
	await renderFn(base);
	await act(async () => {
		for (const makeFn of retired) makeFn();
	});
	expect(state.enqueueFx).not.toHaveBeenCalled();
	await act(async () => readFn().makeFn());
	expect(state.enqueueFx).toHaveBeenCalledExactlyOnceWith({
		ownerItemId: "owner:a",
		lineUid: "line:a",
	});
	const lastFn = readFn().makeFn;
	await unmountFn();
	await act(async () => lastFn());
	expect(state.enqueueFx).toHaveBeenCalledTimes(1);
});

it("retains an accepted Make receipt across metadata and disabled presentation changes", async () => {
	const ready = Effect.runSync(Deferred.make<void>());
	const interruptedFn = vi.fn();
	state.enqueueFx.mockReturnValue(
		Deferred.await(ready).pipe(Effect.onInterrupt(() => Effect.sync(interruptedFn))),
	);
	const { readFn, renderFn } = await renderController();
	await act(async () => readFn().makeFn());
	state.game = {
		...state.game,
	};
	await renderFn({
		...base,
		disabled: true,
	});
	expect(readFn().pending).toBe(true);
	expect(interruptedFn).not.toHaveBeenCalled();
	await act(async () => readFn().makeFn());
	expect(state.enqueueFx).toHaveBeenCalledTimes(1);
	await act(async () => {
		Effect.runSync(Deferred.succeed(ready, undefined));
	});
	expect(readFn().pending).toBe(false);
	expect(interruptedFn).not.toHaveBeenCalled();
});

it("keeps a departed line's late settlement separate from its successor's pending command", async () => {
	const first = Effect.runSync(Deferred.make<void>());
	const second = Effect.runSync(Deferred.make<void>());
	const firstSettledFn = vi.fn();
	state.enqueueFx
		.mockReturnValueOnce(
			Deferred.await(first).pipe(
				Effect.tap(() => Effect.sync(firstSettledFn)),
				Effect.uninterruptible,
			),
		)
		.mockReturnValueOnce(Deferred.await(second));
	const { readFn, renderFn } = await renderController();
	await act(async () => readFn().makeFn());
	await renderFn({
		...base,
		lineUid: "line:b",
	});
	expect(readFn().pending).toBe(false);
	await act(async () => readFn().makeFn());
	expect(readFn().pending).toBe(true);
	await act(async () => {
		Effect.runSync(Deferred.succeed(first, undefined));
	});
	expect(firstSettledFn).toHaveBeenCalledOnce();
	expect(readFn().pending).toBe(true);
	await act(async () => {
		Effect.runSync(Deferred.succeed(second, undefined));
	});
	expect(readFn().pending).toBe(false);
	expect(state.enqueueFx).toHaveBeenLastCalledWith({
		ownerItemId: "owner:a",
		lineUid: "line:b",
	});
});
