import { queryOptions } from "@tanstack/react-query";
import { Cause, type Effect, Exit, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { GameSession } from "~/game-session/type/GameSession";

export namespace gameSaveListQueryOptions {
	export interface Props {
		readonly packageId: string;
		readonly contentHash: string;
		readonly resourceId: string;
		readonly listSavesFx: Effect.Effect<readonly GameSaveStorage.Slot[], unknown>;
		readonly failStopFn: GameSession["failStopFn"];
	}
}

/** Slot availability belongs to one live resource and is read afresh whenever its picker opens. */
export const gameSaveListQueryOptions = ({
	packageId,
	contentHash,
	resourceId,
	listSavesFx,
	failStopFn,
}: gameSaveListQueryOptions.Props) =>
	queryOptions({
		queryKey: [
			"game-save-list",
			packageId,
			contentHash,
			resourceId,
		],
		queryFn: async ({ signal }) => {
			const exit = await RendererRuntime.runPromiseExit(listSavesFx, {
				signal,
			});
			if (
				!signal.aborted &&
				Exit.isFailure(exit) &&
				Option.isNone(readExactCauseFailureFn(exit.cause)) &&
				!Cause.hasInterruptsOnly(exit.cause)
			)
				failStopFn("ui", exit.cause);
			return exit;
		},
		staleTime: 0,
		gcTime: 0,
		retry: false,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
		meta: {
			ssr: false,
		},
	});
