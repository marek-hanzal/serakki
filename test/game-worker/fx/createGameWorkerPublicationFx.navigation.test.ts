import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createGameWorkerServerFixtureFx } from "~test/game-worker/support/createGameWorkerServerFixtureFx";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import {
	inventoryTestConfigFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { applyGameViewFrameFn } from "~/game-worker/fn/applyGameViewFrameFn";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

type View = Extract<
	GameWorkerProtocolSchema.Type,
	{
		kind: "view";
	}
>;

it("coalesces live navigation cues and notices across held ACKs while silencing resync and retired Board observations", async () => {
	const checkpoint = inventoryCheckpointFn();
	const first = checkpoint.state.items[0]!;
	const second = checkpoint.state.items[1]!;
	const fixture = await Effect.runPromise(
		createGameWorkerServerFixtureFx({
			autoAck: false,
		}),
	);
	let applied = createGameWorkerClientFixture().client.getViewFn();
	const nextFrameFn = async () => {
		const message = await fixture.waitFn(
			(message): message is View =>
				message.kind === "view" && message.frame.publicationId > applied.publicationId,
		);
		const next = applyGameViewFrameFn({
			previous: applied,
			frame: message.frame,
		});
		if (next.kind !== "applied") throw new Error("Unexpected publication resync.");
		applied = next.value;
		return message.frame;
	};
	const acknowledgeFn = () =>
		fixture.receiveFn({
			...fixture.header,
			kind: "view-ack",
			publicationId: applied.publicationId,
		});
	const boardFn = () => {
		if (applied.view.board === null) throw new Error("Missing Board projection.");
		return applied.view.board;
	};
	const enterFn = async (ownerItemId: number) => {
		await fixture.requestFn({
			op: "production.start",
			payload: {
				origin: {
					kind: "tool",
				},
				ownerItemId,
				productionUid: U.enter,
			},
		});
		await fixture.requestFn({
			op: "simulation.advance",
			payload: {
				steps: 1,
			},
		});
	};
	const removeOwnerFn = async (itemId: number) => {
		const read = await fixture.requestFn({
			op: "studio.instances",
			payload: {
				itemIds: [
					itemId,
				],
			},
		});
		if (read.op !== "studio.instances") throw new Error("Missing owner query.");
		const owner = read.value.value.instances.find((item) => item.itemId === itemId);
		if (owner === undefined) throw new Error("Missing room owner.");
		await fixture.requestFn({
			op: "cheat.removeItem",
			payload: {
				origin: {
					kind: "tool",
				},
				item: {
					itemId: owner.itemId,
					revision: owner.revision,
				},
			},
		});
	};
	const selectFn = (viewRevision: number, board: boolean) =>
		fixture.requestFn({
			op: "view.set",
			payload: {
				viewRevision,
				boardObservationRevision: board ? viewRevision : null,
				detail: null,
			},
		});
	try {
		await fixture.openFn({
			config: compileGameConfigFn(inventoryTestConfigFn()),
			initial: {
				kind: "restore",
				checkpoint,
			},
		});
		await fixture.requestFn({
			op: "session.activate",
			payload: {},
		});
		const initial = await nextFrameFn();
		await selectFn(1, true);
		acknowledgeFn();
		const observed = await nextFrameFn();
		expect(boardFn().navigationNotice).toBeNull();
		const home = boardFn().space;
		await enterFn(first.id);
		const roomRead = await fixture.requestFn({
			op: "board.read",
			payload: {},
		});
		if (roomRead.op !== "board.read" || roomRead.value.value.kind !== "ready")
			throw new Error("Missing room query.");
		await fixture.requestFn({
			op: "studio.resetSpace",
			payload: {
				space: roomRead.value.value.board.space,
				spaceUid: U.room7,
			},
		});
		await removeOwnerFn(first.id);
		await fixture.requestFn({
			op: "game.acknowledgeEntry",
			payload: {},
		});
		expect(fixture.messages.filter(({ kind }) => kind === "view")).toHaveLength(2);
		acknowledgeFn();
		const evacuated = await nextFrameFn();
		const receipt = boardFn().navigationNotice;
		expect(boardFn().space).toBe(home);
		expect(evacuated.presentation).toBe("reset");
		expect(evacuated.hints).toEqual([]);
		expect(receipt).toMatchObject({
			reason: "destroyed",
			destroyedSpaceUid: U.room7,
			destinationSpaceUid: U.home,
			home: true,
		});
		if (receipt === null) throw new Error("Missing navigation receipt.");
		expect(evacuated.liveCurrentSpaceChanged).toEqual({
			sequence: receipt.sequence,
		});
		expect(applied.liveCurrentSpaceChanged).toEqual(evacuated.liveCurrentSpaceChanged);
		expect(initial.liveCurrentSpaceChanged).toBeNull();
		expect(observed.liveCurrentSpaceChanged).toBeNull();
		fixture.receiveFn({
			...fixture.header,
			kind: "view-resync",
			failedPublicationId: applied.publicationId,
		});
		expect(await nextFrameFn()).toMatchObject({
			mode: "snapshot",
			liveCurrentSpaceChanged: null,
		});
		expect(boardFn().navigationNotice).toEqual(receipt);
		await enterFn(second.id);
		// Resync retires the sent cue, but cannot erase a newer unpublished live navigation.
		fixture.receiveFn({
			...fixture.header,
			kind: "view-resync",
			failedPublicationId: applied.publicationId,
		});
		expect(await nextFrameFn()).toMatchObject({
			mode: "snapshot",
			liveCurrentSpaceChanged: null,
		});
		acknowledgeFn();
		const entered = await nextFrameFn();
		expect(entered.liveCurrentSpaceChanged?.sequence).toBeGreaterThan(receipt.sequence);
		expect(applied.liveCurrentSpaceChanged).toEqual(entered.liveCurrentSpaceChanged);
		expect(boardFn().navigationNotice).toBeNull();
		const room = boardFn().space;
		await fixture.requestFn({
			op: "studio.resetSpace",
			payload: {
				space: room,
				spaceUid: U.room7,
			},
		});
		acknowledgeFn();
		expect((await nextFrameFn()).liveCurrentSpaceChanged).toBeNull();
		expect(boardFn().space).toBe(room);
		expect(boardFn().navigationNotice).toMatchObject({
			reason: "rebuilt",
			destinationSpaceUid: U.room7,
		});
		await selectFn(2, false);
		await selectFn(3, true);
		acknowledgeFn();
		const reobserved = await nextFrameFn();
		expect(reobserved).toMatchObject({
			mode: "update",
			liveCurrentSpaceChanged: null,
			board: {
				kind: "patch",
				navigationNotice: null,
			},
		});
		expect(boardFn().navigationNotice).toBeNull();
		await selectFn(4, false);
		acknowledgeFn();
		await nextFrameFn();
		expect(applied.view.board).toBeNull();
		await fixture.requestFn({
			op: "studio.resetSpace",
			payload: {
				space: room,
				spaceUid: U.room,
			},
		});
		await selectFn(5, true);
		acknowledgeFn();
		expect((await nextFrameFn()).liveCurrentSpaceChanged).toBeNull();
		expect(boardFn().spaceUid).toBe(U.room);
		expect(boardFn().navigationNotice).toBeNull();
		await selectFn(6, false);
		acknowledgeFn();
		await nextFrameFn();
		await removeOwnerFn(second.id);
		acknowledgeFn();
		expect((await nextFrameFn()).liveCurrentSpaceChanged).toBeNull();
		expect(applied.session.currentSpace).toBe(home);
		expect(applied.view.board).toBeNull();
		await selectFn(7, true);
		acknowledgeFn();
		expect((await nextFrameFn()).liveCurrentSpaceChanged).toBeNull();
		expect(boardFn().navigationNotice).toBeNull();
	} finally {
		await fixture.disposeFn();
	}
});
