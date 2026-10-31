import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { JobSchema } from "~/line-execution/schema/JobSchema";
import { readItemTerminalStateFn } from "~/item-terminal/fn/readItemTerminalStateFn";
import { isTerminalJobFn } from "~/line-execution/fn/isTerminalJobFn";

/** A terminal line or self-depleting job removes its visible owner at completion. */
export const readJobOwnerExitFn = ({
	owner,
	job,
}: {
	readonly owner: BoardRuntimeItemSchema.Type;
	readonly job: JobSchema.Type;
}) => {
	const terminalJob = isTerminalJobFn(job);
	if (!terminalJob && job.terminalCause === undefined) return undefined;
	const terminal = readItemTerminalStateFn(owner);
	const cause = terminalJob ? job.terminalCause : terminal?.cause;
	return cause !== undefined
		? {
				cause,
				overflow:
					(owner.item.terminationMode ?? "loose-kill") === "kill-switch"
						? ("discard" as const)
						: undefined,
			}
		: undefined;
};
