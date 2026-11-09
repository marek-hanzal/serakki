import { Cause, Effect, Result } from "effect";
import { isMatching, match, P } from "ts-pattern";
import { CheatModeDisabledError } from "~/game-cheat/error/CheatModeDisabledError";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import { RuntimeStoreObservationFx } from "~/game-runtime/context/RuntimeStoreObservationFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { GameWorkerShadowIntentFx } from "~/game-worker-shadow/context/GameWorkerShadowIntentFx";
import { RustRecordedAppliedSchema } from "~/game-worker-shadow/schema/RustRecordedAppliedSchema";
import type { RustMutationResultSchema } from "~/game-worker-shadow/schema/RustMutationResultSchema";
import type { GameWorkerShadowIntent } from "~/game-worker-shadow/type/GameWorkerShadowIntent";
import type { RustShadowTransport } from "~/game-worker-shadow/type/RustShadowTransport";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

export namespace createGameWorkerShadowFx {
	export interface Report {
		readonly kind: "ready" | "bootstrap-rejected" | "progress" | "stopped" | "closed";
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
		readonly config: GameWorkerProtocolSchema.Open["config"];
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
		readonly bootstrapIdentityFx: Effect.Effect<string>;
		readonly initializeFn: (initial: CommittedTransitionSchema.Type) => void;
		readonly bootstrapFailedFn: (cause: Cause.Cause<unknown>) => void;
		readonly closeFn: () => void;
	}
}

const readIdentityFn = (transition: CommittedTransitionSchema.Type) => ({
	revisions: Object.fromEntries(
		transition.runtime.items.map((item) => [
			item.id,
			item.revision,
		]),
	),
	itemHolds: Object.fromEntries(
		transition.runtime.items.flatMap((item) =>
			item.itemHoldId === undefined
				? []
				: [
						[
							item.id,
							item.itemHoldId,
						],
					],
		),
	),
});

// Only wire data enters comparison; object insertion order has no gameplay meaning.
const encodeComparableFn = (value: unknown) =>
	JSON.stringify(value, (_key, entry: unknown) =>
		entry !== null && typeof entry === "object" && !Array.isArray(entry)
			? Object.fromEntries(
					Object.entries(entry).sort(([left], [right]) => {
						if (left < right) return -1;
						return left > right ? 1 : 0;
					}),
				)
			: entry,
	);

// The native diagnostic replays the domain command; the TS Worker admits the player's control.
const playerJobControlPattern = {
	op: P.union("production.start", "production.cancelJob"),
	payload: {
		ownerIdentity: P._,
	},
} as const;

interface FailureIdentity {
	readonly kind: "tag" | "code";
	readonly value: string;
}

/** The store callback carries the exact modification receipt, including results absent from State. */
const readMutationResultFn = (receipt: unknown): RustMutationResultSchema.Type | null =>
	match(receipt)
		.with(
			{
				result: P.select(),
				transition: P.union(null, {
					sequence: P.number,
				}),
			},
			(value) =>
				value === undefined
					? ({
							kind: "void",
						} as const)
					: ({
							kind: "value",
							value,
						} as const),
		)
		.otherwise(() => null);

/** Compares only parsed wire data and canonical projections, never the public command receipt. */
const readMismatchFn = (
	before: CommittedTransitionSchema.Type,
	next: CommittedTransitionSchema.Type,
	observed: RustRecordedAppliedSchema.Type,
	failure: FailureIdentity | undefined,
	result: unknown,
) => {
	const expected = {
		sequence: next.sequence,
		state: fromRuntimeFn({
			runtime: next.runtime,
		}),
		events: next === before ? [] : next.events,
		runtimeIdentity: readIdentityFn(next),
	};
	for (const field of [
		"sequence",
		"state",
		"events",
		"runtimeIdentity",
	] as const) {
		if (encodeComparableFn(expected[field]) !== encodeComparableFn(observed[field]))
			return field;
	}
	return match({
		failure,
		outcome: observed.outcome,
	})
		.with(
			{
				failure: undefined,
				outcome: {
					kind: "ok",
					result: P.select(),
				},
			},
			(actual) => {
				const expected = readMutationResultFn(result);
				return expected !== null &&
					encodeComparableFn(expected) === encodeComparableFn(actual)
					? null
					: "result";
			},
		)
		.with(
			{
				failure: {
					kind: "tag",
					value: P.select("expected"),
				},
				outcome: {
					kind: "error",
					error: {
						domainTag: P.select("actual"),
					},
				},
			},
			({ expected, actual }) => (expected === actual ? null : "outcome"),
		)
		.with(
			{
				failure: {
					kind: "code",
					value: P.select("expected"),
				},
				outcome: {
					kind: "error",
					error: {
						code: P.select("actual"),
					},
				},
			},
			({ expected, actual }) => (expected === actual ? null : "outcome"),
		)
		.otherwise(() => "outcome");
};

