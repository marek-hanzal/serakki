// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { TickTestClockLayer } from "~test/game-tick/support/runTickRuntimeByFx";
import {
	inventoryTestConfigFn,
	inventoryStateFn,
	enterInventoryFx,
	removeInventoryItemFx,
} from "~test/space/support/inventoryTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { SpaceTransitionNotice } from "~/game-shell/ui/SpaceTransitionNotice";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("announces live evacuation and retained-identity reset, clears on navigation and never replays after remount", async () => {
	const config = prepareGameConfigFn(inventoryTestConfigFn());
	const session = await Effect.runPromise(
		createGameSessionFx({
			config,
			state: inventoryStateFn(),
			startPaused: true,
		}).pipe(Effect.provide(TickTestClockLayer)),
	);
	const { game } = Effect.runSync(
		createGameEngineResourceFx({
			...session,
			config,
			resources: [],
			getResourceUrlFn: (uid) => uid,
		}),
	);
	const container = document.createElement("div");
	document.body.append(container);
	let root = createRoot(container);
	const renderFn = () =>
		root.render(
			<GameEngineProvider game={game}>
				<SpaceTransitionNotice />
			</GameEngineProvider>,
		);
	try {
		// Mount after historical initialization/reset; its replay must stay silent.
		await Effect.runPromise(game.runFx(enterInventoryFx("first")));
		await act(async () => renderFn());
		expect(container.children).toHaveLength(0);
		await act(async () => {
			await Effect.runPromise(game.runFx(removeInventoryItemFx("first")));
		});
		expect(container.querySelector('[data-ui="SpaceTransitionNotice"]')).not.toBeNull();
		await act(async () => {
			await Effect.runPromise(game.runFx(enterInventoryFx("second")));
		});
		expect(container.children).toHaveLength(0);
		const identity = game.getSnapshotFn().currentSpace;
		await act(async () => {
			await Effect.runPromise(
				game.runFx(
					resetSpaceFx({
						spaceUid: "room-7",
					}),
				),
			);
		});
		expect(game.getSnapshotFn().currentSpace).toBe(identity);
		expect(container.querySelector('[data-ui="SpaceTransitionNotice"]')).not.toBeNull();
		await act(async () => root.unmount());
		root = createRoot(container);
		await act(async () => renderFn());
		expect(container.children).toHaveLength(0);
	} finally {
		await act(async () => root.unmount());
		await Effect.runPromise(session.disposeWithoutSaveFx);
		container.remove();
	}
});
