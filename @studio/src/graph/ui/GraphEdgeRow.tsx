// long-file: 413 lines; one authored edge occurrence: endpoint header, annotation chips and expandable operation details share the edge's operation and condition owner.
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readDropDestinationLabelFn } from "~studio/outcome/fn/readDropDestinationLabelFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readGraphOperationOutcomeFn } from "~studio/graph/fn/readGraphOperationOutcomeFn";
import { SelectorDetail } from "~studio/item-authoring/ui/SelectorDetail";
import { readInteractionActionSummaryFn } from "~studio/item-authoring/fn/readInteractionActionSummaryFn";
import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";
import { GraphEdgeKindLabels } from "~studio/graph/constant/GraphEdgeKindLabels";
import { isMatching, match, P } from "ts-pattern";
import { ArrowRight } from "lucide-react";
import type { GraphEdge } from "~studio/graph/type/GraphEdge";
import type { GraphNode } from "~studio/graph/type/GraphNode";
import type { GraphOperation } from "~studio/graph/type/GraphOperation";
import { GraphNodeReference } from "~studio/graph/ui/GraphNodeReference";
import { GraphOriginLink } from "~studio/graph/ui/GraphOriginLink";
import { DetailFact } from "~studio/item-authoring/ui/DetailFact";
import { DetailFacts } from "~studio/item-authoring/ui/DetailFacts";
import { QueryDetail } from "~studio/item-authoring/ui/QueryDetail";
import { formatDurationFn } from "~/primitive/fn/formatDurationFn";
import { QuantityValue } from "~studio/item-definition/ui/QuantityValue";

