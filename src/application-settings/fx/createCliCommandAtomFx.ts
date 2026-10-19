import { match } from "ts-pattern";
import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

type CliCommand = "read" | "install" | "replace" | "uninstall";

export type CliState<Status> =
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
			// Request identity makes an accepted retry rerun even when its command is unchanged.
			const requestAtom = Atom.make<
				| {
						readonly command: CliCommand;
				  }
				| undefined
			>(undefined).pipe(Atom.keepAlive);
			const resultAtom = runtime
				.atom((get) => {
					const request = get(requestAtom);
					if (request === undefined) return Effect.never;
					return match(request.command)
						.with("read", readFx)
						.with("install", installFx)
						.with("replace", replaceFx)
						.with("uninstall", uninstallFx)
						.exhaustive();
				})
				.pipe(Atom.keepAlive);

			return Atom.writable(
				(get): CliState<Status> => {
					const request = get(requestAtom);
					if (request === undefined)
						return {
							kind: "uninitialized",
						};
					const result = get(resultAtom);
					const status = AsyncResult.value(result);
					const unresolved = AsyncResult.isInitial(result) || result.waiting;
					const interrupted =
						AsyncResult.isFailure(result) && Cause.hasInterruptsOnly(result.cause);
					if (unresolved || interrupted) {
						return request.command === "read" || Option.isNone(status)
							? {
									kind: "loading",
								}
							: {
									kind: "pending",
									action: request.command,
									status: status.value,
								};
					}
					if (AsyncResult.isSuccess(result))
						return {
							kind: "ready",
							status: result.value,
						};
					const failure = readExactCauseFailureFn(result.cause);
					if (Option.isNone(failure)) throw result.cause;
					return {
						kind: "error",
						message:
							failure.value instanceof Error
								? failure.value.message
								: String(failure.value),
						...(Option.isSome(status)
							? {
									status: status.value,
								}
							: {}),
					};
				},
				(context, command: CliCommand) => {
					const request = context.get(requestAtom);
					const result = request === undefined ? undefined : context.get(resultAtom);
					if (result !== undefined) {
						if (AsyncResult.isInitial(result) || result.waiting) return;
						if (
							AsyncResult.isFailure(result) &&
							Option.isNone(readExactCauseFailureFn(result.cause))
						)
							return;
					}
					const status =
						result === undefined ? Option.none<Status>() : AsyncResult.value(result);
					if (command === "read") {
						if (
							result !== undefined &&
							(!AsyncResult.isFailure(result) || Option.isSome(status))
						)
							return;
					} else {
						if (Option.isNone(status) || !admitsMutationFn(command, status.value))
							return;
					}
					context.set(requestAtom, {
						command,
					});
				},
			).pipe(Atom.keepAlive);
		}),
);
