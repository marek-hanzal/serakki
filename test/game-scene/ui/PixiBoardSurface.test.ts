import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { GameInteractionControl } from "~/tile-interaction/type/GameInteractionControl";
// @vitest-environment jsdom

import { Cause, Effect, Layer } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { PixiBoardSurface } from "~/game-scene/ui/PixiBoardSurface";
import type { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { GameEngine } from "~/playable-game/type/GameEngine";

type CreateMainRuntimeProps = Parameters<typeof createMainRuntimeFx>[0];

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const boardState = vi.hoisted(
	(): {
		close: ReturnType<typeof vi.fn<() => void>>;
		unsubscribeMenu: ReturnType<typeof vi.fn<() => void>>;
		unsubscribeDetail: ReturnType<typeof vi.fn<() => void>>;
		createProps: CreateMainRuntimeProps | null;
		navigate: ReturnType<typeof vi.fn<() => Promise<void>>>;
		openItemDetail: ReturnType<typeof vi.fn<(props: unknown) => void>>;
		registerInteraction: ReturnType<
			typeof vi.fn<(scene: GameInteractionControl.Scene) => void>
		>;
		enqueueLine: ReturnType<typeof vi.fn<() => void>>;
		unregisterInteraction: ReturnType<typeof vi.fn<() => void>>;
		deferAcquisition: boolean;
		cancelAcquisition: ReturnType<typeof vi.fn<() => void>>;
		reportCriticalFailureFn: ReturnType<typeof vi.fn<GameEngine["reportCriticalFailureFn"]>>;
	} => ({
		close: vi.fn(),
		unsubscribeMenu: vi.fn(),
		unsubscribeDetail: vi.fn(),
		createProps: null,
		navigate: vi.fn(() => Promise.resolve()),
		openItemDetail: vi.fn(),
		registerInteraction: vi.fn(),
		enqueueLine: vi.fn(),
		unregisterInteraction: vi.fn(),
		deferAcquisition: false,
		cancelAcquisition: vi.fn(),
		reportCriticalFailureFn: vi.fn(),
	}),
);

vi.mock("~/game-audio/ui/useGameAudioControl", () => {
	const control = {
		playSfxEventFn: vi.fn(),
		requestDetailMusicFn: vi.fn(),
	};
	return {
		useGameAudioControl: () => control,
	};
});

vi.mock("@effect/atom-react", async (importOriginal) => ({
	...(await importOriginal<typeof import("@effect/atom-react")>()),
	useAtom: () => [
		new Set<string>(),
		boardState.enqueueLine,
	],
}));

vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () =>
		({
			reportCriticalFailureFn: boardState.reportCriticalFailureFn,
		}) satisfies Pick<GameEngine, "reportCriticalFailureFn">,
}));

vi.mock("~/tile-interaction/atom/TileDefaultLineCommandAtom", () => ({
	TileDefaultLineCommandAtom: () => ({}),
}));

vi.mock("~/game-menu/ui/useGameMenuControl", () => ({
	useGameMenuControl: () => ({
		phase: "closed",
		isInteractionBlockedFn: () => false,
		readPhaseFn: () => "closed",
		subscribeFn: () => boardState.unsubscribeMenu,
	}),
}));

vi.mock("~/item-detail-frame/ui/useItemDetailControl", () => ({
	useItemDetailControl: () => ({
		state: {
			phase: "closed",
		},
		readPhaseFn: () => "closed",
		subscribeFn: () => boardState.unsubscribeDetail,
		openItemDetailFx: (props: unknown) =>
			Effect.sync(() => {
				boardState.openItemDetail(props);
			}),
	}),
}));

vi.mock("~/game-scene/ui/usePixiGameRuntime", () => ({
	usePixiGameRuntime: () => ({
		interaction: {
			registerFx: (scene: GameInteractionControl.Scene) =>
				Effect.sync(() => {
					boardState.registerInteraction(scene);
					return boardState.unregisterInteraction;
				}),
		},
		textures: {},
	}),
}));

