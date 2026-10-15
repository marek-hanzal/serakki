import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { Cause, Exit, Option } from "effect";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readTemplateCommandFailureFn } from "~/template-authoring/fn/readTemplateCommandFailureFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { copyTemplateFx } from "~/template-authoring/fx/copyTemplateFx";
import { deleteTemplateFx } from "~/template-authoring/fx/deleteTemplateFx";

export namespace useTemplateCommands {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
	}
	export interface Output {
		readonly pendingUid?: string;
		readonly error?: string;
		readonly copyFn: (templateUid: string) => Promise<void>;
		readonly deleteFn: (templateUid: string) => Promise<void>;
	}
}

/** One mounted template command admission; the persistence owner settles accepted writes after retirement. */
export const useTemplateCommands = ({
	project,
}: useTemplateCommands.Props): useTemplateCommands.Output => {
	const studioEntry = useStudioEntry();

	const navigateFn = useNavigate();
	const [pendingUid, setPendingUidFn] = useState<string>();
	const [error, setErrorFn] = useState<string>();
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const activeRef = useRef<AbortController | undefined>(undefined);
	const mountedRef = useRef(false);
	useLayoutEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
			activeRef.current?.abort();
			activeRef.current = undefined;
		};
	}, []);
	const runFn = useCallback(
		async (command: "copy" | "delete", templateUid: string) => {
			if (!mountedRef.current || activeRef.current !== undefined) return;
			const controller = new AbortController();
			activeRef.current = controller;
			setPendingUidFn(templateUid);
			setErrorFn(undefined);
			const isCurrentFn = () => mountedRef.current && activeRef.current === controller;
			const failFn = (cause: Cause.Cause<unknown>) => {
				if (controller.signal.aborted && Cause.hasInterruptsOnly(cause)) return;
				if (!isCurrentFn()) {
					console.error("Retired template command failed.", cause);
					return;
				}
				const expected = readTemplateCommandFailureFn(cause);
				if (Option.isSome(expected)) setErrorFn(expected.value.message);
				else setFailureFn(cause);
			};
			try {
				const exit = await RendererRuntime.runPromiseExit(
					command === "copy"
						? copyTemplateFx(project, templateUid)
						: deleteTemplateFx(project, templateUid),
					{
						signal: controller.signal,
					},
				);
				if (Exit.isFailure(exit)) {
					failFn(exit.cause);
					return;
				}
				if (!isCurrentFn()) return;
				if (command === "copy" && exit.value !== undefined)
					await navigateFn({
						from: studioEntry,
						to: "./templates/$templateUid/form/$sectionId",
						params: {
							projectId: project.projectId,
							templateUid: exit.value,
							sectionId: "general",
						},
					});
				else
					await navigateFn({
						from: studioEntry,
						to: "./templates",
						params: {
							projectId: project.projectId,
						},
					});
			} catch (cause) {
				failFn(Cause.isCause(cause) ? cause : Cause.die(cause));
			} finally {
				if (isCurrentFn()) {
					activeRef.current = undefined;
					setPendingUidFn(undefined);
				}
			}
		},
		[
			studioEntry,
			project,
			navigateFn,
		],
	);
	const copyFn = useCallback(
		(templateUid: string) => runFn("copy", templateUid),
		[
			runFn,
		],
	);
	const deleteFn = useCallback(
		(templateUid: string) => runFn("delete", templateUid),
		[
			runFn,
		],
	);
	if (failure !== undefined) throw failure;
	return {
		pendingUid,
		error,
		copyFn,
		deleteFn,
	};
};
