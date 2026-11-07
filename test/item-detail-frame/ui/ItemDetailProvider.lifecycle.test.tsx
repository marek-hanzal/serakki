// @vitest-environment jsdom

import { Effect, Layer } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

import { createDetailProjectionFn } from "~test/game-presentation/support/createGameWorkerClientFixture";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";

import { useItemDetailMotion } from "~/item-detail/ui/useItemDetailMotion";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import {
	close,
	completeEnter,
	completeExit,
	openItemDetail,
	renderProvider,
} from "../support/ItemDetailProviderFixture";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());

it("retires retained and pre-created open, close and motion operations on Game replacement", async () => {
	let motionFn: () => void = () => undefined;
	const Motion = ({
		state,
	}: {
		readonly state: Exclude<
			ItemDetailControl.State,
			{
				phase: "closed";
			}
		>;
	}) => {
		motionFn = useItemDetailMotion({
			state,
		}).completeMotionPhaseFn;
		return null;
	};
	const Probe = () => {
		const { state } = useItemDetailControl();
		return state.phase === "closed" ? null : <Motion state={state} />;
	};
	const { readControl, render, playSfxEventFn, createGameFn, game } = await renderProvider(
		{},
		<Probe />,
	);
	await act(async () => {
		await openItemDetail(readControl(), {
			itemId: "runtime:first",
		});
	});
	const retired = readControl();
	const oldMotionFn = motionFn;
	const deferredOpen = retired.openItemDetailFx({
		itemId: "runtime:late",
	});
	const deferredDefinition = retired.openItemDefinitionDetailFx({
		itemUid: "water",
	});
	const deferredClose = retired.closeFx();
	const successor = await createGameFn();
	await act(async () => render(successor));
	expect(readControl().state.phase).toBe("closed");
	await act(async () => {
		await openItemDetail(readControl(), {
			itemId: "runtime:successor",
		});
	});
	const entering = readControl().state;
	if (entering.phase !== "entering") throw new Error("Expected successor entry.");
	playSfxEventFn.mockClear();
	await act(async () => {
		expect(Effect.runSync(deferredOpen)).toBe(false);
		expect(Effect.runSync(deferredDefinition)).toBe(false);
		expect(
			await openItemDetail(retired, {
				itemId: "runtime:retired",
			}),
		).toBe(false);
		Effect.runSync(deferredClose);
		oldMotionFn();
	});
	expect(readControl().state).toBe(entering);
	expect(playSfxEventFn).not.toHaveBeenCalled();
	await act(async () => motionFn());
	expect(readControl().state.phase).toBe("open");
	await act(async () => render(game));
	expect(readControl().state.phase).toBe("closed");
	expect(Effect.runSync(deferredOpen)).toBe(false);
});

it("settles the departed Game's accepted close and ignores its late exit completion", async () => {
	const { readControl, render, createGameFn } = await renderProvider();
	await act(async () => {
		await openItemDetail(readControl(), {
			itemId: "runtime:first",
		});
	});
	const retired = readControl();
	if (retired.state.phase === "closed") throw new Error("Expected first detail.");
	const oldGeneration = retired.state.generation;
	let settled = false;
	const pending = close(retired).then(() => {
		settled = true;
	});
	const successor = await createGameFn();
	await act(async () => render(successor));
	await vi.waitFor(() => expect(settled).toBe(true));
	await pending;
	await act(async () => {
		await openItemDetail(readControl(), {
			itemId: "runtime:new",
		});
	});
	const entering = readControl().state;
	if (entering.phase !== "entering") throw new Error("Expected new detail.");
	await act(async () => completeEnter(readControl(), entering.generation));
	const successorClose = close(readControl());
	await act(async () => completeExit(retired, oldGeneration));
	expect(readControl().state.phase).toBe("exiting");
	await act(async () => completeExit(readControl(), entering.generation));
	await successorClose;
});

