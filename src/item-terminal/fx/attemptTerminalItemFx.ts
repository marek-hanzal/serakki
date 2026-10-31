import type { ItemStackDepthExceededError } from "~/item-stack/error/ItemStackDepthExceededError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import type { ItemOutcomeMergeUnavailableError } from "~/outcome/error/ItemOutcomeMergeUnavailableError";
import { settleTerminalItemRuntimeFx } from "~/item-terminal/fx/settleTerminalItemRuntimeFx";
import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { readItemTerminalStateFn } from "~/item-terminal/fn/readItemTerminalStateFn";
import { selectTriggeredLineFx } from "~/line-trigger/fx/selectTriggeredLineFx";
import { LineTriggerEnumSchema } from "~/line-execution/schema/LineTriggerEnumSchema";
import { releaseOwnerInputsFx } from "~/production-input/fx/releaseOwnerInputsFx";
import { readLineInputAutofillCoverageFx } from "~/production-input/fx/readLineInputAutofillCoverageFx";
import { enqueueLineRuntimeFx } from "~/line-execution/fx/enqueueLineRuntimeFx";
import { abortJobRuntimeFx } from "~/line-execution/fx/abortJobRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";

interface AttemptTerminalItemProps {
	itemId: IdSchema.Type;
	runtime: RuntimeSchema.Type;
	excludedSourceItemIds?: ReadonlySet<IdSchema.Type>;
	finishWithJobId?: IdSchema.Type;
}

type AttemptTerminalItemResult =
	| {
			type: "blocked";
			error:
				| PlacementUnavailableError
				| ItemOutcomeMergeUnavailableError
				| SpaceNotFoundError
				| ItemStackDepthExceededError;
			runtime: RuntimeSchema.Type;
	  }
	| {
			type: "settled" | "queued";
			facts: readonly EngineFact[];
			runtime: RuntimeSchema.Type;
			claimedSourceItemIds: readonly IdSchema.Type[];
	  };

interface CompleteTerminalItemTransitionResult {
	readonly type: "settled" | "queued";
	readonly facts: readonly EngineFact[];
	readonly runtime: RuntimeSchema.Type;
	readonly claimedSourceItemIds?: readonly IdSchema.Type[];
}

/** Forced retirement already cleans its inputs; a newly sleeping owner must retain them. */
const releaseTerminatedOwnerInputsFx = Effect.fn("releaseTerminatedOwnerInputsFx")(function* ({
	force,
	owner,
	origin,
	runtime,
}: Pick<releaseOwnerInputsFx.Props, "owner" | "origin" | "runtime"> & {
	readonly force: boolean;
}) {
	if (
		force ||
		runtime.items.some(
			(candidate) => candidate.id === owner.id && candidate.location.scope === "stack",
		)
	)
		return {
			runtime,
			events: [],
		} satisfies releaseOwnerInputsFx.Result;
	return yield* releaseOwnerInputsFx({
		owner,
		origin,
		runtime,
	});
});

/** Only an accepted termination request retains its owner for termination work. */
const enqueueSelectedTerminalLineFx = Effect.fn("enqueueSelectedTerminalLineFx")(function* ({
	itemId,
	executionUid,
	terminationCause,
	runtime,
	excludedSourceItemIds,
	allowOccupiedTerminalSlot = false,
}: {
	readonly itemId: IdSchema.Type;
	readonly executionUid: IdSchema.Type;
	readonly terminationCause: "expired" | "depleted";
	readonly runtime: RuntimeSchema.Type;
	readonly excludedSourceItemIds?: ReadonlySet<IdSchema.Type>;
	readonly allowOccupiedTerminalSlot?: boolean;
}) {
	return yield* Effect.gen(function* () {
		const coverage = yield* readLineInputAutofillCoverageFx({
			ownerItemId: itemId,
			executionUid,
			runtime,
			excludedSourceItemIds,
		});
		if (coverage.type === "incomplete") return undefined;
		const request = yield* enqueueLineRuntimeFx({
			ownerItemId: itemId,
			executionUid,
			runtime,
			trigger: LineTriggerEnumSchema.enum["item-termination"],
			terminationCause,
			allowOccupiedTerminalSlot,
		});
		return {
			request,
			claimedSourceItemIds: coverage.plan.entry.map((entry) => entry.sourceItemId),
		};
	}).pipe(
		Effect.catchTags({
			JobQueueFullError: () => Effect.succeed(undefined),
			LineRunUnavailableError: () => Effect.succeed(undefined),
			ItemNotOnBoardError: () => Effect.succeed(undefined),
		}),
	);
});

