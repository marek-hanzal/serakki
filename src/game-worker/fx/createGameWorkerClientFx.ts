import { GameWorkerPerformancePort } from "~/game-performance/context/GameWorkerPerformancePort";
import { GameWorkerShadowPort } from "~/game-worker-shadow/context/GameWorkerShadowPort";
import { Effect } from "effect";
import { isMatching, match } from "ts-pattern";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import { GameWorkerLimits } from "~/game-worker/constant/GameWorkerLimits";
import { normalizeGameWorkerErrorFn } from "~/game-worker/fn/normalizeGameWorkerErrorFn";
import { applyGameViewFrameFn } from "~/game-worker/fn/applyGameViewFrameFn";

export namespace createGameWorkerClientFx {
	export interface Props {
		readonly diagnosticsFn?: (
			capture: GameWorkerProtocolSchema.DiagnosticCapture,
		) => Promise<void>;
		readonly sessionId: string;
		readonly open: GameWorkerProtocolSchema.Open;
		readonly saveFn?: (
			request: GameWorkerProtocolSchema.HostSave,
		) => Promise<Readonly<GameWorkerProtocolSchema.HostSaveReceipt>>;
	}
}

interface PendingReply {
	result: GameWorkerProtocolSchema.Result;
	sequence: number;
}

interface PendingRequest {
	readonly op: GameWorkerProtocolSchema.Operation["op"];
	readonly resolveFn: (reply: PendingReply) => void;
	readonly rejectFn: (error: GameWorkerErrorSchema.Type) => void;
	readonly detachFn: () => void;
}

const isControlFn = (op: GameWorkerProtocolSchema.Operation["op"]) =>
	match(op)
		.with(
			"session.open",
			"session.activate",
			"session.close",
			"session.fail",
			"request.cancel",
			"playback.set",
			"view.set",
			"interaction.cancel",
			() => true,
		)
		.otherwise(() => false);
const needsObservationFn = (op: GameWorkerProtocolSchema.Operation["op"]) =>
	!isControlFn(op) &&
	!match(op)
		.with(
			// Installed retirement joins this canonical receipt before it can close presentation.
			"game.acknowledgeEntry",
			"save.flush",
			"save.manual",
			"board.read",
			"studio.instances",
			"studio.productionStatus",
			"studio.inspectState",
			"save.validate",
			"studio.boardText",
			() => true,
		)
		.otherwise(() => false);

