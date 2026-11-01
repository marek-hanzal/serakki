import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
	constantProductionConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect, Exit, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GameEngineContext } from "~/game-presentation/context/GameEngineContext";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { ItemDetailModal } from "~/item-detail/ui/ItemDetailModal";
import { ItemDetailProvider } from "~/item-detail-frame/ui/ItemDetailProvider";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { createTestGameSession } from "~test/support/createTestGameSession";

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

const itemFn = (uid: string) => ({
	ui: "simple-production",
	trigger: "open",
	uid,
	progress: "default",
	title: uid,
	description: uid,
	artwork: {
		scale: 0.8,
		materialUid: `art:${uid}`,
	},
});
const queryFn = (itemUid: string, distance = "any") => ({
	selector: {
		type: "item",
		itemUid,
	},
	distance,
});
export const setup = async ({
	blocker = "disable",
	ui = "production",
	trigger = "open",
	lineUi = "default",
	hint,
	detachedProduction,
}: {
	readonly blocker?: "disable" | "hide" | "duration-overflow";
	readonly ui?: "detail" | "reaction" | "simple-production" | "production";
	readonly trigger?: "open" | "default-production";
	readonly lineUi?: "default" | "simple";
	readonly hint?: string;
	readonly detachedProduction?: "binding" | "capability" | "retarget";
} = {}) => {
	let config = prepareGameConfigFn(
		GameConfigSchema.parse({
			materials: [
				"owner",
				"ore",
				"flag",
			].map((uid) => createTestMaterial(`art:${uid}`, `art:${uid}`)),
			atmospheres: [
				{
					lighting: {
						type: "off",
						maxBrightness: 0.9,
						shadowCapacity: 1,
					},
					uid: "atmosphere:default",
					title: "Default",
				},
			],
			cursors: {},
			resources: {
				hero: "hero",
			},
			meta: {
				id: "line-control-admission",
				title: "Line controls",
				board: {
					width: 4,
					height: 3,
				},
			},
			start: {
				time: 720,
				currentSpaceUid: "initial",
				initialSpaceUids: [
					"initial",
					"elsewhere",
				],
			},
			spaces: [
				{
					atmosphereUid: "atmosphere:default",
					uid: "elsewhere",
					title: "Elsewhere",
					width: 4,
					height: 3,
					board: [],
				},
				{
					atmosphereUid: "atmosphere:default",
					uid: "initial",
					title: "Initial",
					width: 4,
					height: 3,
					board: [
						{
							itemUid: "owner",
							x: 0,
							y: 0,
						},
						{
							itemUid: "ore",
							x: 1,
							y: 0,
						},
						{
							itemUid: "ore",
							x: 2,
							y: 0,
						},
						{
							itemUid: "flag",
							x: 3,
							y: 2,
						},
					],
				},
				{
					uid: "home",
					title: "home",
					width: 4,
					height: 3,
					atmosphereUid: "atmosphere:default",
					board: [],
				},
				{
					uid: "remote",
					title: "remote",
					width: 4,
					height: 3,
					atmosphereUid: "atmosphere:default",
					board: [],
				},
			],
			items: {
				owner: {
					...itemFn("owner"),
					ui,
					trigger,
					counters:
						detachedProduction === "retarget"
							? [
									{
										uid: "charge",
										name: "charge",
										title: "Charge",
										initial: 20,
										min: 0,
									},
								]
							: undefined,
					production: {
						maxQueueSize: 5,
						lines: [
							{
								...constantProductionConditions,
								uid: "production:main",
								lineUid: "main",
								ui: lineUi,
								default: true,
								runtimeMs: 1_000,
								hide:
									blocker === "hide"
										? "condition:nearby-flag"
										: constantProductionConditions.hide,
								influences:
									blocker === "duration-overflow"
										? [
												"influence:overflow",
											]
										: undefined,
							},
							...(ui !== "production" || detachedProduction !== undefined
								? [
										{
											...constantProductionConditions,
											uid: "production:alternate",
											lineUid:
												detachedProduction === undefined
													? "alternate"
													: "main",
											runtimeMs: 1_000,
										},
									]
								: []),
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
									query: queryFn("ore"),
									quantity: {
										min: 1,
										max: 2,
									},
								},
								...(detachedProduction === "retarget"
									? [
											{
												type: "counter",
												target: {
													type: "self",
												},
												counterUid: "charge",
												cost: 2,
											},
										]
									: []),
							],
							outcome:
								detachedProduction === undefined
									? undefined
									: [
											{
												...constantLineConditions,
												weight: 1,
												roll: [
													{
														type: "guaranteed",
														outcome: [
															{
																subject: "item" as const,
																...constantLineConditions,
																type: "item",
																itemUid: "ore",
																quantity: {
																	min: 12,
																	max: 12,
																},
																placement: "drop",
															},
														],
													},
												],
											},
										],
							disable:
								blocker === "disable"
									? "condition:nearby-flag"
									: constantLineConditions.disable,
						},
						...(ui !== "production" || detachedProduction === "retarget"
							? [
									{
										...constantLineConditions,
										uid: "alternate",
										title: "Alternate",
										input:
											detachedProduction === "retarget"
												? [
														{
															type: "counter",
															target: {
																type: "self",
															},
															counterUid: "charge",
															cost: 7,
														},
													]
												: [],
									},
								]
							: []),
					],
					ruleSets: [
						...constantConditions.ruleSets,
						{
							uid: "ruleset:nearby-flag",
							title: "Nearby flag",
							rules: [
								{
									type: "exists",
									query: queryFn("flag", "close"),
									not: false,
									hintTrue: hint,
								},
							],
						},
					],
					conditions: [
						...constantConditions.conditions,
						{
							uid: "condition:nearby-flag",
							title: "Nearby flag",
							ruleSets: [
								{
									ruleSetUid: "ruleset:nearby-flag",
									not: false,
								},
							],
						},
					],
					influences:
						blocker === "duration-overflow"
							? [
									{
										uid: "influence:overflow",
										title: "Nearby flag duration",
										conditionUid: "condition:nearby-flag",
										modifier: {
											type: "duration-multiplier",
											multiplier: Number.MAX_VALUE,
										},
									},
								]
							: [],
				},
				ore: {
					...itemFn("ore"),
					ruleSets: [
						...constantConditions.ruleSets,
						{
							uid: "ruleset:nearby-flag",
							title: "Nearby flag",
							rules: [
								{
									type: "exists",
									query: queryFn("flag", "close"),
									not: false,
									hintTrue: hint,
								},
							],
						},
					],
					conditions: [
						...constantConditions.conditions,
						{
							uid: "condition:nearby-flag",
							title: "Nearby flag",
							ruleSets: [
								{
									ruleSetUid: "ruleset:nearby-flag",
									not: false,
								},
							],
						},
					],
					influences:
						blocker === "duration-overflow"
							? [
									{
										uid: "influence:overflow",
										title: "Nearby flag duration",
										conditionUid: "condition:nearby-flag",
										modifier: {
											type: "duration-multiplier",
											multiplier: Number.MAX_VALUE,
										},
									},
								]
							: [],
				},
				flag: {
					...itemFn("flag"),
					ruleSets: [
						...constantConditions.ruleSets,
						{
							uid: "ruleset:nearby-flag",
							title: "Nearby flag",
							rules: [
								{
									type: "exists",
									query: queryFn("flag", "close"),
									not: false,
									hintTrue: hint,
								},
							],
						},
					],
					conditions: [
						...constantConditions.conditions,
						{
							uid: "condition:nearby-flag",
							title: "Nearby flag",
							ruleSets: [
								{
									ruleSetUid: "ruleset:nearby-flag",
									not: false,
								},
							],
						},
					],
					influences:
						blocker === "duration-overflow"
							? [
									{
										uid: "influence:overflow",
										title: "Nearby flag duration",
										conditionUid: "condition:nearby-flag",
										modifier: {
											type: "duration-multiplier",
											multiplier: Number.MAX_VALUE,
										},
									},
								]
							: [],
				},
			},
		}),
	);
	let session = await createTestGameSession({
		config,
		tickIntervalMs: 60000,
		startPaused: true,
	});
	await Effect.runPromise(session.runFx(startFx()));
	const ownerId = session.getSnapshotFn().items.find((item) => item.item.uid === "owner")!.id;
	const oreId = session.getSnapshotFn().items.find((item) => item.item.uid === "ore")!.id;
	// A partially filled slot permits both delivery and withdrawal from the same connected control.
	Effect.runSync(
		session.runFx(
			modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === oreId
								? {
										...item,
										location: {
											scope: "input" as const,
											ownerItemId: ownerId,
											executionUid: readItemLineUseUidFn({
												type: "production",
												uid: "production:main",
											}),
											inputIndex: 0,
										},
									}
								: item,
						),
					},
				] as const),
			),
		),
	);
	if (detachedProduction !== undefined) {
		await session.runFn(
			startLineFx({
				ownerItemId: ownerId,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "production:main",
				}),
			}),
		);
		await session.runFn(
			setLineSelectionFx({
				ownerItemId: ownerId,
				productionUid: "production:alternate",
				selection: "default",
			}),
		);
		await session.runFn(
			modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						jobs: runtime.jobs.map((job) => ({
							...job,
							remainingMs: 0,
						})),
					},
				] as const),
			),
		);
		const state = StateSchema.parse(
			JSON.parse(
				JSON.stringify(
					fromRuntimeFn({
						runtime: session.getSnapshotFn(),
					}),
				),
			),
		);
		await Effect.runPromise(session.disposeWithoutSaveFx);
		const { itemById, ...sourceConfig } = config;
		const owner = itemById.get("owner");
		if (owner === undefined) throw new Error("Missing fixture owner definition.");
		const production = owner.production;
		if (production === undefined)
			throw new Error("Detached Job fixture requires initial Production.");
		config = prepareGameConfigFn(
			GameConfigSchema.parse({
				...sourceConfig,
				items: {
					...Object.fromEntries(itemById),
					owner: {
						...owner,
						production:
							detachedProduction === "capability"
								? undefined
								: {
										...production,
										lines:
											detachedProduction === "retarget"
												? production.lines.map((entry) =>
														entry.uid === "production:main"
															? {
																	...entry,
																	lineUid: "alternate",
																	hide: "condition:always",
																	artwork: "art:ore",
																}
															: entry,
													)
												: production.lines.filter(
														(entry) => entry.uid !== "production:main",
													),
									},
					},
				},
			}),
		);
		if (detachedProduction === "capability")
			delete state.defaultProductionByOwnerItemId?.[ownerId];
		session = await createTestGameSession({
			config,
			state,
			tickIntervalMs: 60000,
			startPaused: true,
		});
	}
	const game = Effect.runSync(
		createGameEngineResourceFx({
			...session,
			config,
			resources: [],
			getResourceUrlFn: (id) => id,
		}),
	).game;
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
		await act(async () => {
			Effect.runSync(
				readControlFn().openItemDetailFx({
					itemId: ownerId,
				}),
			);
		});
	};
	const activateRuleFn = () => {
		Effect.runSync(
			game.runFx(
				modifyRuntimeFx((runtime) =>
					Effect.succeed([
						undefined,
						{
							...runtime,
							items: runtime.items.map((item) =>
								item.item.uid === "flag"
									? {
											...item,
											location: {
												scope: "board" as const,
												space: readSpaceInstanceIdFn({
													spaceUid: "initial",
												}),
												position: {
													x: 0,
													y: 1,
												},
											},
										}
									: item,
							),
						},
					] as const),
				),
			),
		);
		const runtime = game.getSnapshotFn();
		const owner = runtime.items.find((item) => item.id === ownerId)!;
		if (owner.location.scope !== "board") throw new Error("Expected Board owner.");
		const line = owner.item.lines[0]!;
		const production = owner.item.production?.lines[0];
		if (production === undefined) throw new Error("Expected configured Production.");
		const availability = game.readFn(
			evaluateConditionGateFx({
				definitions: owner.item,
				allow: line.enable,
				veto: line.disable,
				origin: owner.location,
				subjectItemId: owner.id,
				runtime,
			}),
		);
		const visibility = game.readFn(
			evaluateConditionGateFx({
				definitions: owner.item,
				allow: production.show,
				veto: production.hide,
				origin: owner.location,
				subjectItemId: owner.id,
				runtime,
			}),
		);
		if (Exit.isFailure(availability)) throw availability.cause;
		if (Exit.isFailure(visibility)) throw visibility.cause;
		expect(availability.value.active).toBe(blocker !== "disable");
		expect(visibility.value.active).toBe(blocker !== "hide");
		return runtime;
	};
	const buttonFn = (selector: string) => {
		const button = container.querySelector<HTMLButtonElement>(selector);
		if (button === null) throw new Error(`Missing control: ${selector}`);
		expect(button.isConnected).toBe(true);
		expect(button.disabled).toBe(false);
		return button;
	};
	return {
		container,
		game,
		readControlFn,
		ownerId,
		oreId,
		renderFn,
		activateRuleFn,
		buttonFn,
	};
};
