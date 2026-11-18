import { useRouter } from "@tanstack/react-router";
import { useCallback, useLayoutEffect, useMemo } from "react";
import type { RouteLease } from "~/application-shell/type/RouteLease";
import type { GameEntry } from "~/game-onboarding/type/GameEntry";

export namespace useNativeGameEntryNavigation {
	export interface Props {
		readonly entryLease: RouteLease<GameEntry>;
		readonly packageId: string;
		readonly newGame: boolean | undefined;
	}
	export interface Output {
		readonly readAdmittedFn: () => boolean;
		readonly enterFn: () => Promise<void>;
		readonly returnFn: () => Promise<void>;
	}
}

/** Entry media may remain painted during departure; only its exact idle history visit admits intent. */
export const useNativeGameEntryNavigation = ({
	entryLease,
	packageId,
	newGame,
}: useNativeGameEntryNavigation.Props): useNativeGameEntryNavigation.Output => {
	const router = useRouter();
	const visit = useMemo(
		() => ({
			key: router.state.location.state.__TSR_key,
			active: false,
		}),
		[
			router,
			entryLease,
		],
	);
	useLayoutEffect(() => {
		visit.active = true;
		return () => {
			visit.active = false;
		};
	}, [
		visit,
	]);
	const readAdmittedFn = useCallback(
		() =>
			visit.active &&
			router.state.status !== "pending" &&
			router.state.location.state.__TSR_key === visit.key,
		[
			router,
			visit,
		],
	);
	const enterFn = useCallback(async () => {
		if (!readAdmittedFn()) return;
		await router.navigate({
			to: "/desktop/action/load-game/$packageId",
			params: {
				packageId,
			},
			search: {
				newGame,
			},
			replace: true,
		});
	}, [
		router,
		readAdmittedFn,
		packageId,
		newGame,
	]);
	const returnFn = useCallback(async () => {
		if (!readAdmittedFn()) return;
		await router.navigate({
			to: "/desktop/main-menu",
			replace: true,
		});
	}, [
		router,
		readAdmittedFn,
	]);
	return {
		readAdmittedFn,
		enterFn,
		returnFn,
	};
};
