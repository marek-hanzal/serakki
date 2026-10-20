import { useEditorFormNavigation } from "~/authoring-shell/ui/useEditorFormNavigation";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { EditorBuildMajorUpdateConfirmation } from "~/editor-build/type/EditorBuildMajorUpdateConfirmation";
import type { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";
import { useEditorBuildArtifactController } from "./useEditorBuildArtifactController";
import { useEditorBuildInstallController } from "./useEditorBuildInstallController";
import { useEditorBuildSaveController } from "./useEditorBuildSaveController";
import { use, useLayoutEffect, useMemo, useState } from "react";
import { RegistryContext } from "@effect/atom-react";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";

type EditorBuildStatus = "building" | "not-built" | "stale" | "valid";

interface VersionDraft {
	readonly projectId: string;
	readonly source: VersionPartsSchema.Type;
	readonly version: VersionPartsSchema.Type;
}

export namespace useEditorBuildController {
	export interface Output {
		readonly artifact?: EditorProjectBuildSchema.Type;
		readonly buildFn: () => void;
		readonly buildFailure?: useEditorBuildArtifactController.Failure;
		readonly buildPending: boolean;
		readonly buildStatus: EditorBuildStatus;
		readonly canBuild: boolean;
		readonly cancelInstallFn: () => void;
		readonly confirmInstallFn: () => void;
		readonly dismissValidationFn: () => void;
		readonly diagnostics: ReadonlyArray<GameDiagnosticSchema.Type>;
		readonly installAction: "install" | "update";
		readonly installArtifactFn: () => void;
		readonly installAvailable: boolean;
		readonly installConfirmation?: EditorBuildMajorUpdateConfirmation;
		readonly installError?: string;
		readonly installPending: boolean;
		readonly installedPackageId?: string;
		readonly project: ProjectPayloadSchema.Type;
		readonly version: VersionPartsSchema.Type;
		readonly versionError?: string;
		readonly setMajorFn: (value: number) => void;
		readonly setMinorFn: (value: number) => void;
		readonly setSuffixFn: (value: string) => void;
		readonly saveArtifactFn?: () => void;
		readonly saveError?: string;
		readonly savePending: boolean;
		readonly validationVisible: boolean;
	}
}

/** Composes build, external save, and installation without duplicating artifact truth. */
export const useEditorBuildController = (): useEditorBuildController.Output => {
	const registry = use(RegistryContext);
	const project = useEditorProject();
	const { canActFn } = useEditorFormNavigation({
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
	const artifactController = useEditorBuildArtifactController({
		canBuild,
		version,
		project,
	});
	const saveController = useEditorBuildSaveController({
		artifact: artifactController.artifact,
	});
	const installController = useEditorBuildInstallController({
		artifact: artifactController.artifact,
	});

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
		saveArtifactFn:
			saveController.saveArtifactFn === undefined
				? undefined
				: () => {
						if (canActFn()) saveController.saveArtifactFn?.();
					},
		saveError: saveController.saveError,
		savePending: saveController.savePending,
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
