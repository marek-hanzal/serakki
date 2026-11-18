import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { Effect, Exit, Scope } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

const scopes: Scope.Closeable[] = [];
const releases: Array<() => void> = [];
afterEach(async () => {
	for (const releaseFn of releases.splice(0)) releaseFn();
	for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void));
	vi.unstubAllGlobals();
});
const gateFn = () => {
	let resolveFn: () => void = () => undefined;
	const promise = new Promise<void>((resolve) => {
		resolveFn = resolve;
	});
	releases.push(resolveFn);
	return {
		promise,
		resolveFn,
	};
};
const fixtureFn = async (
	props: Partial<Pick<createGameWorkerClientFx.Props, "saveFn" | "diagnosticsFn">> & {
		holdViews?: () => boolean;
		corruptNextView?: () => boolean;
		holdMutationReplies?: () => boolean;
		rejectNextViewSelection?: () => boolean;
	} = {},
) => {
	const scope = Effect.runSync(Scope.make());
	scopes.push(scope);
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
	);
	class InterceptingWorker extends transport.Worker {
		constructor(url: string | URL, options?: WorkerOptions) {
			super(url, options);
			this.addEventListener("message", (event) => {
				if (!(event instanceof MessageEvent)) throw new Error("Expected a Worker message.");
				const message = GameWorkerProtocolSchema.parse(event.data);
				if (message.kind === "reply" && message.outcome.kind === "ok") {
					if (
						message.outcome.result.op === "cheat.setSpeedUp" &&
						props.holdMutationReplies?.()
					)
						event.stopImmediatePropagation();
					if (
						message.outcome.result.op === "view.set" &&
						props.rejectNextViewSelection?.()
					) {
						event.stopImmediatePropagation();
						this.dispatchEvent(
							new MessageEvent("message", {
								data: {
									...message,
									outcome: {
										kind: "error",
										error: {
											code: "internal-failure",
											message: "Projection acquisition failed",
										},
									},
								},
							}),
						);
					}
				}
				if (message.kind !== "view") return;
				if (props.holdViews?.()) event.stopImmediatePropagation();
				else if (props.corruptNextView?.() && message.frame.mode === "update") {
					event.stopImmediatePropagation();
					this.dispatchEvent(
						new MessageEvent("message", {
							data: {
								...message,
								frame: {
									...message.frame,
									basePublicationId: 999_999,
								},
							},
						}),
					);
				}
			});
		}
	}
	vi.stubGlobal("Worker", InterceptingWorker);
	const client = await Effect.runPromise(
		createGameWorkerClientFx({
			sessionId: crypto.randomUUID(),
			open: {
				config: compileGameConfigFn(createJobTestConfig()),
				initial: {
					kind: "new",
				},
				preferences: {
					simpleMode: false,
					cheats: true,
				},
				simulation: {
					mode: "manual",
					speedUpMultiplier: 25,
				},
				persistence:
					props.saveFn === undefined
						? {
								kind: "none",
							}
						: {
								kind: "host",
								autosaveIntervalMs: 300_000,
							},
				diagnostics: {
					projectId: "test",
					projectRevision: 1,
				},
			},
			...props,
		}).pipe(Scope.provide(scope)),
	);
	await client.requestFn({
		op: "session.activate",
		payload: {},
	});
	client.observeBoardFn();
	await vi.waitFor(() => expect(client.getViewFn().view.board).not.toBeNull());
	const worker = transport.workers[0];
	if (worker === undefined) throw new Error("Missing transport.");
	return {
		client,
		worker,
	};
};

const nextControlReplyFn = (worker: EventTarget, op: "view.set" | "playback.set") =>
	new Promise<void>((resolveFn) => {
		// Register after the client so the next intent runs just after its ACK continuation.
		const receiveFn = (event: Event) => {
			if (!(event instanceof MessageEvent)) return;
			const message = GameWorkerProtocolSchema.parse(event.data);
			if (
				message.kind !== "reply" ||
				message.outcome.kind !== "ok" ||
				message.outcome.result.op !== op
			)
				return;
			worker.removeEventListener("message", receiveFn);
			resolveFn();
		};
		worker.addEventListener("message", receiveFn);
	});

it("keeps loading paused until the last exact scene holder retires", async () => {
	const { client } = await fixtureFn();
	await client.setSimulationModeFn("automatic");
	await client.setPauseReasonFn("board", false);
	const oldScene = {},
		newScene = {};
	await client.setPauseReasonFn("loading", true, oldScene);
	await client.setPauseReasonFn("loading", true, newScene);
	await client.setPauseReasonFn("loading", false, oldScene);
	await client.setPauseReasonFn("loading", false, oldScene);
	expect(client.getStatusFn().playback.running).toBe(false);
	await client.setPauseReasonFn("loading", false, newScene);
	expect(client.getStatusFn().playback.running).toBe(true);
});

