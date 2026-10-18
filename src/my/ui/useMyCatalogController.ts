import { RegistryContext, useAtom } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import { useContext, useMemo } from "react";
import { useAtomSuspense } from "@effect/atom-react";
import { Effect } from "effect";
import { useState } from "react";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import type { MyCatalog } from "../service/MyCatalog";
import { MyCatalogAtom } from "../atom/MyCatalogAtom";

export namespace useMyCatalogController {
	export interface Props {
		readonly catalog: MyCatalog;
		readonly initialChannel?: PackCatalogSchema.Type["channel"];
	}

	export interface Entry {
		readonly product?: ProductSchema.Type;
		readonly pack?: PackCatalogSchema.Type["games"][number] & {
			readonly catalogUrl: string;
		};
		readonly owned?: boolean;
	}

	export interface Output {
		readonly channel: PackCatalogSchema.Type["channel"];
		readonly sources: readonly MyCatalog.Source[];
		readonly games: readonly Entry[];
		readonly commerce: "ready" | "error";
		readonly ownership: "ready" | "error";
		readonly errors: ReadonlyArray<
			Extract<
				MyCatalog.Source,
				{
					readonly status: "error";
				}
			>
		>;
		readonly onChannelChangeFn: (channel: PackCatalogSchema.Type["channel"]) => void;
		readonly refreshing: boolean;
		readonly refreshFailed: boolean;
		readonly retryFn: () => void;
	}
}

/** Atom owns async presentation; the admitted capability owns source identity, TTL and shared reads. */
export const useMyCatalogController = ({
	catalog,
	initialChannel = "premium",
}: useMyCatalogController.Props): useMyCatalogController.Output => {
	const [channel, setChannel] = useState<PackCatalogSchema.Type["channel"]>(initialChannel);
	const atom = MyCatalogAtom(catalog);
	const registry = useContext(RegistryContext);
	const refreshAtom = useMemo(
		() =>
			Atom.fn((_: void) =>
				catalog.refreshFx.pipe(Effect.ensuring(Effect.sync(() => registry.refresh(atom)))),
			).pipe(Atom.setIdleTTL(0)),
		[
			catalog,
			registry,
			atom,
		],
	);
	const [refreshResult, refreshFn] = useAtom(refreshAtom);
	const result = useAtomSuspense(atom, {
		includeFailure: true,
	});
	if (result._tag === "Failure") throw result.cause;
	const { sources, products: offers, entitlements: purchases } = result.value;
	const commerce = offers._tag === "Success" ? "ready" : "error";
	const ownership = purchases._tag === "Success" ? "ready" : "error";
	const products = offers._tag === "Success" ? offers.success : [];
	const entitlements = purchases._tag === "Success" ? purchases.success : [];
	const retryFn = () => {
		if (!registry.get(refreshAtom).waiting) refreshFn();
	};

	const packs = sources.flatMap((source) =>
		source.status === "ready" && source.catalog.channel === channel
			? source.catalog.games.map((game) => ({
					...game,
					catalogUrl: source.catalog.url,
				}))
			: [],
	);
	const games: readonly useMyCatalogController.Entry[] =
		channel === "community"
			? packs.map((pack) => ({
					pack,
				}))
			: products
					.filter((product) => product.type === channel)
					.map((product) => ({
						product,
						pack: packs.find((pack) => pack.projectId === product.pack),
						owned:
							ownership === "ready"
								? entitlements.some(
										(entitlement) => entitlement.product === product.id,
									)
								: undefined,
					}));
	const errors = sources.filter((source) => source.status === "error");
	return {
		refreshing: refreshResult.waiting,
		refreshFailed: refreshResult._tag === "Failure" && !refreshResult.waiting,
		games,
		commerce,
		ownership,
		errors,
		channel,
		sources,
		onChannelChangeFn: setChannel,
		retryFn,
	};
};
