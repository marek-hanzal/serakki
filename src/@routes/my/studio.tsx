import { createFileRoute, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { Effect, Exit, Option } from "effect";
import { useMemo } from "react";
import { StudioHostNavigationProvider } from "~/authoring-shell/ui/StudioHostNavigationProvider";
import type { StudioHostNavigation } from "~/authoring-shell/type/StudioHostNavigation";
import { StudioEntryProvider } from "~/studio-entry/ui/StudioEntryProvider";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import { readHttpEntitlementsFx } from "~/entitlement/fx/readHttpEntitlementsFx";
import { MyProductAccessFailure } from "~/my/ui/MyProductAccessFailure";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { GameFailure } from "~/cloud-game/ui/GameFailure";

function CloudStudioFailure({ error }: { readonly error: unknown }) {
	const router = useRouter();
	const navigation = useMemo(
		() => ({
			returnToMyFn: () =>
				router.navigate({
					to: "/my/hub",
				}),
			reloadFn: () => window.location.reload(),
		}),
		[
			router,
		],
	);
	return error instanceof CriticalGameLifecycleError ? (
		<GameFailure
			error={error}
			returnToMyFn={navigation.returnToMyFn}
			reloadFn={navigation.reloadFn}
		/>
	) : (
		<MyProductAccessFailure error={error} />
	);
}
function useCloudStudioNavigation(): StudioHostNavigation {
	const router = useRouter();
	return useMemo(
		() => ({
			leaveFn: async (_reason, signal) => {
				signal.throwIfAborted();
				await router.navigate({
					to: "/my/studio/home",
				});
			},
		}),
		[
			router,
		],
	);
}
function CloudStudioLayout() {
	const navigation = useCloudStudioNavigation();
	return (
		<StudioEntryProvider value="/my/studio/$projectId">
			<StudioHostNavigationProvider value={navigation}>
				<Outlet />
			</StudioHostNavigationProvider>
		</StudioEntryProvider>
	);
}
export const Route = createFileRoute("/my/studio")({
	beforeLoad: async ({ context, abortController, preload }) => {
		const exit = await Effect.runPromiseExit(
			readHttpEntitlementsFx(context.cloudAuth.fetchFn),
			{
				signal: abortController.signal,
			},
		);
		if (Exit.isFailure(exit)) throw exit.cause;
		if (exit.value.some(({ feature }) => feature === "studio")) {
			if (preload) return;
			const handoff = await context.rendererRuntime.runPromiseExit(
				Effect.gen(function* () {
					const service = yield* GameEngineResourceFx;
					const resource = yield* service.prepareStudioHandoffFx;
					// Source cleanup may still be joining producers while ownership is Active.
					if (resource === null) return;
					const result = yield* service.closeFx(resource);
					if (result.type === "finalization-failed")
						return yield* Effect.fail(result.cause);
				}),
				{
					signal: abortController.signal,
				},
			);
			if (Exit.isFailure(handoff)) {
				const failure = readExactCauseFailureFn(handoff.cause);
				throw Option.isSome(failure) ? failure.value : handoff.cause;
			}
			return;
		}
		if (!exit.value.some(({ feature }) => feature === "serakki"))
			throw redirect({
				to: "/my/serakki/claim",
				replace: true,
			});
		throw new EntitlementError({
			reason: "forbidden",
		});
	},
	component: CloudStudioLayout,
	errorComponent: CloudStudioFailure,
});