it("settles a menu pause requested while the previous playback reply drains", async () => {
	const { client, worker } = await fixtureFn();
	await client.setPauseReasonFn("board", false);
	const pause = nextControlReplyFn(worker, "playback.set").then(() =>
		client.setPauseReasonFn("menu", true),
	);
	await Promise.all([
		client.setSimulationModeFn("automatic"),
		pause,
	]);
	expect(client.getStatusFn().playback).toMatchObject({
		mode: "automatic",
		paused: true,
		running: false,
	});
});

it("publishes an Item Detail opened while the previous Board selection reply drains", async () => {
	const { client, worker } = await fixtureFn();
	const { currentSpace } = client.getStatusFn();
	const { itemId } = await client.requestFn({
		op: "cheat.spawnItem",
		payload: {
			itemUid: U.water,
			origin: {
				space: currentSpace,
				position: {
					x: 0,
					y: 0,
				},
			},
		},
	});
	const opened = nextControlReplyFn(worker, "view.set").then(() =>
		client.observeDetailFn({
			kind: "instance",
			itemId,
		}),
	);
	client.observeBoardFn();
	const watch = await opened;
	await vi.waitFor(() => expect(client.getViewFn().view.detail?.watchId).toBe(watch.watchId));
	expect((await watch.ready).target).toMatchObject({
		kind: "live",
		itemId,
	});
});

it("bounds a burst of 1000 UI mutations before transport and resolves accepted commands against applied projections", async () => {
	const { client, worker } = await fixtureFn();
	const replies = await Promise.allSettled(
		Array.from(
			{
				length: 1000,
			},
			(_, index) =>
				client.requestFn({
					op: "cheat.setSpeedUp",
					payload: {
						enabled: index % 2 === 1,
					},
				}),
		),
	);
	expect(replies.filter((reply) => reply.status === "fulfilled")).toHaveLength(64);
	expect(
		replies.filter(
			(reply) => reply.status === "rejected" && reply.reason.code === "too-many-requests",
		),
	).toHaveLength(936);
	expect(
		worker.toWorker
			.map((message) => GameWorkerProtocolSchema.parse(message))
			.filter(
				(message) =>
					message.kind === "request" && message.operation.op === "cheat.setSpeedUp",
			),
	).toHaveLength(64);
	expect(client.getViewFn().session.cheats.speedUpGameplay).toBe(true);
	expect(client.getViewFn().throughSequence).toBeGreaterThan(0);
});

it("acknowledges the applied cache before notifying status or view consumers", async () => {
	const { client, worker } = await fixtureFn();
	const acknowledged: boolean[] = [];
	const readCreditFn = () => {
		const publicationId = client.getViewFn().publicationId;
		acknowledged.push(
			worker.toWorker.some((message) => {
				const value = GameWorkerProtocolSchema.parse(message);
				return value.kind === "view-ack" && value.publicationId === publicationId;
			}),
		);
	};
	const stopStatusFn = client.subscribeStatusFn(readCreditFn);
	const stopViewFn = client.subscribeViewFn(readCreditFn);
	await client.requestFn({
		op: "cheat.setSpeedUp",
		payload: {
			enabled: true,
		},
	});
	stopStatusFn();
	stopViewFn();
	expect(acknowledged.length).toBeGreaterThan(0);
	expect(acknowledged.every(Boolean)).toBe(true);
});

it("counts unobserved successful commands against the limit and closes without waiting for a withheld frame ACK", async () => {
	let hold = false;
	const { client, worker } = await fixtureFn({
		holdViews: () => hold,
	});
	hold = true;
	const requests = Array.from(
		{
			length: 64,
		},
		(_, index) =>
			client.requestFn({
				op: "cheat.setSpeedUp",
				payload: {
					enabled: index % 2 === 0,
				},
			}),
	);
	await vi.waitFor(() =>
		expect(
			worker.toHost.filter(
				(message) =>
					message.kind === "reply" &&
					message.outcome.kind === "ok" &&
					message.outcome.result.op === "cheat.setSpeedUp",
			),
		).toHaveLength(64),
	);
	await expect(
		client.requestFn({
			op: "cheat.setSpeedUp",
			payload: {
				enabled: false,
			},
		}),
	).rejects.toMatchObject({
		code: "too-many-requests",
	});
	await client.closeFn("discard");
	expect(await Promise.all(requests)).toHaveLength(64);
	expect(worker.terminated).toBe(true);
});

