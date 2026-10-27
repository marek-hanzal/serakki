import { readCurrentGameForEntryFx } from "~/game-onboarding/fx/readCurrentGameForEntryFx";
import { PackageRouteParamsSchema } from "~/application-shell/schema/PackageRouteParamsSchema";
import { createFileRoute, redirect, useRouter, useRouterState } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Cause, Effect, Exit, Option, Scope } from "effect";
import { useCallback, useLayoutEffect, useMemo } from "react";
import { GameEntrySearchSchema } from "~/game-onboarding/schema/GameEntrySearchSchema";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameLanguageProvider } from "~/game-language/ui/GameLanguageProvider";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { GameEntry } from "~/game-onboarding/ui/GameEntry";
import { createRouteLeaseFx } from "~/application-shell/fx/createRouteLeaseFx";
import { prepareGameEntryFx } from "~/game-onboarding/fx/prepareGameEntryFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { ActionErrorPage } from "~/launcher/ui/ActionErrorPage";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { releaseCurrentStudioBoardGameFx } from "~/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";

const EntryError = ({ error }: { readonly error: unknown }) => {
	const { translate } = useGameTranslation();
	const { rendererRuntime } = Route.useRouteContext();
	const router = useRouter();
	const location = useRouterState({
		select: (state) => state.location,
		structuralSharing: false,
	});
	const pending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			error,
			location,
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
	if (Cause.isCause(error) || error instanceof CriticalGameLifecycleError) throw error;
	const resource = rendererRuntime.runSync(
		GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
	);
	if (resource !== null) throw error;
	return (
		<ActionErrorPage
			error={error}
			title={translate("Game failed to load")}
			description={translate("The selected Serapack could not be opened.")}
		>
			<PrimaryButtonLink
				data-action="return to main menu"
				to="/desktop/main-menu"
				disabled={pending}
				preload={false}
				replace
				onClick={(event) => {
					if (
						!owner.active ||
						router.state.status === "pending" ||
						router.state.location !== location
					)
						event.preventDefault();
				}}
			>
				{translate("Main menu")}
			</PrimaryButtonLink>
		</ActionErrorPage>
	);
};

/** Package entry owns practice and the letter before the installed Game can be acquired. */
export const Route = createFileRoute("/desktop/enter-game/$packageId")({
	params: {
		parse: PackageRouteParamsSchema.decode,
		stringify: PackageRouteParamsSchema.encode,
	},
	preload: false,
	gcTime: 0,
	validateSearch: GameEntrySearchSchema,
	loaderDeps: ({ search }) => search,
	beforeLoad: ({ context, params, search }) => {
		const resource = context.rendererRuntime.runSync(readCurrentGameForEntryFx);
		if (resource === null) return;
		if (resource.game.directory.packageId === params.packageId) {
			throw redirect({
				to: search.newGame
					? "/desktop/action/load-game/$packageId"
					: "/desktop/game/$packageId/board",
				params,
				search: {
					newGame: search.newGame,
				},
				replace: true,
			});
		}
		throw redirect({
			to: "/desktop/game/$packageId/action/leave",
			params: {
				packageId: resource.game.directory.packageId,
			},
			search: {
				destination: "game",
				packageId: params.packageId,
				newGame: search.newGame,
			},
			replace: true,
		});
	},
	loader: async ({ context, abortController, params, deps }) => {
		const exit = await context.rendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				yield* releaseCurrentStudioBoardGameFx;
				return yield* createRouteLeaseFx(
					prepareGameEntryFx(params.packageId, deps.newGame),
					abortController.signal,
				);
			}).pipe(Effect.provideService(Scope.Scope, context.documentScope)),
			{
				signal: abortController.signal,
			},
		);
		if (Exit.isSuccess(exit)) {
			if (exit.value.value === null) {
				await context.rendererRuntime.runPromise(exit.value.closeFx);
				throw redirect({
					to: "/desktop/action/load-game/$packageId",
					params,
					search: deps,
					replace: true,
				});
			}
			return {
				...exit.value,
				value: exit.value.value,
			};
		}
		const failure = readExactCauseFailureFn(exit.cause);
		if (Option.isSome(failure)) throw failure.value;
		if (Cause.hasInterruptsOnly(exit.cause) && abortController.signal.aborted)
			throw abortController.signal.reason;
		throw exit.cause;
	},
	component: createClientOnlyFn(() => {
		const { packageId } = Route.useParams();
		const entryLease = Route.useLoaderData();
		const { newGame } = Route.useSearch();
		const navigateFn = Route.useNavigate();
		const enterFn = useCallback(
			() =>
				navigateFn({
					to: "/desktop/action/load-game/$packageId",
					params: {
						packageId,
					},
					search: {
						newGame,
					},
					replace: true,
				}),
			[
				navigateFn,
				packageId,
				newGame,
			],
		);
		const returnFn = useCallback(
			() =>
				navigateFn({
					to: "/desktop/main-menu",
					replace: true,
				}),
			[
				navigateFn,
			],
		);
		return (
			<GameLanguageProvider>
				<GameEntry
					key={packageId}
					entryLease={entryLease}
					onEnterFn={enterFn}
					onReturnFn={returnFn}
				/>
			</GameLanguageProvider>
		);
	}),
	errorComponent: createClientOnlyFn(({ error }) => (
		<GameLanguageProvider>
			<EntryError error={error} />
		</GameLanguageProvider>
	)),
});
