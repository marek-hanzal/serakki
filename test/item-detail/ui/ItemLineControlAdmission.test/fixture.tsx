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
import { ItemDetailModal } from "~/item-detail/ui/ItemDetailModal";
import { ItemDetailProvider } from "~/item-detail-frame/ui/ItemDetailProvider";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";
import { createDetailProjectionFn } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import {
	constantLineConditions,
	constantProductionConditions,
} from "~test/condition/support/constantConditions";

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
	executionUid: "opaque:main",
	productionUid: "production:main",
	lineUid: "main",
	enabled: true,
	runtimeMs: 1000,
	selectedDefault: true,
	materialVisualAvailable: true,
	queueReady: true,
	playReady: true,
	controls: {
		canSelectDefault: true,
		canCancel: false,
		canClear: false,
		canRemoveLast: false,
	},
	work: {
		status: "idle",
		queuedCount: 0,
	},
	inputs: [
		{
			type: "materials",
			inputIndex: 0,
			filled: 1,
			available: true,
			availableQuantity: 1,
			committed: false,
			canWithdraw: true,
			canAutofill: true,
		},
		{
			type: "counter",
			inputIndex: 1,
			available: 18,
			ready: true,
			paid: false,
		},
	],
};
export const alternateLine: GameViewSchema.DetailLine = {
	...mainLine,
	executionUid: "opaque:alternate",
	productionUid: "production:alternate",
	lineUid: "alternate",
	inputs: [
		{
			type: "counter",
			inputIndex: 0,
			available: 18,
			ready: true,
			paid: false,
		},
	],
};
export const board = (boardEpoch: number): GameViewSchema.Board => ({
	boardEpoch,
	navigationNotice: null,
	space: "space",
	spaceUid: "initial",
	actors: [],
	deliveries: [],
	environment: {
		atmosphereUid: null,
		assignmentRevision: 0,
	},
});

/** Scripted Worker projections exercise connected UI admission without a local simulation. */
export const setup = async ({
	ui = "production",
	lineUi = "default",
	retarget = false,
	detail: initialDetail,
}: {
	readonly ui?: "simple-production" | "production";
	readonly lineUi?: "default" | "simple";
	readonly retarget?: boolean;
	readonly detail?: GameViewSchema.Detail;
} = {}) => {
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...testGameDirectoryConfig,
			items: {
				...testGameDirectoryConfig.items,
				owner: {
					...testGameDirectoryConfig.items.water,
					uid: "owner",
					title: "Owner",
					ui,
					trigger: "default-production",
					counters: [
						{
							uid: "charge",
							name: "charge",
							title: "Charge",
							initial: 20,
							min: 0,
						},
					],
					production: {
						maxQueueSize: 5,
						lines: [
							{
								...constantProductionConditions,
								uid: "production:main",
								lineUid: retarget ? "alternate" : "main",
								ui: lineUi,
								default: true,
								runtimeMs: 1000,
							},
							{
								...constantProductionConditions,
								uid: "production:alternate",
								lineUid: "alternate",
								ui: lineUi,
								runtimeMs: 1000,
							},
						],
					},
					lines: [
						{
							...constantLineConditions,
							uid: "main",
							title: "Main",
							input: [
								{
									type: "materials",
									query: {
										selector: {
											type: "item",
											itemUid: "water",
										},
										distance: "any",
									},
									quantity: {
										min: 1,
										max: 2,
									},
								},
								{
									type: "counter",
									target: {
										type: "self",
									},
									counterUid: "charge",
									cost: 2,
								},
							],
						},
						{
							...constantLineConditions,
							uid: "alternate",
							title: "Alternate",
							input: [
								{
									type: "counter",
									target: {
										type: "self",
									},
									counterUid: "charge",
									cost: 7,
								},
							],
						},
					],
				},
			},
		}),
	);
	const fixture = createGameEngineFixture(config);
	const { game } = fixture;
	const base: GameViewSchema.Detail = initialDetail ?? {
		...createDetailProjectionFn("owner", "owner:1"),
		materialUid: "asset-water",
		canMake: true,
		defaultExecutionUid: mainLine.executionUid,
		defaultLine: mainLine,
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
			target:
				selection.kind === "definition"
					? {
							kind: "definition" as const,
							itemUid: selection.itemUid,
						}
					: {
							kind: "live" as const,
							itemId: selection.itemId,
							itemUid: "owner",
							revision: "r1",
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
							requestDetailMusicFn: () => {},
						}}
					>
						<GameEngineContext.Provider value={game}>
							<ItemDetailProvider game={game}>
								<Probe />
								<ItemDetailModal />
							</ItemDetailProvider>
						</GameEngineContext.Provider>
					</GameAudioContext.Provider>
				</RegistryContext.Provider>,
			),
		);
		await act(async () =>
			Effect.runPromise(
				readControlFn().openItemDetailFx({
					itemId: "owner:1",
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
		readControlFn,
		renderFn,
		readDetailFn,
		buttonFn,
	};
};
