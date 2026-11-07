import { readGraphInfluenceIdFn } from "~/graph/fn/readGraphInfluenceIdFn";
import { SelectorDetail } from "~/item-authoring/ui/SelectorDetail";
import { readDropTargetLabelFn } from "~/outcome/fn/readDropTargetLabelFn";
import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { ArrowRight } from "lucide-react";
import { useMemo } from "react";
import { match, P } from "ts-pattern";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import type { GraphResult } from "~/graph/type/GraphResult";
import { GraphEdgeKindLabels } from "~/graph/constant/GraphEdgeKindLabels";
import { GraphNodeReference } from "~/graph/ui/GraphNodeReference";
import { GraphOriginLink } from "~/graph/ui/GraphOriginLink";
import { ProductionLineInputs } from "~/item-authoring/ui/ProductionLineInputs";
import { QuantityValue } from "~/item-definition/ui/QuantityValue";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";

interface SourceGroup {
	readonly from: string;
	readonly step: number;
	readonly edges: readonly GraphEdge[];
}

/** Shortest discovery depth orders sources; all returned occurrences, including cycles, stay visible. */
const groupSourcesFn = (result: GraphResult, root: string): readonly SourceGroup[] => {
	const depth = new Map([
		[
			root,
			0,
		],
	]);
	for (const path of result.paths)
		for (const [index, id] of path.nodes.entries())
			depth.set(id, Math.min(depth.get(id) ?? index, index));
	return Array.from(
		Map.groupBy(result.edges, (edge) => edge.from),
		([from, edges]) => ({
			from,
			step: (depth.get(from) ?? 0) + 1,
			edges,
		}),
	).sort((a, b) => a.step - b.step);
};

const Node = ({ id, result }: { readonly id: string; readonly result: GraphResult }) => (
	<GraphNodeReference
		id={id}
		node={result.nodes.find((node) => node.id === id)}
	/>
);

const readLogicOwnerFn = (owner: string) =>
	match(owner)
		.with(P.string.startsWith("space:"), (owner) => ({
			ownerSpaceUid: owner.slice("space:".length),
		}))
		.with(P.string.startsWith("item:"), (owner) => ({
			ownerItemUid: owner.slice("item:".length),
		}))
		.otherwise(() => undefined);

const createSourceSearchFn = (sources: readonly SourceGroup[], result: GraphResult) => {
	const titles = new Map(
		result.nodes.map((node) => [
			node.id,
			node.title,
		]),
	);
	const operations = new Map(
		result.operations.map((operation) => [
			operation.id,
			operation,
		]),
	);
	const searchFn = createFuzzySearchFn({
		candidates: result.edges.map((edge) => {
			const operation =
				edge.operationId === undefined ? undefined : operations.get(edge.operationId);
			return {
				value: edge.id,
				terms: [
					titles.get(edge.from) ?? "",
					titles.get(edge.to) ?? "",
					match(operation)
						.with(
							{
								kind: "line",
							},
							({ data }) => data.title,
						)
						.otherwise((value) => value?.kind ?? ""),
					GraphEdgeKindLabels[edge.kind],
				],
				identityTerms: [
					edge.from,
					edge.to,
				],
			};
		}),
	});
	return (search: string): readonly SourceGroup[] => {
		if (search.trim() === "") return sources;
		const matches = new Set(searchFn(search));
		// Search chooses occurrences; shortest-step/source grouping retains traversal meaning.
		return sources
			.map((source) => ({
				...source,
				edges: source.edges.filter((edge) => matches.has(edge.id)),
			}))
			.filter((source) => source.edges.length > 0);
	};
};

const groupOperationsFn = (edges: readonly GraphEdge[], result: GraphResult) =>
	Array.from(
		Map.groupBy(edges, (edge) => edge.operationId),
		([id, occurrences]) => ({
			id,
			edges: occurrences,
			operation: result.operations.find((entry) => entry.id === id),
		}),
	).sort((a, b) => {
		if (a.operation?.owner !== b.operation?.owner || a.operation?.kind !== b.operation?.kind)
			return 0;
		const left = a.operation?.source[3];
		const right = b.operation?.source[3];
		return typeof left === "number" && typeof right === "number" ? left - right : 0;
	});

