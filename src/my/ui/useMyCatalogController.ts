import { RegistryContext, useAtom } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useContext, useLayoutEffect, useMemo, useState } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useAtomSuspense } from "@effect/atom-react";
import { Effect } from "effect";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import type { MyCatalog } from "../service/MyCatalog";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { MyCatalogAtom } from "../atom/MyCatalogAtom";

export namespace useMyCatalogController {
	export interface Props {
		readonly catalog: MyCatalog;
	}

	export interface Entry {
		readonly pack: PackCatalogSchema.Type["games"][number] & {
			readonly catalogUrl: string;
			readonly channel: PackCatalogSchema.Type["channel"];
		};
		readonly playable: boolean;
	}

	export interface Output {
		readonly sources: readonly MyCatalog.Source[];
		readonly games: readonly Entry[];
		readonly entitlements: readonly EntitlementSchema.Type[];
		readonly ownership: "ready" | "error";
		readonly errors: ReadonlyArray<
			Extract<
				MyCatalog.Source,
				{
					readonly status: "error";
				}
			>
		>;
		readonly refreshing: boolean;
		readonly navigationBlocked: boolean;
		readonly readNavigationAdmittedFn: () => boolean;
		readonly retryBlocked: boolean;
		readonly refreshFailed: boolean;
		readonly retryFn: () => void;
	}
}

/** Atom owns async presentation; the admitted capability owns source identity, TTL and shared reads. */
export const useMyCatalogController = ({
	catalog,
}: useMyCatalogController.Props): useMyCatalogController.Output => {
	const atom = MyCatalogAtom(catalog);
	const registry = useContext(RegistryContext);
	const router = useRouter();
	const [visitKey] = useState(() => router.state.location.state.__TSR_key);
	const navigationBlocked = useRouterState({
		select: (state) =>
			state.status === "pending" || state.location.state.__TSR_key !== visitKey,
	});
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			catalog,
			registry,
		],
	);
	useLayoutEffect(() => {
		admission.active = true;
		return () => {
			admission.active = false;
		};
	}, [
		admission,
	]);
	// Admission reads the Router synchronously; its projection must not retire an accepted refresh.
	const readAdmittedFn = useCallback(
		() =>
			admission.active &&
			router.state.status !== "pending" &&
			router.state.location.state.__TSR_key === visitKey,
		[
			admission,
			router,
			visitKey,
		],
	);
	const refreshAtom = useMemo(
		() =>
			Atom.fn((_: void) =>
				Effect.suspend(() => {
					if (!readAdmittedFn()) return Effect.void;
					return catalog.refreshFx.pipe(
						Effect.ensuring(
							Effect.sync(() => {
								// A shared projection may outlive this view; a retired one must not be recreated by cleanup.
								if (registry.getNodes().has(atom)) registry.refresh(atom);
							}),
						),
					);
				}),
			).pipe(Atom.setIdleTTL(0)),
		[
			catalog,
			registry,
			atom,
			readAdmittedFn,
		],
	);
	const [refreshResult, refreshFn] = useAtom(refreshAtom);
	const result = useAtomSuspense(atom, {
		includeFailure: true,
	});
	if (result._tag === "Failure") throw result.cause;
	const { sources, entitlements: purchases } = result.value;
	const ownership = purchases._tag === "Success" ? "ready" : "error";
	const entitlements = purchases._tag === "Success" ? purchases.success : [];
	const features = new Set(entitlements.map(({ feature }) => feature));
	const retryFn = () => {
		if (readAdmittedFn() && !registry.get(refreshAtom).waiting) refreshFn();
	};

	const packs = sources.flatMap((source) =>
		source.status === "ready" && source.catalog.channel !== "community"
			? source.catalog.games.map((game) => ({
					...game,
					catalogUrl: source.catalog.url,
					channel: source.catalog.channel,
				}))
			: [],
	);
	// CDN publication owns discovery; Game acquisition independently rechecks live SQL.
	const games = packs.map((pack) => {
		const mini = pack.projectId === "serakki-mini" && pack.channel === "public";
		const playable = mini
			? features.has("mini") && features.has("serapack-mini")
			: features.has("serakki") && features.has(`serapack-${pack.projectId}`);
		return {
			pack,
			playable,
		};
	});
	const rankFn = (projectId: string) => {
		if (projectId === "serakki") return 0;
		if (projectId === "serakki-mini") return 1;
		return 2;
	};
	games.sort(
		(left, right) =>
			rankFn(left.pack.projectId) - rankFn(right.pack.projectId) ||
			left.pack.title.localeCompare(right.pack.title),
	);
	const errors = sources.filter((source) => source.status === "error");
	return {
		refreshing: refreshResult.waiting,
		navigationBlocked,
		readNavigationAdmittedFn: readAdmittedFn,
		retryBlocked: navigationBlocked || refreshResult.waiting,
		refreshFailed: refreshResult._tag === "Failure" && !refreshResult.waiting,
		games,
		entitlements,
		ownership,
		errors,
		sources,
		retryFn,
	};
};
