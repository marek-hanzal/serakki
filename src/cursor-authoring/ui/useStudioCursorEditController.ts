import { resolvePath, useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { useCallback, useState } from "react";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readStudioProjectSourceFx } from "~/authoring-session/fx/readStudioProjectSourceFx";
import { useStudioDraftSession } from "~/authoring-session/ui/useStudioDraftSession";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioUnsavedChangesRegistration } from "~/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { CursorSchema } from "~/game-config/schema/CursorSchema";
import type { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";
import { BuiltinGameCursors } from "~/game-scene/constant/BuiltinGameCursors";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

export namespace useStudioCursorEditController {
	export interface Props {
		readonly cursorId: CursorSlotEnumSchema.Type;
	}
	export interface Output {
		readonly value: CursorSchema.Type | undefined;
		readonly dirty: boolean;
		readonly pending: boolean;
		readonly canSave: boolean;
		readonly error?: unknown;
		readonly confirmation?: useStudioDraftSession.Confirmation;
		readonly setArtworkFn: (artwork: string) => void;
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
	const [draft, setDraftFn] = useState<{
		readonly source: CursorSchema.Type | undefined;
		readonly value: CursorSchema.Type | undefined;
	}>();
	const [error, setErrorFn] = useState<unknown>();
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const { active, claimFn, releaseFn, readActiveFn } = useExclusiveAction<{
		readonly value: CursorSchema.Type | undefined;
	}>();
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
			if (!dirty || !valid || !isCurrentFn() || (canAdmitFn !== undefined && !canAdmitFn()))
				return false;
			const action = {
				value,
			};
			if (!claimFn(action)) return false;
			setErrorFn(undefined);
			const runWriteFn = async <A, E>(fx: Effect.Effect<A, E, unknown>): Promise<A> => {
				const exit = await RendererRuntime.runPromiseExit(fx);
				if (Exit.isSuccess(exit)) return exit.value;
				const exact = readExactCauseFailureFn(exit.cause);
				if (
					Option.isSome(exact) &&
					(exact.value instanceof ProjectRepositoryError ||
						exact.value instanceof ProjectOperationError)
				)
					throw exact.value;
				if (!isCurrentFn() && !Cause.hasInterruptsOnly(exit.cause))
					console.error("Retired cursor command failed.", exit.cause);
				throw exit.cause;
			};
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
			location.routeId === resolvePath(studioEntry, "./cursors/$cursorId/edit", "preserve") &&
			"projectId" in location.params &&
			location.params.projectId === project.projectId &&
			"cursorId" in location.params &&
			location.params.cursorId === cursorId,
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
				artwork === ""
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