/** Schedules one terminal line as ordinary work, or removes an owner with no eligible work. */
const completeTerminalItemTransitionFx = Effect.fn("completeTerminalItemTransitionFx")(function* ({
	itemId,
	runtime,
	excludedSourceItemIds,
	finishWithJobId,
}: AttemptTerminalItemProps) {
	const item = runtime.items.find((candidate) => candidate.id === itemId);
	if (item === undefined)
		return yield* Effect.die(new Error(`Terminal item ${itemId} is missing.`));
	if (item.location.scope === "stack")
		return {
			type: "settled",
			facts: [],
			runtime,
		} satisfies CompleteTerminalItemTransitionResult;
	const terminal = readItemTerminalStateFn(item);
	if (terminal === undefined)
		return yield* Effect.die(new Error(`Item ${item.id} is not ready to terminate.`));
	// The accepted request/job owns this exit, including while its inputs spend
	// the last Unit. A second signal must not replace its cause or restart cleanup.
	if (
		runtime.jobs.some(
			(job) => job.ownerItemId === item.id && job.terminalCause !== undefined,
		) ||
		runtime.jobQueue.some(
			(request) => request.ownerItemId === item.id && request.terminalCause !== undefined,
		)
	)
		return {
			type: "settled",
			facts: [],
			runtime,
		} satisfies CompleteTerminalItemTransitionResult;
	const context = yield* readItemPhysicalContextFx({
		item,
		runtime,
	});

	const selectedLine = yield* selectTriggeredLineFx({
		item,
		runtime,
		trigger: LineTriggerEnumSchema.enum["item-termination"],
		terminationCause: terminal.cause,
		origin: context.origin,
		randomSeed: `serakki:terminal-line:v1:${item.id}:${item.item.uid}:${terminal.cause}`,
	});
	const force = terminal.mode === "kill-switch";
	const activeJob = runtime.jobs.some((job) => job.ownerItemId === item.id);
	// Material owned by another job cannot run its own Board job. Its expiry must
	// settle immediately so the parent job can abort before advancing again.
	if (item.location.scope !== "board") {
		const expiry = yield* settleTerminalItemRuntimeFx({
			cause: terminal.cause,
			removalMode: force ? "kill-switch" : undefined,
			item,
			origin: context.origin,
			outcome: selectedLine?.outcome,
			lineUid: selectedLine?.lineUid,
			randomSeed: [
				`serakki:terminal:${terminal.cause}`,
				"v1",
				item.id,
				item.item.uid,
			].join(":"),
			runtime,
		});
		const release = yield* releaseTerminatedOwnerInputsFx({
			force,
			owner: item,
			origin: context.origin,
			runtime: expiry.runtime,
		});
		return {
			type: "settled",
			facts: [
				...expiry.facts,
				...release.events,
			],
			runtime: release.runtime,
		} satisfies CompleteTerminalItemTransitionResult;
	}
	if (activeJob && !force) {
		if (selectedLine !== undefined) {
			const queued = yield* enqueueSelectedTerminalLineFx({
				itemId: item.id,
				executionUid: selectedLine.uid,
				terminationCause: terminal.cause,
				runtime,
				excludedSourceItemIds,
				allowOccupiedTerminalSlot: true,
			});
			if (queued !== undefined)
				return {
					type: "queued",
					facts: queued.request.events,
					runtime: queued.request.runtime,
					claimedSourceItemIds: queued.claimedSourceItemIds,
				} satisfies CompleteTerminalItemTransitionResult;
		}
		if (finishWithJobId !== undefined && terminal.cause === "depleted") {
			const awaitingCompletion = {
				...runtime,
				jobs: runtime.jobs.map((job) =>
					job.id === finishWithJobId
						? {
								...job,
								terminalCause: "depleted" as const,
							}
						: job,
				),
				jobQueue: runtime.jobQueue.filter((request) => request.ownerItemId !== item.id),
			} satisfies RuntimeSchema.Type;
			return {
				type: "settled",
				facts: [],
				runtime: yield* reconcileOutboundDeliveriesRuntimeFx({
					returnFromByOwnerItemId: new Map([
						[
							item.id,
							item.location,
						],
					]),
					runtime: awaitingCompletion,
				}),
			} satisfies CompleteTerminalItemTransitionResult;
		}
		const departed = yield* reviseRuntimeItemFx({
			item: {
				...item,
				location: {
					scope: "terminal",
					origin: item.location,
				},
			},
		});
		const detached = {
			...runtime,
			items: runtime.items.map((candidate) =>
				candidate.id === item.id ? departed : candidate,
			),
			jobQueue: runtime.jobQueue.filter((request) => request.ownerItemId !== item.id),
		} satisfies RuntimeSchema.Type;
		return {
			type: "settled",
			facts: [
				{
					type:
						terminal.cause === "depleted"
							? GameEventEnumSchema.enum.ItemDepleted
							: GameEventEnumSchema.enum.ItemExpired,
					itemId: item.id,
					itemUid: item.item.uid,
					location: item.location,
				},
				{
					type: GameEventEnumSchema.enum.ItemDisappeared,
					space: item.location.space,
					itemId: item.id,
					itemUid: item.item.uid,
					location: item.location,
				},
			],
			runtime: yield* reconcileOutboundDeliveriesRuntimeFx({
				returnFromByOwnerItemId: new Map([
					[
						item.id,
						item.location,
					],
				]),
				runtime: detached,
			}),
		} satisfies CompleteTerminalItemTransitionResult;
	}
	let draft: RuntimeSchema.Type = {
		...runtime,
		jobQueue: runtime.jobQueue.filter((request) => request.ownerItemId !== item.id),
	};
	const cancelledFacts: EngineFact[] = [];
	if (force && selectedLine !== undefined) {
		for (const job of runtime.jobs.filter((candidate) => candidate.ownerItemId === item.id)) {
			if (!draft.jobs.some((candidate) => candidate.id === job.id)) continue;
			const aborted = yield* abortJobRuntimeFx({
				jobId: job.id,
				reason: "owner-removed",
				overflow: "discard",
				runtime: draft,
			});
			draft = aborted.runtime;
			cancelledFacts.push(...aborted.facts);
		}
	}
	const currentOwner = draft.items.find((candidate) => candidate.id === item.id);
	if (currentOwner === undefined)
		return {
			type: "settled",
			facts: cancelledFacts,
			runtime: draft,
		} satisfies CompleteTerminalItemTransitionResult;
	if (selectedLine !== undefined) {
		const queued = yield* enqueueSelectedTerminalLineFx({
			itemId: item.id,
			executionUid: selectedLine.uid,
			terminationCause: terminal.cause,
			runtime: draft,
			excludedSourceItemIds,
		});
		if (queued !== undefined)
			return {
				type: "queued",
				facts: [
					...cancelledFacts,
					...queued.request.events,
				],
				runtime: queued.request.runtime,
				claimedSourceItemIds: queued.claimedSourceItemIds,
			} satisfies CompleteTerminalItemTransitionResult;
	}
	// Cancellation above is only a candidate for retaining this owner to run a
	// terminal line. If admission fails, discard that candidate and remove from
	// the original snapshot: force removal frees the owner cell before returns.
	const expiry = yield* settleTerminalItemRuntimeFx({
		cause: terminal.cause,
		removalMode: force ? "kill-switch" : undefined,
		item: force ? item : currentOwner,
		origin: context.origin,
		randomSeed: [
			`serakki:terminal:${terminal.cause}`,
			"v1",
			item.id,
			item.item.uid,
		].join(":"),
		runtime: force ? runtime : draft,
	});
	const release = yield* releaseTerminatedOwnerInputsFx({
		force,
		owner: item,
		origin: context.origin,
		runtime: expiry.runtime,
	});

	return {
		type: "settled",
		facts: [
			...expiry.facts,
			...release.events,
		],
		runtime: release.runtime,
	} satisfies CompleteTerminalItemTransitionResult;
});

