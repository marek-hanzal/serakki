import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
// @vitest-environment jsdom

import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Deferred, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LineInputClosedError } from "~/production-job/error/LineInputClosedError";
import { useItemLineInputController } from "~/item-detail/ui/useItemLineInputController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const state = vi.hoisted(() => ({
	autofillFx: vi.fn(),
	withdrawFx: vi.fn(),
	game: {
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
		if (request.op === "input.autofill") return state.autofillFx(request.payload);
		if (request.op === "input.withdraw") return state.withdrawFx(request.payload);
		throw new Error("Unexpected request.");
	},
}));

beforeEach(() => {
	state.autofillFx.mockReset().mockReturnValue(Effect.void);
	state.withdrawFx.mockReset().mockReturnValue(Effect.void);
	state.game = {
		sessionId: crypto.randomUUID(),
	};
});
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});
const base: useItemLineInputController.Props = {
	ownerItemId: "owner:a",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "production:a",
	}),
	disabled: false,
};
const renderController = async (initial = base) => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const root = createRoot(document.createElement("div"));
	let output: useItemLineInputController.Output | undefined;
	const Probe = (props: useItemLineInputController.Props) => {
		output = useItemLineInputController(props);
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
			if (output === undefined) throw new Error("Missing Input controller.");
			return output;
		},
		renderFn,
		unmountFn,
	};
};

it("does not replace an accepted fill with a same-stack withdrawal or another slot", async () => {
	const ready = Effect.runSync(Deferred.make<void>());
	const interruptedFn = vi.fn();
	state.autofillFx.mockReturnValue(
		Deferred.await(ready).pipe(Effect.onInterrupt(() => Effect.sync(interruptedFn))),
	);
	const { readFn } = await renderController();
	await act(async () => {
		const activateFn = readFn().activateFn;
		activateFn(1, "autofill");
		activateFn(1, "withdraw");
		activateFn(2, "autofill");
	});
	expect(state.autofillFx).toHaveBeenCalledTimes(1);
	expect(state.withdrawFx).not.toHaveBeenCalled();
	expect(interruptedFn).not.toHaveBeenCalled();
	expect(readFn().pending).toBe(true);
	await act(async () => {
		Effect.runSync(Deferred.succeed(ready, undefined));
	});
	await act(async () => readFn().activateFn(2, "withdraw"));
	expect(state.withdrawFx).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			ownerItemId: "owner:a",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "production:a",
			}),
			inputIndex: 2,
			amount: "one",
		}),
	);
});

it("retires stored slot callbacks on line, owner, disabled, session changes and unmount", async () => {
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
		{
			...base,
			ownerItemId: undefined,
		},
	]) {
		const retiredFn = readFn().activateFn;
		await renderFn(props);
		await act(async () => {
			retiredFn(1, "autofill");
			retiredFn(2, "withdraw");
			if (props.disabled || props.ownerItemId === undefined) {
				readFn().activateFn(3, "autofill");
				readFn().activateFn(3, "withdraw");
			}
		});
		expect(state.autofillFx).not.toHaveBeenCalled();
		expect(state.withdrawFx).not.toHaveBeenCalled();
		await renderFn(base);
	}
	const retiredFn = readFn().activateFn;
	state.game = {
		...state.game,
		sessionId: crypto.randomUUID(),
	};
	await renderFn(base);
	await act(async () => {
		retiredFn(1, "autofill");
		retiredFn(2, "withdraw");
	});
	expect(state.autofillFx).not.toHaveBeenCalled();
	expect(state.withdrawFx).not.toHaveBeenCalled();
	await act(async () => readFn().activateFn(2, "withdraw"));
	expect(state.withdrawFx).toHaveBeenCalledTimes(1);
	const lastFn = readFn().activateFn;
	await unmountFn();
	await act(async () => {
		lastFn(1, "autofill");
		lastFn(2, "withdraw");
	});
	expect(state.autofillFx).not.toHaveBeenCalled();
	expect(state.withdrawFx).toHaveBeenCalledTimes(1);
});

it("settles the original slot across metadata/disabled changes and permits retry after typed rejection", async () => {
	const ready = Effect.runSync(Deferred.make<void, LineInputClosedError>());
	const interruptedFn = vi.fn();
	state.autofillFx.mockReturnValue(
		Deferred.await(ready).pipe(Effect.onInterrupt(() => Effect.sync(interruptedFn))),
	);
	const { readFn, renderFn } = await renderController();
	await act(async () => readFn().activateFn(1, "autofill"));
	state.game = {
		...state.game,
	};
	await renderFn({
		...base,
		disabled: true,
	});
	expect(readFn().pending).toBe(true);
	expect(interruptedFn).not.toHaveBeenCalled();
	expect(state.autofillFx).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			ownerItemId: "owner:a",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "production:a",
			}),
			inputIndex: 1,
		}),
	);
	await act(async () => {
		Effect.runSync(
			Deferred.fail(
				ready,
				new LineInputClosedError({
					ownerItemId: "owner:a",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "production:a",
					}),
					inputIndex: 1,
				}),
			),
		);
	});
	expect(readFn().pending).toBe(false);
	await renderFn(base);
	await act(async () => readFn().activateFn(2, "withdraw"));
	expect(state.withdrawFx).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			ownerItemId: "owner:a",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "production:a",
			}),
			inputIndex: 2,
			amount: "one",
		}),
	);
	expect(interruptedFn).not.toHaveBeenCalled();
});