it("keeps the latest accepted Detail watch when an older initial projection arrives late", async () => {
	const first = Promise.withResolvers<GameViewSchema.Detail>();
	const second = Promise.withResolvers<GameViewSchema.Detail>();
	const closeFirstFn = vi.fn(),
		closeSecondFn = vi.fn();
	let call = 0;
	const { readControl, playSfxEventFn, publishDetailFn } = await renderProvider({
		observeDetailFn: () =>
			++call === 1
				? {
						watchId: 1,
						ready: first.promise,
						closeFn: closeFirstFn,
					}
				: {
						watchId: 2,
						ready: second.promise,
						closeFn: closeSecondFn,
					},
	});
	let firstOpen: Promise<boolean> | undefined, secondOpen: Promise<boolean> | undefined;
	await act(async () => {
		firstOpen = openItemDetail(readControl(), {
			itemId: "old",
		});
		secondOpen = openItemDetail(readControl(), {
			itemId: "new",
		});
	});
	expect(readControl().state.phase).toBe("closed");
	expect(closeFirstFn).toHaveBeenCalledOnce();
	await act(async () => {
		const latest = {
			...createDetailProjectionFn("water", "new-successor"),
			watchId: 2,
		};
		publishDetailFn(latest);
		second.resolve({
			...createDetailProjectionFn("water", "new"),
			watchId: 2,
		});
		expect(await secondOpen).toBe(true);
	});
	const current = readControl().state;
	await act(async () => {
		first.resolve(createDetailProjectionFn("water", "old"));
		expect(await firstOpen).toBe(false);
	});
	expect(readControl().state).toBe(current);
	expect(readControl().state).toMatchObject({
		target: {
			itemId: "new-successor",
			watchId: 2,
		},
	});
	expect(closeSecondFn).not.toHaveBeenCalled();
	expect(playSfxEventFn).toHaveBeenCalledOnce();
});

it("keeps a newer pending Detail watch through the previous target's exit completion", async () => {
	const second = Promise.withResolvers<GameViewSchema.Detail>();
	const closeFirstFn = vi.fn(),
		closeSecondFn = vi.fn();
	let call = 0;
	const first = createDetailProjectionFn("water", "first");
	const { readControl, publishDetailFn } = await renderProvider({
		observeDetailFn: () =>
			++call === 1
				? {
						watchId: 1,
						ready: Promise.resolve(first),
						closeFn: closeFirstFn,
					}
				: {
						watchId: 2,
						ready: second.promise,
						closeFn: closeSecondFn,
					},
	});
	await act(async () => {
		publishDetailFn(first);
		expect(
			await openItemDetail(readControl(), {
				itemId: "first",
			}),
		).toBe(true);
	});
	const entering = readControl().state;
	if (entering.phase !== "entering") throw new Error("Expected first Detail entry.");
	let closing: Promise<void> | undefined, opening: Promise<boolean> | undefined;
	await act(async () => {
		closing = close(readControl());
		opening = openItemDetail(readControl(), {
			itemId: "second",
		});
	});
	expect(readControl().state.phase).toBe("exiting");
	expect(closeFirstFn).toHaveBeenCalledOnce();
	await act(async () => {
		completeExit(readControl(), entering.generation);
		await closing;
	});
	expect(readControl().state.phase).toBe("closed");
	expect(closeSecondFn).not.toHaveBeenCalled();
	await act(async () => completeExit(readControl(), entering.generation));
	expect(closeSecondFn).not.toHaveBeenCalled();
	await act(async () => {
		const detail = {
			...createDetailProjectionFn("water", "second"),
			watchId: 2,
		};
		publishDetailFn(detail);
		second.resolve(detail);
		expect(await opening).toBe(true);
	});
	expect(readControl().state).toMatchObject({
		phase: "entering",
		target: {
			itemId: "second",
			watchId: 2,
		},
	});
	const successor = readControl().state;
	if (successor.phase !== "entering") throw new Error("Expected successor Detail entry.");
	await act(async () => {
		closing = close(readControl());
		completeExit(readControl(), successor.generation);
		await closing;
	});
	expect(readControl().state.phase).toBe("closed");
	expect(closeSecondFn).toHaveBeenCalledOnce();
});
