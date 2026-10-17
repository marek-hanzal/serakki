import { useAtomRefresh, useAtomSuspense } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useState } from "react";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import type { MyCatalog } from "../service/MyCatalog";

const catalogAtom = Atom.family((catalog: MyCatalog) =>
	Atom.make(catalog.readFx).pipe(Atom.setIdleTTL(0)),
);

export namespace useMyCatalogController {
	export interface Props {
		readonly catalog: MyCatalog;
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
		readonly retryFn: () => void;
	}
}

/** Atom owns async presentation; the admitted capability owns source identity, TTL and shared reads. */
export const useMyCatalogController = ({
	catalog,
}: useMyCatalogController.Props): useMyCatalogController.Output => {
	const [channel, setChannel] = useState<PackCatalogSchema.Type["channel"]>("premium");
	const atom = catalogAtom(catalog);
	const refreshFn = useAtomRefresh(atom);
	const result = useAtomSuspense(atom, {
		includeFailure: true,
	});
	if (result._tag === "Failure") throw result.cause;
	const { sources, products: offers, licenses: purchases } = result.value;
	const commerce = offers._tag === "Success" ? "ready" : "error";
	const ownership = purchases._tag === "Success" ? "ready" : "error";
	const products = offers._tag === "Success" ? offers.success : [];
	const licenses = purchases._tag === "Success" ? purchases.success : [];
	const retryFn = () => {
		Effect.runSync(catalog.invalidateFx);
		refreshFn();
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
						pack:
							product.kind === "serapack"
								? packs.find((pack) => pack.projectId === product.pack)
								: undefined,
						owned:
							product.kind === "serapack" && ownership === "ready"
								? licenses.some((license) => license.product === product.id)
								: undefined,
					}));
	const errors = sources.filter((source) => source.status === "error");
	return {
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
