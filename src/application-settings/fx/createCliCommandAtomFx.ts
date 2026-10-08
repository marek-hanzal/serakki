import { match } from "ts-pattern";
import { Cause, Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import type { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

type CliCommand = "read" | "install" | "replace" | "uninstall";

type CliState<Status> =
	| {
			readonly kind: "uninitialized" | "loading";
	  }
	| {
			readonly kind: "ready";
			readonly status: Status;
	  }
	| {
			readonly kind: "pending";
			readonly action: "install" | "replace" | "uninstall";
			readonly status: Status;
	  }
	| {
			readonly kind: "error";
			readonly message: string;
			readonly status?: Status;
	  }
	| {
			readonly kind: "fatal";
			readonly cause: Cause.Cause<unknown>;
	  };

type CliStatus =
	| {
			readonly type: "installed" | "not-installed" | "repairable" | "unavailable";
	  }
	| {
			readonly type: "conflict";
			readonly replaceable: boolean;
	  };

const admitsMutationFn = (command: Exclude<CliCommand, "read">, status: CliStatus) =>
	match(command)
		.with("install", () => status.type === "not-installed" || status.type === "repairable")
		.with("replace", () => status.type === "conflict" && status.replaceable)
		.with("uninstall", () => status.type === "installed" || status.type === "repairable")
		.exhaustive();

interface CreateCliCommandAtomFxProps<Status extends CliStatus, Requirements> {
	readonly readFx: () => Effect.Effect<Status, unknown, Requirements>;
	readonly installFx: () => Effect.Effect<Status, unknown, Requirements>;
	readonly replaceFx: () => Effect.Effect<Status, unknown, Requirements>;
	readonly uninstallFx: () => Effect.Effect<Status, unknown, Requirements>;
}

/** Builds one Settings-owned command authority for a CLI filesystem capability. */
export const createCliCommandAtomFx = Effect.fn("createCliCommandAtomFx")(
	<Status extends CliStatus, Requirements>(
		runtime: RendererCommandRuntime.Commands<Requirements>,
		{
			readFx,
			installFx,
			replaceFx,
			uninstallFx,
		}: CreateCliCommandAtomFxProps<Status, Requirements>,
	) =>
		Effect.sync(() => {
			const stateAtom = Atom.make<CliState<Status>>({
				kind: "uninitialized",
			}).pipe(Atom.keepAlive);
			const runnerAtom = runtime
				.fn(
					(command: CliCommand, get) =>
						Effect.gen(function* () {
							const priorState = get(stateAtom);
							const result = yield* Effect.exit(
								match(command)
									.with("read", readFx)
									.with("install", installFx)
									.with("replace", replaceFx)
									.with("uninstall", uninstallFx)
									.exhaustive(),
							);
							if (Exit.isSuccess(result)) {
								yield* Atom.set(stateAtom, {
									kind: "ready",
									status: result.value,
								});
								return;
							}
							if (Cause.hasInterruptsOnly(result.cause)) {
								return yield* Effect.failCause(result.cause);
							}
							const exactFailure = readExactCauseFailureFn(result.cause);
							if (Option.isNone(exactFailure)) {
								yield* Atom.set(stateAtom, {
									kind: "fatal",
									cause: result.cause,
								});
								return yield* Effect.failCause(result.cause);
							}
							const failure = exactFailure.value;
							yield* Atom.set(stateAtom, {
								kind: "error",
								message:
									failure instanceof Error ? failure.message : String(failure),
								...(priorState.kind === "pending"
									? {
											status: priorState.status,
										}
									: {}),
							});
						}),
					{
						concurrent: false,
					},
				)
				.pipe(Atom.keepAlive);

			return Atom.writable(
				(get) => {
					const state = get(stateAtom);
					if (state.kind === "fatal") throw state.cause;
					return state;
				},
				(context, command: CliCommand) => {
					const state = context.get(stateAtom);
					if (state.kind === "fatal") return;
					if (command === "read") {
						if (state.kind !== "uninitialized" && state.kind !== "error") return;
						if (state.kind === "error" && state.status !== undefined) return;
						context.set(stateAtom, {
							kind: "loading",
						});
					} else {
						if (state.kind !== "ready" && state.kind !== "error") return;
						if (state.status === undefined || !admitsMutationFn(command, state.status))
							return;
						context.set(stateAtom, {
							kind: "pending",
							action: command,
							status: state.status,
						});
					}
					context.set(runnerAtom, command);
				},
			).pipe(Atom.keepAlive);
		}),
);
