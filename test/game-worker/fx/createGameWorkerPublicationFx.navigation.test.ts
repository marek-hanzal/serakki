import { Effect } from "effect";
import { expect, it } from "vitest";
import { createGameWorkerServerFixtureFx } from "~test/game-worker/support/createGameWorkerServerFixtureFx";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { inventoryTestConfigFn, inventoryStateFn } from "~test/space/support/inventoryTestConfig";
import { applyGameViewFrameFn } from "~/game-worker/fn/applyGameViewFrameFn";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

type View = Extract<
	GameWorkerProtocolSchema.Type,
	{
		kind: "view";
	}
>;

it("retains only the latest live navigation receipt across held ACK and reset, then retires it on navigation or Board departure", async () => {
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
	const enterFn = async (ownerItemId: string) => {
		await fixture.requestFn({
			op: "production.enqueue",
			payload: {
				origin: {
					kind: "tool",
				},
				ownerItemId,
				selection: {
					kind: "default",
				},
			},
		});
		await fixture.requestFn({
			op: "simulation.advance",
			payload: {
				steps: 1,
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
			config: inventoryTestConfigFn(),
			initial: {
				kind: "restore",
				state: inventoryStateFn(),
			},
		});
		await fixture.requestFn({
			op: "session.activate",
			payload: {},
		});
		await nextFrameFn();
		await selectFn(1, true);
		acknowledgeFn();
		await nextFrameFn();
		expect(boardFn().navigationNotice).toBeNull();
		const home = boardFn().space;
		await enterFn("first");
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
				spaceUid: "room-7",
			},
		});
		const homeRead = await fixture.requestFn({
			op: "studio.instances",
			payload: {
				itemIds: [
					"first",
				],
			},
		});
		if (homeRead.op !== "studio.instances") throw new Error("Missing home query.");
		const first = homeRead.value.value.instances.find(({ itemId }) => itemId === "first");
		if (first === undefined) throw new Error("Missing room owner.");
		await fixture.requestFn({
			op: "cheat.removeItem",
			payload: {
				origin: {
					kind: "tool",
				},
				item: {
					itemId: first.itemId,
					revision: first.revision,
				},
			},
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
			destroyedSpaceUid: "room-7",
			destinationSpaceUid: "home",
			home: true,
		});
		fixture.receiveFn({
			...fixture.header,
			kind: "view-resync",
			failedPublicationId: applied.publicationId,
		});
		expect((await nextFrameFn()).mode).toBe("snapshot");
		expect(boardFn().navigationNotice).toEqual(receipt);
		await enterFn("second");
		acknowledgeFn();
		await nextFrameFn();
		expect(boardFn().navigationNotice).toBeNull();
		const room = boardFn().space;
		await fixture.requestFn({
			op: "studio.resetSpace",
			payload: {
				space: room,
				spaceUid: "room-7",
			},
		});
		acknowledgeFn();
		await nextFrameFn();
		expect(boardFn().space).toBe(room);
		expect(boardFn().navigationNotice).toMatchObject({
			reason: "rebuilt",
			destinationSpaceUid: "room-7",
		});
		await selectFn(2, false);
		await selectFn(3, true);
		acknowledgeFn();
		const reobserved = await nextFrameFn();
		expect(reobserved).toMatchObject({
			mode: "update",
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
				spaceUid: "room",
			},
		});
		await selectFn(5, true);
		acknowledgeFn();
		await nextFrameFn();
		expect(boardFn().spaceUid).toBe("room");
		expect(boardFn().navigationNotice).toBeNull();
	} finally {
		await fixture.disposeFn();
	}
});
