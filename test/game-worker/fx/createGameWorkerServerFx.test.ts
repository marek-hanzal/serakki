import { Deferred, Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createGameWorkerServerFixtureFx } from "~test/game-worker/support/createGameWorkerServerFixtureFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

type Message = GameWorkerProtocolSchema.Type;
type View = Extract<
	Message,
	{
		kind: "view";
	}
>;
type HostSave = Extract<
	Message,
	{
		kind: "host-request";
	}
>;

describe("createGameWorkerServerFx", () => {
	it("lets a protected canonical commit and late gesture begin finish before cleanup, even during cancellation", async () => {
		const entered = Deferred.makeUnsafe<void>();
		const release = Deferred.makeUnsafe<void>();
		let blocked = false;
		let identity = 0;
		const fixture = await Effect.runPromise(
			createGameWorkerServerFixtureFx().pipe(
				Effect.provideService(
					RuntimeIdentityFx,
					Effect.gen(function* () {
						if (blocked) {
							yield* Deferred.succeed(entered, undefined);
							yield* Deferred.await(release);
						}
						return `identity:${++identity}`;
					}),
				),
			),
		);
		try {
			await fixture.openFn();
			await fixture.requestFn({
				op: "session.activate",
				payload: {},
			});
			const spawn = await fixture.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: "water",
				},
			});
			const board = await fixture.requestFn({
				op: "board.read",
				payload: {},
			});
			if (
				spawn.op !== "cheat.spawnItem" ||
				board.op !== "board.read" ||
				board.value.value.kind !== "ready"
			)
				throw new Error("Missing source.");
			blocked = true;
			const beginId = fixture.sendFn({
				op: "drag.begin",
				payload: {
					gestureId: 1,
					boardEpoch: board.value.value.board.boardEpoch,
					source: {
						itemId: spawn.value.itemId,
						revision: spawn.value.revision,
						location: spawn.value.location,
					},
				},
			});
			await Effect.runPromise(Deferred.await(entered));
			expect(
				await fixture.requestFn({
					op: "request.cancel",
					payload: {
						targetRequestId: beginId,
					},
				}),
			).toEqual({
				op: "request.cancel",
				value: "too-late",
			});
			await fixture.requestFn({
				op: "drag.cancel",
				payload: {
					gestureId: 1,
				},
			});
			blocked = false;
			Effect.runSync(Deferred.succeed(release, undefined));
			expect((await fixture.replyFn(beginId)).outcome).toMatchObject({
				kind: "ok",
				result: {
					op: "drag.begin",
					value: {
						accepted: false,
					},
				},
			});
			const inspected = await fixture.requestFn({
				op: "studio.inspectState",
				payload: {
					focus: {
						kind: "item",
						itemId: spawn.value.itemId,
					},
				},
			});
			if (inspected.op !== "studio.inspectState" || inspected.value.value.kind !== "item")
				throw new Error("Missing item diagnostic.");
			expect(inspected.value.value.value.selectedItem.movementHoldId).toBeUndefined();
			await fixture.requestFn({
				op: "session.close",
				payload: {
					save: "discard",
				},
			});
		} finally {
			Effect.runSync(Deferred.succeed(release, undefined));
			await fixture.disposeFn();
		}
	});

	it("freezes a failed save while retaining readonly diagnostics and explicit retry", async () => {
		const fixture = await Effect.runPromise(
			createGameWorkerServerFixtureFx({
				autoSave: false,
			}),
		);
		try {
			await fixture.openFn({
				persistence: {
					kind: "host",
					autosaveIntervalMs: 300_000,
				},
			});
			await fixture.requestFn({
				op: "session.activate",
				payload: {},
			});
			const saveId = fixture.sendFn({
				op: "save.flush",
				payload: {},
			});
			const write = await fixture.waitFn(
				(message): message is HostSave => message.kind === "host-request",
			);
			fixture.receiveFn({
				...fixture.header,
				kind: "host-reply",
				hostRequestId: write.hostRequestId,
				outcome: {
					kind: "error",
					error: {
						code: "save-failed",
						message: "Disk write rejected.",
					},
				},
			});
			expect((await fixture.replyFn(saveId)).outcome).toMatchObject({
				kind: "error",
				error: {
					code: "save-failed",
				},
			});
			await expect(
				fixture.requestFn({
					op: "game.setSimpleMode",
					payload: {
						enabled: true,
					},
				}),
			).rejects.toMatchObject({
				code: "frozen",
			});
			expect(
				await fixture.requestFn({
					op: "studio.boardText",
					payload: {},
				}),
			).toMatchObject({
				op: "studio.boardText",
				value: {
					text: expect.stringContaining("Board:"),
				},
			});
			expect(
				await fixture.requestFn({
					op: "save.validate",
					payload: {
						state: write.payload.state,
					},
				}),
			).toEqual({
				op: "save.validate",
				value: {},
			});
			const retryId = fixture.sendFn({
				op: "save.flush",
				payload: {},
			});
			const retry = await fixture.waitFn(
				(message): message is HostSave =>
					message.kind === "host-request" && message.hostRequestId > write.hostRequestId,
			);
			fixture.acknowledgeSaveFn(retry);
			expect((await fixture.replyFn(retryId)).outcome).toMatchObject({
				kind: "ok",
				result: {
					value: {
						coveredSequence: write.payload.capturedAtSequence,
					},
				},
			});
			expect(
				await fixture.requestFn({
					op: "session.close",
					payload: {
						save: "flush",
					},
				}),
			).toMatchObject({
				op: "session.close",
				value: {
					save: {
						status: "already-current",
					},
				},
			});
		} finally {
			await fixture.disposeFn();
		}
	});
	it("opens prepared without writes, rejects gameplay until activation, and never repeats fresh start", async () => {
		const fixture = await Effect.runPromise(createGameWorkerServerFixtureFx());
		try {
			const opened = await fixture.openFn({
				persistence: {
					kind: "host",
					autosaveIntervalMs: 10,
				},
			});
			expect(opened).toMatchObject({
				op: "session.open",
				value: {
					session: {
						lifecycle: "prepared",
						playback: {
							paused: true,
							running: false,
						},
						persistence: {
							enabled: false,
						},
					},
				},
			});
			await expect(
				fixture.requestFn({
					op: "game.setSimpleMode",
					payload: {
						enabled: true,
					},
				}),
			).rejects.toMatchObject({
				code: "not-active",
			});
			await expect(
				fixture.requestFn({
					op: "save.flush",
					payload: {},
				}),
			).rejects.toMatchObject({
				code: "not-active",
			});
			await expect(fixture.openFn()).rejects.toMatchObject({
				code: "duplicate-request",
			});
			const close = await fixture.requestFn({
				op: "session.close",
				payload: {
					save: "flush",
				},
			});
			expect(close).toMatchObject({
				op: "session.close",
				value: {
					save: null,
				},
			});
			expect(
				fixture.messages.filter((message) => message.kind === "host-request"),
			).toHaveLength(0);
		} finally {
			await fixture.disposeFn();
		}
	});

	it("bounds queued work, cancels before commit, and closes behind a protected write without any view ACK", async () => {
		const fixture = await Effect.runPromise(
			createGameWorkerServerFixtureFx({
				autoAck: false,
				autoSave: false,
			}),
		);
		try {
			await fixture.openFn({
				persistence: {
					kind: "host",
					autosaveIntervalMs: 300_000,
				},
			});
			await fixture.requestFn({
				op: "session.activate",
				payload: {},
			});
			await fixture.waitFn((message): message is View => message.kind === "view");
			const saveId = fixture.sendFn({
				op: "save.flush",
				payload: {},
			});
			const write = await fixture.waitFn(
				(message): message is HostSave => message.kind === "host-request",
			);
			const queued = Array.from(
				{
					length: 63,
				},
				() =>
					fixture.sendFn({
						op: "game.setSimpleMode",
						payload: {
							enabled: true,
						},
					}),
			);
			await expect(
				fixture.requestFn({
					op: "game.setSimpleMode",
					payload: {
						enabled: false,
					},
				}),
			).rejects.toMatchObject({
				code: "too-many-requests",
			});
			expect(
				await fixture.requestFn({
					op: "request.cancel",
					payload: {
						targetRequestId: saveId,
					},
				}),
			).toEqual({
				op: "request.cancel",
				value: "too-late",
			});
			expect(
				await fixture.requestFn({
					op: "request.cancel",
					payload: {
						targetRequestId: queued[0],
					},
				}),
			).toEqual({
				op: "request.cancel",
				value: "cancelled-before-commit",
			});
			expect((await fixture.replyFn(queued[0])).outcome).toMatchObject({
				kind: "error",
				error: {
					code: "cancelled",
				},
			});
			expect(
				await fixture.requestFn({
					op: "playback.set",
					payload: {
						playbackRevision: 1,
						mode: "automatic",
						paused: true,
					},
				}),
			).toMatchObject({
				op: "playback.set",
				value: {
					paused: true,
				},
			});
			const closeId = fixture.sendFn({
				op: "session.close",
				payload: {
					save: "flush",
				},
			});
			await fixture.replyFn(queued[62]);
			expect(
				fixture.messages.some(
					(message) => message.kind === "reply" && message.requestId === closeId,
				),
			).toBe(false);
			fixture.acknowledgeSaveFn(write);
			expect((await fixture.replyFn(saveId)).outcome).toMatchObject({
				kind: "ok",
				result: {
					op: "save.flush",
					value: {
						coveredSequence: write.payload.capturedAtSequence,
					},
				},
			});
			expect((await fixture.replyFn(closeId)).outcome).toMatchObject({
				kind: "ok",
				result: {
					op: "session.close",
					value: {
						save: {
							status: "already-current",
						},
					},
				},
			});
			expect(
				fixture.messages.filter((message) => message.kind === "host-request"),
			).toHaveLength(1);
			expect(fixture.messages.filter((message) => message.kind === "view")).toHaveLength(1);
		} finally {
			await fixture.disposeFn();
		}
	});

	it("keeps Tick independent of a host save and acknowledges only the captured snapshot", async () => {
		const fixture = await Effect.runPromise(
			createGameWorkerServerFixtureFx({
				autoSave: false,
			}),
		);
		try {
			await fixture.openFn({
				simulation: {
					mode: "automatic",
					speedUpMultiplier: 25,
					enableCheats: false,
				},
				persistence: {
					kind: "host",
					autosaveIntervalMs: 300_000,
				},
			});
			await fixture.requestFn({
				op: "session.activate",
				payload: {},
			});
			await fixture.requestFn({
				op: "playback.set",
				payload: {
					playbackRevision: 1,
					mode: "automatic",
					paused: false,
				},
			});
			const saveId = fixture.sendFn({
				op: "save.flush",
				payload: {},
			});
			const write = await fixture.waitFn(
				(message): message is HostSave => message.kind === "host-request",
			);
			const later = await fixture.waitFn(
				(message): message is View =>
					message.kind === "view" &&
					message.frame.throughSequence > write.payload.capturedAtSequence,
			);
			expect(later.frame.simulationStep).toBeGreaterThan(0);
			expect(later.frame.session.persistence.writePending).toBe(true);
			fixture.acknowledgeSaveFn(write);
			const reply = await fixture.replyFn(saveId);
			expect(reply.outcome).toMatchObject({
				kind: "ok",
				result: {
					op: "save.flush",
					value: {
						coveredSequence: write.payload.capturedAtSequence,
					},
				},
			});
			expect(reply.settledThroughSequence).toBeGreaterThan(write.payload.capturedAtSequence);
			const lastStatus = fixture.messages
				.filter((message) => message.kind === "status")
				.at(-1);
			expect(lastStatus).toMatchObject({
				control: {
					persistence: {
						dirty: true,
						writePending: false,
						durableThroughSequence: write.payload.capturedAtSequence,
					},
				},
			});
			await fixture.requestFn({
				op: "session.close",
				payload: {
					save: "discard",
				},
			});
		} finally {
			await fixture.disposeFn();
		}
	});
});
