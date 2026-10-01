import type { EditorResourceOptimization } from "~/resource-authoring/service/EditorResourceOptimization";
import { Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { optimizeEditorResourcesFx } from "~/resource-authoring/fx/optimizeEditorResourcesFx";

export namespace EditorResourceOptimizationAtom {
	export interface OptimizeCommand {
		readonly expectedRevision: number;
		readonly kind: "optimize";
		readonly resourceUids: EditorResourceOptimization.OptimizeResourcesProps["resourceUids"];
		readonly type: EditorResourceOptimization.OptimizeResourcesProps["type"];
	}

	export type Command =
		| {
				readonly kind: "dismiss";
		  }
		| OptimizeCommand;

	export type State =
		| {
				readonly kind: "idle";
		  }
		| {
				readonly kind: "optimizing";
				readonly progress: EditorResourceOptimization.OptimizeResourcesProgress;
				readonly type: EditorResourceOptimization.OptimizeResourcesProps["type"];
		  }
		| {
				readonly error: unknown;
				readonly kind: "failure";
				readonly type: EditorResourceOptimization.OptimizeResourcesProps["type"];
		  }
		| {
				readonly kind: "success";
				readonly result: EditorResourceOptimization.OptimizeResourcesResult;
				readonly type: EditorResourceOptimization.OptimizeResourcesProps["type"];
		  };
}

/** Owns one project's resource optimization and progress across routed surfaces. */
export const EditorResourceOptimizationAtom = Atom.family((projectId: string) => {
	const stateAtom = Atom.make<EditorResourceOptimizationAtom.State>({
		kind: "idle",
	}).pipe(Atom.keepAlive);
	const runnerAtom = RendererCommandRuntime.fn(
		(command: EditorResourceOptimizationAtom.OptimizeCommand, get) =>
			Effect.gen(function* () {
				const exit = yield* Effect.exit(
					optimizeEditorResourcesFx({
						expectedRevision: command.expectedRevision,
						onProgressFn: (progress) => {
							get.set(stateAtom, {
								kind: "optimizing",
								progress,
								type: command.type,
							});
						},
						projectId,
						resourceUids: command.resourceUids,
						type: command.type,
					}),
				);
				if (Exit.isFailure(exit)) {
					const failure = readExactCauseFailureFn(exit.cause);
					if (Option.isNone(failure)) return yield* Effect.failCause(exit.cause);
					yield* Atom.set(stateAtom, {
						error: failure.value,
						kind: "failure",
						type: command.type,
					});
					return;
				}
				yield* Atom.set(stateAtom, {
					kind: "success",
					result: exit.value,
					type: command.type,
				});
			}),
		{
			concurrent: false,
		},
	).pipe(Atom.keepAlive);

	return Atom.writable(
		(get) => {
			const result = get(runnerAtom);
			if (AsyncResult.isFailure(result) && !result.waiting) throw result.cause;
			return get(stateAtom);
		},
		(context, command: EditorResourceOptimizationAtom.Command) => {
			const state = context.get(stateAtom);
			if (state.kind === "optimizing") return;
			if (command.kind === "dismiss") {
				context.set(stateAtom, {
					kind: "idle",
				});
				return;
			}
			context.set(stateAtom, {
				kind: "optimizing",
				progress: {
					completedResourceCount: 0,
					phase: "optimizing",
					totalResourceCount: command.resourceUids.length,
				},
				type: command.type,
			});
			context.set(runnerAtom, command);
		},
	).pipe(Atom.keepAlive);
});
