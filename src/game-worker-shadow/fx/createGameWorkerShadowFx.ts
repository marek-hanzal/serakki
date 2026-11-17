import { Cause, Effect, Option, Result } from "effect";
import { isMatching, match, P } from "ts-pattern";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { CheatModeDisabledError } from "~/game-cheat/error/CheatModeDisabledError";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import { RuntimeStoreObservationFx } from "~/game-runtime/context/RuntimeStoreObservationFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { GameWorkerShadowIntentFx } from "~/game-worker-shadow/context/GameWorkerShadowIntentFx";
import { RustErrorSchema } from "~/game-worker-shadow/schema/RustErrorSchema";
import { NativeCommandReplySchema } from "~/game-worker-shadow/schema/NativeCommandReplySchema";
import { projectNativeGameEventsFn } from "~/game-worker-shadow/fn/projectNativeGameEventsFn";
import { readNativeMutationResultFn } from "~/game-worker-shadow/fn/readNativeMutationResultFn";
import { projectNativeInteractionFailureFn } from "~/game-worker-shadow/fn/projectNativeInteractionFailureFn";
import { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import type { GameWorkerShadowIntent } from "~/game-worker-shadow/type/GameWorkerShadowIntent";
import type { RustShadowTransport } from "~/game-worker-shadow/type/RustShadowTransport";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

export namespace createGameWorkerShadowFx {
	export interface Report {
		readonly kind: "ready" | "progress" | "stopped" | "closed";
		readonly sessionId: string;
		readonly attempts: number;
		readonly throughSequence: number;
		readonly initialThroughSequence: number;
		readonly reason?:
			| "mismatch"
			| "unsupported-operation"
			| "interrupted"
			| "unlabelled-failure"
			| "unlabelled-mutation"
			| "primary-defect"
			| "queue-full"
			| "kernel-failed"
			| "bootstrap-failed";
		readonly operation?: string;
		readonly detail?: string;
	}
	export interface Props {
		readonly transport: RustShadowTransport;
		readonly config: GameConfig;
		readonly initial: GameWorkerProtocolSchema.Open["initial"];
		readonly preferences: GameWorkerProtocolSchema.Open["preferences"];
		readonly sessionId: string;
		readonly reportFn: (report: Report) => void;
		readonly recordAdvanceFn?: (
			next: CommittedTransitionSchema.Type,
			durationMs: number,
		) => void;
	}
	export interface Output {
		readonly observation: RuntimeStoreObservationFx.Service;
		readonly initializeFn: (initial: CheckpointSchema.Type) => void;
		readonly bootstrapFailedFn: (cause: Cause.Cause<unknown>) => void;
		readonly closeFn: () => void;
	}
}

interface FailureIdentity {
	readonly kind: "tag" | "code";
	readonly value: string;
	readonly data?: unknown;
}
const playerJobControlPattern = {
	op: P.union("production.start", "production.cancelJob"),
	payload: {
		ownerIdentity: P._,
	},
} as const;

/** One independent byte bootstrap, ordered diagnostic replay, and terminal coverage loss. */
export const createGameWorkerShadowFx = Effect.fn("createGameWorkerShadowFx")(function* ({
	transport,
	config,
	initial,
	preferences,
	sessionId,
	reportFn,
	recordAdvanceFn,
}: createGameWorkerShadowFx.Props): Effect.fn.Return<createGameWorkerShadowFx.Output> {
	let phase: "pending" | "running" | "stopped" | "closed" = "pending";
	let replayTail = Promise.resolve();
	let queued = 0;
	let released = false;
	let attempts = 0;
	let throughSequence = 0;
	let initialThroughSequence = 0;
	const encoder = new TextEncoder(),
		decoder = new TextDecoder("utf-8", {
			fatal: true,
		});
	const coreConfig = readCoreGameConfigFn(config);
	const reportSafeFn = (
		report: Omit<
			createGameWorkerShadowFx.Report,
			"sessionId" | "attempts" | "throughSequence" | "initialThroughSequence"
		>,
	) => {
		try {
			reportFn({
				...report,
				sessionId,
				attempts,
				throughSequence,
				initialThroughSequence,
			});
		} catch {
			/* Diagnostics cannot revoke canonical work. */
		}
	};
	const releaseFn = () => {
		if (released) return;
		released = true;
		try {
			transport.closeFn();
		} catch {
			/* Retirement has no authority over TS. */
		}
	};
	const stopFn = (
		reason: createGameWorkerShadowFx.Report["reason"],
		operation?: string,
		detail?: string,
	) => {
		if (phase === "stopped" || phase === "closed") return;
		phase = "stopped";
		releaseFn();
		reportSafeFn({
			kind: "stopped",
			reason,
			operation,
			detail,
		});
	};
	const isActiveFn = () => phase === "pending" || phase === "running";
	const enqueueFn = (runFn: () => Promise<void>) => {
		if (!isActiveFn()) return;
		if (queued >= 16) return stopFn("queue-full");
		queued += 1;
		replayTail = replayTail
			.then(() => {
				if (isActiveFn()) return runFn();
			})
			.catch(() => stopFn("kernel-failed"))
			.finally(() => {
				queued -= 1;
			});
	};
	const replayFn = async (
		before: CommittedTransitionSchema.Type,
		next: CommittedTransitionSchema.Type,
		identityCursor: number,
		intent: GameWorkerShadowIntent | undefined,
		failure?: FailureIdentity,
		receipt?: unknown,
	) => {
		if (phase !== "running") return;
		const operation =
			intent ??
			(next !== before && next.simulationElapsedMs !== undefined
				? ({
						op: "simulation.advance",
						payload: {
							steps: next.simulationElapsedMs / SimulationStepMs,
						},
					} as const)
				: undefined);
		if (operation === undefined)
			return stopFn(
				"unlabelled-mutation",
				undefined,
				"The store attempt has no exact replay intent.",
			);
		const measure =
			recordAdvanceFn !== undefined &&
			operation.op === "simulation.advance" &&
			next !== before &&
			(next.simulationElapsedMs ?? 0) > 0;
		const wireOperation = match(operation)
			.with(
				playerJobControlPattern,
				({ op, payload: { ownerIdentity: _identity, ...payload } }) => ({
					op,
					payload: {
						...payload,
						origin: {
							kind: "tool",
						},
					},
				}),
			)
			.otherwise((intent) => intent);
		try {
			const applied = await transport.commandFn(
				encoder.encode(
					JSON.stringify({
						...wireOperation,
						...(measure
							? {
									measure: true,
								}
							: {}),
					}),
				),
			);
			if (!isActiveFn()) return;
			const raw: unknown = JSON.parse(decoder.decode(applied.reply));
			const observed = NativeCommandReplySchema.parse(raw);
			const rawCheckpoint: unknown = JSON.parse(decoder.decode(applied.checkpoint));
			const checkpoint = CheckpointSchema.parse(rawCheckpoint);
			if (
				!equalProjectValueFn(raw, observed) ||
				!equalProjectValueFn(rawCheckpoint, checkpoint)
			)
				return stopFn("mismatch", operation.op, "Native admission changed raw wire data.");
			if (
				observed.outcome.kind === "error" &&
				observed.outcome.error.code === "unsupported-operation"
			)
				return stopFn("unsupported-operation", operation.op);
			const expected = {
				sequence: next.sequence,
				identityCursor,
				random: next.random,
				state: fromRuntimeFn({
					runtime: next.runtime,
				}),
			};
			const expectedWire: unknown = JSON.parse(JSON.stringify(expected));
			if (!equalProjectValueFn(checkpoint, expectedWire))
				return stopFn("mismatch", operation.op, "checkpoint");
			if (observed.sequence !== next.sequence || observed.identityCursor !== identityCursor)
				return stopFn("mismatch", operation.op, "command endpoint");
			const eventsWire: unknown = JSON.parse(
				JSON.stringify(projectNativeGameEventsFn(next === before ? [] : next.events)),
			);
			if (!equalProjectValueFn(observed.events, eventsWire))
				return stopFn("mismatch", operation.op, "events");
			if (failure === undefined) {
				const result = readNativeMutationResultFn(operation.op, receipt);
				if (Result.isFailure(result))
					return stopFn("mismatch", operation.op, result.failure);
				const resultWire: unknown = JSON.parse(JSON.stringify(result.success));
				if (
					observed.outcome.kind !== "ok" ||
					!equalProjectValueFn(observed.outcome.result, resultWire)
				)
					return stopFn("mismatch", operation.op, "result");
			} else {
				if (observed.outcome.kind !== "error")
					return stopFn("mismatch", operation.op, "outcome");
				const error = RustErrorSchema.parse(observed.outcome.error);
				const matched =
					failure.kind === "tag"
						? error.domainTag === failure.value
						: error.code === failure.value;
				if (!matched) return stopFn("mismatch", operation.op, "outcome");
				if (failure.data !== undefined) {
					const data: unknown = JSON.parse(JSON.stringify(failure.data));
					if (!equalProjectValueFn(data, error.domainData))
						return stopFn("mismatch", operation.op, "error witness");
				}
			}
			attempts += 1;
			throughSequence = next.sequence;
			if (measure && observed.coreMs !== undefined) {
				try {
					recordAdvanceFn?.(next, observed.coreMs);
				} catch {
					/* Metrics cannot end otherwise matched coverage. */
				}
			}
			if (attempts === 1 || attempts % 64 === 0)
				reportSafeFn({
					kind: "progress",
					operation: operation.op,
				});
		} catch (cause) {
			stopFn(
				"kernel-failed",
				operation.op,
				match(cause)
					.with(P.instanceOf(Error), ({ message }) => message.slice(0, 512))
					.otherwise(() => "Native replay failed."),
			);
		}
	};
	return {
		observation: {
			beginFx: (before, beforeCursor) =>
				Effect.gen(function* () {
					if (phase !== "running")
						return {
							kind: "inactive",
						} as const;
					const intent = yield* GameWorkerShadowIntentFx;
					return {
						kind: "active",
						committedFn: (next, receipt, identityCursor) =>
							enqueueFn(() =>
								replayFn(before, next, identityCursor, intent, undefined, receipt),
							),
						failedFn: (cause, identityCursor) => {
							if (Cause.hasInterrupts(cause))
								return stopFn("interrupted", intent?.op);
							if (intent === undefined) return stopFn("unlabelled-failure");
							const error = readExactCauseFailureFn(cause);
							if (Option.isNone(error)) return stopFn("primary-defect", intent.op);
							if (
								isMatching(playerJobControlPattern, intent) &&
								isMatching(
									P.union(
										{
											_tag: "BoardItemReferenceConflictError",
										},
										{
											code: "control-unavailable",
										},
									),
									error.value,
								)
							) {
								if (identityCursor !== beforeCursor)
									stopFn(
										"mismatch",
										intent.op,
										"Refused UI control consumed identities.",
									);
								return;
							}
							const failure = match(error.value)
								.returnType<FailureIdentity | undefined>()
								.with(P.instanceOf(InteractionUnavailableError), (error) => ({
									kind: "tag",
									value: error._tag,
									data: projectNativeInteractionFailureFn(error),
								}))
								.with(P.instanceOf(CheatModeDisabledError), () => ({
									kind: "code",
									value: "cheats-disabled",
								}))
								.with(
									{
										_tag: P.string,
									},
									({ _tag }) => ({
										kind: "tag",
										value: _tag,
									}),
								)
								.with(
									{
										code: P.string,
									},
									({ code }) => ({
										kind: "code",
										value: code,
									}),
								)
								.otherwise(() => undefined);
							if (failure === undefined) return stopFn("primary-defect", intent.op);
							enqueueFn(() =>
								replayFn(before, before, identityCursor, intent, failure),
							);
						},
					} satisfies RuntimeStoreObservationFx.Attempt;
				}),
		},
		initializeFn: (checkpoint) => {
			if (phase !== "pending") return;
			initialThroughSequence = checkpoint.sequence;
			throughSequence = checkpoint.sequence;
			phase = "running";
			enqueueFn(async () => {
				try {
					const bootstrap = {
						config: coreConfig,
						preferences,
						initial:
							initial.kind === "new"
								? {
										kind: "new",
										random: checkpoint.random,
									}
								: initial,
					};
					const bytes = await transport.initializeFn(
						encoder.encode(JSON.stringify(bootstrap)),
					);
					if (!isActiveFn()) return;
					const raw: unknown = JSON.parse(decoder.decode(bytes));
					const observed = CheckpointSchema.parse(raw);
					const expected: unknown = JSON.parse(JSON.stringify(checkpoint));
					if (
						!equalProjectValueFn(raw, observed) ||
						!equalProjectValueFn(observed, expected)
					)
						return stopFn(
							"bootstrap-failed",
							undefined,
							"Independent initial checkpoint differs.",
						);
					reportSafeFn({
						kind: "ready",
						detail: "Independent numeric checkpoint matched; later commands replay without rebasing.",
					});
				} catch (cause) {
					stopFn(
						"bootstrap-failed",
						undefined,
						match(cause)
							.with(P.instanceOf(Error), ({ message }) => message.slice(0, 512))
							.otherwise(() => "Native bootstrap failed."),
					);
				}
			});
		},
		bootstrapFailedFn: () =>
			stopFn(
				"bootstrap-failed",
				undefined,
				"Primary initialization rejected; no matched replay was established.",
			),
		closeFn: () => {
			if (phase === "closed") return;
			phase = "closed";
			releaseFn();
			reportSafeFn({
				kind: "closed",
			});
		},
	};
});
