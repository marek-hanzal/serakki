import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

type SettingsDirectoryCommandState =
	| {
			readonly kind: "idle" | "pending";
	  }
	| {
			readonly kind: "error";
			readonly error: unknown;
	  };

/** Builds one independent Settings-owned directory command with shared lifecycle semantics. */
export const createSettingsDirectoryCommandAtomFx = Effect.fn(
	"createSettingsDirectoryCommandAtomFx",
)(
	<Requirements>(
		runtime: RendererCommandRuntime.Commands<Requirements>,
		openDirectoryFx: Effect.Effect<void, unknown, Requirements>,
	) =>
		Effect.sync(() => {
			const runnerAtom = runtime
				.fn((_: void) => openDirectoryFx, {
					concurrent: false,
				})
				.pipe(Atom.keepAlive);

			return Atom.writable(
				(get): SettingsDirectoryCommandState => {
					const result = get(runnerAtom);
					if (
						result.waiting ||
						(AsyncResult.isFailure(result) && Cause.hasInterruptsOnly(result.cause))
					)
						return {
							kind: "pending",
						};
					if (!AsyncResult.isFailure(result))
						return {
							kind: "idle",
						};
					const failure = readExactCauseFailureFn(result.cause);
					if (Option.isNone(failure)) throw result.cause;
					return {
						kind: "error",
						error: failure.value,
					};
				},
				(context) => {
					const result = context.get(runnerAtom);
					// Registry ownership preserves this admission boundary across React remounts.
					if (
						result.waiting ||
						(AsyncResult.isFailure(result) &&
							Option.isNone(readExactCauseFailureFn(result.cause)))
					)
						return;
					context.set(runnerAtom, undefined);
				},
			).pipe(Atom.keepAlive);
		}),
);
