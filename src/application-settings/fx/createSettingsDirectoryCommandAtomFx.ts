import { Cause, Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import type { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

type SettingsDirectoryCommandState =
	| {
			readonly kind: "idle" | "pending";
	  }
	| {
			readonly kind: "error";
			readonly error: unknown;
	  }
	| {
			readonly kind: "fatal";
			readonly cause: Cause.Cause<unknown>;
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
			const stateAtom = Atom.make<SettingsDirectoryCommandState>({
				kind: "idle",
			}).pipe(Atom.keepAlive);
			const runnerAtom = runtime
				.fn(
					(_: void) =>
						Effect.gen(function* () {
							const result = yield* Effect.exit(openDirectoryFx);
							if (Exit.isSuccess(result)) {
								yield* Atom.set(stateAtom, {
									kind: "idle",
								});
								return;
							}
							if (Cause.hasInterruptsOnly(result.cause))
								return yield* Effect.failCause(result.cause);
							return yield* Option.match(readExactCauseFailureFn(result.cause), {
								onSome: (error) =>
									Atom.set(stateAtom, {
										kind: "error",
										error,
									}),
								onNone: () =>
									Atom.set(stateAtom, {
										kind: "fatal",
										cause: result.cause,
									}).pipe(Effect.andThen(Effect.failCause(result.cause))),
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
				(context) => {
					const state = context.get(stateAtom);
					if (state.kind === "pending" || state.kind === "fatal") return;
					context.set(stateAtom, {
						kind: "pending",
					});
					context.set(runnerAtom, undefined);
				},
			).pipe(Atom.keepAlive);
		}),
);
