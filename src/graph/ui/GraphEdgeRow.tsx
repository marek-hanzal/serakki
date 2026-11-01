import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { ProductionConditionFields } from "~/production/constant/ProductionConditionFields";
import { GraphEdgeKindLabels } from "~/graph/constant/GraphEdgeKindLabels";
import { readGraphSpaceDestinationIdFn } from "~/graph/fn/readGraphSpaceDestinationIdFn";
import { match, P } from "ts-pattern";
import { ArrowRight } from "lucide-react";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphNode } from "~/graph/type/GraphNode";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import { GraphNodeReference } from "~/graph/ui/GraphNodeReference";
import { GraphOriginLink } from "~/graph/ui/GraphOriginLink";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { QueryDetail } from "~/item-authoring/ui/QueryDetail";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";

const GraphOperationDetails = ({
	operation,
	nodes,
}: {
	readonly operation: GraphOperation;
	readonly nodes: readonly GraphNode[];
}) => {
	return match(operation)
		.with(
			{
				kind: "line",
			},
			({ data, execution }) => (
				<DetailFacts columns={3}>
					{execution?.weight === undefined ? null : (
						<DetailFact
							label="Weight"
							value={execution.weight}
						/>
					)}
					{match(execution)
						.with(
							{
								type: "production",
							},
							(production) => (
								<>
									<DetailFact
										label="Base duration"
										value={formatDurationFn(production.runtimeMs)}
									/>
									<DetailFact
										label="When it runs"
										value="Manually"
									/>
									<DetailFact
										label="Default"
										value={production.default ? "Yes" : "No"}
									/>
									{ProductionConditionFields.map((field) => (
										<DetailFact
											key={field}
											label={`${field[0].toUpperCase()}${field.slice(1)} Condition`}
											value={
												<GraphNodeReference
													id={readGraphLogicIdFn({
														kind: "condition",
														ownerItemUid: operation.owner.slice(
															"item:".length,
														),
														uid: production[field],
													})}
													node={nodes.find(
														({ id }) =>
															id ===
															readGraphLogicIdFn({
																kind: "condition",
																ownerItemUid: operation.owner.slice(
																	"item:".length,
																),
																uid: production[field],
															}),
													)}
												/>
											}
										/>
									))}
									{(production.influences?.length ?? 0) === 0 ? null : (
										<DetailFact
											label="Influences"
											value={
												<span className="flex flex-wrap gap-2">
													{production.influences?.map((uid) => (
														<GraphNodeReference
															key={uid}
															id={readGraphLogicIdFn({
																kind: "influence",
																ownerItemUid: operation.owner.slice(
																	"item:".length,
																),
																uid,
															})}
															node={nodes.find(
																({ id }) =>
																	id ===
																	readGraphLogicIdFn({
																		kind: "influence",
																		ownerItemUid:
																			operation.owner.slice(
																				"item:".length,
																			),
																		uid,
																	}),
															)}
														/>
													))}
												</span>
											}
										/>
									)}
								</>
							),
						)
						.with(
							{
								type: "interval",
							},
							() => (
								<DetailFact
									label="When it runs"
									value="On each Interval"
								/>
							),
						)
						.with(
							{
								type: "lifetime",
							},
							() => (
								<DetailFact
									label="When it runs"
									value="When Lifetime ends"
								/>
							),
						)
						.with(
							{
								type: "reaction",
							},
							(reaction) => (
								<>
									<DetailFact
										label="Reaction"
										value={reaction.reactionTitle}
									/>
									<DetailFact
										label="When it runs"
										value="When its Condition becomes true; waits until a Line settles"
									/>
									<DetailFact
										label="Trigger Condition"
										value={
											<GraphNodeReference
												id={readGraphLogicIdFn({
													kind: "condition",
													ownerItemUid: operation.owner.slice(
														"item:".length,
													),
													uid: reaction.conditionUid,
												})}
												node={nodes.find(
													(node) =>
														node.id ===
														readGraphLogicIdFn({
															kind: "condition",
															ownerItemUid: operation.owner.slice(
																"item:".length,
															),
															uid: reaction.conditionUid,
														}),
												)}
											/>
										}
									/>
								</>
							),
						)
						.with(P.nullish, () => (
							<DetailFact
								label="Use"
								value="Unbound Line definition"
							/>
						))
						.exhaustive()}
					{LineConditionFields.map((field) => (
						<DetailFact
							key={field}
							label={`${field[0].toUpperCase()}${field.slice(1)} Condition`}
							value={
								<GraphNodeReference
									id={readGraphLogicIdFn({
										kind: "condition",
										ownerItemUid: operation.owner.slice("item:".length),
										uid: data[field],
									})}
									node={nodes.find(
										({ id }) =>
											id ===
											readGraphLogicIdFn({
												kind: "condition",
												ownerItemUid: operation.owner.slice("item:".length),
												uid: data[field],
											}),
									)}
								/>
							}
						/>
					))}
				</DetailFacts>
			),
		)
		.with(
			{
				kind: "merge",
			},
			(operation) => (
				<div className="grid gap-2">
					<dl
						className="grid grid-cols-3 gap-3"
						data-ui="StudioGraphMergeParticipants"
					>
						<div>
							<dt className="mb-1 text-muted">
								{operation.data.action === "space" ? "Receiver" : "Source"}
							</dt>
							<dd>
								<GraphNodeReference
									id={operation.owner}
									node={nodes.find((node) => node.id === operation.owner)}
								/>
							</dd>
						</div>
						{match(operation.data)
							.with(
								{
									action: "space",
								},
								(merge) => (
									<>
										<div>
											<dt className="mb-1 text-muted">Incoming item</dt>
											<dd>Any transported incoming item</dd>
										</div>
										<div>
											<dt className="mb-1 text-muted">Destination</dt>
											<dd>
												<GraphNodeReference
													id={readGraphSpaceDestinationIdFn(merge.space)}
												/>
											</dd>
										</div>
									</>
								),
							)
							.with(
								{
									action: P.union("use", "consume"),
								},
								(merge) => (
									<div>
										<dt className="mb-1 text-muted">Target</dt>
										<dd>
											{match(merge.target)
												.with(
													{
														type: "item",
													},
													({ itemUid }) => (
														<GraphNodeReference
															id={`item:${itemUid}`}
															node={nodes.find(
																(node) =>
																	node.id === `item:${itemUid}`,
															)}
														/>
													),
												)
												.with(
													{
														type: "group",
													},
													({ group }) => <>Group · {group}</>,
												)
												.exhaustive()}
										</dd>
									</div>
								),
							)
							.exhaustive()}
						{match(operation.data)
							.with(
								{
									effect: P.union("replace", "stack"),
								},
								(merge) => (
									<div>
										<dt className="mb-1 text-muted">
											{merge.effect === "stack"
												? "Active form"
												: "Replacement"}
										</dt>
										<dd>
											<GraphNodeReference
												id={`item:${merge.result}`}
												node={nodes.find(
													(node) => node.id === `item:${merge.result}`,
												)}
											/>
										</dd>
									</div>
								),
							)
							.with(
								{
									effect: P.union("keep", "remove", "restore"),
								},
								() => null,
							)
							.exhaustive()}
					</dl>
					<DetailFacts>
						<DetailFact
							label="Dragged item"
							value={
								{
									use: "Use",
									consume: "Consume",
									space: "Transport incoming item",
								}[operation.data.action]
							}
						/>
						<DetailFact
							label={
								operation.data.action === "space"
									? "Receiver effect"
									: "Target item"
							}
							value={
								{
									keep: "Keep",
									remove: "Remove",
									replace: "Replace",
									stack: "Stack",
									restore: "Restore predecessor",
								}[operation.data.effect]
							}
						/>
					</DetailFacts>
				</div>
			),
		)
		.with(
			{
				kind: "lifetime",
			},
			(operation) => (
				<DetailFacts columns={3}>
					<DetailFact
						label="Lifetime"
						value={formatDurationFn(operation.data.durationMs)}
					/>
				</DetailFacts>
			),
		)
		.with(
			{
				kind: "interval",
			},
			(operation) => (
				<DetailFacts columns={3}>
					<DetailFact
						label="Interval"
						value={formatDurationFn(operation.data.intervalMs)}
					/>
				</DetailFacts>
			),
		)
		.exhaustive();
};

