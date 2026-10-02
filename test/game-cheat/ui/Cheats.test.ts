import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Game } from "~/installed-game/type/Game";
import { Cheats } from "~/game-cheat/ui/Cheats";
import { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const sessions: Game[] = [];
const registries: AtomRegistry.AtomRegistry[] = [];

const makeRegistry = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	return registry;
};

const CheatsHarness = ({
	game,
	onExit = () => undefined,
}: {
	readonly game: Game;
	readonly onExit?: (admitted: boolean) => void;
}) => {
	const model = useCheatsModel(game);
	return createElement(Cheats, {
		model,
		onBackFn: () =>
			model.requestExitFn(
				Effect.sync(() => {
					onExit(true);
				}),
			),
	});
};

const CheatsAdmissionHarness = ({
	game,
	onExit,
}: {
	readonly game: Game;
	readonly onExit: (admitted: boolean) => void;
}) => {
	const model = useCheatsModel(game);
	return createElement(
		"button",
		{
			type: "button",
			onClick: () => {
				model.setEnabledFn(true);
				model.requestExitFn(
					Effect.sync(() => {
						onExit(true);
					}),
				);
			},
		},
		"Mutate and exit",
	);
};

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const session of sessions.splice(0)) {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
	for (const registry of registries.splice(0)) registry.dispose();
	document.body.replaceChildren();
});

describe("Cheats", () => {
	it("renders and mutates the authoritative save-scoped Speed up option", async () => {
		const config = createJobTestConfig();
		const session = await createTestGameSession({
			config: prepareGameConfigFn(config),
			tickIntervalMs: 60_000,
		});
		const game: Game = {
			...session,
			manualSaveFx: Effect.void,
			listSavesFx: Effect.succeed([]),
			prepareRestoreFx: () => Effect.succeed(Effect.void),
			serapack: {
				packageId: "package:cheats",
				contentHash: "content:cheats",
				title: "Cheats game",
				runtime: "mini" as const,
				version: "1.0",
				serakki: "1.0",
				projectRevision: 1,
				provenance: {
					type: "community",
				} as const,
				source: "user",
			},
			config: prepareGameConfigFn(config),
			resources: [],
			getResourceUrlFn: () => "blob:test",
			saveKey: {
				packageId: "package:cheats",
			},
		};
		sessions.push(game);
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const registry = makeRegistry();
		await act(async () => {
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(CheatsHarness, {
						game,
					}),
				),
			);
		});

		const enable = container.querySelector<HTMLInputElement>(
			'[data-ui="CheatsEnabledForGame"] input',
		);
		const speedUp = container.querySelector<HTMLInputElement>(
			'[data-ui="CheatsSpeedUpGameplay"] input',
		);
		if (enable === null || speedUp === null) throw new Error("Expected Cheat toggles.");
		expect(enable.checked).toBe(false);
		expect(speedUp.disabled).toBe(true);

		await act(async () => enable.click());
		await vi.waitFor(() => expect(session.getSnapshotFn().cheats.enabled).toBe(true));
		expect(session.getSnapshotFn().cheats.everEnabled).toBe(true);
		expect(speedUp.disabled).toBe(false);
		expect(container.textContent).toContain("Cheat mode saved.");

		await act(async () => speedUp.click());
		await vi.waitFor(() => expect(session.getSnapshotFn().cheats.speedUpGameplay).toBe(true));
		expect(speedUp.checked).toBe(true);
		expect(container.textContent).toContain("Speed up saved.");

		await act(async () => enable.click());
		await vi.waitFor(() => expect(session.getSnapshotFn().cheats.enabled).toBe(false));
		expect(session.getSnapshotFn().cheats).toEqual({
			enabled: false,
			everEnabled: true,
			speedUpGameplay: true,
		});
		expect(speedUp.checked).toBe(true);
		expect(speedUp.disabled).toBe(true);
	});

	it("blocks same-tick Back admission after a Cheat command claims the surface", async () => {
		const config = createJobTestConfig();
		const session = await createTestGameSession({
			config: prepareGameConfigFn(config),
			tickIntervalMs: 60_000,
		});
		const game: Game = {
			...session,
			manualSaveFx: Effect.void,
			listSavesFx: Effect.succeed([]),
			prepareRestoreFx: () => Effect.succeed(Effect.void),
			serapack: {
				packageId: "package:cheats-race",
				contentHash: "content:cheats-race",
				title: "Cheats race game",
				runtime: "mini" as const,
				version: "1.0",
				serakki: "1.0",
				projectRevision: 1,
				provenance: {
					type: "community",
				} as const,
				source: "user",
			},
			config: prepareGameConfigFn(config),
			resources: [],
			getResourceUrlFn: () => "blob:test",
			saveKey: {
				packageId: "package:cheats-race",
			},
		};
		sessions.push(game);
		const onExit = vi.fn();
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const registry = makeRegistry();
		await act(async () => {
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(CheatsAdmissionHarness, {
						game,
						onExit,
					}),
				),
			);
		});
		const command = container.querySelector<HTMLButtonElement>("button");
		if (command === null) throw new Error("Expected Cheats admission control.");

		await act(async () => command.click());

		expect(onExit).not.toHaveBeenCalled();
	});
});
