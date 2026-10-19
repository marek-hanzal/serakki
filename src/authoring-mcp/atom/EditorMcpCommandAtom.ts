import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { match } from "ts-pattern";
import { EditorMcp } from "~/authoring-mcp/service/EditorMcp";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

import type { EditorMcpCommandSchema } from "~/authoring-mcp/schema/EditorMcpCommandSchema";
import type { EditorMcpConfigurationSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";
import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

export namespace EditorMcpCommandAtom {
	export type Action = EditorMcpCommandSchema.Type | "configure" | "read";

	export type Command =
		| {
				readonly type: "read";
		  }
		| {
				readonly type: "synchronize";
				readonly overview: EditorMcpOverviewSchema.Type;
		  }
		| {
				readonly type: "configure";
				readonly configuration: EditorMcpConfigurationSchema.Type;
				readonly onConfiguredFn?: () => void;
		  }
		| {
				readonly type: "execute";
				readonly command: EditorMcpCommandSchema.Type;
		  };

	export type State =
		| {
				readonly kind: "uninitialized" | "loading";
		  }
		| {
				readonly kind: "ready";
				readonly overview: EditorMcpOverviewSchema.Type;
		  }
		| {
				readonly kind: "pending";
				readonly action: Action;
				readonly overview: EditorMcpOverviewSchema.Type;
		  }
		| {
				readonly kind: "error";
				readonly message: string;
				readonly overview?: EditorMcpOverviewSchema.Type;
		  };
}

type RunnerCommand = Exclude<
	EditorMcpCommandAtom.Command,
	{
		readonly type: "synchronize";
	}
>;

interface OverviewPublication {
	readonly overview: EditorMcpOverviewSchema.Type;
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
			const mcp = Option.getOrUndefined(yield* Effect.serviceOption(EditorMcp));
			if (mcp === undefined)
				return yield* Effect.fail(new Error("MCP is unavailable in this Editor."));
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
						type: "configure",
					},
					({ configuration }) =>
						mcp.configureFx(configuration).pipe(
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
		// Configure settlement is independent of an overview event overtaking its response.
		if (command.type === "configure") yield* Effect.sync(() => command.onConfiguredFn?.());
	});
}).pipe(Atom.keepAlive);

/** Owns MCP configuration and lifecycle command settlement across its routed tabs. */
export const EditorMcpCommandAtom = Atom.writable(
	(get): EditorMcpCommandAtom.State => {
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
	(context, command: EditorMcpCommandAtom.Command) => {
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
