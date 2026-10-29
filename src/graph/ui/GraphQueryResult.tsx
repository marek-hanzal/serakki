import { match } from "ts-pattern";
import { GraphNodeReference } from "~/graph/ui/GraphNodeReference";
import { ArrowRight, GitBranch, LoaderCircle, TriangleAlert } from "lucide-react";
import type { StudioGraphQueryState } from "~/graph/type/StudioGraphQueryState";
import { GraphEdgeRow } from "~/graph/ui/GraphEdgeRow";
import { Status } from "~/ui/ui/Status";

/** Shared graph results preserve bounded answers and explicit empty/error/loading states. */
export const GraphQueryResult = ({
	state,
	showPaths = false,
}: {
	readonly state: StudioGraphQueryState;
	readonly showPaths?: boolean;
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
							Only some connections are shown. Narrow your search to see more.{" "}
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
					{showPaths && result.paths.length > 0 ? (
						<details
							className="rounded-lg border border-line p-3"
							data-ui="StudioGraphPaths"
							open
						>
							<summary className="cursor-pointer text-sm font-semibold">
								Paths
							</summary>
							<div className="mt-3 grid gap-2">
								{result.paths.map((path) => (
									<div
										className="flex flex-wrap items-center gap-2"
										key={JSON.stringify(path.edges)}
									>
										{path.nodes.map((id, index) => (
											<span
												key={`${index}:${id}`}
												className="inline-flex items-center gap-2"
											>
												{index === 0 ? null : (
													<ArrowRight className="size-4 shrink-0 text-muted" />
												)}
												<GraphNodeReference
													id={id}
													node={result.nodes.find(
														(node) => node.id === id,
													)}
												/>
											</span>
										))}
									</div>
								))}
							</div>
						</details>
					) : null}
					{result.edges.map((edge) => (
						<GraphEdgeRow
							key={edge.id}
							edge={edge}
							nodes={result.nodes}
							operation={result.operations.find(
								(operation) => operation.id === edge.operationId,
							)}
						/>
					))}
				</div>
			),
		)
		.exhaustive();
};
