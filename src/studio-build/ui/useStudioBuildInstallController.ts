import { match, P } from "ts-pattern";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { use, useLayoutEffect, useMemo } from "react";
import { Effect } from "effect";
import { CatalogAtom } from "~/game-catalog/atom/CatalogAtom";
import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { BuildCommandAtoms } from "~/studio-build/atom/BuildCommandAtoms";

import * as Atom from "effect/reactivity/Atom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";

const noInstallCatalogAtom = Atom.make<undefined>(undefined);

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
		readonly installArtifactFn: () => void;
		readonly installAvailable: boolean;
		readonly installError?: string;
		readonly installPending: boolean;
		readonly installPendingFn: () => boolean;
		readonly installedPackageId?: string;
	}
}

/** Offers native installation only while the project ID is absent from the fresh catalog. */
export const useStudioBuildInstallController = ({
	artifact,
}: useStudioBuildInstallController.Props): useStudioBuildInstallController.Output => {
	const registry = use(RegistryContext);
	const catalogState = useAtomValue<GameDirectoryCatalog.State | undefined>(
		artifact?.contentHash === undefined ? noInstallCatalogAtom : CatalogAtom,
	);
	if (catalogState?.type === "fatal") throw catalogState.cause;
	const refreshAtom = useMemo(
		() =>
			RendererCommandRuntime.atom(() =>
				artifact?.contentHash === undefined
					? Effect.void
					: Effect.flatMap(GameDirectoryCatalog, (catalog) => catalog.refreshFx),
			),
		[
			artifact,
		],
	);
	const refreshResult = useAtomValue(refreshAtom);
	const catalogReady =
		AsyncResult.isSuccess(refreshResult) &&
		!refreshResult.waiting &&
		catalogState?.type === "ready";
	const installAtom = BuildCommandAtoms.install(artifact?.contentHash ?? "unbuilt");
	const installResult = useAtomValue(installAtom);
	const runInstallFn = useAtomSet(installAtom, {
		mode: "promise",
	});
	const installError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(installResult));
	const refreshError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(refreshResult));
	const installedPackageId = catalogReady
		? catalogState.games.find(({ packageId }) => packageId === artifact?.projectId)?.packageId
		: undefined;
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			artifact,
			registry,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		const refreshFn = () => {
			if (artifact?.contentHash !== undefined && !registry.get(refreshAtom).waiting)
				registry.refresh(refreshAtom);
		};
		window.addEventListener("focus", refreshFn);
		return () => {
			owner.active = false;
			window.removeEventListener("focus", refreshFn);
		};
	}, [
		owner,
		artifact,
		refreshAtom,
		registry,
	]);
	const canInstallFn = () => {
		if (!owner.active || artifact?.contentHash === undefined) return false;
		const refresh = registry.get(refreshAtom);
		const catalog = registry.get(CatalogAtom);
		return (
			AsyncResult.isSuccess(refresh) &&
			!refresh.waiting &&
			!registry.get(installAtom).waiting &&
			catalog.type === "ready" &&
			!catalog.games.some(({ packageId }) => packageId === artifact.projectId)
		);
	};

	const runArtifactInstallFn = async () => {
		if (artifact === undefined || !canInstallFn()) return;
		try {
			await runInstallFn({
				artifact,
			});
		} catch {
			// The settled command error remains visible in the Build output.
		}
	};

	return {
		installArtifactFn: () => void runArtifactInstallFn(),
		installAvailable: catalogReady && installedPackageId === undefined,
		installError: readErrorMessageFn(
			refreshError ?? (catalogState?.type === "failed" ? catalogState.error : installError),
		),
		installPending: installResult.waiting,
		installPendingFn: () => registry.get(installAtom).waiting,
		installedPackageId,
	};
};
