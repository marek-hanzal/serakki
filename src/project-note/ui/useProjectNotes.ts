import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Effect, Fiber, Option } from "effect";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useEffect, useState } from "react";

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { NoteCommandAtoms } from "~/project-note/atom/NoteCommandAtoms";
import type { createNoteCommandAtomsFx } from "~/project-note/fx/createNoteCommandAtomsFx";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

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
	const project = useAtomValue(EditorProjectAtom(projectId));
	const replacementEpoch = useAtomValue(EditorProjectReplacementEpochAtom(projectId));
	const commandAtom = NoteCommandAtoms.commandFn(projectId);
	const refreshAtom = NoteCommandAtoms.refreshFn(projectId);
	const streamAtom = NoteCommandAtoms.streamFn(projectId);
	const commandResult = useAtomValue(commandAtom);
	const refreshResult = useAtomValue(refreshAtom);
	const notes = useAtomValue(streamAtom);
	const [refreshRequested, setRefreshRequestedFn] = useState(false);
	const mutateFn = useAtomSet(commandAtom, {
		mode: "promise",
	});
	const resetCommandFn = useAtomSet(commandAtom);
	const refreshFn = useAtomSet(refreshAtom, {
		mode: "promise",
	});
	const pending = commandResult.waiting || refreshResult.waiting;
	const runFn = (command: createNoteCommandAtomsFx.Command) => {
		if (command.action !== "load") return mutateFn(command);
		resetCommandFn(Atom.Reset);
		return refreshFn(undefined).then(() => undefined);
	};

	useEffect(() => {
		// Commits can prune links; replacement and remount must reread retained Notes
		// even when their disk changes did not advance the project revision.
		setRefreshRequestedFn(true);
	}, [
		project?.revision,
		replacementEpoch,
	]);

	useEffect(() => {
		if (pending) return;
		if (!refreshRequested && (notes !== undefined || !AsyncResult.isInitial(refreshResult)))
			return;
		setRefreshRequestedFn(false);
		void refreshFn(undefined).catch(() => undefined);
	}, [
		notes,
		pending,
		refreshFn,
		refreshResult,
		refreshRequested,
	]);
	useEffect(() => {
		const fiber = RendererRuntime.runFork(
			Effect.scoped(
				Effect.gen(function* () {
					const subscribeProjectChangesFx = Option.getOrUndefined(
						yield* Effect.serviceOption(EditorProjectHost),
					)?.subscribeProjectChangesFx;
					if (subscribeProjectChangesFx === undefined) return;
					yield* subscribeProjectChangesFx((changedProjectId) => {
						if (changedProjectId === projectId) setRefreshRequestedFn(true);
					});
					yield* Effect.never;
				}),
			),
		);
		return () => {
			void RendererRuntime.runPromise(Fiber.interrupt(fiber));
		};
	}, [
		projectId,
	]);

	const loaded = notes !== undefined;
	const commandError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(commandResult));
	const refreshError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(refreshResult));
	const error = commandError ?? refreshError;
	return {
		...(error === undefined
			? {}
			: {
					error,
				}),
		loaded,
		loading: !loaded && (AsyncResult.isInitial(refreshResult) || pending),
		notes: notes ?? [],
		pending,
		runFn,
		readFn: () => refreshFn(undefined),
	};
};
