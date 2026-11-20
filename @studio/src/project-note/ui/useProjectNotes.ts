import { useAtomSet, useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { NoteCommandAtoms } from "~studio/project-note/atom/NoteCommandAtoms";
import type { createNoteCommandAtomsFx } from "~studio/project-note/fx/createNoteCommandAtomsFx";
import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

export namespace useProjectNotes {
	export interface Output {
		readonly error?: unknown;
		readonly loaded: boolean;
		readonly loading: boolean;
		readonly notes: ReadonlyArray<NoteSchema.Type>;
		readonly pending: boolean;
		readonly readFn: () => Promise<ReadonlyArray<NoteSchema.Type>>;
		readonly runFn: (command: createNoteCommandAtomsFx.Command) => Promise<void>;
	}
}

/** Mounts the canonical project Notes stream and refreshes it after external mutations. */
export const useProjectNotes = (projectId: string): useProjectNotes.Output => {
	const lifecycleAtom = NoteCommandAtoms.lifecycleFn(projectId);
	const lifecycleResult = useAtomValue(lifecycleAtom);
	const commandAtom = NoteCommandAtoms.commandFn(projectId);
	const refreshAtom = NoteCommandAtoms.refreshFn(projectId);
	const streamAtom = NoteCommandAtoms.streamFn(projectId);
	const commandResult = useAtomValue(commandAtom);
	const refreshResult = useAtomValue(refreshAtom);
	const notes = useAtomValue(streamAtom);
	const mutateFn = useAtomSet(commandAtom, {
		mode: "promise",
	});
	const loadFn = useAtomSet(NoteCommandAtoms.loadFn(projectId), {
		mode: "promise",
	});
	const refreshFn = useAtomSet(refreshAtom, {
		mode: "promise",
	});
	const pending = commandResult.waiting || refreshResult.waiting;
	const runFn = (command: createNoteCommandAtomsFx.Command) => {
		if (command.action !== "load") return mutateFn(command);
		return loadFn(undefined);
	};

	const loaded = notes !== undefined;
	const commandError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(commandResult));
	const refreshError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(refreshResult));
	const lifecycleError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(lifecycleResult));
	const error = commandError ?? refreshError ?? lifecycleError;
	return {
		...(error === undefined
			? {}
			: {
					error,
				}),
		loaded,
		loading:
			!loaded &&
			lifecycleError === undefined &&
			(AsyncResult.isInitial(refreshResult) || pending),
		notes: notes ?? [],
		pending,
		runFn,
		readFn: () => refreshFn(undefined),
	};
};