it("cancels a queued mutation behind a protected host save without cancelling the save", async () => {
	const admitted = gateFn();
	const writing = gateFn();
	const { client } = await fixtureFn({
		saveFn: async (request) => {
			admitted.resolveFn();
			await writing.promise;
			return {
				writeId: "save",
				slot: request.slot,
				savedAtUnixMs: 0,
			};
		},
	});
	const save = client.requestFn({
		op: "save.flush",
		payload: {},
	});
	await admitted.promise;
	const controller = new AbortController();
	const command = client.requestFn(
		{
			op: "cheat.setSpeedUp",
			payload: {
				enabled: true,
			},
		},
		controller.signal,
	);
	controller.abort();
	await expect(command).rejects.toMatchObject({
		code: "cancelled",
	});
	writing.resolveFn();
	await expect(save).resolves.toMatchObject({
		status: "written",
	});
	expect(client.getStatusFn().cheats.speedUpGameplay).toBe(false);
});

it("drains an accepted host write after the Worker transport dies before allowing discard to finish", async () => {
	const admitted = gateFn();
	const writing = gateFn();
	const { client, worker } = await fixtureFn({
		saveFn: async (request) => {
			admitted.resolveFn();
			await writing.promise;
			return {
				writeId: "save",
				slot: request.slot,
				savedAtUnixMs: 0,
			};
		},
	});
	const save = client.requestFn({
		op: "save.flush",
		payload: {},
	});
	const failed = expect(save).rejects.toMatchObject({
		code: "outcome-unknown",
	});
	await admitted.promise;
	worker.dispatchEvent(
		new MessageEvent("messageerror", {
			data: "broken clone",
		}),
	);
	await failed;
	expect(client.getFatalErrorFn()).toMatchObject({
		code: "invalid-message",
	});
	let closed = false;
	const close = client.closeFn("discard").then(() => {
		closed = true;
	});
	await Promise.resolve();
	await Promise.resolve();
	expect(closed).toBe(false);
	expect(worker.terminated).toBe(true);
	writing.resolveFn();
	await close;
	expect(closed).toBe(true);
});

it("requests a fresh snapshot after a corrupt delta without acknowledging the rejected publication", async () => {
	let corrupt = false;
	const { client, worker } = await fixtureFn({
		corruptNextView: () => {
			const value = corrupt;
			corrupt = false;
			return value;
		},
	});
	corrupt = true;
	await client.requestFn({
		op: "cheat.setSpeedUp",
		payload: {
			enabled: true,
		},
	});
	const sent = worker.toWorker.map((message) => GameWorkerProtocolSchema.parse(message));
	const resync = sent.find((message) => message.kind === "view-resync");
	if (resync?.kind !== "view-resync") throw new Error("Missing resync request.");
	expect(
		sent.some(
			(message) =>
				message.kind === "view-ack" && message.publicationId === resync.failedPublicationId,
		),
	).toBe(false);
	expect(client.getViewFn().session.cheats.speedUpGameplay).toBe(true);
	expect(client.getViewFn().presentation).toBe("reset");
});

it("drains accepted storage when transport dies during an already pending close", async () => {
	const admitted = gateFn();
	const writing = gateFn();
	const { client, worker } = await fixtureFn({
		saveFn: async (request) => {
			admitted.resolveFn();
			await writing.promise;
			return {
				writeId: "save",
				slot: request.slot,
				savedAtUnixMs: 0,
			};
		},
	});
	const save = client.requestFn({
		op: "save.flush",
		payload: {},
	});
	const failedSave = expect(save).rejects.toMatchObject({
		code: "outcome-unknown",
	});
	await admitted.promise;
	let settled = false;
	const close = client.closeFn("discard").then(
		() => {
			settled = true;
			return null;
		},
		(error: unknown) => {
			settled = true;
			return error;
		},
	);
	worker.dispatchEvent(
		new MessageEvent("messageerror", {
			data: "lost close receipt",
		}),
	);
	await failedSave;
	await Promise.resolve();
	await Promise.resolve();
	expect(settled).toBe(false);
	writing.resolveFn();
	expect(await close).toMatchObject({
		code: "outcome-unknown",
	});
	expect(settled).toBe(true);
});

it("terminates after a failed discard dispatch and preserves the failure receipt", async () => {
	const { client, worker } = await fixtureFn();
	const post = vi.spyOn(worker, "postMessage").mockImplementation(() => {
		throw new Error("Cannot post the close request");
	});
	const failure = {
		code: "invalid-message",
		message: "Cannot post the close request",
	};

	await expect(client.closeFn("flush")).rejects.toMatchObject(failure);
	expect(worker.terminated).toBe(false);
	await expect(client.closeFn("discard")).rejects.toMatchObject(failure);
	expect(worker.terminated).toBe(true);
	expect(client.getStatusFn().lifecycle).toBe("closed");
	await client.closeFn("discard");
	expect(post).toHaveBeenCalledTimes(2);
});

