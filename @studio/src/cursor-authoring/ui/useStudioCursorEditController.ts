// long-file: 268 lines; one cursor draft: artwork and hotspot intent, conflict-checked save and route-owned unsaved registration share one draft session.
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { Cause } from "effect";
import { useCallback, useState } from "react";
import { isMatching } from "ts-pattern";
import { useStudioDraftWrite } from "~studio/authoring-session/ui/useStudioDraftWrite";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";
import { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { CursorSchema } from "~/game-config/schema/CursorSchema";
import type { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";
import { BuiltinGameCursors } from "~/game-scene/constant/BuiltinGameCursors";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { equalProjectValueFn } from "~studio/project-authoring/fn/equalProjectValueFn";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useExclusiveAction } from "~studio/studio-control/ui/useExclusiveAction";

interface RetainedCursorValue {
	readonly value: CursorSchema.Type | undefined;
}

export namespace useStudioCursorEditController {
	export interface Props {
		readonly cursorId: CursorSlotEnumSchema.Type;
	}
	export interface Output extends RetainedCursorValue {
		readonly dirty: boolean;
		readonly pending: boolean;
		readonly canSave: boolean;
		readonly error?: unknown;
		readonly confirmation?: useStudioDraftSession.Confirmation;
		readonly setArtworkFn: (artwork: IdSchema.Type) => void;
		readonly setHotspotFn: (hotspotX: number, hotspotY: number) => void;
		readonly saveFn: () => Promise<boolean>;
		readonly discardFn: () => Promise<void>;
	}
}

/** One cursor draft borrows the shared revision/conflict and unsaved-navigation owners. */
export const useStudioCursorEditController = ({
	cursorId,
}: useStudioCursorEditController.Props): useStudioCursorEditController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const { canActFn, navigateFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `cursor:${cursorId}`,
	});
	const returnToListFn = useCallback(
		() =>
			navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./cursors",
					params: {
						projectId: project.projectId,
					},
				}),
				true,
			),
		[
			navigateFn,
			router,
			studioEntry,
			project.projectId,
		],
	);
	const source = project.config.cursors[cursorId];
	const [draft, setDraftFn] = useState<
		RetainedCursorValue & {
			readonly source: CursorSchema.Type | undefined;
		}
	>();
	const [error, setErrorFn] = useState<unknown>();
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const { active, claimFn, releaseFn, readActiveFn } = useExclusiveAction<RetainedCursorValue>();
	const pending = active !== null;
	const retained = draft ?? active;
	const value = retained === null ? source : retained.value;
	const dirty = draft !== undefined;
	const valid = CursorSchema.optional().safeParse(value).success;
	const session = useStudioDraftSession({
		identity: JSON.stringify([
			project.projectId,
			"cursor",
			cursorId,
		]),
		token: project.revision,
		dirty,
		pending,
	});
	const isCurrentFn = session.captureFn();
	const runWriteFn = useStudioDraftWrite({
		commandName: "cursor",
		isCurrentFn,
	});
	const changeFn = (next: CursorSchema.Type | undefined) => {
		if (!canActFn() || readActiveFn() !== null) return;
		setErrorFn(undefined);
		setDraftFn((current) => {
			const baseline = current === undefined ? source : current.source;
			return equalProjectValueFn(next, baseline)
				? undefined
				: {
						source: baseline,
						value: next,
					};
		});
	};
	const discardDraftFn = useCallback(() => {
		session.resetFn();
		setDraftFn(undefined);
		setErrorFn(undefined);
	}, [
		session.resetFn,
	]);
	const runSaveFn = useCallback(
		async (canAdmitFn?: () => boolean) => {
			// biome-ignore lint/plugin/review-long-condition: A Save needs a changed and valid draft in the current session, plus the caller’s admission when supplied.
			if (!dirty || !valid || !isCurrentFn() || (canAdmitFn !== undefined && !canAdmitFn()))
				return false;
			const action = {
				value,
			};
			if (!claimFn(action)) return false;
			setErrorFn(undefined);

			try {
				const attempt = await session.saveWithConfirmationFn({
					canAdmitFn,
					source: {
						token: project.revision,
						value: project,
					},
					readSourceFn: async () => {
						const fresh = await runWriteFn(
							readStudioProjectSourceFx(project.projectId),
						);
						return {
							token: fresh.revision,
							value: fresh,
						};
					},
					writeFn: ({ token, value: fresh }) => {
						const cursors = {
							...fresh.config.cursors,
						};
						if (value === undefined) delete cursors[cursorId];
						else cursors[cursorId] = value;
						return runWriteFn(
							saveProjectConfigFx({
								projectId: project.projectId,
								expectedRevision: token,
								config: {
									...serializeGameConfigFn(fresh.config),
									cursors,
								},
							}),
						);
					},
				});
				if (!attempt.saved || !isCurrentFn()) return false;
				session.settleFn(session.expectedTokenRef.current);
				setDraftFn(undefined);
				return true;
			} catch (cause) {
				if (
					cause instanceof ProjectOperationError ||
					cause instanceof ProjectRepositoryError
				) {
					if (isCurrentFn()) setErrorFn(cause);
				} else if (isCurrentFn())
					setFailureFn(Cause.isCause(cause) ? cause : Cause.die(cause));
				return false;
			} finally {
				releaseFn(action);
			}
		},
		[
			dirty,
			valid,
			isCurrentFn,
			runWriteFn,
			claimFn,
			releaseFn,
			value,
			session.saveWithConfirmationFn,
			session.settleFn,
			session.expectedTokenRef,
			project,
			cursorId,
		],
	);
	const saveFn = useCallback(async () => {
		const isCurrentFn = session.captureFn();
		if (!(await runSaveFn(canActFn)) || !isCurrentFn()) return false;
		await returnToListFn();
		return true;
	}, [
		runSaveFn,
		canActFn,
		session.captureFn,
		returnToListFn,
	]);
	const saveDraftFn = useCallback(
		() => runSaveFn(),
		[
			runSaveFn,
		],
	);
	useStudioUnsavedChangesRegistration({
		id: `cursor:${project.projectId}:${cursorId}`,
		discardFn: discardDraftFn,
		isDirtyFn: session.isDirtyFn,
		isValidFn: () => valid,
		ownsRouteFn: (location) =>
			location.fullPath ===
				resolvePath(studioEntry, "./cursors/$cursorId/edit", "preserve") &&
			isMatching(
				{
					projectId: project.projectId,
					cursorId,
				},
				location.params,
			),
		saveFn: saveDraftFn,
	});
	if (failure !== undefined) throw failure;
	return {
		value,
		dirty,
		pending,
		canSave: session.canSave && valid,
		error,
		confirmation: session.confirmation,
		setArtworkFn: (artwork) =>
			changeFn(
				artwork === 0
					? undefined
					: {
							artwork,
							hotspotX: value?.hotspotX ?? BuiltinGameCursors[cursorId].hotspotX,
							hotspotY: value?.hotspotY ?? BuiltinGameCursors[cursorId].hotspotY,
						},
			),
		setHotspotFn: (hotspotX, hotspotY) => {
			if (value !== undefined)
				changeFn({
					...value,
					hotspotX,
					hotspotY,
				});
		},
		saveFn,
		discardFn: async () => {
			if (!canActFn() || readActiveFn() !== null) return;
			discardDraftFn();
			await returnToListFn();
		},
	};
};