/** One bootstrap, independent Rust progression, terminal coverage loss; never rebase from TS. */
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
	const identityFx = yield* RuntimeIdentityFx;
	let bootstrapIdentities: string[] | null = [];
	const session = {
		preferences,
		config,
		initial: match(initial)
			.with(
				{
					kind: "new",
				},
				() =>
					({
						kind: "new",
					}) as const,
			)
			.with(
				{
					kind: "restore",
				},
				({ state }) =>
					({
						kind: "restore",
						state,
					}) as const,
			)
			.exhaustive(),
		seed: "serakki-worker-shadow",
		identityNamespace: sessionId,
	};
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
			// Diagnostics have no authority over either engine's lifecycle.
		}
	};
	const releaseFn = () => {
		if (released) return;
		released = true;
		bootstrapIdentities = null;
		try {
			transport.closeFn();
		} catch {
			// A detached shadow has no authority over TS retirement.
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
		// A slow process cannot retain unbounded immutable TS transitions.
		if (queued >= 16) {
			stopFn("queue-full");
			return;
		}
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
		intent: GameWorkerShadowIntent | undefined,
		identities: readonly string[],
		failure?: FailureIdentity,
		result?: unknown,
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
		if (operation === undefined) {
			stopFn(
				"unlabelled-mutation",
				undefined,
				"The store attempt has no exact replay intent.",
			);
			return;
		}
		const measure =
			recordAdvanceFn !== undefined &&
			operation.op === "simulation.advance" &&
			next !== before &&
			(next.simulationElapsedMs ?? 0) > 0;
		const wireOperation = match(operation)
			.with(
				playerJobControlPattern,
				({ op, payload: { ownerIdentity: _ownerIdentity, ...payload } }) => ({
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
			const { source, recordedApplyMs } = await transport.applyRecordedFn(
				JSON.stringify(wireOperation),
				JSON.stringify(identities),
				measure,
			);
			if (!isActiveFn()) return;
			const reply: unknown = JSON.parse(source);
			const observed = RustRecordedAppliedSchema.parse(reply);
			if (
				observed.identityReplay.status !== "matched" ||
				observed.identityReplay.provided !== identities.length ||
				observed.identityReplay.consumed !== identities.length
			) {
				stopFn("mismatch", operation.op, "identityReplay");
				return;
			}
			if (
				isMatching(
					{
						outcome: {
							kind: "error",
							error: {
								code: "unsupported-operation",
							},
						},
					},
					observed,
				)
			) {
				stopFn("unsupported-operation", operation.op);
				return;
			}
			const mismatch = readMismatchFn(before, next, observed, failure, result);
			if (mismatch !== null) {
				stopFn("mismatch", operation.op, mismatch);
				return;
			}
			if (!equalProjectValueFn(reply, observed)) {
				stopFn("mismatch", operation.op, "Reply admission changed raw values.");
				return;
			}
			attempts += 1;
			throughSequence = next.sequence;
			if (measure && recordedApplyMs !== undefined) {
				try {
					recordAdvanceFn(next, recordedApplyMs);
				} catch {
					// Metrics cannot retire otherwise matched Rust coverage.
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
					.with(P.instanceOf(Error), (error) => error.message.slice(0, 512))
					.otherwise(() => "Rust replay failed."),
			);
		}
	};
	return {
		bootstrapIdentityFx: identityFx.pipe(
			Effect.tap((identity) =>
				Effect.sync(() => {
					bootstrapIdentities?.push(identity);
				}),
			),
		),
		observation: {
			beginFx: (before) =>
				Effect.gen(function* () {
					if (phase !== "running")
						return {
							kind: "inactive",
						} as const;
					const identityFx = yield* RuntimeIdentityFx;
					const intent = yield* GameWorkerShadowIntentFx;
					const identities: string[] = [];
					return {
						kind: "active",
						identityFx: identityFx.pipe(
							Effect.tap((identity) =>
								Effect.sync(() => {
									identities.push(identity);
								}),
							),
						),
						committedFn: (next, result) =>
							enqueueFn(() =>
								replayFn(before, next, intent, identities, undefined, result),
							),
						failedFn: (cause) => {
							if (Cause.hasInterrupts(cause))
								return stopFn("interrupted", intent?.op);
							if (intent === undefined) return stopFn("unlabelled-failure");
							const error = Cause.findError(cause);
							if (Result.isFailure(error)) return stopFn("primary-defect", intent.op);
							// A refused player control never reaches the domain command or mutates Runtime.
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
									error.success,
								)
							)
								return;
							const failure = match(error.success)
								.with(
									P.instanceOf(CheatModeDisabledError),
									() =>
										({
											kind: "code",
											value: "cheats-disabled",
										}) as const,
								)
								.with(
									{
										_tag: P.string,
									},
									({ _tag }) =>
										({
											kind: "tag",
											value: _tag,
										}) as const,
								)
								.with(
									{
										code: P.string,
									},
									({ code }) =>
										({
											kind: "code",
											value: code,
										}) as const,
								)
								.otherwise(() => undefined);
							if (failure === undefined) return stopFn("primary-defect", intent.op);
							enqueueFn(() => replayFn(before, before, intent, identities, failure));
						},
					} satisfies RuntimeStoreObservationFx.Attempt;
				}),
		},
		initializeFn: (initial) => {
			if (phase !== "pending") return;
			const identities = bootstrapIdentities ?? [];
			bootstrapIdentities = null;
			initialThroughSequence = initial.sequence;
			throughSequence = initial.sequence;
			phase = "running";
			enqueueFn(async () => {
				try {
					if (initial.sequence !== 0 || initial.previousRuntime !== null) {
						stopFn(
							"bootstrap-failed",
							undefined,
							"TS initialization published before comparison began.",
						);
						return;
					}
					const source = await transport.initializeFn(
						JSON.stringify(session),
						JSON.stringify(identities),
					);
					if (!isActiveFn()) return;
					const reply: unknown = JSON.parse(source);
					const observed = RustRecordedAppliedSchema.parse(reply);
					if (
						observed.identityReplay.status !== "matched" ||
						observed.identityReplay.consumed !== identities.length ||
						observed.identityReplay.provided !== identities.length
					) {
						stopFn(
							"bootstrap-failed",
							undefined,
							"Hydration identity consumption differs.",
						);
						return;
					}
					const mismatch = readMismatchFn(initial, initial, observed, undefined, {
						result: undefined,
						transition: null,
					});
					if (mismatch !== null) {
						stopFn(
							"bootstrap-failed",
							undefined,
							`Independent initial ${mismatch} differs.`,
						);
						return;
					}
					if (!equalProjectValueFn(reply, observed)) {
						stopFn(
							"bootstrap-failed",
							undefined,
							"Reply admission changed raw values.",
						);
						return;
					}
					reportSafeFn({
						kind: "ready",
						detail: "Independent initialization matched; start and settings replay from sequence zero.",
					});
				} catch (cause) {
					stopFn(
						"bootstrap-failed",
						undefined,
						match(cause)
							.with(P.instanceOf(Error), (error) => error.message.slice(0, 512))
							.otherwise(() => "Rust bootstrap failed."),
					);
				}
			});
		},
		bootstrapFailedFn: (cause) => {
			if (phase !== "pending") return;
			const identities = bootstrapIdentities ?? [];
			bootstrapIdentities = null;
			enqueueFn(async () => {
				try {
					await transport.initializeFn(
						JSON.stringify(session),
						JSON.stringify(identities),
					);
					stopFn(
						"bootstrap-failed",
						undefined,
						"TS rejected initialization but Rust accepted it.",
					);
				} catch (rustError) {
					if (!isActiveFn()) return;
					const primary = Cause.findError(cause);
					const expectedTag = match(primary)
						.with(
							{
								_tag: "Success",
								success: {
									_tag: P.select(P.string),
								},
							},
							(tag) => tag,
						)
						.otherwise(() => null);
					const actualTag = match(rustError)
						.with(
							{
								domainTag: P.string,
							},
							({ domainTag }) => domainTag,
						)
						.otherwise(() => null);
					if (
						expectedTag !== null &&
						expectedTag === actualTag &&
						!Cause.hasInterrupts(cause)
					) {
						phase = "stopped";
						releaseFn();
						reportSafeFn({
							kind: "bootstrap-rejected",
							detail: expectedTag,
						});
					} else
						stopFn("bootstrap-failed", undefined, "Initialization rejection differs.");
				}
			});
		},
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
