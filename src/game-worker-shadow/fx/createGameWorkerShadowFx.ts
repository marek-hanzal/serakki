import { Cause, Effect, Result } from "effect";
import { match, P } from "ts-pattern";
import { CheatModeDisabledError } from "~/game-cheat/error/CheatModeDisabledError";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { RuntimeStoreObservationFx } from "~/game-runtime/context/RuntimeStoreObservationFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { GameWorkerShadowIntentFx } from "~/game-worker-shadow/context/GameWorkerShadowIntentFx";
import { RustAppliedSchema } from "~/game-worker-shadow/schema/RustAppliedSchema";
import { RustRecordedAppliedSchema } from "~/game-worker-shadow/schema/RustRecordedAppliedSchema";
import type {
	RustShadowKernel,
	RustShadowModule,
} from "~/game-worker-shadow/type/RustShadowModule";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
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
			| "kernel-failed"
			| "bootstrap-failed";
		readonly operation?: string;
		readonly detail?: string;
	}
	export interface Props {
		readonly module: RustShadowModule;
		readonly config: GameWorkerProtocolSchema.Open["config"];
		readonly sessionId: string;
		readonly reportFn: (report: Report) => void;
	}
	export interface Output {
		readonly observation: RuntimeStoreObservationFx.Service;
		readonly startFn: (initial: CommittedTransitionSchema.Type) => void;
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
	movementHolds: Object.fromEntries(
		transition.runtime.items.flatMap((item) =>
			item.movementHoldId === undefined
				? []
				: [
						[
							item.id,
							item.movementHoldId,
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

interface FailureIdentity {
	readonly kind: "tag" | "code";
	readonly value: string;
}

/** Compares only parsed wire data and canonical projections, never the public command receipt. */
const readMismatchFn = (
	before: CommittedTransitionSchema.Type,
	next: CommittedTransitionSchema.Type,
	observed: RustRecordedAppliedSchema.Type,
	failure: FailureIdentity | undefined,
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
	if (failure === undefined) return observed.outcome.kind === "ok" ? null : "outcome";
	if (observed.outcome.kind !== "error") return "outcome";
	const actual =
		failure.kind === "tag" ? observed.outcome.error.domainTag : observed.outcome.error.code;
	return actual === failure.value ? null : "outcome";
};

/** One bootstrap, independent Rust progression, terminal coverage loss; never rebase from TS. */
export const createGameWorkerShadowFx = Effect.fn("createGameWorkerShadowFx")(function* ({
	module,
	config,
	sessionId,
	reportFn,
}: createGameWorkerShadowFx.Props): Effect.fn.Return<createGameWorkerShadowFx.Output> {
	let phase: "pending" | "running" | "stopped" | "closed" = "pending";
	let kernel: RustShadowKernel | null = null;
	let attempts = 0;
	let throughSequence = 0;
	let initialThroughSequence = 0;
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
	const stopFn = (
		reason: createGameWorkerShadowFx.Report["reason"],
		operation?: string,
		detail?: string,
	) => {
		if (phase === "stopped" || phase === "closed") return;
		phase = "stopped";
		reportSafeFn({
			kind: "stopped",
			reason,
			operation,
			detail,
		});
	};
	const replayFn = (
		before: CommittedTransitionSchema.Type,
		next: CommittedTransitionSchema.Type,
		intent: GameWorkerProtocolSchema.Operation | undefined,
		identities: readonly string[],
		failure?: FailureIdentity,
	) => {
		if (phase !== "running" || kernel === null) return;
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
			if (next !== before || identities.length > 0) stopFn("unlabelled-mutation");
			return;
		}
		try {
			const observed = RustRecordedAppliedSchema.parse(
				JSON.parse(
					kernel.apply_recorded_json(
						JSON.stringify(operation),
						JSON.stringify(identities),
					),
				),
			);
			if (
				observed.identityReplay.status !== "matched" ||
				observed.identityReplay.provided !== identities.length ||
				observed.identityReplay.consumed !== identities.length
			) {
				stopFn("mismatch", operation.op, "identityReplay");
				return;
			}
			if (
				observed.outcome.kind === "error" &&
				observed.outcome.error.code === "unsupported-operation"
			) {
				stopFn("unsupported-operation", operation.op);
				return;
			}
			const mismatch = readMismatchFn(before, next, observed, failure);
			if (mismatch !== null) {
				stopFn("mismatch", operation.op, mismatch);
				return;
			}
			attempts += 1;
			throughSequence = next.sequence;
			if (attempts === 1 || attempts % 64 === 0)
				reportSafeFn({
					kind: "progress",
					operation: operation.op,
				});
		} catch (cause) {
			stopFn(
				"kernel-failed",
				operation.op,
				cause instanceof Error ? cause.message.slice(0, 512) : "Rust replay failed.",
			);
		}
	};
	return {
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
						committedFn: (next) => replayFn(before, next, intent, identities),
						failedFn: (cause) => {
							if (Cause.hasInterrupts(cause))
								return stopFn("interrupted", intent?.op);
							if (intent === undefined) return stopFn("unlabelled-failure");
							const error = Cause.findError(cause);
							if (Result.isFailure(error)) return stopFn("primary-defect", intent.op);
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
							replayFn(before, before, intent, identities, failure);
						},
					} satisfies RuntimeStoreObservationFx.Attempt;
				}),
		},
		startFn: (initial) => {
			if (phase !== "pending") return;
			initialThroughSequence = initial.sequence;
			throughSequence = initial.sequence;
			try {
				const identity = readIdentityFn(initial);
				if (Object.keys(identity.movementHolds).length > 0) {
					stopFn(
						"bootstrap-failed",
						undefined,
						"Initial movement holds are not supported.",
					);
					return;
				}
				const checkpoint = {
					sequence: initial.sequence,
					state: fromRuntimeFn({
						runtime: initial.runtime,
					}),
				};
				kernel = module.createFn(
					JSON.stringify({
						checkpoint,
						config,
						revisions: identity.revisions,
						seed: "serakki-worker-shadow",
						identityNamespace: sessionId,
					}),
				);
				const observed = RustAppliedSchema.pick({
					sequence: true,
					state: true,
				}).parse(JSON.parse(kernel.checkpoint_json()));
				if (encodeComparableFn(checkpoint) !== encodeComparableFn(observed)) {
					stopFn("bootstrap-failed", undefined, "Initial checkpoint differs.");
					return;
				}
				phase = "running";
				reportSafeFn({
					kind: "ready",
					detail: "Initial TS bootstrap is unobserved; subsequent replay never rebases.",
				});
			} catch (cause) {
				stopFn(
					"bootstrap-failed",
					undefined,
					cause instanceof Error ? cause.message.slice(0, 512) : "Rust bootstrap failed.",
				);
			}
		},
		closeFn: () => {
			if (phase === "closed") return;
			phase = "closed";
			try {
				kernel?.free();
			} catch {
				/* TS disposal must settle even if WASM release fails. */
			}
			kernel = null;
			reportSafeFn({
				kind: "closed",
			});
		},
	};
});