vi.mock("~/game-scene/fx/createMainRuntimeFx", () => ({
	createMainRuntimeFx: (props: CreateMainRuntimeProps) =>
		Effect.gen(function* () {
			boardState.createProps = props;
			if (boardState.deferAcquisition)
				yield* Effect.never.pipe(
					Effect.onInterrupt(() => Effect.sync(boardState.cancelAcquisition)),
				);
			return {
				canvas: document.createElement("canvas"),
				cancelInteractionFx: Effect.void,
				closeFx: Effect.sync(boardState.close),
				setInteractionBlockedFx: () => Effect.void,
			};
		}),
}));

const roots: Array<ReturnType<typeof createRoot>> = [];

beforeAll(async () => {
	Effect.runSync(RendererRuntime.installFx(Layer.empty));
	await RendererRuntime.runPromise(RendererRuntime.contextEffect);
});
afterAll(() => RendererRuntime.dispose());

const renderSurface = async (props: Parameters<typeof PixiBoardSurface>[0] = {}) => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	await act(async () => {
		root.render(createElement(PixiBoardSurface, props));
		await Promise.resolve();
	});
	return host;
};

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
		await Promise.resolve();
	});
	boardState.close.mockReset();
	boardState.unsubscribeMenu.mockReset();
	boardState.unsubscribeDetail.mockReset();
	boardState.createProps = null;
	boardState.navigate.mockClear();
	boardState.openItemDetail.mockClear();
	boardState.registerInteraction.mockClear();
	boardState.enqueueLine.mockClear();
	boardState.unregisterInteraction.mockReset();
	boardState.deferAcquisition = false;
	boardState.cancelAcquisition.mockClear();
	boardState.reportCriticalFailureFn.mockClear();
	document.body.replaceChildren();
});

