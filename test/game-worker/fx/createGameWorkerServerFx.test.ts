import { Deferred, Effect } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createGameWorkerServerFixtureFx } from "~test/game-worker/support/createGameWorkerServerFixtureFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";

// Runtime IDs are synchronous. Pause the real store's admitted callback, retaining its lock and assignment.
const writeGate = vi.hoisted(
	(): {
		beforeUpdateFx: Effect.Effect<void> | undefined;
	} => ({
		beforeUpdateFx: undefined,
	}),
);
vi.mock("~/game-runtime/fx/makeRuntimeStoreFx", async (importOriginal) => {
	const actual = await importOriginal<typeof import("~/game-runtime/fx/makeRuntimeStoreFx")>();
	return {
		...actual,
		makeRuntimeStoreFx: (...args: Parameters<typeof actual.makeRuntimeStoreFx>) =>
			actual.makeRuntimeStoreFx(...args).pipe(
				Effect.map(
					(store) =>
						({
							...store,
							modifyEffectFx: (updateFx, onCommitFn) =>
								store.modifyEffectFx(
									(before) =>
										Effect.gen(function* () {
											yield* writeGate.beforeUpdateFx ?? Effect.void;
											return yield* updateFx(before);
										}),
									onCommitFn,
								),
						}) satisfies RuntimeStoreFx.Service,
				),
			),
	};
});
beforeEach(() => {
	writeGate.beforeUpdateFx = undefined;
});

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
	it.each([
		1,
		2,
	])(
		"rejects an invalid first open envelope for protocol %s and permits bootstrap rollback",
		async (protocol) => {
			const fixture = await Effect.runPromise(createGameWorkerServerFixtureFx());
			try {
				fixture.server.receiveFn({
					...fixture.header,
					protocol,
					kind: "request",
					requestId: 1,
					operation: {
						op: "session.open",
						payload: {},
					},
				});
				expect((await fixture.replyFn(1)).outcome).toMatchObject({
					kind: "error",
					error: {
						code: protocol === 1 ? "invalid-message" : "protocol-mismatch",
					},
				});
				fixture.server.receiveFn({
					...fixture.header,
					kind: "request",
					requestId: 2,
					operation: {
						op: "session.close",
						payload: {
							save: "discard",
						},
					},
				});
				expect((await fixture.replyFn(2)).outcome).toMatchObject({
					kind: "ok",
					result: {
						op: "session.close",
						value: {
							commitSequence: 0,
							save: null,
						},
					},
				});
				expect(fixture.messages.some((message) => message.kind === "host-request")).toBe(
					false,
				);
			} finally {
				await fixture.disposeFn();
			}
		},
	);
	it("lets a protected canonical commit and late gesture begin finish before cleanup, even during cancellation", async () => {
		const entered = Deferred.makeUnsafe<void>();
		const release = Deferred.makeUnsafe<void>();
		let blocked = false;
		writeGate.beforeUpdateFx = Effect.gen(function* () {
			if (blocked) {
				yield* Deferred.succeed(entered, undefined);
				yield* Deferred.await(release);
			}
		});
		const fixture = await Effect.runPromise(createGameWorkerServerFixtureFx());
		try {
			await fixture.openFn();
			await fixture.requestFn({
				op: "session.activate",
				payload: {},
			});
			const spawn = await fixture.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: U.water,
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
				op: "interaction.start",
				payload: {
					interactionId: 1,
					origin: {
						kind: "board",
						boardEpoch: board.value.value.board.boardEpoch,
					},
					source: {
						itemId: spawn.value.itemId,
						itemUid: spawn.value.itemUid,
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
				op: "interaction.cancel",
				payload: {
					interactionId: 1,
				},
			});
			blocked = false;
			Effect.runSync(Deferred.succeed(release, undefined));
			expect((await fixture.replyFn(beginId)).outcome).toMatchObject({
				kind: "ok",
				result: {
					op: "interaction.start",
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
			expect(inspected.value.value.value.selectedItem.itemHoldId).toBeUndefined();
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

	it("publishes terminal evidence after an interrupted protected assignment and before close acknowledgement", async () => {
		const entered = Deferred.makeUnsafe<void>();
		const release = Deferred.makeUnsafe<void>();
		let blocked = false;
		writeGate.beforeUpdateFx = Effect.gen(function* () {
			if (blocked) {
				yield* Deferred.succeed(entered, undefined);
				yield* Deferred.await(release);
			}
		});
		const fixture = await Effect.runPromise(
			createGameWorkerServerFixtureFx({
				autoAck: false,
			}),
		);
		try {
			await fixture.openFn({
				diagnostics: {
					projectId: "terminal-test",
					projectRevision: 1,
				},
			});
			await fixture.requestFn({
				op: "session.activate",
				payload: {},
			});
			blocked = true;
			const spawnId = fixture.sendFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: U.water,
				},
			});
			await Effect.runPromise(Deferred.await(entered));
			await fixture.requestFn({
				op: "session.fail",
				payload: {
					source: "presentation",
					message: "The Board failed.",
				},
			});
			expect(
				fixture.messages.some(
					(message) =>
						message.kind === "status" && message.control.lifecycle === "frozen",
				),
			).toBe(true);
			expect(fixture.messages.some((message) => message.kind === "diagnostics")).toBe(false);
			const closeId = fixture.sendFn({
				op: "session.close",
				payload: {
					save: "discard",
				},
			});
			blocked = false;
			Effect.runSync(Deferred.succeed(release, undefined));
			await vi.waitFor(() =>
				expect(
					fixture.messages.find(
						(message) => message.kind === "reply" && message.requestId === closeId,
					),
				).toMatchObject({
					outcome: {
						kind: "ok",
					},
				}),
			);
			const capture = fixture.messages.find((message) => message.kind === "diagnostics");
			if (capture?.kind !== "diagnostics") throw new Error("Missing terminal evidence.");
			expect(capture.capture.checkpoint.state.items).toContainEqual(
				expect.objectContaining({
					itemUid: U.water,
				}),
			);
			expect(
				capture.capture.records.find((record) => record.level === "fatal"),
			).toMatchObject({
				data: {
					source: "presentation",
				},
			});
			expect(fixture.messages.indexOf(capture)).toBeLessThan(
				fixture.messages.findIndex(
					(message) => message.kind === "reply" && message.requestId === closeId,
				),
			);
			expect(
				fixture.messages.some(
					(message) => message.kind === "reply" && message.requestId === spawnId,
				),
			).toBe(true);
		} finally {
			Effect.runSync(Deferred.succeed(release, undefined));
			await fixture.disposeFn();
		}
	});

	it.each([
		"freeze",
		"close",
	] as const)("fences a planning command behind a running Tick before %s", async (retirement) => {
		const release = Deferred.makeUnsafe<void>();
		let blocked = false;
		let entered = false;
		writeGate.beforeUpdateFx = Effect.gen(function* () {
			if (blocked) {
				entered = true;
				yield* Deferred.await(release);
			}
		});
		const fixture = await Effect.runPromise(
			createGameWorkerServerFixtureFx({
				autoAck: false,
			}),
		);
		try {
			await fixture.openFn({
				config: compileGameConfigFn(createTickFailureTestConfig()),
				preferences: {
					simpleMode: false,
					cheats: true,
				},
				simulation: {
					mode: "automatic",
					speedUpMultiplier: 25,
				},
				persistence: {
					kind: "host",
					autosaveIntervalMs: 300_000,
				},
				diagnostics: {
					projectId: "planning-test",
					projectRevision: 1,
				},
			});
			await fixture.requestFn({
				op: "session.activate",
				payload: {},
			});
			const owner = await fixture.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: U.forge,
				},
			});
			if (owner.op !== "cheat.spawnItem") throw new Error("Missing producer.");
			await fixture.requestFn({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId: owner.value.itemId,
					productionUid: U.line,
				},
			});
			blocked = true;
			await fixture.requestFn({
				op: "playback.set",
				payload: {
					playbackRevision: 1,
					mode: "automatic",
					paused: false,
				},
			});
			await vi.waitFor(() => expect(entered).toBe(true));
			const waitingId = fixture.sendFn({
				op: "game.acknowledgeEntry",
				payload: {},
			});
			// Let the request reach the held canonical lock before the independent control lane retires it.
			await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
			const closeId =
				retirement === "close"
					? fixture.sendFn({
							op: "session.close",
							payload: {
								save: "flush",
							},
						})
					: null;
			if (retirement === "freeze")
				await fixture.requestFn({
					op: "session.fail",
					payload: {
						source: "presentation",
						message: "Retire the Board.",
					},
				});
			blocked = false;
			Effect.runSync(Deferred.succeed(release, undefined));
			await vi.waitFor(() =>
				expect(
					fixture.messages.find(
						(message) => message.kind === "reply" && message.requestId === waitingId,
					),
				).toMatchObject({
					outcome: {
						kind: "error",
						error: {
							code: "cancelled",
						},
					},
				}),
			);
			if (closeId === null) {
				await vi.waitFor(() =>
					expect(
						fixture.messages.find((message) => message.kind === "diagnostics"),
					).toMatchObject({
						capture: {
							checkpoint: {
								state: {
									entrySeen: false,
								},
							},
						},
					}),
				);
			} else {
				await vi.waitFor(() =>
					expect(
						fixture.messages.find(
							(message) => message.kind === "reply" && message.requestId === closeId,
						),
					).toMatchObject({
						outcome: {
							kind: "ok",
						},
					}),
				);
				expect(
					fixture.messages.find((message) => message.kind === "host-request"),
				).toMatchObject({
					payload: {
						checkpoint: {
							state: {
								entrySeen: false,
							},
						},
					},
				});
			}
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
					op: "game.acknowledgeEntry",
					payload: {},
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
						checkpoint: write.payload.checkpoint,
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
	it.each([
		false,
		true,
	])(
		"retires a malformed host receipt and joins discard (already frozen: %s)",
		async (alreadyFrozen) => {
			const fixture = await Effect.runPromise(
				createGameWorkerServerFixtureFx({
					autoSave: false,
					autoAck: false,
				}),
			);
			let write: HostSave | undefined;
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
				write = await fixture.waitFn(
					(message): message is HostSave => message.kind === "host-request",
				);
				if (alreadyFrozen)
					await fixture.requestFn({
						op: "session.fail",
						payload: {
							source: "presentation",
							message: "The Board failed.",
						},
					});
				fixture.server.receiveFn({
					...fixture.header,
					kind: "host-reply",
					hostRequestId: write.hostRequestId,
					outcome: {
						kind: "ok",
						receipt: {
							writeId: "invalid-receipt",
							slot: "current",
							savedAtUnixMs: "invalid",
						},
					},
				});
				await vi.waitFor(() =>
					expect(
						fixture.messages.find(
							(message) => message.kind === "reply" && message.requestId === saveId,
						),
					).toMatchObject({
						outcome: {
							kind: "error",
							error: {
								code: "outcome-unknown",
							},
						},
					}),
				);
				expect(
					fixture.messages.filter((message) => message.kind === "status").at(-1),
				).toMatchObject({
					control: {
						lifecycle: "frozen",
						persistence: {
							writePending: false,
							durableThroughSequence: null,
						},
					},
					error: {
						code: alreadyFrozen ? "presentation-failed" : "invalid-message",
					},
				});
				const closeId = fixture.sendFn({
					op: "session.close",
					payload: {
						save: "discard",
					},
				});
				await vi.waitFor(() =>
					expect(
						fixture.messages.find(
							(message) => message.kind === "reply" && message.requestId === closeId,
						),
					).toMatchObject({
						outcome: {
							kind: "ok",
							result: {
								op: "session.close",
								value: {
									save: null,
								},
							},
						},
					}),
				);
				expect(
					fixture.messages.filter((message) => message.kind === "host-request"),
				).toHaveLength(1);
			} finally {
				if (write !== undefined) fixture.acknowledgeSaveFn(write);
				await fixture.disposeFn();
			}
		},
	);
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
					op: "game.acknowledgeEntry",
					payload: {},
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
						op: "game.acknowledgeEntry",
						payload: {},
					}),
			);
			await expect(
				fixture.requestFn({
					op: "game.acknowledgeEntry",
					payload: {},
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
				preferences: {
					simpleMode: false,
					cheats: false,
				},
				simulation: {
					mode: "automatic",
					speedUpMultiplier: 25,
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
