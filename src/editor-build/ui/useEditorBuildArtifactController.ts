import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { use, useLayoutEffect, useMemo } from "react";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { match, P } from "ts-pattern";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";
import { BuildCommandAtoms } from "~/editor-build/atom/BuildCommandAtoms";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";

type EditorBuildStatus = "building" | "not-built" | "stale" | "valid";

interface DismissedEditorBuildValidation {
	readonly contentHash: string;
	readonly revision: number;
}

const emptyDiagnostics: ReadonlyArray<GameDiagnosticSchema.Type> = [];
const DismissedEditorBuildValidationAtom = Atom.family((_projectId: string) =>
	Atom.make<DismissedEditorBuildValidation | undefined>(undefined).pipe(Atom.keepAlive),
);

const readEditorBuildFailureFn = (
	error: unknown,
): useEditorBuildArtifactController.Failure | undefined =>
	match(error)
		.returnType<useEditorBuildArtifactController.Failure | undefined>()
		.with(undefined, () => undefined)
		.with(P.instanceOf(GameValidationError), (error) => ({
			type: "validation",
			diagnostics: error.diagnostics,
		}))
		.with(P.instanceOf(ProjectRepositoryError), (error) =>
			error.diagnostics === undefined
				? {
						type: "operational",
						detail: error.message,
					}
				: {
						type: "validation",
						diagnostics: error.diagnostics,
					},
		)
		.otherwise(() => ({
			type: "operational",
		}));

export namespace useEditorBuildArtifactController {
	export type Failure =
		| {
				readonly type: "validation";
				readonly diagnostics: ReadonlyArray<GameDiagnosticSchema.Type>;
		  }
		| {
				readonly type: "operational";
				readonly detail?: string;
		  };

	export interface Props {
		readonly canBuild: boolean;
		readonly version: VersionPartsSchema.Type;
		readonly project: ProjectPayloadSchema.Type;
	}

	export interface Output {
		readonly artifact?: EditorProjectBuildSchema.Type;
		readonly buildFn: () => void;
		readonly buildFailure?: useEditorBuildArtifactController.Failure;
		readonly buildPending: boolean;
		readonly buildStatus: EditorBuildStatus;
		readonly dismissValidationFn: () => void;
		readonly diagnostics: ReadonlyArray<GameDiagnosticSchema.Type>;
		readonly validationVisible: boolean;
	}
}

/** Owns Build settlement and current revision/replacement admission of its artifact. */
export const useEditorBuildArtifactController = ({
	canBuild,
	version,
	project,
}: useEditorBuildArtifactController.Props): useEditorBuildArtifactController.Output => {
	const registry = use(RegistryContext);
	const buildAtom = BuildCommandAtoms.build(project.projectId);
	const buildResult = useAtomValue(buildAtom);
	const runBuildFn = useAtomSet(buildAtom);
	const dismissedValidationAtom = DismissedEditorBuildValidationAtom(project.projectId);
	const dismissedValidation = useAtomValue(dismissedValidationAtom);
	const setDismissedValidationFn = useAtomSet(dismissedValidationAtom);
	const built =
		AsyncResult.isSuccess(buildResult) && !buildResult.waiting ? buildResult.value : undefined;
	const replacementEpoch = useAtomValue(EditorProjectReplacementEpochAtom(project.projectId));
	// This rendered intent can admit work only until its source or version is superseded.
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project,
			version,
			canBuild,
			replacementEpoch,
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
	const artifact =
		built?.mountedRevision === project.revision &&
		built.mountedReplacementEpoch === replacementEpoch &&
		built.mountedVersion === formatVersionFn(project.version) &&
		built.artifact.projectId === project.projectId
			? built.artifact
			: undefined;
	const artifactStale = built !== undefined && artifact === undefined;
	const buildError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(buildResult));
	const buildFailure = readEditorBuildFailureFn(buildError);
	const diagnostics =
		buildFailure?.type === "validation"
			? buildFailure.diagnostics
			: (artifact?.diagnostics ?? emptyDiagnostics);
	const buildStatus = match({
		artifact,
		stale: artifactStale,
		waiting: buildResult.waiting,
	})
		.with(
			{
				waiting: true,
			},
			() => "building" as const,
		)
		.with(
			{
				artifact: P.nonNullable,
			},
			() => "valid" as const,
		)
		.with(
			{
				stale: true,
			},
			() => "stale" as const,
		)
		.otherwise(() => "not-built" as const);
	return {
		artifact,
		buildFn: () => {
			if (!owner.active || !canBuild || registry.get(buildAtom).waiting) return;
			runBuildFn({
				version,
			});
		},
		buildFailure,
		buildPending: buildResult.waiting,
		buildStatus,
		dismissValidationFn: () => {
			if (!owner.active || artifact === undefined) return;
			setDismissedValidationFn({
				contentHash: artifact.contentHash,
				revision: artifact.revision,
			});
		},
		diagnostics,
		validationVisible:
			artifact === undefined ||
			dismissedValidation?.contentHash !== artifact.contentHash ||
			dismissedValidation.revision !== artifact.revision,
	};
};