const OperationSummary = ({
	operation,
	result,
}: {
	readonly operation: GraphOperation;
	readonly result: GraphResult;
}) => {
	const project = useStudioProject();
	const owner = result.nodes.find((node) => node.id === operation.owner);
	const logicOwner = readLogicOwnerFn(operation.owner);
	const ownerItem = match(logicOwner)
		.with(
			{
				ownerItemUid: P.select(),
			},
			(uid) => project.config.itemById.get(uid),
		)
		.otherwise(() => undefined);
	return match(operation)
		.with(
			{
				kind: "line",
			},
			({ data, execution, selfItemUids, interactionAvailableConditionUid }) => {
				const conditions = [
					...(execution?.available === undefined
						? []
						: [
								{
									field: "available",
									uid: execution.available,
								},
							]),
					...(interactionAvailableConditionUid === undefined
						? []
						: [
								{
									field: "interaction available",
									uid: interactionAvailableConditionUid,
								},
							]),
					...match(execution)
						.with(
							{
								type: "production",
							},
							(production) =>
								production.visible === undefined
									? []
									: [
											{
												field: "visible",
												uid: production.visible,
											},
										],
						)
						.with(
							{
								type: "reaction",
								conditionUid: P.select(),
							},
							(uid) => [
								{
									field: "trigger",
									uid,
								},
							],
						)
						.otherwise(() => []),
				];
				return (
					<>
						<h4 className="font-semibold text-foreground">
							{data.title || "Untitled Line"}
						</h4>
						<p className="text-xs leading-5 text-muted">
							{match(execution)
								.with(
									{
										type: "production",
									},
									(production) =>
										`Manual · Base time ${formatDurationFn(production.runtimeMs)}${production.default ? " · Default" : ""}`,
								)
								.with(
									{
										type: "interval",
									},
									({ weight }) =>
										`${owner?.intervalSeconds === undefined ? "On Interval" : `Every ${formatDurationFn(owner.intervalSeconds * 1000)}`} · Weight ${weight}`,
								)
								.with(
									{
										type: "lifetime",
									},
									({ weight }) => `When Lifetime ends · Weight ${weight}`,
								)
								.with(
									{
										type: "interaction",
									},
									(use) =>
										`Apply/Receive · ${use.interactionBranch === "dragged" ? "Dragged Item" : "Target Item"} · Weight ${use.weight}`,
								)
								.with(
									{
										type: "reaction",
									},
									(reaction) =>
										`Reaction: ${reaction.reactionTitle} · Weight ${reaction.weight} · Waits until a Line settles`,
								)
								.exhaustive()}
						</p>
						<dl className="grid gap-1 text-xs">
							{conditions.map(({ field, uid }) => (
								<div
									key={field}
									className="flex flex-wrap items-center gap-2"
								>
									<dt className="text-muted">
										{field[0].toUpperCase()}
										{field.slice(1)} Condition
									</dt>
									<dd>
										<Node
											id={
												logicOwner === undefined
													? uid
													: readGraphLogicIdFn({
															kind: "condition",
															...logicOwner,
															uid,
														})
											}
											result={result}
										/>
									</dd>
								</div>
							))}
						</dl>
						{(execution?.influences?.length ?? 0) === 0 ? null : (
							<div className="flex flex-wrap gap-2 text-xs">
								<span className="text-muted">Influences</span>
								{execution?.influences?.map((influence) => (
									<Node
										key={influence.uid}
										id={readGraphInfluenceIdFn({
											ownerItemUid: operation.owner.slice("item:".length),
											consumer: {
												type: "production",
												uid: execution.sourceUid,
											},
											uid: influence.uid,
										})}
										result={result}
									/>
								))}
							</div>
						)}
						{data.input.length === 0 ? null : (
							<ProductionLineInputs
								input={data.input}
								ownerItem={ownerItem}
								selfItemUid={selfItemUids?.length === 1 ? selfItemUids[0] : null}
							/>
						)}
					</>
				);
			},
		)
		.with(
			{
				kind: "interaction",
			},
			({ data }) => (
				<>
					<h4 className="font-semibold text-foreground">
						{data.on === "receive" ? "Receive" : "Apply"}
					</h4>
					<SelectorDetail selector={data.selector} />
					{data.available === undefined ? null : (
						<p className="text-xs text-muted">
							Available Condition:{" "}
							<Node
								id={
									logicOwner === undefined
										? data.available
										: readGraphLogicIdFn({
												kind: "condition",
												...logicOwner,
												uid: data.available,
											})
								}
								result={result}
							/>
						</p>
					)}
					<p className="text-xs text-muted">
						Dragged: {readInteractionActionSummaryFn(data.dragged)} · Target:{" "}
						{readInteractionActionSummaryFn(data.receiver)}
					</p>
				</>
			),
		)
		.with(
			{
				kind: "interaction-branch",
			},
			({ interaction, branch }) => (
				<h4 className="font-semibold">
					{interaction.on === "apply" ? "Apply" : "Receive"} ·{" "}
					{branch === "dragged" ? "Dragged" : "Target"} Outputs
				</h4>
			),
		)
		.with(
			{
				kind: "reaction",
			},
			({ data }) => <h4 className="font-semibold">{data.title}</h4>,
		)
		.with(
			{
				kind: "lifetime",
			},
			({ data }) => (
				<>
					<h4 className="font-semibold">Lifetime</h4>
					<p className="text-xs text-muted">{formatDurationFn(data.durationMs)}</p>
				</>
			),
		)
		.with(
			{
				kind: "interval",
			},
			({ data }) => (
				<>
					<h4 className="font-semibold">Interval</h4>
					<p className="text-xs text-muted">Every {formatDurationFn(data.intervalMs)}</p>
				</>
			),
		)
		.exhaustive();
};

