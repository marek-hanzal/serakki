// long-file: 252 lines; one native query reply decoder: the private wire schemas and per-query projections share one envelope and item-title lookup.
import { z } from "zod";
import { match } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import { BoardLayoutSchema } from "~/engine-worker/schema/BoardLayoutSchema";
import { EngineWorkerViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";
import { RuntimeInstancesSchema } from "~/engine-worker/schema/RuntimeInstancesSchema";
import { BoardLineStatusSchema } from "~/engine-worker/schema/BoardLineStatusSchema";
import { RuntimeSnapshotSchema } from "~/engine-worker/schema/RuntimeSnapshotSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { ProductionLineRuleBlockerSchema } from "~/production/schema/ProductionLineRuleBlockerSchema";
import { readEngineConditionHintFn } from "~/engine-worker/fn/readEngineConditionHintFn";

const envelope = z.strictObject({
	readSequence: NonNegativeIntegerSchema,
	identityCursor: NonNegativeIntegerSchema,
	value: z.unknown(),
});
const blocker = ProductionLineRuleBlockerSchema.omit({
	hint: true,
}).extend({
	hasHint: z.boolean(),
});
const admissionBlocker = z.union([
	blocker,
	z.strictObject({
		type: z.literal("owner-busy"),
	}),
	z.strictObject({
		type: z.literal("missing-material"),
		inputIndex: NonNegativeIntegerSchema,
		missingQuantity: NonNegativeIntegerSchema,
	}),
]);
const nativeStatus = BoardLineStatusSchema.omit({
	title: true,
	jobs: true,
	lines: true,
}).extend({
	jobs: z.array(
		BoardLineStatusSchema.shape.jobs.element
			.omit({
				lineTitle: true,
				blockers: true,
			})
			.extend({
				blockers: z.array(blocker),
			}),
	),
	lines: z.array(
		BoardLineStatusSchema.shape.lines.element
			.omit({
				title: true,
				ruleBlockers: true,
				start: true,
			})
			.extend({
				ruleBlockers: z.array(blocker),
				start: z.strictObject({
					allowed: z.boolean(),
					blockers: z.array(admissionBlocker),
				}),
			}),
	),
});
const [missingBoard, readyBoard] = BoardLayoutSchema.options;
const nativeBoardLayout = z.discriminatedUnion("kind", [
	missingBoard,
	readyBoard.extend({
		items: z.array(readyBoard.shape.items.element.omit({ title: true })),
	}),
]);

/** Cold tool queries bind static labels to already-decided native values; no Runtime is reconstructed. */
export const readEngineWorkerQueryFn = ({
	config,
	operation,
	reply,
}: {
	readonly config: GameConfig;
	readonly operation: GameWorkerExecution.Query;
	readonly reply: unknown;
}): GameWorkerExecution.QueryResult => {
	const { readSequence, value } = envelope.parse(reply);
	const titleFn = (itemUid: number) => {
		const item = config.itemById.get(itemUid);
		if (item === undefined) throw new Error("C++ query references an unknown Item definition.");
		return item.title;
	};
	return match(operation)
		.returnType<GameWorkerExecution.QueryResult>()
		.with(
			{
				op: "board.read",
			},
			({ op }) => ({
				op,
				value: {
					readSequence,
					value: z
						.discriminatedUnion("kind", [
							z.strictObject({
								kind: z.literal("ready"),
								board: EngineWorkerViewSchema.shape.board.unwrap(),
							}),
							z.strictObject({
								kind: z.enum([
									"not-found",
									"invalid-definition",
								]),
							}),
						])
						.parse(value),
				},
			}),
		)
		.with(
			{
				op: "item.instances",
			},
			({ op }) => {
				const rows = RuntimeInstancesSchema.extend({
					instances: z.array(
						RuntimeInstancesSchema.shape.instances.element.omit({
							title: true,
						}),
					),
				}).parse(value);
				return {
					op,
					value: {
						readSequence,
						value: {
							...rows,
							instances: rows.instances.map((row) => ({
								...row,
								title: titleFn(row.itemUid),
							})),
						},
					},
				};
			},
		)
		.with(
			{
				op: "production.status",
			},
			({ op }) => {
				const status = nativeStatus.parse(value);
				const lines = config.itemById.get(status.itemUid)?.production?.lines ?? [];
				const lineTitleFn = (productionUid: number) => {
					const line = lines.find((row) => row.uid === productionUid);
					if (line === undefined)
						throw new Error("C++ query references an unknown Production recipe.");
					return line.title;
				};
				const bindBlockerFn = ({ hasHint, ...row }: z.infer<typeof blocker>) => {
					const hint = readEngineConditionHintFn(config, status.itemUid, {
						...row,
						hasHint,
					});
					return hint === undefined
						? row
						: {
								...row,
								hint,
							};
				};
				return {
					op,
					value: {
						readSequence,
						value: {
							...status,
							title: titleFn(status.itemUid),
							jobs: status.jobs.map((job) => ({
								...job,
								lineTitle:
									lines.find((line) => line.uid === job.productionUid)?.title ??
									null,
								blockers: job.blockers.map(bindBlockerFn),
							})),
							lines: status.lines.map((line) => ({
								...line,
								title: lineTitleFn(line.productionUid),
								ruleBlockers: line.ruleBlockers.map(bindBlockerFn),
								start: {
									...line.start,
									blockers: line.start.blockers.map((row) =>
										row.type === "availability-unmet"
											? bindBlockerFn(row)
											: row,
									),
								},
							})),
						},
					},
				};
			},
		)
		.with(
			{
				op: "state.inspect",
			},
			({ op }) => ({
				op,
				value: {
					readSequence,
					value: z
						.discriminatedUnion("kind", [
							z.strictObject({
								kind: z.literal("world"),
								value: RuntimeSnapshotSchema.options[0],
							}),
							z.strictObject({
								kind: z.literal("item"),
								value: RuntimeSnapshotSchema.options[1],
							}),
							z.strictObject({
								kind: z.literal("not-found"),
							}),
						])
						.parse(value),
				},
			}),
		)
		.with(
			{
				op: "board.layout",
			},
			({ op }) => {
				const layout = nativeBoardLayout.parse(value);
				return {
					op,
					value: {
						readSequence,
						value: match(layout)
							.with({ kind: "ready" }, (ready) => ({
								...ready,
								items: ready.items.map((row) => ({
									...row,
									title: titleFn(row.itemUid),
								})),
							}))
							.otherwise((missing) => missing),
					},
				};
			},
		)
		.exhaustive();
};
