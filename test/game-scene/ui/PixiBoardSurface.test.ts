// @vitest-environment jsdom

import { Cause, Effect, Layer, Result } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { PixiBoardSurface } from "~/game-scene/ui/PixiBoardSurface";
import type { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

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
		runDrop: ReturnType<typeof vi.fn<() => void>>;
		registerInteraction: ReturnType<typeof vi.fn<(cancel: () => void) => void>>;
		enqueueLine: ReturnType<typeof vi.fn<() => void>>;
		enqueueLineState:
			| {
					readonly kind: "idle";
			  }
			| {
					readonly kind: "error";
					readonly error: unknown;
					readonly ownerItemId: string;
			  };
		unregisterInteraction: ReturnType<typeof vi.fn<() => void>>;
		deferAcquisition: boolean;
		cancelAcquisition: ReturnType<typeof vi.fn<() => void>>;
	} => ({
		close: vi.fn(),
		unsubscribeMenu: vi.fn(),
		unsubscribeDetail: vi.fn(),
		createProps: null,
		navigate: vi.fn(() => Promise.resolve()),
		openItemDetail: vi.fn(),
		runDrop: vi.fn(),
		registerInteraction: vi.fn(),
		enqueueLine: vi.fn(),
		enqueueLineState: {
			kind: "idle",
		},
		unregisterInteraction: vi.fn(),
		deferAcquisition: false,
		cancelAcquisition: vi.fn(),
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
		boardState.enqueueLineState,
		boardState.enqueueLine,
	],
}));

vi.mock("~/tile-interaction/ui/useTileCommands", () => ({
	useTileCommands: () => ({
		runDropFn: boardState.runDrop,
	}),
}));

vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => ({}),
}));

vi.mock("~/tile-interaction/atom/TileDefaultLineCommandAtom", () => ({
	TileDefaultLineCommandAtom: () => ({}),
}));

