import { useTranslator } from "~/translation/ui/useTranslator";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { refreshEditorProjectFx } from "~/authoring-session/fx/refreshEditorProjectFx";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

const readErrorMessageFn = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

const refreshEditorProjectCommandAtom = RendererRuntime.runSync(
	Effect.gen(function* () {
		const repository = yield* ProjectRepository;
		const host = yield* EditorProjectHost;
		const writeAdmission = yield* ProjectWriteAdmission;
		const unsavedChanges = yield* EditorUnsavedChanges;
		return Atom.family((projectId: string) =>
			Atom.fn(
				({
					isNavigationPendingFn,
				}: Pick<refreshEditorProjectFx.Props, "isNavigationPendingFn">) =>
					refreshEditorProjectFx({
						isNavigationPendingFn,
						projectId,
					}).pipe(
						Effect.provideService(ProjectRepository, repository),
						Effect.provideService(EditorProjectHost, host),
						Effect.provideService(ProjectWriteAdmission, writeAdmission),
						Effect.provideService(EditorUnsavedChanges, unsavedChanges),
					),
				{
					concurrent: false,
				},
			).pipe(Atom.setIdleTTL(0)),
		);
	}),
);

export namespace useEditorProjectRefreshController {
	export interface Props {
		readonly blocked: boolean;
		readonly projectId: string;
	}

	export interface Output {
		readonly disabled: boolean;
		readonly error: unknown;
		readonly pending: boolean;
		readonly refreshFn: () => void;
		readonly tooltip: string;
	}
}

/** Owns hard-refresh command state; EditorShell only binds its presentation. */
export const useEditorProjectRefreshController = ({
	blocked,
	projectId,
}: useEditorProjectRefreshController.Props): useEditorProjectRefreshController.Output => {
	const translator = useTranslator();
	const router = useRouter();
	const commandAtom = refreshEditorProjectCommandAtom(projectId);
	const result = useAtomValue(commandAtom);
	const runFn = useAtomSet(commandAtom, {
		mode: "promise",
	});
	const pending = result.waiting;
	const disabled = blocked || pending;
	const error = RendererRuntime.runSync(readSettledAsyncResultErrorFx(result));
	const refreshFn = () => {
		if (disabled) return;
		void runFn({
			isNavigationPendingFn: () => router.state.status === "pending",
		})
			.then((fresh) => {
				if (fresh.projectId === projectId) return;
				if (
					!router.matchRoute(
						{
							to: "/editor/$projectId",
							params: {
								projectId,
							},
						},
						{
							fuzzy: true,
							includeSearch: false,
						},
					)
				)
					throw new Error("The refreshed Editor project is no longer routed.");
				return router.navigate({
					to: ".",
					params: (params) => ({
						...params,
						projectId: fresh.projectId,
					}),
					search: true,
					hash: true,
					ignoreBlocker: true,
					replace: true,
				});
			})
			.catch(() => undefined);
	};

	return {
		disabled,
		error,
		pending,
		refreshFn,
		tooltip:
			error === undefined
				? translator.textFn("Refresh from disk")
				: `${translator.textFn("Refresh failed")}: ${readErrorMessageFn(error)}`,
	};
};
