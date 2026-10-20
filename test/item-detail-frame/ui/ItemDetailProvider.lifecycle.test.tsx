// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { useItemDetailFocus } from "~/item-detail/ui/useItemDetailFocus";
import { useItemDetailMotion } from "~/item-detail/ui/useItemDetailMotion";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import {
	close,
	completeEnter,
	completeExit,
	openItemDetail,
	renderProvider,
} from "../support/ItemDetailProviderFixture";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

it("projects canonical Detail music admission and exit before React rerenders", async () => {
	const config = prepareGameConfigFn(testGameDirectoryConfig);
	const definition = config.itemById.get("water");
	if (definition === undefined) throw new Error("Missing Water definition.");
	const { readControl, requestDetailMusicFn } = await renderProvider({
		config: {
			...config,
			itemById: new Map(config.itemById).set("water", {
				...definition,
				music: "track:b",
			}),
		},
	});
	await act(async () => {
		Effect.runSync(
			readControl().openItemDefinitionDetailFx({
				itemUid: "water",
			}),
		);
		expect(requestDetailMusicFn).toHaveBeenLastCalledWith("track:b");
	});
	const state = readControl().state;
	if (state.phase === "closed") throw new Error("Missing Detail.");
	await act(async () => {
		const closing = close(readControl());
		expect(requestDetailMusicFn).toHaveBeenLastCalledWith(undefined);
		completeExit(readControl(), state.generation);
		await closing;
	});
});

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
		openItemDetail(readControl(), {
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
		openItemDetail(readControl(), {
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
			openItemDetail(retired, {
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
		openItemDetail(readControl(), {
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
		openItemDetail(readControl(), {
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

it("restores focus after an ordinary close but never from an unmounted Game's Detail", async () => {
	const Focus = ({
		state,
	}: {
		readonly state: Exclude<
			ItemDetailControl.State,
			{
				phase: "closed";
			}
		>;
	}) => {
		const { overlayRef } = useItemDetailFocus({
			phase: state.phase,
			origin: state.target.origin,
			restoreFocus: state.phase !== "exiting" || state.restoreFocus,
			focusKey: "fixture",
		});
		return (
			<div ref={overlayRef}>
				<button type="button">Close</button>
			</div>
		);
	};
	const Probe = () => {
		const { state } = useItemDetailControl();
		return state.phase === "closed" ? null : <Focus state={state} />;
	};
	const origin = document.createElement("button");
	document.body.append(origin);
	const restoreFn = vi.spyOn(origin, "focus");
	const { readControl, unmount } = await renderProvider({}, <Probe />);
	await act(async () => {
		openItemDetail(readControl(), {
			itemId: "runtime:first",
			origin,
		});
	});
	const initial = readControl().state;
	if (initial.phase === "closed") throw new Error("Expected visible detail.");
	const pending = close(readControl());
	await act(async () => completeExit(readControl(), initial.generation));
	await pending;
	expect(restoreFn).toHaveBeenCalledOnce();
	restoreFn.mockClear();
	await act(async () => {
		openItemDetail(readControl(), {
			itemId: "runtime:first",
			origin,
		});
	});
	const retired = readControl();
	await act(async () => unmount());
	expect(restoreFn).not.toHaveBeenCalled();
	expect(
		Effect.runSync(
			retired.openItemDefinitionDetailFx({
				itemUid: "water",
			}),
		),
	).toBe(false);
});
