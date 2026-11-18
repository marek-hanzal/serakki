// @vitest-environment jsdom
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { GameInteractionControl } from "~/tile-interaction/type/GameInteractionControl";
import { Cause, Effect, Layer } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { BoardSurface } from "~/game-scene/ui/BoardSurface";
import type { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { GameEngine } from "~/playable-game/type/GameEngine";
const ActorIds = {
	producer: 10035,
};

const Uids = {
	producer: 1033,
};

const SurfaceIds = {
	home: 9001,
};

const MaterialUids = {
	resourceProducerMaterial: 301,
	resourceProducerArtwork: 302,
};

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
		startLine: ReturnType<
			typeof vi.fn<
				(command: {
					kind: string;
					item: GameWorkerProtocolSchema.BoardItem;
					onOpenFx: Effect.Effect<void>;
				}) => void
			>
		>;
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
		startLine: vi.fn(),
		unregisterInteraction: vi.fn(),
		deferAcquisition: false,
		cancelAcquisition: vi.fn(),
		reportCriticalFailureFn: vi.fn(),
	}),
);

vi.mock("~/game-audio/ui/useGameAudioControl", () => {
	const control = {
		playSfxEventFn: vi.fn(),
	};
	return {
		useGameAudioControl: () => control,
	};
});

vi.mock("@effect/atom-react", async (importOriginal) => ({
	...(await importOriginal<typeof import("@effect/atom-react")>()),
	useAtom: () => [
		new Set<string>(),
		boardState.startLine,
	],
}));

vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () =>
		({
			reportCriticalFailureFn: boardState.reportCriticalFailureFn,
		}) satisfies Pick<GameEngine, "reportCriticalFailureFn">,
}));

vi.mock("~/tile-interaction/atom/TileItemActivationAtom", () => ({
	TileItemActivationAtom: () => ({}),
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

vi.mock("~/game-scene/ui/useGameSceneRuntime", () => ({
	useGameSceneRuntime: () => ({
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

const renderSurface = async (props: Parameters<typeof BoardSurface>[0] = {}) => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	await act(async () => {
		root.render(createElement(BoardSurface, props));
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
	boardState.startLine.mockClear();
	boardState.unregisterInteraction.mockReset();
	boardState.deferAcquisition = false;
	boardState.cancelAcquisition.mockClear();
	boardState.reportCriticalFailureFn.mockClear();
	document.body.replaceChildren();
});

describe("BoardSurface", () => {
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
	it("passes exact identity, modifier intent and Open feedback to canonical activation even when the projection is unavailable", async () => {
		await renderSurface();
		const createProps = boardState.createProps;
		if (createProps === null) throw new Error("Board scene did not create its runtime.");
		const producer = {
			id: ActorIds.producer,
			itemUid: Uids.producer,
			location: {
				space: SurfaceIds.home,
				position: {
					x: 0,
					y: 0,
				},
			},
			shortcutAvailable: false,
			running: true,
			artworkScale: 0.8,
			material: createTestArtworkMaterial({
				materialUid: MaterialUids.resourceProducerMaterial,
				artworkUid: MaterialUids.resourceProducerArtwork,
				albedo: "resource:producer",
			}),
		} satisfies TileActorItem;
		const canvas = document.createElement("canvas");
		await createProps.onActivateFn(producer, "detail", canvas);
		await createProps.onActivateFn(producer, "primary", canvas);
		expect(boardState.startLine).toHaveBeenCalledTimes(2);
		for (const index of [
			0,
			1,
		]) {
			const command = boardState.startLine.mock.calls[index]?.[0];
			expect(command).toMatchObject({
				item: {
					itemId: producer.id,
					itemUid: producer.itemUid,
					location: producer.location,
				},
			});
			await Effect.runPromise(command.onOpenFx);
		}
		expect(boardState.openItemDetail).toHaveBeenCalledWith({
			itemId: producer.id,
			origin: canvas,
		});
		expect(boardState.navigate).not.toHaveBeenCalled();
	});
});