describe("PixiBoardSurface", () => {
	it("detaches both overlay observers and closes the scene even when all unregister callbacks fail", async () => {
		const menuDefect = new Error("Menu unsubscribe");
		const detailDefect = new Error("Detail unsubscribe");
		boardState.unsubscribeMenu.mockImplementationOnce(() => {
			throw menuDefect;
		});
		boardState.unsubscribeDetail.mockImplementationOnce(() => {
			throw detailDefect;
		});
		const interactionDefect = new Error("interaction unregister");
		const runtimeDefect = new Error("runtime unregister");
		const closeDefect = new Error("scene close");
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		boardState.unregisterInteraction.mockImplementationOnce(() => {
			throw interactionDefect;
		});
		boardState.close.mockImplementationOnce(() => {
			throw closeDefect;
		});
		const unregisterRuntimeFn = vi.fn(() => {
			throw runtimeDefect;
		});
		await renderSurface({
			onRuntimeReadyFn: () => unregisterRuntimeFn,
		});
		await act(async () => {
			for (const root of roots.splice(0)) root.unmount();
			await RendererRuntime.runPromise(Effect.yieldNow);
		});
		expect(boardState.unsubscribeMenu).toHaveBeenCalledOnce();
		expect(boardState.unsubscribeDetail).toHaveBeenCalledOnce();
		expect(boardState.unregisterInteraction).toHaveBeenCalledOnce();
		expect(unregisterRuntimeFn).toHaveBeenCalledOnce();
		expect(boardState.close).toHaveBeenCalledOnce();
		expect(consoleError).toHaveBeenCalledOnce();
		const loggedCause: unknown = consoleError.mock.calls[0]?.[1];
		expect(boardState.reportCriticalFailureFn).toHaveBeenCalledExactlyOnceWith(
			"game-presentation",
			loggedCause,
		);
		expect(boardState.reportCriticalFailureFn.mock.calls[0]?.[1]).toBe(loggedCause);
		expect(Cause.isCause(loggedCause)).toBe(true);
		if (Cause.isCause(loggedCause)) {
			expect(
				loggedCause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect),
			).toEqual([
				menuDefect,
				detailDefect,
				runtimeDefect,
				closeDefect,
				interactionDefect,
			]);
			expect(Cause.hasInterrupts(loggedCause)).toBe(true);
		}
	});
	it("interrupts pending Board acquisition when its mounted surface retires", async () => {
		boardState.deferAcquisition = true;
		await renderSurface();
		expect(boardState.createProps).not.toBeNull();
		await act(async () => {
			for (const root of roots.splice(0)) root.unmount();
			await Promise.resolve();
		});
		expect(boardState.cancelAcquisition).toHaveBeenCalledTimes(1);
		expect(boardState.registerInteraction).toHaveBeenCalledOnce();
		expect(boardState.unregisterInteraction).toHaveBeenCalledOnce();
		expect(boardState.close).not.toHaveBeenCalled();
	});
	it.each([
		"simple",
		"direct",
	] as const)("handles a %s item with no Default action", async (ui) => {
		await renderSurface();
		const createProps = boardState.createProps;
		if (createProps === null) throw new Error("Board scene did not create its runtime.");
		const owner = {
			id: "runtime:producer",
			itemUid: "producer",
			ui,

			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
			primaryAction: {
				kind: "none",
			},
			revision: "revision:producer",
			running: false,

			artworkScale: 0.8,
			material: createTestArtworkMaterial("resource:producer"),
		} satisfies TileActorItem;
		const canvas = document.createElement("canvas");

		await createProps.onActivateFn(owner, "primary", canvas);

		expect(boardState.enqueueLine).not.toHaveBeenCalled();
		if (ui === "direct") expect(boardState.openItemDetail).not.toHaveBeenCalled();
		else
			expect(boardState.openItemDetail).toHaveBeenCalledWith({
				itemId: owner.id,
				origin: canvas,
			});
		expect(boardState.navigate).not.toHaveBeenCalled();
	});

	it.each([
		"simple",
		"direct",
	] as const)("uses %s Board click policy while preserving modifier intents", async (ui) => {
		await renderSurface();
		const createProps = boardState.createProps;
		if (createProps === null) throw new Error("Board scene did not create its runtime.");
		const producer = {
			id: "runtime:producer",
			itemUid: "producer",
			ui,

			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
			primaryAction: {
				kind: "enqueue-default-line",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:default",
				}),
				canEnqueue: true,
				queue: {
					available: true,
					capacity: 5,
					used: 2,
				},
			},
			revision: "revision:producer:running",
			running: true,

			artworkScale: 0.8,
			material: createTestArtworkMaterial("resource:producer"),
		} satisfies TileActorItem;

		const canvas = document.createElement("canvas");
		await createProps.onActivateFn(producer, "detail", canvas);
		if (ui === "direct") {
			expect(boardState.openItemDetail).not.toHaveBeenCalled();
			expect(boardState.enqueueLine).toHaveBeenCalledWith({
				kind: "enqueue",
				ownerItemId: producer.id,
			});
		} else {
			expect(boardState.openItemDetail).toHaveBeenCalledWith({
				itemId: producer.id,
				origin: canvas,
			});
			expect(boardState.enqueueLine).not.toHaveBeenCalled();
		}
		boardState.enqueueLine.mockClear();
		boardState.openItemDetail.mockClear();

		await createProps.onActivateFn(producer, "primary", canvas);

		expect(boardState.enqueueLine).toHaveBeenCalledWith({
			kind: "enqueue",
			ownerItemId: producer.id,
		});
		expect(boardState.openItemDetail).not.toHaveBeenCalled();
		await createProps.onActivateFn(producer, "fill-default-line-queue", canvas);

		expect(boardState.enqueueLine).toHaveBeenLastCalledWith({
			kind: "fill",
			ownerItemId: producer.id,
		});
		expect(boardState.enqueueLine).toHaveBeenCalledTimes(2);
		expect(boardState.openItemDetail).not.toHaveBeenCalled();
		await createProps.onActivateFn(
			{
				...producer,
				primaryAction: {
					...producer.primaryAction,
					canEnqueue: false,
				},
			},
			"primary",
			canvas,
		);
		expect(boardState.enqueueLine).toHaveBeenCalledTimes(2);
		if (ui === "direct") expect(boardState.openItemDetail).not.toHaveBeenCalled();
		else
			expect(boardState.openItemDetail).toHaveBeenCalledWith({
				itemId: producer.id,
				origin: canvas,
			});
	});
});
