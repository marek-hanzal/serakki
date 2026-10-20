import { match, P } from "ts-pattern";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { use, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { CatalogAtom } from "~/game-catalog/atom/CatalogAtom";
import type { EditorBuildMajorUpdateConfirmation } from "~/editor-build/type/EditorBuildMajorUpdateConfirmation";
import { readEditorBuildInstallPlanFn } from "~/editor-build/fn/readEditorBuildInstallPlanFn";
import type { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { BuildCommandAtoms } from "~/editor-build/atom/BuildCommandAtoms";

import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";

const readErrorMessageFn = (error: unknown) =>
	match(error)
		.with(undefined, () => undefined)
		.with(P.instanceOf(Error), (error) => error.message)
		.otherwise(String);

export namespace useEditorBuildInstallController {
	export interface Props {
		readonly artifact?: EditorProjectBuildSchema.Type;
	}

	export interface Output {
		readonly cancelInstallFn: () => void;
		readonly confirmInstallFn: () => void;
		readonly installAction: "install" | "update";
		readonly installArtifactFn: () => void;
		readonly installAvailable: boolean;
		readonly installConfirmation?: EditorBuildMajorUpdateConfirmation;
		readonly installError?: string;
		readonly installPending: boolean;
		readonly installedPackageId?: string;
	}
}

/** Owns catalog-aware installation and confirmation for one exact admitted build artifact. */
export const useEditorBuildInstallController = ({
	artifact,
}: useEditorBuildInstallController.Props): useEditorBuildInstallController.Output => {
	const registry = use(RegistryContext);
	const catalogState = useAtomValue(CatalogAtom);
	if (catalogState.type === "fatal") throw catalogState.cause;
	const installPlan =
		artifact !== undefined && catalogState.type === "ready"
			? readEditorBuildInstallPlanFn({
					games: catalogState.games,
					artifact,
				})
			: undefined;
	const installAtom = BuildCommandAtoms.install(artifact?.contentHash ?? "unbuilt");
	const installResult = useAtomValue(installAtom);
	const runInstallFn = useAtomSet(installAtom, {
		mode: "promise",
	});
	const installError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(installResult));
	const installedPackageId =
		AsyncResult.isSuccess(installResult) && !installResult.waiting
			? installResult.value.packageId
			: undefined;
	// Confirmation is a draft of this artifact visit, never a hash-indexed command result.
	const owner = useMemo(() => {
		const confirmation = AtomRef.make<EditorBuildMajorUpdateConfirmation | undefined>(
			undefined,
		);
		return {
			active: false,
			confirmation,
			readConfirmationFn: () => confirmation.value,
			subscribeConfirmationFn: (notifyFn: () => void) => confirmation.subscribe(notifyFn),
		};
	}, [
		artifact,
		registry,
	]);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const installConfirmation = useSyncExternalStore(
		owner.subscribeConfirmationFn,
		owner.readConfirmationFn,
		owner.readConfirmationFn,
	);
	const canInstallFn = () =>
		owner.active && artifact !== undefined && !registry.get(installAtom).waiting;

	const runArtifactInstallFn = async (confirmation?: EditorBuildMajorUpdateConfirmation) => {
		if (artifact === undefined || !canInstallFn()) return;
		try {
			await runInstallFn({
				artifact,
				...(confirmation === undefined
					? {}
					: {
							confirmation,
						}),
			});
			if (
				owner.active &&
				confirmation !== undefined &&
				owner.confirmation.value === confirmation
			)
				owner.confirmation.set(undefined);
		} catch {
			// The settled command error remains visible in the Build output or confirmation.
		}
	};

	return {
		cancelInstallFn: () => {
			if (
				canInstallFn() &&
				installConfirmation !== undefined &&
				owner.confirmation.value === installConfirmation
			)
				owner.confirmation.set(undefined);
		},
		confirmInstallFn: () => {
			if (
				canInstallFn() &&
				installConfirmation !== undefined &&
				owner.confirmation.value === installConfirmation
			)
				void runArtifactInstallFn(installConfirmation);
		},
		installAction: installPlan?.action ?? "install",
		installArtifactFn: () => {
			if (!canInstallFn() || installPlan === undefined) return;
			if (installPlan.confirmation !== undefined) {
				owner.confirmation.set(installPlan.confirmation);
				return;
			}
			void runArtifactInstallFn();
		},
		installAvailable: installPlan !== undefined,
		installConfirmation,
		installError: readErrorMessageFn(installError),
		installPending: installResult.waiting,
		installedPackageId,
	};
};