it("reports an unknown outcome when a committed command loses its reply", async () => {
	const { client, worker } = await fixtureFn({
		holdMutationReplies: () => true,
	});
	const command = client.requestFn({
		op: "cheat.setSpeedUp",
		payload: {
			enabled: true,
		},
	});
	const failed = expect(command).rejects.toMatchObject({
		code: "outcome-unknown",
	});
	await vi.waitFor(() => expect(client.getViewFn().session.cheats.speedUpGameplay).toBe(true));
	worker.dispatchEvent(
		new MessageEvent("messageerror", {
			data: "lost reply",
		}),
	);
	await failed;
	expect(client.getFatalErrorFn()).toMatchObject({
		code: "invalid-message",
	});
	await client.closeFn("discard");
});

it("rejects a valid reply for another operation before settling the pending command", async () => {
	const { client, worker } = await fixtureFn({
		holdMutationReplies: () => true,
	});
	const command = client.requestFn({
		op: "cheat.setSpeedUp",
		payload: {
			enabled: true,
		},
	});
	const failed = expect(command).rejects.toMatchObject({
		code: "outcome-unknown",
	});
	const reply = await vi.waitFor(() => {
		const reply = worker.toHost.find(
			(message) =>
				message.kind === "reply" &&
				message.outcome.kind === "ok" &&
				message.outcome.result.op === "cheat.setSpeedUp",
		);
		if (reply?.kind !== "reply") throw new Error("Expected the held command reply.");
		return reply;
	});
	worker.dispatchEvent(
		new MessageEvent("message", {
			data: {
				...reply,
				outcome: {
					kind: "ok",
					result: {
						op: "game.acknowledgeEntry",
						value: {
							changed: true,
						},
					},
				},
			} satisfies GameWorkerProtocolSchema.Type,
		}),
	);
	await failed;
	expect(client.getFatalErrorFn()).toMatchObject({
		code: "invalid-message",
	});
	expect(worker.terminated).toBe(true);
});

it("freezes the actual Worker when acquiring a new projection fails", async () => {
	let reject = false;
	const { client, worker } = await fixtureFn({
		rejectNextViewSelection: () => {
			const result = reject;
			reject = false;
			return result;
		},
	});
	reject = true;
	client.observeBoardFn();
	await vi.waitFor(() =>
		expect(
			worker.toHost.some(
				(message) => message.kind === "status" && message.control.lifecycle === "frozen",
			),
		).toBe(true),
	);
	expect(
		worker.toWorker
			.map((message) => GameWorkerProtocolSchema.parse(message))
			.filter(
				(message) => message.kind === "request" && message.operation.op === "session.fail",
			),
	).toHaveLength(1);
	expect(client.getFatalErrorFn()?.message).toContain("Projection acquisition failed");
});

it("coalesces 1000 interaction targets and clears pending preview before an explicit final drop", async () => {
	const { client, worker } = await fixtureFn();
	for (let targetRevision = 1; targetRevision <= 1000; targetRevision++)
		client.setInteractionTargetFn({
			interactionId: 1,
			targetRevision,
			target: null,
		});
	await expect(
		client.requestFn({
			op: "interaction.execute",
			payload: {
				kind: "active",
				interactionId: 1,
				target: {
					kind: "slot",
					location: {
						space: client.getStatusFn().currentSpace,
						position: {
							x: 0,
							y: 0,
						},
					},
					occupant: null,
				},
			},
		}),
	).rejects.toMatchObject({
		code: "interaction-retired",
	});
	await new Promise((resolve) => setTimeout(resolve, 45));
	const sent = worker.toWorker.map((message) => GameWorkerProtocolSchema.parse(message));
	expect(sent.filter((message) => message.kind === "interaction-target")).toHaveLength(1);
});

it("delivers terminal evidence once and joins the archive write before closing", async () => {
	const archived = gateFn();
	const archive = gateFn();
	const captures = vi.fn();
	const { client, worker } = await fixtureFn({
		diagnosticsFn: async (capture) => {
			captures(capture);
			archived.resolveFn();
			await archive.promise;
		},
	});
	client.failStopFn("presentation", new Error("Renderer failed"));
	await archived.promise;
	let closed = false;
	const close = client.closeFn("discard").then(() => {
		closed = true;
	});
	await vi.waitFor(() =>
		expect(
			worker.toHost.some(
				(message) =>
					message.kind === "reply" &&
					message.outcome.kind === "ok" &&
					message.outcome.result.op === "session.close",
			),
		).toBe(true),
	);
	expect(closed).toBe(false);
	archive.resolveFn();
	await close;
	expect(captures).toHaveBeenCalledOnce();
	expect(captures.mock.calls[0]?.[0].text.failure).toContain("Renderer failed");
});
