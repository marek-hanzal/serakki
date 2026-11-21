// long-file: 263 lines; one Item Detail admission harness: authored config, projection publication, provider mount and control readers share one render lifetime.
import {
	GameDirectoryTestUids as U,
	testGameDirectoryConfig,
} from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { GameEngineContext } from "~/game-presentation/context/GameEngineContext";
import { ItemDetailDialog } from "~/item-detail/ui/ItemDetailDialog";
import { ItemDetailProvider } from "~/item-detail-frame/ui/ItemDetailProvider";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";
import { createDetailProjectionFn } from "~test/game-presentation/support/createGameWorkerClientFixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());
beforeEach(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	vi.unstubAllGlobals();
});

export const mainLine: GameViewSchema.DetailLine = {
	productionUid: 201,
	enabled: true,
	runtimeMs: 1000,
	materialVisualAvailable: true,
	playReady: true,
	controls: {
		canCancel: false,
	},
	work: {
		status: "idle",
	},
	inputs: [
		{
			inputIndex: 0,
			availableQuantity: 1,
			ready: true,
			paid: false,
		},
	],
};
export const board = (boardEpoch: number): GameViewSchema.Board => ({
	boardEpoch,
	navigationNotice: null,
	space: 9001,
	spaceUid: U.initial,
	actors: [],
	environment: {
		atmosphereUid: null,
	},
});

/** Scripted Worker projections exercise connected UI admission without a local simulation. */
export const setup = async ({
	ui = "production",
	lineUi = "default",
	detail: initialDetail,
}: {
	readonly ui?: "action" | "production";
	readonly lineUi?: "default" | "simple";
	readonly detail?: GameViewSchema.Detail;
} = {}) => {
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...testGameDirectoryConfig,
			counters: [
				{
					uid: 701,
					title: "Charge",
				},
			],
			items: {
				...testGameDirectoryConfig.items,
				[101]: {
					...testGameDirectoryConfig.items[U.water],
					uid: 101,
					title: "Owner",
					conditions: [],
					ui,
					trigger: ui === "action" ? "action" : "open",
					counters: [
						{
							uid: 701,
							initial: 20,
							min: 0,
						},
					],
					production: {
						lines: [
							{
								uid: 201,
								title: "Main",
								input: [
									{
										type: "materials",
										query: {
											selector: {
												type: "item",
												itemUid: U.water,
											},
											distance: "any",
										},
										quantity: 1,
									},
								],
								ui: lineUi,
								outcome: {
									type: "sequence",
									outcome: [],
								},
								runtimeMs: 1000,
							},
						],
					},
				},
			},
		}),
	);
	config.counters = [
		{
			uid: 701,
			title: "Charge",
		},
	];
	const fixture = createGameEngineFixture(config);
	const { game } = fixture;
	const base: GameViewSchema.Detail = initialDetail ?? {
		...createDetailProjectionFn(101, 9002),
		materialUid: U.waterMaterial,
		canMake: true,
		actionLine: ui === "action" ? mainLine : null,
		lines: [
			mainLine,
		],
	};
	fixture.publishViewFn({
		...game.getViewFn().view,
		board: board(1),
	});
	let watchId = 0;
	vi.spyOn(game, "observeDetailFn").mockImplementation((selection) => {
		const current = ++watchId;
		const detail = {
			...base,
			watchId: current,
			target: {
				kind: "live" as const,
				itemId: selection.itemId,
				itemUid: 101,
				location: {
					space: 9001,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		};
		fixture.publishDetailFn(detail);
		return {
			watchId: current,
			ready: Promise.resolve(detail),
			closeFn: () => {
				if (watchId === current) fixture.publishDetailFn(null);
			},
		};
	});
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		container.remove();
		registry.dispose();
		await Effect.runPromise(game.disposeWithoutSaveFx);
	});
	let control: ItemDetailControl | undefined;
	const Probe = () => {
		const current = useItemDetailControl();
		useLayoutEffect(() => {
			control = current;
		}, [
			current,
		]);
		return null;
	};
	const readControlFn = () => {
		if (control === undefined) throw new Error("Missing Detail control.");
		return control;
	};
	const renderFn = async () => {
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<GameAudioContext.Provider
						value={{
							playSfxEventFn: () => {},
						}}
					>
						<GameEngineContext.Provider value={game}>
							<ItemDetailProvider game={game}>
								<Probe />
								<ItemDetailDialog />
							</ItemDetailProvider>
						</GameEngineContext.Provider>
					</GameAudioContext.Provider>
				</RegistryContext.Provider>,
			),
		);
		await act(async () =>
			Effect.runPromise(
				readControlFn().openItemDetailFx({
					itemId: 9002,
				}),
			),
		);
	};
	const readDetailFn = () => {
		const detail = game.getViewFn().view.detail;
		if (detail === null) throw new Error("Missing projection.");
		return detail;
	};
	const buttonFn = (selector: string) => {
		const button = container.querySelector<HTMLButtonElement>(selector);
		if (button === null) throw new Error(`Missing control: ${selector}`);
		expect(button.isConnected).toBe(true);
		expect(button.disabled).toBe(false);
		return button;
	};
	return {
		...fixture,
		container,
		renderFn,
		readDetailFn,
		buttonFn,
	};
};
