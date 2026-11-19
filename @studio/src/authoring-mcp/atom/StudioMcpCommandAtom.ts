import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { match } from "ts-pattern";
import { StudioMcp } from "~studio/authoring-mcp/service/StudioMcp";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

import type { StudioMcpCommandSchema } from "~studio/authoring-mcp/schema/StudioMcpCommandSchema";
import type { StudioMcpOverviewSchema } from "~studio/authoring-mcp/schema/StudioMcpOverviewSchema";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

export namespace StudioMcpCommandAtom {
	export type Action = StudioMcpCommandSchema.Type | "read";

	export type Command =
		| {
				readonly type: "read";
		  }
		| {
				readonly type: "synchronize";
				readonly overview: StudioMcpOverviewSchema.Type;
		  }
		| {
				readonly type: "execute";
				readonly command: StudioMcpCommandSchema.Type;
		  };

	export type State =
		| {
				readonly kind: "uninitialized" | "loading";
		  }
		| {
				readonly kind: "ready";
				readonly overview: StudioMcpOverviewSchema.Type;
		  }
		| {
				readonly kind: "pending";
				readonly action: Action;
				readonly overview: StudioMcpOverviewSchema.Type;
		  }
		| {
				readonly kind: "error";
				readonly message: string;
				readonly overview?: StudioMcpOverviewSchema.Type;
		  };
}

type RunnerCommand = Exclude<
	StudioMcpCommandAtom.Command,
	{
		readonly type: "synchronize";
	}
>;

interface OverviewPublication {
	readonly overview: StudioMcpOverviewSchema.Type;
	readonly identity: object;
}

const OverviewAtom = Atom.make<OverviewPublication | undefined>(undefined).pipe(Atom.keepAlive);
const RequestAtom = Atom.make<
	| {
			readonly command: RunnerCommand;
			readonly publicationIdentity: object | undefined;
	  }
	| undefined
>(undefined).pipe(Atom.keepAlive);

const RunnerAtom = RendererCommandRuntime.atom((get) => {
	const request = get(RequestAtom);
	if (request === undefined) return Effect.never;
	return Effect.gen(function* () {
		const { command } = request;
		const result = yield* Effect.gen(function* () {
			const mcp = Option.getOrUndefined(yield* Effect.serviceOption(StudioMcp));
			if (mcp === undefined)
				return yield* Effect.fail(new Error("MCP is unavailable in this Studio."));
			return yield* match(command)
				.with(
					{
						type: "read",
					},
					() =>
						mcp.readOverviewFx.pipe(
							Effect.map((overview) => ({
								overview,
							})),
						),
				)
				.with(
					{
						type: "execute",
					},
					({ command: requestedCommand }) => mcp.executeCommandFx(requestedCommand),
				)
				.exhaustive();
		});
		// Nontracking publication keeps SSE updates from rerunning an admitted command.
		// Its response is usable only if no publication overtook its admission snapshot.
		yield* Atom.update(OverviewAtom, (current) =>
			current?.identity === request.publicationIdentity
				? {
						overview: result.overview,
						identity: {},
					}
				: current,
		);
	});
}).pipe(Atom.keepAlive);

/** Owns MCP lifecycle command settlement across routed Studio surfaces. */
export const StudioMcpCommandAtom = Atom.writable(
	(get): StudioMcpCommandAtom.State => {
		const publication = get(OverviewAtom);
		const overview = publication?.overview;
		const request = get(RequestAtom);
		if (request === undefined)
			return overview === undefined
				? {
						kind: "uninitialized",
					}
				: {
						kind: "ready",
						overview,
					};
		const result = get(RunnerAtom);
		const unresolved = AsyncResult.isInitial(result) || result.waiting;
		const interrupted = AsyncResult.isFailure(result) && Cause.hasInterruptsOnly(result.cause);
		if (unresolved || interrupted)
			return overview === undefined
				? {
						kind: "loading",
					}
				: {
						kind: "pending",
						action:
							request.command.type === "execute"
								? request.command.command
								: request.command.type,
						overview,
					};
		if (AsyncResult.isFailure(result)) {
			const failure = readExactCauseFailureFn(result.cause);
			if (Option.isNone(failure)) throw result.cause;
			return {
				kind: "error",
				message:
					failure.value instanceof Error ? failure.value.message : String(failure.value),
				...(overview === undefined
					? {}
					: {
							overview,
						}),
			};
		}
		return overview === undefined
			? {
					kind: "uninitialized",
				}
			: {
					kind: "ready",
					overview,
				};
	},
	(context, command: StudioMcpCommandAtom.Command) => {
		if (command.type === "synchronize") {
			context.set(OverviewAtom, {
				overview: command.overview,
				identity: {},
			});
			return;
		}
		if (context.get(RequestAtom) !== undefined) {
			const result = context.get(RunnerAtom);
			if (AsyncResult.isInitial(result) || result.waiting) return;
			if (
				AsyncResult.isFailure(result) &&
				Option.isNone(readExactCauseFailureFn(result.cause))
			)
				return;
		}
		const publication = context.get(OverviewAtom);
		if (command.type !== "read" && publication === undefined) return;
		context.set(RequestAtom, {
			command,
			publicationIdentity: publication?.identity,
		});
	},
).pipe(Atom.keepAlive);
