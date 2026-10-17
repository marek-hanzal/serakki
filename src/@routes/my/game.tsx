import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Effect } from "effect";
import { GameSearchSchema } from "~/cloud-game/schema/GameSearchSchema";
export const Route = createFileRoute("/my/game")({
	validateSearch: GameSearchSchema,
	beforeLoad: ({ context, abortController }) =>
		Effect.runPromise(context.cloudPreferencesFx, {
			signal: abortController.signal,
		}),
	component: Outlet,
});
