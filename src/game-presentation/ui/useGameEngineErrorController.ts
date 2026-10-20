import { useMatch, useRouter, useRouterState } from "@tanstack/react-router";
import { useLayoutEffect, useMemo } from "react";
import { Cause } from "effect";

export namespace useGameEngineErrorController {
	export interface Props {
		readonly error: unknown;
		readonly packageId: string;
	}
	export interface Output {
		readonly blocked: boolean;
		readonly canExitFn: () => boolean;
	}
}

/** Owns one bootstrap failure's exit consent; native Links and Router retain navigation settlement. */
export const useGameEngineErrorController = ({
	error,
	packageId,
}: useGameEngineErrorController.Props): useGameEngineErrorController.Output => {
	const router = useRouter();
	const match = useMatch({
		from: "/desktop/action/load-game/$packageId",
		structuralSharing: false,
	});
	const location = useRouterState({
		select: (state) => state.location,
		structuralSharing: false,
	});
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			router,
			match,
			error,
			packageId,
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
	// A presentation failure cannot authorize another discard or save cleanup.
	if (match.error !== error) throw error;
	if (Cause.isCause(error)) throw error;
	const canExitFn = () =>
		owner.active &&
		router.state.status !== "pending" &&
		router.state.location === location &&
		match.params.packageId === packageId &&
		router.state.matches.some(
			(current) => current === match && current.status === "error" && current.error === error,
		);
	return {
		blocked: routePending,
		canExitFn,
	};
};
