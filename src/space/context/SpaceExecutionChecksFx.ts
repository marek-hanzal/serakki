import { Context } from "effect";
import type { readSpaceExecutionContextIssuesFn } from "~/space/fn/readSpaceExecutionContextIssuesFn";

/** Authored compatibility for exact immutable Space definitions in the acquired game. */
export class SpaceExecutionChecksFx extends Context.Service<
	SpaceExecutionChecksFx,
	SpaceExecutionChecksFx.Service
>()("SpaceExecutionChecksFx") {}

export namespace SpaceExecutionChecksFx {
	export type Service = ReadonlyMap<
		readSpaceExecutionContextIssuesFn.Props,
		readonly readSpaceExecutionContextIssuesFn.Issue[]
	>;
}
