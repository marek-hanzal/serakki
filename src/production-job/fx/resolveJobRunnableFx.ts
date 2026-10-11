import { Effect, Option } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import type { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { lineRulesFx } from "~/production-line/fx/lineRulesFx";
import { readBoardItemLineFx } from "~/production-line/fx/readBoardItemLineFx";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { readLineRuleBlockersFn } from "~/production-line/fn/readLineRuleBlockersFn";
import type { LineRuleBlockerSchema } from "~/production-line/schema/LineRuleBlockerSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";

export namespace resolveJobRunnableFx {
	export interface Props {
		job: JobSchema.Type;
		runtime: RuntimeSchema.Type;
		readonly snapshot?: createJobRunnableSnapshotFx.Result;
	}
}

interface JobRunnableSnapshot {
	readonly runtime: RuntimeSchema.Type;
	readonly itemsById: ReadonlyMap<IdSchema.Type, RuntimeItemSchema.Type>;
	readonly terminalOwnerIds: ReadonlySet<IdSchema.Type>;
	readonly expiredMaterialJobIds: ReadonlySet<IdSchema.Type>;
}

const readJobRunnableSnapshotFn = (runtime: RuntimeSchema.Type): JobRunnableSnapshot => {
	const itemsById = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	const terminalOwnerIds = new Set<IdSchema.Type>();
	const expiredMaterialJobIds = new Set<IdSchema.Type>();
	for (const item of runtime.items) {
		if (!itemsById.has(item.id)) itemsById.set(item.id, item);
		if (item.location.scope === LocationScopeEnumSchema.enum.Terminal)
			terminalOwnerIds.add(item.id);
		if (
			item.schedule?.remainingDurationMs === 0 &&
			(item.location.scope === LocationScopeEnumSchema.enum.Job ||
				item.location.scope === LocationScopeEnumSchema.enum.Reserved)
		)
			expiredMaterialJobIds.add(item.location.jobId);
	}
	return {
		runtime,
		itemsById,
		terminalOwnerIds,
		expiredMaterialJobIds,
	};
};

const readSnapshotBoardItemLineFx = Effect.fn("readSnapshotBoardItemLineFx")(function* ({
	job,
	snapshot,
}: {
	readonly job: JobSchema.Type;
	readonly snapshot: JobRunnableSnapshot;
}) {
	const item = snapshot.itemsById.get(job.ownerItemId);
	const owner =
		item === undefined ? undefined : Option.getOrUndefined(narrowBoardRuntimeItemFn(item));
	if (owner !== undefined) {
		const line = readItemLineFn({
			item: owner.item,
			lineUid: job.lineUid,
		});
		if (line !== undefined)
			return {
				line,
				owner,
			} as const;
	}
	// The ordinary reader owns typed rejection and its owner → Board → line precedence.
	return yield* readBoardItemLineFx({
		lineUid: job.lineUid,
		ownerItemId: job.ownerItemId,
		runtime: snapshot.runtime,
	});
});

const resolveLiveJobRulesFx = Effect.fnUntraced(function* ({
	line,
	origin,
	runtime,
}: {
	readonly line: LineSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const availabilityRules = line.rules.flatMap((rule, ruleIndex) =>
		rule.type === "enable" || rule.type === "disable"
			? [
					{
						rule,
						ruleIndex,
					},
				]
			: [],
	);
	const rules = yield* lineRulesFx({
		origin,
		rules: availabilityRules.map(({ rule }) => rule),
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	return readLineRuleBlockersFn({
		line: {
			enable: line.enable,
			rules: availabilityRules.map(({ rule }) => rule),
		},
		rules,
	}).map((blocker) =>
		blocker.type === "disabled"
			? blocker
			: {
					...blocker,
					ruleIndex: availabilityRules[blocker.ruleIndex]!.ruleIndex,
				},
	);
});

const resolveSnapshotJobRunnableFx = Effect.fn("resolveSnapshotJobRunnableFx")(function* ({
	job,
	snapshot,
}: {
	readonly job: JobSchema.Type;
	readonly snapshot: JobRunnableSnapshot;
}) {
	if (snapshot.expiredMaterialJobIds.has(job.id)) return false;
	if (snapshot.terminalOwnerIds.has(job.ownerItemId)) return true;
	const { line, owner } = yield* readSnapshotBoardItemLineFx({
		job,
		snapshot,
	});
	const blockers = yield* resolveLiveJobRulesFx({
		line,
		origin: owner.location,
		runtime: snapshot.runtime,
	});
	return blockers.length === 0;
});

export namespace createJobRunnableSnapshotFx {
	export interface Result {
		readonly resolveRunnableFx: (props: {
			readonly job: JobSchema.Type;
			readonly runtime: RuntimeSchema.Type;
		}) => Effect.Effect<boolean, ItemNotFoundError | ItemNotOnBoardError | LineNotFoundError>;
	}
}

/** Lazily shares structural lookups for one exact Runtime; live rules are never cached. */
export const createJobRunnableSnapshotFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
) {
	let snapshot: JobRunnableSnapshot | undefined;
	return {
		resolveRunnableFx: Effect.fnUntraced(function* ({
			job,
			runtime: candidate,
		}: {
			readonly job: JobSchema.Type;
			readonly runtime: RuntimeSchema.Type;
		}) {
			if (candidate !== runtime)
				return yield* Effect.die(
					new Error("Job runnable snapshot does not match Runtime."),
				);
			snapshot ??= readJobRunnableSnapshotFn(runtime);
			return yield* resolveSnapshotJobRunnableFx({
				job,
				snapshot,
			});
		}),
	} satisfies createJobRunnableSnapshotFx.Result;
});

export namespace readJobRunBlockersFx {
	export type Blocker =
		| LineRuleBlockerSchema.Type
		| {
				readonly type: "expired-material";
				readonly itemId: IdSchema.Type;
		  };
}

/** Explains continuation only: committed Units and new-start supplies are not charged again. */
export const readJobRunBlockersFx = Effect.fn("readJobRunBlockersFx")(function* ({
	job,
	runtime,
}: Pick<resolveJobRunnableFx.Props, "job" | "runtime">) {
	const expired = runtime.items.filter(
		(item) =>
			item.schedule?.remainingDurationMs === 0 &&
			(item.location.scope === LocationScopeEnumSchema.enum.Job ||
				item.location.scope === LocationScopeEnumSchema.enum.Reserved) &&
			item.location.jobId === job.id,
	);
	if (expired.length > 0)
		return expired.map(
			(item): readJobRunBlockersFx.Blocker => ({
				type: "expired-material",
				itemId: item.id,
			}),
		);
	// An admitted job keeps running after its depleted owner leaves the Board.
	// Its line was already validated at start; the detached owner has no live grid rules.
	if (
		runtime.items.some(
			(item) =>
				item.id === job.ownerItemId &&
				item.location.scope === LocationScopeEnumSchema.enum.Terminal,
		)
	)
		return [];
	const { line, owner } = yield* readBoardItemLineFx({
		lineUid: job.lineUid,
		ownerItemId: job.ownerItemId,
		runtime,
	});
	return yield* resolveLiveJobRulesFx({
		line,
		origin: owner.location,
		runtime,
	});
});

/** Resolves only live rules that may pause an already-started job. */
export const resolveJobRunnableFx = Effect.fn("resolveJobRunnableFx")(function* ({
	job,
	runtime,
	snapshot,
}: resolveJobRunnableFx.Props) {
	if (snapshot !== undefined)
		return yield* snapshot.resolveRunnableFx({
			job,
			runtime,
		});
	return (
		(yield* readJobRunBlockersFx({
			job,
			runtime,
		})).length === 0
	);
});

/** Shares snapshot lookups for one fixed-step batch; ready jobs earn no further time. */
export const resolveJobsStepRunnableFx = Effect.fn("resolveJobsStepRunnableFx")(function* ({
	jobs,
	runtime,
}: {
	readonly jobs: readonly JobSchema.Type[];
	readonly runtime: RuntimeSchema.Type;
}) {
	const runnableByJobId = new Map<IdSchema.Type, boolean>();
	let snapshot: JobRunnableSnapshot | undefined;
	for (const job of jobs) {
		if (job.remainingMs === 0) {
			runnableByJobId.set(job.id, false);
			continue;
		}
		snapshot ??= readJobRunnableSnapshotFn(runtime);
		runnableByJobId.set(
			job.id,
			yield* resolveSnapshotJobRunnableFx({
				job,
				snapshot,
			}),
		);
	}
	return runnableByJobId;
});
