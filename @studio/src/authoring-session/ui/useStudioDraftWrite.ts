import { Cause, type Effect, Exit, Option } from "effect";
import { useCallback } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readProjectCommandFailureFn } from "~studio/project-authoring/fn/readProjectCommandFailureFn";

/** Promise-based drafts receive exact expected rejections; defects retain their complete Cause. */
export const useStudioDraftWrite = ({
	commandName,
	isCurrentFn,
}: {
	readonly commandName: string;
	readonly isCurrentFn: () => boolean;
}) =>
	useCallback(
		async <A, E>(effect: Effect.Effect<A, E, unknown>): Promise<A> => {
			const exit = await RendererRuntime.runPromiseExit(effect);
			if (Exit.isSuccess(exit)) return exit.value;
			const expected = readProjectCommandFailureFn(exit.cause);
			if (Option.isSome(expected)) throw expected.value;
			if (!isCurrentFn() && !Cause.hasInterruptsOnly(exit.cause))
				console.error(`Retired ${commandName} command failed.`, exit.cause);
			throw exit.cause;
		},
		[
			commandName,
			isCurrentFn,
		],
	);
