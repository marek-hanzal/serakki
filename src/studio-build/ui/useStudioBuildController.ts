import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { StudioBuildMajorUpdateConfirmation } from "~/studio-build/type/StudioBuildMajorUpdateConfirmation";
import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";
import { useStudioBuildArtifactController } from "./useStudioBuildArtifactController";
import { useStudioBuildInstallController } from "./useStudioBuildInstallController";
import { useStudioBuildSaveController } from "./useStudioBuildSaveController";
import { use, useLayoutEffect, useMemo, useState } from "react";
import { RegistryContext } from "@effect/atom-react";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";

type StudioBuildStatus = "building" | "not-built" | "stale" | "valid";

interface VersionDraft {
	readonly projectId: string;
	readonly source: VersionPartsSchema.Type;
	readonly version: VersionPartsSchema.Type;
}

export namespace useStudioBuildController {
	export interface Output {
		readonly artifact?: StudioProjectBuildSchema.Type;
		readonly buildFn: () => void;
		readonly buildFailure?: useStudioBuildArtifactController.Failure;
		readonly buildPending: boolean;
		readonly buildStatus: StudioBuildStatus;
		readonly canBuild: boolean;
		readonly cancelInstallFn: () => void;
		readonly confirmInstallFn: () => void;
		readonly dismissValidationFn: () => void;
		readonly diagnostics: ReadonlyArray<GameDiagnosticSchema.Type>;
		readonly installAction: "install" | "update";
		readonly installArtifactFn: () => void;
		readonly installAvailable: boolean;
		readonly installConfirmation?: StudioBuildMajorUpdateConfirmation;
		readonly installError?: string;
		readonly installPending: boolean;
		readonly installedPackageId?: string;
		readonly project: ProjectPayloadSchema.Type;
		readonly version: VersionPartsSchema.Type;
		readonly versionError?: string;
		readonly setMajorFn: (value: number) => void;
		readonly setMinorFn: (value: number) => void;
		readonly setSuffixFn: (value: string) => void;
		readonly saveArtifactFn: () => void;
		readonly saveError?: string;
		readonly savePending: boolean;
		readonly saveState: useStudioBuildSaveController.Output["saveState"];
		readonly cancelSaveFn: () => void;
		readonly closeSaveFn: () => void;
		readonly resetFn: () => void;
		readonly validationVisible: boolean;
	}
}

/** Composes build, external save, and installation without duplicating artifact truth. */
export const useStudioBuildController = (): useStudioBuildController.Output => {
	const registry = use(RegistryContext);
	const project = useStudioProject();
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: "build",
	});
	const [storedDraft, setDraftFn] = useState<VersionDraft>();
	// Publication retires its callbacks, while dirty intent retains its original source below.
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project,
			registry,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const draft =
		storedDraft?.projectId === project.projectId &&
		formatVersionFn(storedDraft.version) !== formatVersionFn(project.version)
			? storedDraft
			: undefined;
	// Acknowledgement retires intent permanently; a later publication must not revive that draft.
	if (storedDraft !== undefined && draft === undefined) setDraftFn(undefined);
	const version = draft?.version ?? project.version;
	const changeVersionFn = (
		updateFn: (value: VersionPartsSchema.Type) => VersionPartsSchema.Type,
	) => {
		if (!owner.active || !canActFn()) return;
		setDraftFn((current) => {
			if (!owner.active || !canActFn()) return current;
			const active = current?.projectId === project.projectId ? current : undefined;
			const source = active?.source ?? project.version;
			const next = updateFn(active?.version ?? project.version);
			const formatted = formatVersionFn(next);
			return formatted === formatVersionFn(source) ||
				formatted === formatVersionFn(project.version)
				? undefined
				: {
						projectId: project.projectId,
						source,
						version: next,
					};
		});
	};
	const validated = VersionPartsSchema.safeParse(version);
	const canBuild = validated.success;
	const artifactController = useStudioBuildArtifactController({
		canBuild,
		version,
		project,
	});
	const saveController = useStudioBuildSaveController({
		artifact: artifactController.artifact,
	});
	const installController = useStudioBuildInstallController({
		artifact: artifactController.artifact,
	});
	const canResetFn = () =>
		owner.active &&
		canActFn() &&
		!saveController.savePendingFn() &&
		!installController.installPendingFn();
	const resetFn = () => {
		if (canResetFn()) artifactController.resetFn();
	};

	return {
		artifact: artifactController.artifact,
		buildFn: () => {
			if (canActFn()) artifactController.buildFn();
		},
		buildFailure: artifactController.buildFailure,
		buildPending: artifactController.buildPending,
		buildStatus: artifactController.buildStatus,
		canBuild,
		cancelInstallFn: () => {
			if (canActFn()) installController.cancelInstallFn();
		},
		confirmInstallFn: () => {
			if (canActFn()) installController.confirmInstallFn();
		},
		dismissValidationFn: () => {
			if (canActFn()) artifactController.dismissValidationFn();
		},
		diagnostics: artifactController.diagnostics,
		installAction: installController.installAction,
		installArtifactFn: () => {
			if (canActFn()) installController.installArtifactFn();
		},
		installAvailable: installController.installAvailable,
		installConfirmation: installController.installConfirmation,
		installError: installController.installError,
		installPending: installController.installPending,
		installedPackageId: installController.installedPackageId,

		project,
		saveArtifactFn: () => {
			if (canActFn()) saveController.saveArtifactFn();
		},
		saveState: saveController.saveState,
		cancelSaveFn: saveController.cancelSaveFn,
		closeSaveFn: () => {
			if (saveController.saveState.type === "success") {
				if (!canResetFn()) return;
				artifactController.resetFn();
			}
			saveController.closeSaveFn();
		},
		saveError: saveController.saveError,
		savePending: saveController.savePending,
		resetFn,
		validationVisible: artifactController.validationVisible,
		version,
		versionError: validated.success
			? undefined
			: "Use non-negative whole numbers and an optional suffix containing letters, digits, dots or hyphens.",
		setMajorFn: (major) =>
			changeVersionFn((current) => ({
				...current,
				major,
			})),
		setMinorFn: (minor) =>
			changeVersionFn((current) => ({
				...current,
				minor,
			})),
		setSuffixFn: (suffix) =>
			changeVersionFn((current) => ({
				major: current.major,
				minor: current.minor,
				...(suffix === ""
					? {}
					: {
							suffix,
						}),
			})),
	};
};
