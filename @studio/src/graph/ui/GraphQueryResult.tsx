import { match } from "ts-pattern";
import type { ReactNode } from "react";
import { GitBranch, LoaderCircle, TriangleAlert } from "lucide-react";
import type { GraphResult } from "~studio/graph/type/GraphResult";
import type { StudioGraphQueryState } from "~studio/graph/type/StudioGraphQueryState";
import { GraphEdgeRow } from "~studio/graph/ui/GraphEdgeRow";
import { Status } from "~/primitive/ui/Status";

/** Shared graph results preserve bounded answers and explicit empty/error/loading states. */
export const GraphQueryResult = ({
	state,
	renderResultFn,
}: {
	readonly state: StudioGraphQueryState;
	readonly renderResultFn?: (result: GraphResult) => ReactNode;
}) => {
	return match(state)
		.with(
			{
				status: "loading",
			},
			() => (
				<Status
					icon={LoaderCircle}
					title="Loading relationships…"
					variant="flat"
				/>
			),
		)
		.with(
			{
				status: "error",
			},
			({ message }) => (
				<Status
					icon={TriangleAlert}
					title="Relationships could not be loaded"
					description={message}
					variant="flat"
				/>
			),
		)
		.with(
			{
				status: "ready",
			},
			({ result }) => (
				<div
					className="ak-list grid content-start gap-2"
					data-ui="StudioGraphResult"
				>
					{result.truncated ? (
						<p
							className="text-sm text-muted"
							data-ui="StudioGraphTruncated"
						>
							This result is incomplete.{" "}
							{result.reasons
								.map(
									(reason) =>
										(
											({
												depth: "More steps are available",
												limit: "Too many connections",
												expansions: "Too many routes to explore",
												timeout: "The search took too long",
											}) as const
										)[reason],
								)
								.join(" · ")}
						</p>
					) : null}
					{result.edges.length === 0 ? (
						<Status
							icon={GitBranch}
							title={
								result.truncated
									? "No relationship found within these limits"
									: "No matching relationships"
							}
							variant="flat"
						/>
					) : null}
					{result.edges.length > 0 &&
						(renderResultFn !== undefined
							? renderResultFn(result)
							: result.edges.map((edge) => (
									<GraphEdgeRow
										key={edge.id}
										edge={edge}
										nodes={result.nodes}
										operation={result.operations.find(
											(operation) => operation.id === edge.operationId,
										)}
									/>
								)))}
				</div>
			),
		)
		.exhaustive();
};
