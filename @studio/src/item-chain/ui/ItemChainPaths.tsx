import { ArrowRight, GitBranch } from "lucide-react";
import type { GraphResult } from "~studio/graph/type/GraphResult";
import { GraphEdgeKindLabels } from "~studio/graph/constant/GraphEdgeKindLabels";
import { GraphNodeReference } from "~studio/graph/ui/GraphNodeReference";
import { GraphOriginLink } from "~studio/graph/ui/GraphOriginLink";
import { Status } from "~/primitive/ui/Status";

const Node = ({ id, result }: { readonly id: string; readonly result: GraphResult }) => (
	<GraphNodeReference
		id={id}
		node={result.nodes.find((node) => node.id === id)}
	/>
);

/** Traversal supplies one shortest discovery route per destination, not exhaustive path enumeration. */
export const ItemChainPaths = ({ result }: { readonly result: GraphResult }) => (
	<div
		className="grid gap-3 [&_[data-ui=StudioItemThumbnail]]:size-8"
		data-ui="StudioItemPaths"
	>
		{result.paths.length === 0 ? (
			<Status
				icon={GitBranch}
				title="No further destinations"
				description="Self relationships remain visible in Chain."
				variant="flat"
			/>
		) : null}
		{result.paths.map((path) => (
			<article
				className="grid gap-3 rounded-xl border border-line p-4"
				key={JSON.stringify(path.edges)}
			>
				<div className="flex items-center justify-between gap-3">
					<Node
						id={path.nodes[path.nodes.length - 1]}
						result={result}
					/>
					<span className="text-xs text-muted">
						{path.edges.length} {path.edges.length === 1 ? "step" : "steps"}
					</span>
				</div>
				<ol className="grid gap-2 border-t border-line pt-3">
					{path.edges.map((id, index) => {
						const edge = result.edges.find((edge) => edge.id === id);
						if (edge === undefined) return null;
						const operation = result.operations.find(
							(entry) => entry.id === edge.operationId,
						);
						return (
							<li
								key={id}
								className="flex flex-wrap items-center gap-2 text-sm"
							>
								<span className="w-5 text-xs tabular-nums text-subtle">
									{index + 1}.
								</span>
								<Node
									id={edge.from}
									result={result}
								/>
								<ArrowRight className="size-4 shrink-0 text-subtle" />
								<Node
									id={edge.to}
									result={result}
								/>
								<span className="text-xs text-muted">
									{GraphEdgeKindLabels[edge.kind]}
								</span>
								<GraphOriginLink
									edge={edge}
									operation={operation}
								/>
							</li>
						);
					})}
				</ol>
			</article>
		))}
	</div>
);