const Relationship = ({
	edge,
	operation,
	result,
}: {
	readonly edge: GraphEdge;
	readonly operation?: GraphOperation;
	readonly result: GraphResult;
}) => {
	const outcome = edge.annotations.outcome;
	const outcomeConditionUid = outcome?.available;
	const project = useStudioProject();
	const logicOwner = match(operation)
		.with(
			{
				owner: P.select(),
			},
			readLogicOwnerFn,
		)
		.otherwise(() =>
			match(edge.source[1])
				.with(P.string, (ownerItemUid) => ({
					ownerItemUid,
				}))
				.otherwise(() => undefined),
		);
	const orderDetail = match(outcome)
		.with(
			{
				type: "order",
			},
			(order) => {
				const target = project.config.itemById.get(edge.to.slice("item:".length));
				const production = target?.production?.lines.find(
					({ uid }) => uid === order.productionUid,
				);
				const line = production;
				const reach = match(order.target)
					.with(
						{
							type: "self",
						},
						() => "Self",
					)
					.with(
						{
							type: "query",
						},
						({ distance }) => BoardDistancePresentation[distance].label,
					)
					.exhaustive();
				return `${reach} · ${line?.title || "Production"} · ${order.productionUid}`;
			},
		)
		.otherwise(() => undefined);
	const itemOutcome = match(outcome)
		.with(
			{
				type: "item",
				subject: "item",
			},
			(item) => item,
		)
		.otherwise(() => undefined);
	return (
		<div
			className="grid gap-2 py-2"
			data-ui="StudioChainRelationship"
			data-edge-id={edge.id}
		>
			<div className="flex min-w-0 items-center gap-3">
				<ArrowRight className="size-4 shrink-0 text-subtle" />
				<div className="min-w-0 flex-1">
					<Node
						id={edge.to}
						result={result}
					/>
				</div>
				{itemOutcome === undefined ? null : (
					<span className="shrink-0 text-sm font-semibold tabular-nums">
						×<QuantityValue quantity={itemOutcome.quantity} />
					</span>
				)}
			</div>
			<div className="ml-7 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
				<span>{GraphEdgeKindLabels[edge.kind]}</span>
				{orderDetail === undefined ? null : <span>{orderDetail}</span>}
				{edge.annotations.chance === undefined ? null : (
					<span>{edge.annotations.chance * 100}% chance</span>
				)}
				{itemOutcome === undefined ? null : (
					<span>
						{itemOutcome.placement === "random" ? "Random placement" : "Drop"}
						{itemOutcome.destination === undefined
							? ""
							: ` · ${readSpaceDestinationLabelFn(itemOutcome.destination)}`}
						{itemOutcome.target?.type === "position"
							? ` · ${readDropTargetLabelFn({
									target: itemOutcome.target,
									items: project.config.itemById,
									spaces: project.config.spaces,
								})}`
							: ""}
					</span>
				)}
				{edge.annotations.position === undefined ? null : (
					<span>
						({edge.annotations.position.x}, {edge.annotations.position.y})
					</span>
				)}
				<GraphOriginLink
					edge={edge}
					operation={operation}
					label={
						edge.annotations.outcomeIndex === undefined
							? "Open source"
							: `Outcome ${edge.annotations.outcomeIndex + 1}`
					}
				/>
			</div>
			{outcomeConditionUid === undefined ? null : (
				<div className="ml-7 flex flex-wrap gap-x-3 gap-y-1 text-xs">
					<span>
						Available:{" "}
						{logicOwner === undefined ? null : (
							<Node
								id={readGraphLogicIdFn({
									kind: "condition",
									...logicOwner,
									uid: outcomeConditionUid,
								})}
								result={result}
							/>
						)}
					</span>
				</div>
			)}
		</div>
	);
};

