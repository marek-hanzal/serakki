import { createFileRoute, redirect, useRouter, useRouterState } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Cause, Effect, Exit, Option, Result } from "effect";
import { useCallback, useLayoutEffect, useMemo } from "react";
import { z } from "zod";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { GameLanguageProvider } from "~/game-language/ui/GameLanguageProvider";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { GameEntry } from "~/game-onboarding/ui/GameEntry";
import { readGameEntryStateFx } from "~/game-onboarding/fx/readGameEntryStateFx";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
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
		parse: ({ packageId }) => ({
			packageId: Result.getOrThrowWith(
				decodeRouteIdFn(packageId),
				(message) => new Error(message),
			),
		}),
		stringify: ({ packageId }) => ({
			packageId: encodeRouteIdFn(packageId),
		}),
	},
	validateSearch: z.object({
		newGame: z.boolean().optional(),
	}),
	loaderDeps: ({ search }) => search,
	beforeLoad: ({ context, params, search }) => {
		const resource = context.rendererRuntime.runSync(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
		);
		if (resource === null) return;
		resource.assertUsableFn();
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
			Effect.scoped(
				Effect.gen(function* () {
					yield* releaseCurrentStudioBoardGameFx;
					const loaded = yield* loadGameDirectoryFx({
						packageId: params.packageId,
					});
					return yield* readGameEntryStateFx(loaded, deps.newGame);
				}),
			),
			{
				signal: abortController.signal,
			},
		);
		if (Exit.isSuccess(exit)) {
			if (exit.value.kind === "skip")
				throw redirect({
					to: "/desktop/action/load-game/$packageId",
					params,
					search: deps,
					replace: true,
				});
			return;
		}
		const failure = readExactCauseFailureFn(exit.cause);
		if (Option.isSome(failure)) throw failure.value;
		if (Cause.hasInterruptsOnly(exit.cause) && abortController.signal.aborted)
			throw abortController.signal.reason;
		throw exit.cause;
	},
	component: createClientOnlyFn(() => {
		const { packageId } = Route.useParams();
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
					packageId={packageId}
					newGame={newGame}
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