/** Resolves one ready terminal exit and keeps only expected placement failures local. */
export const attemptTerminalItemFx = Effect.fn("attemptTerminalItemFx")(function* ({
	itemId,
	runtime,
	excludedSourceItemIds,
	finishWithJobId,
}: AttemptTerminalItemProps) {
	return yield* completeTerminalItemTransitionFx({
		itemId,
		runtime,
		excludedSourceItemIds,
		finishWithJobId,
	}).pipe(
		Effect.map(
			(completion) =>
				({
					type: completion.type,
					facts: completion.facts,
					runtime: completion.runtime,
					claimedSourceItemIds: completion.claimedSourceItemIds ?? [],
				}) satisfies AttemptTerminalItemResult,
		),
		Effect.catchTags({
			ItemStackDepthExceededError: (error) =>
				Effect.succeed({
					type: "blocked",
					error,
					runtime,
				} satisfies AttemptTerminalItemResult),
			SpaceNotFoundError: (error) =>
				Effect.succeed({
					type: "blocked",
					error,
					runtime,
				} satisfies AttemptTerminalItemResult),
			PlacementUnavailableError: (error) =>
				Effect.succeed({
					type: "blocked",
					error,
					runtime,
				} satisfies AttemptTerminalItemResult),
			ItemOutcomeMergeUnavailableError: (error) =>
				Effect.succeed({
					type: "blocked",
					error,
					runtime,
				} satisfies AttemptTerminalItemResult),
		}),
	);
});
