import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
// @vitest-environment jsdom

import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Deferred, Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useItemSimpleDefaultController } from "~/item-detail/ui/useItemSimpleDefaultController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const state = vi.hoisted(() => ({
	enqueueFx: vi.fn(),
	game: {
		getViewFn: vi.fn(() => ({
			view: {
				detail: null,
			},
		})),
		sessionId: crypto.randomUUID(),
	},
}));
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => state.game,
}));
vi.mock("~/game-worker/fx/requestGameWorkerFx", () => ({
	requestGameWorkerFx: ({
		request,
	}: {
		readonly request: GameWorkerProtocolSchema.Operation;
	}) => {
		if (request.op !== "production.enqueue") throw new Error("Unexpected request.");
		return state.enqueueFx(request.payload);
	},
}));

beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());
beforeEach(() => {
	state.enqueueFx.mockReset().mockReturnValue(Effect.void);
	state.game = {
		getViewFn: vi.fn(() => ({
			view: {
				detail: null,
			},
		})),
		sessionId: crypto.randomUUID(),
	};
});
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});

const base = {
	ownerItemId: "owner:a",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "production:a",
	}),
	disabled: false,
	ready: true,
};
const renderController = async (initial = base) => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const root = createRoot(document.createElement("div"));
	let output: useItemSimpleDefaultController.Output | undefined;
	const Probe = (props: useItemSimpleDefaultController.Props) => {
		output = useItemSimpleDefaultController(props);
		return null;
	};
	const renderFn = (props = initial) =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<ItemDetailIntentContext.Provider
						value={{
							canSubmitFn: () => true,
							origin: {
								kind: "detail",
								watchId: 1,
							},
						}}
					>
						<Probe {...props} />
					</ItemDetailIntentContext.Provider>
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
			if (output === undefined) throw new Error("Missing controller.");
			return output;
		},
		renderFn,
		unmountFn,
	};
};

it("admits a newly ready Default immediately and blocks a same-tick double start from canonical waiting", async () => {
	const ready = Effect.runSync(Deferred.make<void>());
	state.enqueueFx.mockReturnValue(Deferred.await(ready));
	const { readFn, renderFn } = await renderController({
		...base,
		ready: false,
	});
	await act(async () => readFn().startFn());
	expect(state.enqueueFx).not.toHaveBeenCalled();
	await renderFn(base);
	await act(async () => {
		const startFn = readFn().startFn;
		startFn();
		startFn();
	});
	expect(state.enqueueFx).toHaveBeenCalledExactlyOnceWith({
		ownerItemId: "owner:a",
		origin: {
			kind: "detail",
			watchId: 1,
		},
		selection: {
			kind: "default",
		},
	});
	expect(readFn().pending).toBe(true);
	await act(async () => {
		Effect.runSync(Deferred.succeed(ready, undefined));
	});
	expect(readFn().pending).toBe(false);
	await renderFn({
		...base,
		ready: false,
	});
	await act(async () => readFn().startFn());
	expect(state.enqueueFx).toHaveBeenCalledTimes(1);
});

it("retires old start callbacks on Default, owner, disabled state, Game replacement and unmount", async () => {
	const { readFn, renderFn, unmountFn } = await renderController();
	for (const props of [
		{
			...base,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "production:b",
			}),
		},
		{
			...base,
			ownerItemId: "owner:b",
		},
		{
			...base,
			disabled: true,
		},
	]) {
		const retiredFn = readFn().startFn;
		await renderFn(props);
		await act(async () => retiredFn());
		expect(state.enqueueFx).not.toHaveBeenCalled();
		await renderFn(base);
	}
	const retiredFn = readFn().startFn;
	state.game = {
		...state.game,
		sessionId: crypto.randomUUID(),
	};
	await renderFn(base);
	await act(async () => retiredFn());
	expect(state.enqueueFx).not.toHaveBeenCalled();
	await act(async () => readFn().startFn());
	expect(state.enqueueFx).toHaveBeenCalledExactlyOnceWith({
		ownerItemId: "owner:a",
		origin: {
			kind: "detail",
			watchId: 1,
		},
		selection: {
			kind: "default",
		},
	});
	const lastFn = readFn().startFn;
	await unmountFn();
	await act(async () => lastFn());
	expect(state.enqueueFx).toHaveBeenCalledTimes(1);
});

it("retains accepted settlement across metadata, Default and readiness changes", async () => {
	const ready = Effect.runSync(Deferred.make<void>());
	const interruptedFn = vi.fn();
	state.enqueueFx.mockReturnValue(
		Deferred.await(ready).pipe(Effect.onInterrupt(() => Effect.sync(interruptedFn))),
	);
	const { readFn, renderFn } = await renderController();
	await act(async () => readFn().startFn());
	expect(readFn().pending).toBe(true);
	state.game = {
		...state.game,
	};
	await renderFn({
		...base,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "production:b",
		}),
		ready: false,
	});
	expect(readFn().pending).toBe(true);
	expect(interruptedFn).not.toHaveBeenCalled();
	await act(async () => readFn().startFn());
	expect(state.enqueueFx).toHaveBeenCalledTimes(1);
	await act(async () => {
		Effect.runSync(Deferred.succeed(ready, undefined));
	});
	expect(readFn().pending).toBe(false);
	expect(interruptedFn).not.toHaveBeenCalled();
	state.enqueueFx.mockReturnValue(Effect.void);
	await renderFn({
		...base,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "production:b",
		}),
	});
	await act(async () => readFn().startFn());
	expect(state.enqueueFx).toHaveBeenCalledTimes(2);
});