/** One row per authored occurrence; same endpoints never hide distinct roles or source paths. */
export const GraphEdgeRow = ({
	edge,
	nodes,
	operation,
}: {
	readonly edge: GraphEdge;
	readonly nodes: readonly GraphNode[];
	readonly operation?: GraphOperation;
}) => {
	const annotations = edge.annotations;
	const table = match(operation)
		.with(
			{
				kind: P.union("line", "merge"),
			},
			({ data }) => data.outcome,
		)
		.otherwise(() => undefined);
	const set = annotations.setIndex === undefined ? undefined : table?.[annotations.setIndex];
	const selectedOutcome = match(annotations)
		.with(
			{
				rollIndex: P.number,
				outcomeIndex: P.number,
			},
			({ rollIndex, outcomeIndex }) => set?.roll[rollIndex]?.outcome[outcomeIndex],
		)
		.otherwise(() => undefined);
	const quantity = match(annotations)
		.with(
			{
				outcome: {
					type: "item",
				},
			},
			({ outcome }) => outcome.quantity,
		)
		.with(
			{
				input: {
					type: "materials",
				},
			},
			({ input }) => input.quantity,
		)
		.otherwise(() => undefined);
	return (
		<article
			className="ak-list-row min-w-0 p-3"
			data-ui="StudioGraphEdge"
			data-edge-kind={edge.kind}
		>
			<div className="flex min-w-0 items-center gap-3">
				<GraphNodeReference
					id={edge.from}
					node={nodes.find((node) => node.id === edge.from)}
				/>
				<ArrowRight className="size-4 shrink-0 text-muted" />
				<GraphNodeReference
					id={edge.to}
					node={nodes.find((node) => node.id === edge.to)}
				/>
				<span className="ml-auto text-xs font-semibold text-muted">
					{annotations.not ? "NOT · " : ""}
					{GraphEdgeKindLabels[edge.kind]}
					{annotations.conditionField === undefined
						? null
						: ` · ${annotations.conditionField}`}
					{annotations.outcomeConditionField === undefined
						? null
						: ` · ${annotations.outcomeConditionField}`}
					{annotations.influenceIndex === undefined
						? null
						: ` · ${annotations.influenceIndex + 1}`}
				</span>
			</div>
			<div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
				<GraphOriginLink
					edge={edge}
					operation={operation}
				/>
				{annotations.patternCell === undefined ? null : (
					<span>
						Pattern cell ({annotations.patternCell.dx}, {annotations.patternCell.dy})
						{match(annotations.patternCell.expect)
							.with(
								{
									type: "group",
								},
								({ group }) => ` · Group: ${group}`,
							)
							.otherwise(() => null)}
					</span>
				)}
				{quantity === undefined ? null : (
					<span>
						×
						{quantity.min === quantity.max
							? quantity.min
							: `${quantity.min}–${quantity.max ?? "∞"}`}
					</span>
				)}
				{annotations.counterRule?.min === undefined ? null : (
					<span>
						{annotations.counterRule.minInclusive ? "≥" : ">"}{" "}
						{annotations.counterRule.min}
					</span>
				)}
				{annotations.counterRule?.max === undefined ? null : (
					<span>
						{annotations.counterRule.maxInclusive ? "≤" : "<"}{" "}
						{annotations.counterRule.max}
					</span>
				)}
				{match(annotations.outcome)
					.with(
						{
							type: "counter",
						},
						(outcome) => (
							<span className="font-semibold tabular-nums text-accent">
								{outcome.operation === "add" ? "+" : "−"}
								{outcome.amount}
							</span>
						),
					)
					.otherwise(() => null)}
				{annotations.input?.type !== "materials" ? null : (
					<span>{annotations.input.mode === "consume" ? "Consume" : "Reserve"}</span>
				)}
				{match(annotations.input)
					.with(
						{
							type: "counter",
						},
						({ cost }) => (
							<span className="font-semibold tabular-nums text-accent">
								−{cost} · Paid at start
							</span>
						),
					)
					.otherwise(() => null)}
				{annotations.setIndex === undefined ? null : (
					<span>
						{annotations.alternative ? "Alternative set" : "Output set"}{" "}
						{annotations.setIndex + 1} · Weight {annotations.setWeight}
					</span>
				)}
				{annotations.rollIndex === undefined ? null : (
					<span>
						Roll {annotations.rollIndex + 1} ·{" "}
						{annotations.rollType === "chance"
							? `Chance ${(annotations.chance ?? 0) * 100}%`
							: "Guaranteed"}
					</span>
				)}
				{annotations.position === undefined ? null : (
					<span>
						({annotations.position.x}, {annotations.position.y})
					</span>
				)}
			</div>
			{operation === undefined ? null : (
				<details
					className="mt-2 text-xs"
					data-ui="StudioGraphEdgeDetails"
				>
					<summary className="cursor-pointer text-muted">Details</summary>
					<div className="mt-2 grid gap-3">
						<GraphOperationDetails
							operation={operation}
							nodes={nodes}
						/>
						{match(annotations.input)
							.with(
								{
									type: "materials",
								},
								({ query }) => <QueryDetail query={query} />,
							)
							.with(
								{
									type: "counter",
									target: {
										type: "query",
									},
								},
								({ target }) => <QueryDetail query={target.query} />,
							)
							.with(
								{
									type: "counter",
									target: {
										type: "self",
									},
								},
								() => (
									<DetailFact
										label="Payer"
										value="This Item"
									/>
								),
							)
							.with(undefined, () => null)
							.exhaustive()}
						{annotations.outcome?.type === "item" ? (
							<DetailFacts>
								{annotations.outcome.spaceUid === undefined ? null : (
									<DetailFact
										label="Target space"
										value={
											<GraphNodeReference
												id={`space:${annotations.outcome.spaceUid}`}
												node={nodes.find(
													({ id }) =>
														id ===
														`space:${annotations.outcome?.type === "item" ? annotations.outcome.spaceUid : ""}`,
												)}
											/>
										}
									/>
								)}
								{annotations.outcome.position === undefined ? null : (
									<DetailFact
										label="Drop origin"
										value={`(${annotations.outcome.position.x}, ${annotations.outcome.position.y})`}
									/>
								)}
								<DetailFact
									label="Where to place"
									value={
										annotations.outcome.placement === "random"
											? "Random"
											: "Drop"
									}
								/>
							</DetailFacts>
						) : null}
						{[
							{
								label: "Output set",
								gates: set,
							},
							{
								label: "Outcome",
								gates: selectedOutcome,
							},
						].map(({ label, gates }) =>
							gates === undefined || operation === undefined ? null : (
								<div key={label}>
									<p className="mb-1 font-semibold">{label}</p>
									<DetailFacts>
										{OutcomeConditionFields.map((field) => (
											<DetailFact
												key={field}
												label={`${field[0]?.toUpperCase()}${field.slice(1)} Condition`}
												value={
													<GraphNodeReference
														id={readGraphLogicIdFn({
															kind: "condition",
															ownerItemUid: operation.owner.slice(
																"item:".length,
															),
															uid: gates[field],
														})}
														node={nodes.find(
															(node) =>
																node.id ===
																readGraphLogicIdFn({
																	kind: "condition",
																	ownerItemUid:
																		operation.owner.slice(
																			"item:".length,
																		),
																	uid: gates[field],
																}),
														)}
													/>
												}
											/>
										))}
									</DetailFacts>
								</div>
							),
						)}
					</div>
				</details>
			)}
		</article>
	);
};