/** One host owner for request settlement, projection backpressure and the lifetime of accepted storage writes. */
export const createGameWorkerClientFx = Effect.fn("createGameWorkerClientFx")(function* ({
	sessionId,
	open,
	saveFn,
	diagnosticsFn,
}: createGameWorkerClientFx.Props) {
	const attachShadowFn = yield* GameWorkerShadowPort;
	const attachPerformanceFx = yield* GameWorkerPerformancePort;
	const transport = yield* Effect.sync(
		() =>
			new Worker(new URL("../worker/gameEngine.worker.ts", import.meta.url), {
				type: "module",
				name: "Serakki Engine " + sessionId,
			}),
	);
	attachShadowFn?.(transport);
	const header = {
		protocol: 1 as const,
		sessionId,
	};
	let active = true;
	let disposed = false;
	let closing = false;
	let ordinaryWaiters = 0;
	let nextRequestId = 0;
	let nextInteractionId = 0;
	let nextWatchId = 0;
	let viewRevision = 0;
	let boardOwner = 0;
	let observedBoardOwner: number | null = null;
	let desiredView: GameWorkerProtocolSchema.ViewSelection = {
		viewRevision: 0,
		boardObservationRevision: null,
		detail: null,
	};
	let sentViewRevision = 0;
	let viewPump: Promise<void> | null = null;
	let mode = open.simulation.mode;
	let playbackRevision = 0;
	let sentPlaybackRevision = 0;
	let playbackPump: Promise<void> | null = null;
	const defaultPauseOwner = {};
	const pauseReasons = new Map<GameWorkerClient.PauseReason, Set<object>>([
		[
			"board",
			new Set([
				defaultPauseOwner,
			]),
		],
	]);
	let limits: GameWorkerProtocolSchema.Limits = GameWorkerLimits;
	let view: GameWorkerClient.View | undefined;
	let status: GameWorkerProtocolSchema.Session | undefined;
	let control: GameWorkerProtocolSchema.Control | undefined;
	let fatal: GameWorkerErrorSchema.Type | null = null;
	let closeAttempt: Promise<void> | null = null;
	let lastHostRequestId = -1;
	let pendingInteractionTarget: GameWorkerProtocolSchema.InteractionTarget | null = null;
	let interactionTargetTimer: ReturnType<typeof setTimeout> | undefined;
	let interactionTargetSentAt = -Infinity;
	const pending = new Map<number, PendingRequest>();
	const viewListeners = new Set<() => void>();
	const statusListeners = new Set<() => void>();
	const fatalListeners = new Set<() => void>();
	const hostWrites = new Set<Promise<void>>();
	const diagnosticWrites = new Set<Promise<void>>();
	let diagnosticReceived = false;
	const observers = new Set<{
		sequence: number;
		resolveFn: () => void;
	}>();
	let detailWatch: {
		watchId: number;
		resolveFn: (detail: GameViewSchema.Detail) => void;
		rejectFn: (error: GameWorkerErrorSchema.Type) => void;
	} | null = null;

	const postFn = (message: GameWorkerProtocolSchema.Type) => {
		if (active) transport.postMessage(message);
	};
	const clearInteractionTargetFn = () => {
		if (interactionTargetTimer !== undefined) clearTimeout(interactionTargetTimer);
		interactionTargetTimer = undefined;
		pendingInteractionTarget = null;
	};
	const flushInteractionTargetFn = () => {
		interactionTargetTimer = undefined;
		if (!active || pendingInteractionTarget === null) return;
		const payload = pendingInteractionTarget;
		pendingInteractionTarget = null;
		interactionTargetSentAt = performance.now();
		postFn({
			...header,
			kind: "interaction-target",
			payload,
		});
	};
	const setInteractionTargetFn = (payload: GameWorkerProtocolSchema.InteractionTarget) => {
		if (!active || disposed) return;
		if (
			pendingInteractionTarget?.interactionId === payload.interactionId &&
			pendingInteractionTarget.targetRevision >= payload.targetRevision
		)
			return;
		pendingInteractionTarget = payload;
		const remainingMs = 1000 / limits.maxViewHz - (performance.now() - interactionTargetSentAt);
		if (remainingMs <= 0) flushInteractionTargetFn();
		else interactionTargetTimer ??= setTimeout(flushInteractionTargetFn, remainingMs);
	};
	const retireObserversFn = () => {
		for (const observer of observers) observer.resolveFn();
		observers.clear();
		if (detailWatch !== null) {
			detailWatch.rejectFn({
				code: "retired-view",
				message: "The observed Item Detail has retired.",
			});
			detailWatch = null;
		}
	};
	const publishFatalFn = (error: GameWorkerErrorSchema.Type) => {
		if (fatal !== null || disposed) return;
		fatal = error;
		if (status !== undefined)
			status = {
				...status,
				lifecycle: "frozen",
				playback: {
					...status.playback,
					running: false,
				},
			};
		retireObserversFn();
		for (const listenerFn of [
			...fatalListeners,
			...statusListeners,
		]) {
			try {
				listenerFn();
			} catch {
				/* The first failure already owns this session. */
			}
		}
	};
	const notifyFn = (listeners: Set<() => void>) => {
		for (const listenerFn of [
			...listeners,
		]) {
			try {
				listenerFn();
			} catch (cause) {
				failStopFn("presentation", cause);
			}
		}
	};
	const loseTransportFn = (cause: unknown) => {
		if (!active) return;
		active = false;
		transport.terminate();
		clearInteractionTargetFn();
		const error = normalizeGameWorkerErrorFn(cause, "outcome-unknown");
		publishFatalFn(error);
		const unresolved: GameWorkerErrorSchema.Type = {
			code: "outcome-unknown",
			message: `Worker transport failed before the request settled: ${error.message}`,
		};
		for (const request of pending.values()) {
			request.detachFn();
			request.rejectFn(unresolved);
		}
		pending.clear();
	};
	const waitForSequenceFn = (sequence: number): Promise<void> => {
		if (view !== undefined && view.throughSequence >= sequence) return Promise.resolve();
		if (
			// biome-ignore lint/plugin/review-long-condition: A presentation request retires if the client loses admission or the worker independently reports a terminal lifecycle.
			!active ||
			closing ||
			fatal !== null ||
			status?.lifecycle === "closing" ||
			status?.lifecycle === "closed"
		)
			return Promise.resolve();
		return new Promise<void>((resolveFn) => {
			observers.add({
				sequence,
				resolveFn,
			});
		});
	};
	const rawRequestFn = (
		operation: GameWorkerProtocolSchema.Operation,
		signal?: AbortSignal,
	): Promise<PendingReply> => {
		if (!active || disposed)
			return Promise.reject({
				code: "outcome-unknown",
				message: "The engine Worker transport is closed.",
			} satisfies GameWorkerErrorSchema.Type);
		if (signal?.aborted)
			return Promise.reject({
				code: "cancelled",
				message: "Request was cancelled before dispatch.",
			} satisfies GameWorkerErrorSchema.Type);
		if (closing && !isControlFn(operation.op))
			return Promise.reject({
				code: "closing",
				message: "The engine session is closing.",
			} satisfies GameWorkerErrorSchema.Type);
		const requestId = ++nextRequestId;
		return new Promise((resolveFn, rejectFn) => {
			const onAbortFn = () => {
				// Only the Worker knows whether cancellation preceded its atomic commit boundary.
				void rawRequestFn({
					op: "request.cancel",
					payload: {
						targetRequestId: requestId,
					},
				}).catch(() => undefined);
			};
			const detachFn = () => signal?.removeEventListener("abort", onAbortFn);
			pending.set(requestId, {
				op: operation.op,
				resolveFn,
				rejectFn,
				detachFn,
			});
			signal?.addEventListener("abort", onAbortFn, {
				once: true,
			});
			try {
				postFn({
					...header,
					kind: "request",
					requestId,
					operation,
				});
			} catch (cause) {
				detachFn();
				pending.delete(requestId);
				rejectFn(normalizeGameWorkerErrorFn(cause, "invalid-message"));
			}
		});
	};
	const failStopFn: GameWorkerClient["failStopFn"] = (source, cause) => {
		if (fatal !== null || disposed) return;
		const error = normalizeGameWorkerErrorFn(
			cause,
			source === "presentation" ? "presentation-failed" : "internal-failure",
		);
		void rawRequestFn({
			op: "session.fail",
			payload: {
				source,
				message: error.message,
			},
		}).catch(() => undefined);
		publishFatalFn(error);
	};
	const requestFn = async <Operation extends GameWorkerProtocolSchema.Operation>(
		operation: Operation,
		signal?: AbortSignal,
	): Promise<GameWorkerProtocolSchema.Value<Operation["op"]>> => {
		const ordinary = !isControlFn(operation.op);
		const completedInteractionId = match<GameWorkerProtocolSchema.Operation>(operation)
			.with(
				{
					op: "interaction.execute",
				},
				({ payload }) =>
					match(payload)
						.with(
							{
								kind: "active",
							},
							({ interactionId }) => interactionId,
						)
						.otherwise(() => null),
			)
			.with(
				{
					op: "interaction.cancel",
				},
				({ payload }) => payload.interactionId,
			)
			.otherwise(() => null);
		let admitted = false;
		try {
			if (
				completedInteractionId !== null &&
				pendingInteractionTarget?.interactionId === completedInteractionId
			)
				clearInteractionTargetFn();
			if (ordinary && ordinaryWaiters >= limits.maxPendingRequests)
				throw {
					code: "too-many-requests",
					message: "The engine request limit is reached.",
				} satisfies GameWorkerErrorSchema.Type;
			if (ordinary) {
				ordinaryWaiters += 1;
				admitted = true;
			}
			const reply = await rawRequestFn(operation, signal);
			if (needsObservationFn(operation.op)) await waitForSequenceFn(reply.sequence);
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: Receipt admission validated the strict result union and matched its op to this exact pending request before resolving the Promise.
			return reply.result.value as GameWorkerProtocolSchema.Value<Operation["op"]>;
		} catch (cause) {
			if (operation.op === "interaction.execute" && completedInteractionId !== null) {
				// Terminal intent can fail before transport. Exact cleanup bypasses ordinary admission
				// and cannot cancel a successor, undo a protected commit or replay the mutation.
				await requestFn({
					op: "interaction.cancel",
					payload: {
						interactionId: completedInteractionId,
					},
				}).catch(() => undefined);
			}
			throw cause;
		} finally {
			if (admitted) ordinaryWaiters -= 1;
		}
	};
	const applyControlFn = (next: GameWorkerProtocolSchema.Control) => {
		if (control !== undefined && next.statusRevision < control.statusRevision) return;
		control = next;
		if (status !== undefined) {
			status = {
				...status,
				...next,
			};
			if (fatal !== null && next.lifecycle !== "closed" && next.lifecycle !== "closing")
				status = {
					...status,
					lifecycle: "frozen",
					playback: {
						...status.playback,
						running: false,
					},
				};
		}
		if (
			next.lifecycle === "closing" ||
			next.lifecycle === "closed" ||
			next.lifecycle === "frozen"
		)
			retireObserversFn();
	};
	const acceptFrameFn = (frame: GameWorkerProtocolSchema.Frame) => {
		if (view !== undefined && frame.publicationId <= view.publicationId) return;
		const previous = view ?? {
			publicationId: 0,
			viewRevision: 0,
			throughSequence: 0,
			simulationStep: 0,
			session: frame.session,
			presentation: "reset" as const,
			liveCurrentSpaceChanged: null,
			view: {
				board: null,
				detail: null,
				interaction: null,
				hints: [],
			},
		};
		const applied = applyGameViewFrameFn({
			previous,
			frame,
		});
		if (
			isMatching(
				{
					kind: "resync",
				},
				applied,
			)
		) {
			postFn({
				...header,
				kind: "view-resync",
				failedPublicationId: applied.failedPublicationId,
			});
			return;
		}
		view = applied.value;
		status = frame.session;
		applyControlFn(
			control !== undefined && control.statusRevision > frame.session.statusRevision
				? control
				: frame.session,
		);
		const detail = view.view.detail;
		if (detailWatch !== null && detail !== null && detail.watchId === detailWatch.watchId)
			detailWatch.resolveFn(detail);
		for (const observer of [
			...observers,
		]) {
			if (view.throughSequence < observer.sequence) continue;
			observers.delete(observer);
			observer.resolveFn();
		}
		// The protocol cache is complete before ACK; display listeners cannot hold its credit hostage.
		postFn({
			...header,
			kind: "view-ack",
			publicationId: frame.publicationId,
		});
		notifyFn(statusListeners);
		notifyFn(viewListeners);
	};
	const acceptHostWriteFn = (
		message: Extract<
			GameWorkerProtocolSchema.Type,
			{
				kind: "host-request";
			}
		>,
	) => {
		if (message.hostRequestId <= lastHostRequestId) {
			postFn({
				...header,
				kind: "host-reply",
				hostRequestId: message.hostRequestId,
				outcome: {
					kind: "error",
					error: {
						code: "duplicate-request",
						message: "Storage request ID has already been admitted.",
					},
				},
			});
			return;
		}
		lastHostRequestId = message.hostRequestId;
		const earlier = [
			...hostWrites,
		];
		const write = Promise.allSettled(earlier).then(async () => {
			try {
				if (saveFn === undefined)
					throw {
						code: "unsupported-operation",
						message: "This session has no host save capability.",
					} satisfies GameWorkerErrorSchema.Type;
				const receipt = await saveFn(message.payload);
				postFn({
					...header,
					kind: "host-reply",
					hostRequestId: message.hostRequestId,
					outcome: {
						kind: "ok",
						receipt,
					},
				});
			} catch (cause) {
				postFn({
					...header,
					kind: "host-reply",
					hostRequestId: message.hostRequestId,
					outcome: {
						kind: "error",
						error: normalizeGameWorkerErrorFn(cause, "save-failed"),
					},
				});
			}
		});
		hostWrites.add(write);
		void write.then(
			() => hostWrites.delete(write),
			(cause: unknown) => {
				hostWrites.delete(write);
				loseTransportFn(cause);
			},
		);
	};
	const acceptDiagnosticsFn = (capture: GameWorkerProtocolSchema.DiagnosticCapture) => {
		if (diagnosticReceived || diagnosticsFn === undefined) return;
		diagnosticReceived = true;
		// Terminal evidence is admitted before close ACK on this ordered port and outlives Worker termination.
		const writing = Promise.resolve()
			.then(() => diagnosticsFn(capture))
			.catch(() => undefined);
		diagnosticWrites.add(writing);
		void writing.then(() => diagnosticWrites.delete(writing));
	};
	const onMessageFn = (event: MessageEvent<unknown>) => {
		if (!active) return;
		const parsed = GameWorkerProtocolSchema.safeParse(event.data);
		if (!parsed.success) {
			loseTransportFn({
				code: "invalid-message",
				message: "Worker sent a message outside the admitted protocol.",
			});
			return;
		}
		const message = parsed.data;
		if (message.sessionId !== sessionId) return;
		match(message)
			.with(
				{
					kind: "reply",
				},
				(reply) => {
					const request = pending.get(reply.requestId);
					if (request === undefined) return;
					pending.delete(reply.requestId);
					request.detachFn();
					match(reply.outcome)
						.with(
							{
								kind: "error",
							},
							({ error }) => request.rejectFn(error),
						)
						.with(
							{
								kind: "ok",
							},
							({ result }) => {
								if (result.op !== request.op) {
									const error: GameWorkerErrorSchema.Type = {
										code: "invalid-message",
										message: "Worker reply has the wrong operation.",
									};
									request.rejectFn({
										code: "outcome-unknown",
										message: error.message,
									});
									loseTransportFn(error);
								} else
									request.resolveFn({
										result,
										sequence: reply.settledThroughSequence,
									});
							},
						)
						.exhaustive();
				},
			)
			.with(
				{
					kind: "view",
				},
				({ frame }) => acceptFrameFn(frame),
			)
			.with(
				{
					kind: "status",
				},
				({ control: next, error }) => {
					applyControlFn(next);
					if (error !== undefined) publishFatalFn(error);
					notifyFn(statusListeners);
				},
			)
			.with(
				{
					kind: "diagnostics",
				},
				({ capture }) => acceptDiagnosticsFn(capture),
			)
			.with(
				{
					kind: "host-request",
				},
				acceptHostWriteFn,
			)
			.otherwise(() =>
				loseTransportFn({
					code: "invalid-message",
					message: "Worker sent a host-only protocol message.",
				}),
			);
	};
	const onErrorFn = (event: ErrorEvent) =>
		loseTransportFn({
			code: "outcome-unknown",
			message: event.message || "Engine Worker failed.",
		});
	const onMessageErrorFn = () =>
		loseTransportFn({
			code: "invalid-message",
			message: "Engine Worker message could not be cloned.",
		});
	transport.addEventListener("message", onMessageFn);
	transport.addEventListener("error", onErrorFn);
	transport.addEventListener("messageerror", onMessageErrorFn);

	const pumpViewFn = () => {
		if (viewPump !== null) return viewPump;
		if (!active || sentViewRevision >= desiredView.viewRevision) return Promise.resolve();
		viewPump = (async () => {
			try {
				while (active && sentViewRevision < desiredView.viewRevision) {
					const selection = desiredView;
					await rawRequestFn({
						op: "view.set",
						payload: selection,
					});
					sentViewRevision = selection.viewRevision;
				}
			} catch (cause) {
				if (detailWatch !== null) detailWatch.rejectFn(normalizeGameWorkerErrorFn(cause));
				if (status?.lifecycle === "active" || status?.lifecycle === "prepared")
					failStopFn("presentation", cause);
			} finally {
				// Release ownership in the same turn that checks the latest desired revision.
				viewPump = null;
			}
		})();
		return viewPump;
	};
	const updateViewFn = (
		selection: Omit<GameWorkerProtocolSchema.ViewSelection, "viewRevision">,
	) => {
		desiredView = {
			...selection,
			viewRevision: ++viewRevision,
		};
		void pumpViewFn();
	};
	const pumpPlaybackFn = () => {
		if (playbackPump !== null) return playbackPump;
		if (!active || sentPlaybackRevision >= playbackRevision) return Promise.resolve();
		playbackPump = (async () => {
			try {
				while (active && sentPlaybackRevision < playbackRevision) {
					const revision = playbackRevision;
					const reply = await rawRequestFn({
						op: "playback.set",
						payload: {
							playbackRevision: revision,
							mode,
							paused: mode === "manual" || pauseReasons.size > 0,
						},
					});
					// Loading adopts the last Tick that held the simulation gate before its pause ACK.
					if (pauseReasons.has("loading")) await waitForSequenceFn(reply.sequence);
					sentPlaybackRevision = revision;
				}
			} finally {
				// New callers must never join a drain that has already observed its last revision.
				playbackPump = null;
			}
		})();
		return playbackPump;
	};
	const setPauseReasonFn: GameWorkerClient["setPauseReasonFn"] = (
		reason,
		paused,
		owner = defaultPauseOwner,
	) => {
		const holders = pauseReasons.get(reason);
		if ((holders?.has(owner) ?? false) === paused) return playbackPump ?? Promise.resolve();
		if (paused) {
			if (holders === undefined)
				pauseReasons.set(
					reason,
					new Set([
						owner,
					]),
				);
			else holders.add(owner);
		} else {
			holders?.delete(owner);
			if (holders?.size === 0) pauseReasons.delete(reason);
		}
		playbackRevision += 1;
		return pumpPlaybackFn();
	};
	const closeFn: GameWorkerClient["closeFn"] = (save) => {
		if (disposed) return Promise.resolve();
		if (closeAttempt !== null) return closeAttempt;
		closing = true;
		clearInteractionTargetFn();
		retireObserversFn();
		closeAttempt = (async () => {
			let discardFailure:
				| {
						readonly cause: unknown;
				  }
				| undefined;
			try {
				if (active)
					await rawRequestFn({
						op: "session.close",
						payload: {
							save,
						},
					});
				else if (save === "flush")
					throw (
						fatal ?? {
							code: "outcome-unknown",
							message: "Cannot flush a terminated Worker.",
						}
					);
			} catch (cause) {
				// A failed flush may still be recovered by discard. Discard already owns terminal release.
				if (save === "flush") throw cause;
				active = false;
				discardFailure = {
					cause,
				};
			} finally {
				// Transport loss while close is in flight cannot let accepted host I/O outlive this boundary.
				await Promise.allSettled([
					...hostWrites,
					...diagnosticWrites,
				]);
			}
			active = false;
			disposed = true;
			transport.removeEventListener("message", onMessageFn);
			transport.removeEventListener("error", onErrorFn);
			transport.removeEventListener("messageerror", onMessageErrorFn);
			transport.terminate();
			for (const request of pending.values()) {
				request.detachFn();
				request.rejectFn({
					code: "closing",
					message: "The session has closed.",
				});
			}
			pending.clear();
			if (status !== undefined)
				status = {
					...status,
					lifecycle: "closed",
					playback: {
						...status.playback,
						running: false,
					},
				};
			notifyFn(statusListeners);
			viewListeners.clear();
			statusListeners.clear();
			fatalListeners.clear();
			if (discardFailure !== undefined) throw discardFailure.cause;
		})().finally(() => {
			closeAttempt = null;
		});
		return closeAttempt;
	};
	// Rollback retains accepted host I/O even if the Worker failed before acquisition completed.
	yield* Effect.addFinalizer(() => Effect.promise(() => closeFn("discard")));
	if (attachPerformanceFx !== undefined) yield* attachPerformanceFx(transport);
	const opened = yield* Effect.tryPromise({
		try: (signal) =>
			requestFn(
				{
					op: "session.open",
					payload: open,
				},
				signal,
			),
		catch: (cause) => normalizeGameWorkerErrorFn(cause),
	});
	limits = opened.limits;
	status ??= opened.session;
	control ??= opened.session;
	view ??= {
		publicationId: 0,
		viewRevision: 0,
		throughSequence: 0,
		simulationStep: 0,
		session: opened.session,
		presentation: "reset",
		liveCurrentSpaceChanged: null,
		view: {
			board: null,
			detail: null,
			interaction: null,
			hints: [],
		},
	};
	const getViewFn = () => {
		if (view === undefined) throw new Error("Game view was read before session acquisition.");
		return view;
	};
	const getStatusFn = () => {
		if (status === undefined)
			throw new Error("Game status was read before session acquisition.");
		return status;
	};
	return {
		sessionId,
		requestFn,
		getViewFn,
		getBoardObservationRevisionFn: () => desiredView.boardObservationRevision,
		getStatusFn,
		getFatalErrorFn: () => fatal,
		subscribeViewFn: (listenerFn) => {
			viewListeners.add(listenerFn);
			return () => {
				viewListeners.delete(listenerFn);
			};
		},
		subscribeStatusFn: (listenerFn) => {
			statusListeners.add(listenerFn);
			return () => {
				statusListeners.delete(listenerFn);
			};
		},
		subscribeFatalErrorFn: (listenerFn) => {
			fatalListeners.add(listenerFn);
			return () => {
				fatalListeners.delete(listenerFn);
			};
		},
		observeBoardFn: () => {
			const owner = ++boardOwner;
			observedBoardOwner = owner;
			updateViewFn({
				...desiredView,
				boardObservationRevision: viewRevision + 1,
			});
			return () => {
				if (observedBoardOwner !== owner) return;
				observedBoardOwner = null;
				updateViewFn({
					...desiredView,
					boardObservationRevision: null,
				});
				void setPauseReasonFn("board", true).catch(() => undefined);
			};
		},
		observeDetailFn: (target) => {
			if (detailWatch !== null)
				detailWatch.rejectFn({
					code: "retired-view",
					message: "A newer Item Detail replaced this watch.",
				});
			const watchId = ++nextWatchId;
			const ready = new Promise<GameViewSchema.Detail>((resolveFn, rejectFn) => {
				detailWatch = {
					watchId,
					resolveFn,
					rejectFn,
				};
			});
			// The owner still exposes rejection to its caller; retiring a never-awaited watch is not an unhandled task.
			void ready.catch(() => undefined);
			updateViewFn({
				...desiredView,
				detail: {
					watchId,
					target,
				},
			});
			return {
				watchId,
				ready,
				closeFn: () => {
					if (detailWatch?.watchId !== watchId) return;
					detailWatch.rejectFn({
						code: "retired-view",
						message: "Item Detail watch was closed.",
					});
					detailWatch = null;
					updateViewFn({
						...desiredView,
						detail: null,
					});
				},
			};
		},
		allocateInteractionIdFn: () => ++nextInteractionId,
		setInteractionTargetFn,
		setPauseReasonFn,
		setSimulationModeFn: (nextMode) => {
			if (mode === nextMode) return playbackPump ?? Promise.resolve();
			mode = nextMode;
			playbackRevision += 1;
			return pumpPlaybackFn();
		},
		failStopFn,
		closeFn,
	} satisfies GameWorkerClient;
});
