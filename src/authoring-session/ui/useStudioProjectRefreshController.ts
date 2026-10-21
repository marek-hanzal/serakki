import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Effect, Option } from "effect";
import { StudioProjectHost } from "~/project-authoring/service/StudioProjectHost";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { useTranslator } from "~/translation/ui/useTranslator";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { use, useCallback, useLayoutEffect, useMemo } from "react";
import { useRouter } from "@tanstack/react-router";
import * as Atom from "effect/reactivity/Atom";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { refreshStudioProjectFx } from "~/authoring-session/fx/refreshStudioProjectFx";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

const readErrorMessageFn = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

const refreshStudioProjectCommandAtom = Atom.family((projectId: string) =>
	RendererCommandRuntime.fn(
		({ isNavigationPendingFn }: Pick<refreshStudioProjectFx.Props, "isNavigationPendingFn">) =>
			refreshStudioProjectFx({
				isNavigationPendingFn,
				projectId,
			}),
		{
			concurrent: false,
		},
	).pipe(Atom.setIdleTTL(0)),
);

export namespace useStudioProjectRefreshController {
	export interface Props {
		readonly blocked: boolean;
		readonly isBlockedFn?: () => boolean;
		readonly projectId: string;
	}

	export interface Output {
		readonly isPendingFn: () => boolean;
		readonly disabled: boolean;
		readonly error: unknown;
		readonly pending: boolean;
		readonly refreshFn?: () => void;
		readonly tooltip: string;
	}
}

/** Owns hard-refresh command state; StudioShell only binds its presentation. */
export const useStudioProjectRefreshController = ({
	blocked,
	isBlockedFn,
	projectId,
}: useStudioProjectRefreshController.Props): useStudioProjectRefreshController.Output => {
	const registry = use(RegistryContext);
	const studioEntry = useStudioEntry();

	const refreshProjectFx = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(StudioProjectHost)),
	)?.refreshProjectFx;
	const translator = useTranslator();
	const router = useRouter();
	const commandAtom = refreshStudioProjectCommandAtom(projectId);
	const result = useAtomValue(commandAtom);
	const runFn = useAtomSet(commandAtom, {
		mode: "promise",
	});
	const pending = result.waiting;
	const isPendingFn = useCallback(
		() => registry.get(commandAtom).waiting,
		[
			registry,
			commandAtom,
		],
	);
	const disabled = blocked || pending || refreshProjectFx === undefined;
	const error = RendererRuntime.runSync(readSettledAsyncResultErrorFx(result));
	// Retire admission and UI handoff together; accepted replacement keeps its own settlement.
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			projectId,
			blocked,
			isBlockedFn,
			registry,
			router,
			studioEntry,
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
	const refreshFn = () => {
		if (!owner.active || disabled || isBlockedFn?.() || registry.get(commandAtom).waiting)
			return;
		void runFn({
			isNavigationPendingFn: () => router.state.status === "pending",
		})
			.then((fresh) => {
				if (!owner.active || fresh.projectId === projectId) return;
				if (
					!router.state.matches.some(
						(match) =>
							match.routeId === studioEntry &&
							"projectId" in match.params &&
							match.params.projectId === projectId,
					)
				)
					throw new Error("The refreshed Studio project is no longer routed.");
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
		isPendingFn,
		disabled,
		error,
		pending,
		refreshFn: refreshProjectFx === undefined ? undefined : refreshFn,
		tooltip:
			error === undefined
				? translator.textFn("Refresh from disk")
				: `${translator.textFn("Refresh failed")}: ${readErrorMessageFn(error)}`,
	};
};