const OperationResults = ({
	edges,
	operation,
	result,
}: {
	readonly edges: readonly GraphEdge[];
	readonly operation?: GraphOperation;
	readonly result: GraphResult;
}) => {
	const table = match(operation)
		.with(
			{
				kind: "line",
			},
			({ data }) => data.outcome,
		)
		.otherwise(() => undefined);
	const logicOwner = operation === undefined ? undefined : readLogicOwnerFn(operation.owner);
	return (
		<div className="grid min-w-0 gap-2">
			{Array.from(
				Map.groupBy(edges, (edge) => edge.annotations.setIndex),
				([setIndex, setEdges]) => {
					const setConditionUid =
						table?.type === "roll-set"
							? table.sets[setIndex ?? 0]?.available
							: undefined;
					const rolls = Map.groupBy(setEdges, (edge) => edge.annotations.rollIndex);
					return (
						<div
							key={setIndex ?? "direct"}
							className="grid gap-1"
							data-ui="StudioChainOutputSet"
							data-set-index={setIndex}
						>
							{setIndex === undefined ? null : (
								<div className="flex flex-wrap items-center gap-2 text-xs text-muted">
									<span className="font-semibold">
										{setEdges[0].annotations.alternative
											? "Alternative"
											: "Output set"}{" "}
										{setIndex + 1}
									</span>
									<span>Weight {setEdges[0].annotations.setWeight}</span>
								</div>
							)}
							{setConditionUid === undefined || logicOwner === undefined ? null : (
								<div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
									<span>
										Available:{" "}
										<Node
											id={readGraphLogicIdFn({
												kind: "condition",
												...logicOwner,
												uid: setConditionUid,
											})}
											result={result}
										/>
									</span>
								</div>
							)}
							{Array.from(rolls, ([rollIndex, rollEdges]) => (
								<div
									key={rollIndex ?? "direct"}
									className="grid data-[ui-grouped=true]:border-l data-[ui-grouped=true]:border-line data-[ui-grouped=true]:pl-3"
									data-roll-index={rollIndex}
									{...readDataUiFn({
										dataUi: "StudioChainRoll",
										state: {
											grouped: rolls.size > 1,
										},
									})}
								>
									{rollIndex === undefined || rolls.size <= 1 ? null : (
										<p className="text-xs leading-5 text-muted">
											Roll {rollIndex + 1}
										</p>
									)}
									{rollEdges.map((edge) => (
										<Relationship
											key={edge.id}
											edge={edge}
											operation={operation}
											result={result}
										/>
									))}
								</div>
							))}
						</div>
					);
				},
			)}
		</div>
	);
};

/** Groups the bounded subgraph for reading, without merging parallel occurrences or evaluating rules. */
export const ItemChainResult = ({
	result,
	itemUid,
	search = "",
}: {
	readonly result: GraphResult;
	readonly itemUid: string;
	readonly search?: string;
}) => {
	const searchFn = useMemo(
		() => createSourceSearchFn(groupSourcesFn(result, `item:${itemUid}`), result),
		[
			result,
			itemUid,
		],
	);
	const sources = useMemo(
		() => searchFn(search),
		[
			searchFn,
			search,
		],
	);
	const shown = sources.reduce((count, source) => count + source.edges.length, 0);
	return (
		<div
			className="grid gap-6 [&_[data-ui=StudioItemThumbnail]]:size-8"
			data-ui="StudioItemChainResult"
		>
			<p className="text-xs text-muted">
				{shown} of {result.edges.length} relationships · {sources.length}{" "}
				{sources.length === 1 ? "source" : "sources"}
			</p>
			{shown === 0 ? (
				<p className="text-sm text-muted">No relationships match this filter.</p>
			) : null}
			{Array.from(
				Map.groupBy(sources, (source) => source.step),
				([step, groups]) => (
					<section
						key={step}
						className="grid gap-3"
						data-ui="StudioChainStep"
						data-step={step}
					>
						<div className="flex items-center gap-3">
							<h2 className="text-sm font-semibold text-foreground">
								{step === 1 ? "Direct effects" : `Step ${step}`}
							</h2>
							<div className="h-px flex-1 bg-line" />
						</div>
						{groups.map((group) => (
							<article
								key={group.from}
								className="overflow-hidden rounded-xl border border-line"
								data-ui="StudioChainSource"
								data-source-id={group.from}
							>
								<header className="flex items-center gap-3 border-b border-line bg-surface/60 px-4 py-3">
									<span className="text-xs text-muted">From</span>
									<Node
										id={group.from}
										result={result}
									/>
								</header>
								<div className="divide-y divide-line">
									{groupOperationsFn(group.edges, result).map(
										({ id: operationId, edges, operation }) => {
											return (
												<div
													key={operationId ?? "structural"}
													className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-6 p-4"
													data-ui="StudioChainOperation"
													data-operation-id={operationId}
												>
													<div className="grid min-w-0 content-start gap-2 text-sm">
														{operation === undefined ? (
															<p className="font-semibold">
																{GraphEdgeKindLabels[edges[0].kind]}
															</p>
														) : (
															<OperationSummary
																operation={operation}
																result={result}
															/>
														)}
													</div>
													<OperationResults
														edges={edges}
														operation={operation}
														result={result}
													/>
												</div>
											);
										},
									)}
								</div>
							</article>
						))}
					</section>
				),
			)}
		</div>
	);
};
import { readInteractionActionSummaryFn } from "~/item-authoring/fn/readInteractionActionSummaryFn";
