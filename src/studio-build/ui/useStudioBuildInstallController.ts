import { match, P } from "ts-pattern";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { use, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { CatalogAtom } from "~/game-catalog/atom/CatalogAtom";
import type { StudioBuildMajorUpdateConfirmation } from "~/studio-build/type/StudioBuildMajorUpdateConfirmation";
import { readStudioBuildInstallPlanFn } from "~/studio-build/fn/readStudioBuildInstallPlanFn";
import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { BuildCommandAtoms } from "~/studio-build/atom/BuildCommandAtoms";

import * as Atom from "effect/reactivity/Atom";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";

const noInstallCatalogAtom = Atom.make<undefined>(undefined);

import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";

const readErrorMessageFn = (error: unknown) =>
	match(error)
		.with(undefined, () => undefined)
		.with(P.instanceOf(Error), (error) => error.message)
		.otherwise(String);

export namespace useStudioBuildInstallController {
	export interface Props {
		readonly artifact?: StudioProjectBuildSchema.Type;
	}

	export interface Output {
		readonly cancelInstallFn: () => void;
		readonly confirmInstallFn: () => void;
		readonly installAction: "install" | "update";
		readonly installArtifactFn: () => void;
		readonly installAvailable: boolean;
		readonly installConfirmation?: StudioBuildMajorUpdateConfirmation;
		readonly installError?: string;
		readonly installPending: boolean;
		readonly installPendingFn: () => boolean;
		readonly installedPackageId?: string;
	}
}

/** Owns catalog-aware installation and confirmation for one exact admitted build artifact. */
export const useStudioBuildInstallController = ({
	artifact,
}: useStudioBuildInstallController.Props): useStudioBuildInstallController.Output => {
	const registry = use(RegistryContext);
	const catalogState = useAtomValue<GameDirectoryCatalog.State | undefined>(
		artifact?.contentHash === undefined ? noInstallCatalogAtom : CatalogAtom,
	);
	if (catalogState?.type === "fatal") throw catalogState.cause;
	const installPlan =
		artifact?.contentHash !== undefined && catalogState?.type === "ready"
			? readStudioBuildInstallPlanFn({
					games: catalogState.games,
					artifact: {
						projectId: artifact.projectId,
						version: artifact.version,
						contentHash: artifact.contentHash,
					},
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
		const confirmation = AtomRef.make<StudioBuildMajorUpdateConfirmation | undefined>(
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
		owner.active && artifact?.contentHash !== undefined && !registry.get(installAtom).waiting;

	const runArtifactInstallFn = async (confirmation?: StudioBuildMajorUpdateConfirmation) => {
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
		installPendingFn: () => registry.get(installAtom).waiting,
		installedPackageId,
	};
};
