import { Effect, Option } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import type { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { lineRulesFx } from "~/production-line/fx/lineRulesFx";
import { readBoardItemLineFx } from "~/production-line/fx/readBoardItemLineFx";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { resolveLineEnableFn } from "~/production-line/fn/resolveLineEnableFn";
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
	const rules = yield* lineRulesFx({
		origin,
		rules: line.rules.filter((rule) => rule.type === "enable" || rule.type === "disable"),
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	return resolveLineEnableFn({
		line,
		rules,
	});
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
	return yield* resolveLiveJobRulesFx({
		line,
		origin: owner.location,
		runtime: snapshot.runtime,
	});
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
	const hasExpiredMaterial = runtime.items.some(
		(item) =>
			item.schedule?.remainingDurationMs === 0 &&
			(item.location.scope === LocationScopeEnumSchema.enum.Job ||
				item.location.scope === LocationScopeEnumSchema.enum.Reserved) &&
			item.location.jobId === job.id,
	);
	if (hasExpiredMaterial) return false;
	// An admitted job keeps running after its depleted owner leaves the Board.
	// Its line was already validated at start; the detached owner has no live grid rules.
	if (
		runtime.items.some(
			(item) =>
				item.id === job.ownerItemId &&
				item.location.scope === LocationScopeEnumSchema.enum.Terminal,
		)
	)
		return true;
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
