// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import {
	inventoryTestConfigFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { GameEngineContext } from "~/game-presentation/context/GameEngineContext";
import { SpaceTransitionNotice } from "~/game-shell/ui/SpaceTransitionNotice";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("baselines applied receipts, expires each new notice once and clears navigation without replay after remount", async () => {
	vi.useFakeTimers();
	const fixture = createGameWorkerClientFixture();
	const checkpoint = inventoryCheckpointFn();
	const { game } = Effect.runSync(
		createGameEngineResourceFx({
			...fixture.client,
			config: prepareGameConfigFn(inventoryTestConfigFn()),
			resources: [],
			getResourceUrlFn: (uid) => String(uid),
			disposeFx: Effect.void,
			disposeWithoutSaveFx: Effect.void,
		}),
	);
	const publishFn = (navigationNotice: GameViewSchema.Board["navigationNotice"]) =>
		fixture.publishViewFn(
			{
				board: {
					boardEpoch: 1,
					space: checkpoint.state.currentSpace,
					spaceUid: U.home,
					navigationNotice,
					actors: [],
					environment: {
						atmosphereUid: null,
					},
				},
				detail: null,
				interaction: null,
				hints: [],
			},
			"reset",
		);
	const receiptFn = (sequence: number): NonNullable<GameViewSchema.Board["navigationNotice"]> => ({
		sequence,
		reason: "destroyed",
		destroyedSpaceUid: U.room,
		destinationSpaceUid: U.home,
		home: true,
	});
	const container = document.createElement("div");
	document.body.append(container);
	let root = createRoot(container);
	const renderFn = () =>
		root.render(
			<GameEngineContext value={game}>
				<SpaceTransitionNotice />
			</GameEngineContext>,
		);
	try {
		publishFn(receiptFn(1));
		await act(async () => renderFn());
		expect(container.children).toHaveLength(0);
		await act(async () => publishFn(receiptFn(2)));
		expect(container.children).toHaveLength(1);
		await act(async () => vi.advanceTimersByTime(3000));
		// Resync repeats the same reliable receipt; it cannot restart the UI timer.
		await act(async () => publishFn(receiptFn(2)));
		await act(async () => vi.advanceTimersByTime(3000));
		expect(container.children).toHaveLength(0);
		await act(async () => publishFn(receiptFn(3)));
		expect(container.children).toHaveLength(1);
		await act(async () => publishFn(null));
		expect(container.children).toHaveLength(0);
		await act(async () =>
			publishFn({
				sequence: 4,
				reason: "rebuilt",
				destinationSpaceUid: U.home,
			}),
		);
		expect(container.children).toHaveLength(1);
		await act(async () => root.unmount());
		root = createRoot(container);
		await act(async () => renderFn());
		expect(container.children).toHaveLength(0);
	} finally {
		await act(async () => root.unmount());
		container.remove();
		vi.useRealTimers();
	}
});