const ConditionFact = ({
	field,
	conditionUid,
	owner,
	nodes,
}: {
	readonly field: "available" | "runWhile" | "visible" | "trigger";
	readonly conditionUid?: number;
	readonly owner: string;
	readonly nodes: readonly GraphNode[];
}) => {
	if (conditionUid === undefined) return null;
	const id = readGraphLogicIdFn({
		kind: "condition",
		ownerItemUid: Number(owner.slice("item:".length)),
		uid: conditionUid,
	});
	return (
		<DetailFact
			label={`${match(field)
				.with("available", () => "Available")
				.with("runWhile", () => "Run while")
				.with("visible", () => "Visible")
				.with("trigger", () => "Trigger")
				.exhaustive()} Condition`}
			value={
				<GraphNodeReference
					id={id}
					node={nodes.find((node) => node.id === id)}
				/>
			}
		/>
	);
};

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
			({ data }) => (
				<DetailFacts columns={3}>
					<DetailFact
						label="Base duration"
						value={formatDurationFn(data.runtimeMs)}
					/>
					<DetailFact
						label="When it runs"
						value="Manually"
					/>
					<ConditionFact
						field="visible"
						conditionUid={data.visible}
						owner={operation.owner}
						nodes={nodes}
					/>
					<ConditionFact
						field="available"
						conditionUid={data.available}
						owner={operation.owner}
						nodes={nodes}
					/>
					<ConditionFact
						field="runWhile"
						conditionUid={data.runWhile}
						owner={operation.owner}
						nodes={nodes}
					/>
				</DetailFacts>
			),
		)
		.with(
			{
				kind: "interaction",
			},
			({ data }) => (
				<DetailFacts>
					<DetailFact
						label="Interaction"
						value={data.on === "receive" ? "Receive" : "Apply"}
					/>
					{
						<DetailFact
							label={data.on === "apply" ? "Apply to" : "Receive from"}
							value={<SelectorDetail selector={data.selector} />}
						/>
					}
					<DetailFact
						label="Dragged"
						value={readInteractionActionSummaryFn(data.dragged)}
					/>
					<DetailFact
						label="Target"
						value={readInteractionActionSummaryFn(data.receiver)}
					/>
				</DetailFacts>
			),
		)
		.with(
			{
				kind: "interaction-branch",
			},
			({ interaction, branch, data }) => (
				<DetailFacts>
					<DetailFact
						label={interaction.on === "apply" ? "Apply" : "Receive"}
						value={branch === "dragged" ? "Dragged Outputs" : "Target Outputs"}
					/>
					<ConditionFact
						field="available"
						conditionUid={data.available}
						owner={operation.owner}
						nodes={nodes}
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
	const project = useStudioProject();
	const annotations = edge.annotations;
	const table = operation === undefined ? undefined : readGraphOperationOutcomeFn(operation);
	const set = readOutcomeSetsFn(table)[annotations.setIndex ?? 0];
	const selectedOutcome = match({
		set,
		annotations,
	})
		.with(
			{
				set: {
					type: "sequence",
				},
				annotations: {
					outcomeIndex: P.number,
				},
			},
			({ set, annotations: { outcomeIndex } }) => set.outcome[outcomeIndex],
		)
		.with(
			{
				set: {
					type: "roll",
				},
				annotations: {
					rollIndex: P.number,
					outcomeIndex: P.number,
				},
			},
			({ set, annotations: { rollIndex, outcomeIndex } }) =>
				set.roll[rollIndex]?.outcome[outcomeIndex],
		)
		.otherwise(() => undefined);
	const setConditionUid = match(set)
		.with(
			{
				available: P.number,
			},
			({ available }) => available,
		)
		.otherwise(() => undefined);
	const quantity = match(annotations)
		.with(
			{
				outcome: {
					type: "item",
					subject: "item",
				},
			},
			({ outcome }) => <QuantityValue quantity={outcome.quantity} />,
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
						: ` · ${match(annotations.conditionField)
								.with("available", () => "Available")
								.with("runWhile", () => "Run while")
								.with("visible", () => "Visible")
								.exhaustive()}`}
					{annotations.outcomeConditionField === undefined
						? null
						: ` · ${annotations.outcomeConditionField}`}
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
								({ groupUid }) =>
									` · Group: ${project.config.groups.find(({ uid }) => uid === groupUid)?.title ?? "Missing Group"}`,
							)
							.otherwise(() => null)}
					</span>
				)}
				{quantity === undefined ? null : <span>×{quantity}</span>}
				{annotations.counterPresence ? <span>Has Counter</span> : null}
				{annotations.outcome?.type === "counter-transfer" ? (
					<span>Transfer to Replace successor</span>
				) : null}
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
								{outcome.delta > 0 ? "+" : ""}
								{outcome.delta}
							</span>
						),
					)
					.otherwise(() => null)}
				{annotations.input?.type !== "materials" ? null : <span>Consume</span>}
				{annotations.setIndex === undefined ? null : (
					<span>
						{annotations.alternative ? "Alternative set" : "Output set"}{" "}
						{annotations.setIndex + 1} · Weight {annotations.setWeight}
					</span>
				)}
				{annotations.rollIndex === undefined ? null : (
					<span>
						Roll {annotations.rollIndex + 1} ·{" "}
						{annotations.chance === undefined
							? null
							: `${annotations.chance * 100}% chance`}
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
						{annotations.input === undefined ? null : (
							<QueryDetail query={annotations.input.query} />
						)}
						{isMatching(
							{
								type: "item",
							},
							annotations.outcome,
						) ? (
							<DetailFacts>
								{annotations.outcome.destination === undefined ? null : (
									<DetailFact
										label="Destination"
										value={readDropDestinationLabelFn(
											annotations.outcome.destination,
										)}
									/>
								)}
								{!isMatching(
									{
										type: "position",
									},
									annotations.outcome.target,
								) ? null : (
									<DetailFact
										label="Drop origin"
										value={`${annotations.outcome.target.spaceUid} (${annotations.outcome.target.x}, ${annotations.outcome.target.y})`}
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
								label: table?.type === "roll-set" ? "Output set" : "Outcome plan",
								conditionUid: setConditionUid,
							},
							{
								label: "Outcome",
								conditionUid: selectedOutcome?.available,
							},
						].map(({ label, conditionUid }) =>
							conditionUid === undefined || operation === undefined ? null : (
								<div key={label}>
									<p className="mb-1 font-semibold">{label}</p>
									<DetailFacts>
										<ConditionFact
											field="available"
											conditionUid={conditionUid}
											owner={operation.owner}
											nodes={nodes}
										/>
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
