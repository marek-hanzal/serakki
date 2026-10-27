import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";
import { match } from "ts-pattern";

import { GameLeaveDestinationSchema } from "~/application-shell/schema/GameLeaveDestinationSchema";
import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { ActionLoadingScreen } from "~/launcher/ui/ActionLoadingScreen";

export const Route = createFileRoute("/desktop/game/$packageId/action/leave")({
	validateSearch: GameLeaveDestinationSchema,
	loaderDeps: ({ search }) => search,
	loader: async ({ context, deps }) => {
		try {
			await context.rendererRuntime.runPromise(
				runActionRouteFx(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.releaseFx({
								resource: context.gameEngineResource,
							}),
						),
					),
				),
			);
		} catch (cause) {
			throw context.gameEngineResource.markCriticalFailureFn("game-leave", cause);
		}
		return match(deps)
			.with(
				{
					destination: "about",
				},
				() => {
					throw redirect({
						to: "/desktop/about",
						replace: true,
					});
				},
			)
			.with(
				{
					destination: "games",
				},
				() => {
					throw redirect({
						to: "/desktop/games",
						replace: true,
					});
				},
			)
			.with(
				{
					destination: "main-menu",
				},
				() => {
					throw redirect({
						to: "/desktop/main-menu",
						replace: true,
					});
				},
			)
			.with(
				{
					destination: "settings",
				},
				() => {
					throw redirect({
						to: "/desktop/settings",
						replace: true,
					});
				},
			)
			.with(
				{
					destination: "game",
				},
				({ packageId, newGame }) => {
					throw redirect({
						to: "/desktop/enter-game/$packageId",
						params: {
							packageId,
						},
						search: {
							newGame,
						},
						replace: true,
					});
				},
			)
			.exhaustive();
	},
	pendingMs: 0,
	pendingMinMs: 2_500,
	pendingComponent: createClientOnlyFn(() => {
		const { translate } = useGameTranslation();
		return <ActionLoadingScreen label={translate("Saving and leaving game…")} />;
	}),
});