vi.mock("~/game-menu/ui/GameMenuProvider", () => ({
	useGameMenuControl: () => ({
		phase: "closed",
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

vi.mock("~/game-scene/ui/PixiGameRuntime", () => ({
	usePixiGameRuntime: () => ({
		interaction: {
			registerFx: (cancel: () => void) =>
				Effect.sync(() => {
					boardState.registerInteraction(cancel);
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
	boardState.runDrop.mockClear();
	boardState.registerInteraction.mockClear();
	boardState.enqueueLine.mockClear();
	boardState.enqueueLineState = {
		kind: "idle",
	};
	boardState.unregisterInteraction.mockReset();
	boardState.deferAcquisition = false;
	boardState.cancelAcquisition.mockClear();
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
		expect(Cause.isCause(loggedCause)).toBe(true);
		if (Cause.isCause(loggedCause)) {
			expect(
				loggedCause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect),
			).toEqual([
				menuDefect,
				detailDefect,
				interactionDefect,
				runtimeDefect,
				closeDefect,
			]);
			expect(Cause.hasInterrupts(loggedCause)).toBe(true);
		}
	});
	it("logs the exact cleanup Cause after unmount without publishing into the retired game surface", async () => {
		const defect = new Error("Scene release defect");
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		boardState.close.mockImplementationOnce(() => {
			throw defect;
		});
		await renderSurface();
		await act(async () => {
			for (const root of roots.splice(0)) root.unmount();
			await RendererRuntime.runPromise(Effect.yieldNow);
		});
		expect(boardState.close).toHaveBeenCalledTimes(1);
		expect(consoleError).toHaveBeenCalledTimes(1);
		expect(consoleError.mock.calls[0]?.[0]).toBe("Pixi board scene failed to close.");
		const loggedCause: unknown = consoleError.mock.calls[0]?.[1];
		expect(Cause.isCause(loggedCause)).toBe(true);
		if (Cause.isCause(loggedCause)) {
			const preservedDefect = Cause.findDefect(loggedCause);
			expect(Result.isSuccess(preservedDefect)).toBe(true);
			if (Result.isSuccess(preservedDefect)) expect(preservedDefect.success).toBe(defect);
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
		expect(boardState.registerInteraction).not.toHaveBeenCalled();
		expect(boardState.close).not.toHaveBeenCalled();
	});

	it("releases an admitted Board exactly once together with its interaction registration", async () => {
		await renderSurface();
		expect(boardState.registerInteraction).toHaveBeenCalledTimes(1);
		await act(async () => {
			for (const root of roots.splice(0)) root.unmount();
			await Promise.resolve();
		});
		expect(boardState.unregisterInteraction).toHaveBeenCalledTimes(1);
		expect(boardState.close).toHaveBeenCalledTimes(1);
	});
	it("silently resets a failed primary action without opening Item Detail", async () => {
		boardState.enqueueLineState = {
			kind: "error",
			error: {
				_tag: "UnitsUnavailable",
			},
			ownerItemId: "runtime:producer",
		};
		await renderSurface();

		expect(boardState.openItemDetail).not.toHaveBeenCalled();
		expect(boardState.enqueueLine).toHaveBeenCalledWith({
			kind: "reset",
		});
	});

	it("opens Item Detail for unavailable Default actions", async () => {
		await renderSurface();
		const createProps = boardState.createProps;
		if (createProps === null) throw new Error("Board scene did not create its runtime.");
		const owner = {
			id: "runtime:producer",
			itemUid: "producer",

			location: {
				scope: "board",
				space: 0,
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
			sourceUrl: "resource:producer",
		} satisfies TileActorItem;
		const canvas = document.createElement("canvas");

		await createProps.onActivateFn(owner, "primary", canvas);

		expect(boardState.enqueueLine).not.toHaveBeenCalled();
		expect(boardState.openItemDetail).toHaveBeenCalledWith({
			itemId: owner.id,
			origin: canvas,
		});
		expect(boardState.navigate).not.toHaveBeenCalled();

		boardState.openItemDetail.mockClear();
		await createProps.onActivateFn(owner, "fill-default-line-queue", canvas);

		expect(boardState.openItemDetail).toHaveBeenCalledWith({
			itemId: owner.id,
			origin: canvas,
		});
		expect(boardState.enqueueLine).not.toHaveBeenCalled();

		boardState.openItemDetail.mockClear();
		await createProps.onActivateFn(owner, "detail", canvas);

		expect(boardState.openItemDetail).toHaveBeenCalledWith({
			itemId: owner.id,
			origin: canvas,
		});
		expect(boardState.enqueueLine).not.toHaveBeenCalled();
	});

	it("suppresses the native macOS Control-click context menu without dispatching a command", async () => {
		const host = await renderSurface();
		const surface = host.querySelector<HTMLElement>('[data-ui="PixiBoardSurface"]');
		if (surface === null) throw new Error("Missing Board surface.");
		const contextMenu = new MouseEvent("contextmenu", {
			bubbles: true,
			cancelable: true,
			button: 2,
			ctrlKey: true,
		});

		surface.dispatchEvent(contextMenu);

		expect(contextMenu.defaultPrevented).toBe(true);
		expect(boardState.enqueueLine).not.toHaveBeenCalled();
		expect(boardState.openItemDetail).not.toHaveBeenCalled();
	});

	it("opens Detail on plain click and admits the Default line for modifier clicks", async () => {
		await renderSurface();
		const createProps = boardState.createProps;
		if (createProps === null) throw new Error("Board scene did not create its runtime.");
		const producer = {
			id: "runtime:producer",
			itemUid: "producer",

			location: {
				scope: "board",
				space: 0,
				position: {
					x: 0,
					y: 0,
				},
			},
			primaryAction: {
				kind: "enqueue-default-line",
				lineUid: "line:default",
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
			sourceUrl: "resource:producer",
		} satisfies TileActorItem;

		const canvas = document.createElement("canvas");
		await createProps.onActivateFn(producer, "detail", canvas);
		expect(boardState.openItemDetail).toHaveBeenCalledWith({
			itemId: producer.id,
			origin: canvas,
		});
		expect(boardState.enqueueLine).not.toHaveBeenCalled();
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
		expect(boardState.openItemDetail).toHaveBeenCalledWith({
			itemId: producer.id,
			origin: canvas,
		});
	});
});
