import { RegistryContext, useAtom } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import { useContext, useLayoutEffect, useMemo } from "react";
import { useAtomSuspense } from "@effect/atom-react";
import { Effect } from "effect";
import { useState } from "react";
import { match } from "ts-pattern";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import type { MyCatalog } from "../service/MyCatalog";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { MyCatalogAtom } from "../atom/MyCatalogAtom";

export namespace useMyCatalogController {
	export type Channel = "my" | PackCatalogSchema.Type["channel"];

	export interface Props {
		readonly catalog: MyCatalog;
		readonly initialChannel?: Channel;
	}

	export interface Entry {
		readonly product?: ProductSchema.Type;
		readonly entitlement?: EntitlementSchema.Type;
		readonly pack?: PackCatalogSchema.Type["games"][number] & {
			readonly catalogUrl: string;
			readonly channel: PackCatalogSchema.Type["channel"];
		};
		readonly owned?: boolean;
		readonly playable: boolean;
	}

	export interface Output {
		readonly channel: Channel;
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
		readonly onChannelChangeFn: (channel: Channel) => void;
		readonly refreshing: boolean;
		readonly refreshFailed: boolean;
		readonly retryFn: () => void;
	}
}

/** Atom owns async presentation; the admitted capability owns source identity, TTL and shared reads. */
export const useMyCatalogController = ({
	catalog,
	initialChannel = "my",
}: useMyCatalogController.Props): useMyCatalogController.Output => {
	const [channel, setChannel] = useState<useMyCatalogController.Channel>(initialChannel);
	const atom = MyCatalogAtom(catalog);
	const registry = useContext(RegistryContext);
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
	const refreshAtom = useMemo(
		() =>
			Atom.fn((_: void) =>
				Effect.suspend(() => {
					if (!admission.active) return Effect.void;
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
			admission,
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
	const features = new Set(entitlements.map(({ feature }) => feature));
	const ownedProducts = new Map(
		entitlements.map((entitlement) => [
			entitlement.product,
			entitlement,
		]),
	);
	const retryFn = () => {
		if (admission.active && !registry.get(refreshAtom).waiting) refreshFn();
	};

	const packs = sources.flatMap((source) =>
		source.status === "ready"
			? source.catalog.games.map((game) => ({
					...game,
					catalogUrl: source.catalog.url,
					channel: source.catalog.channel,
				}))
			: [],
	);
	const selectedProducts =
		channel === "my"
			? [
					...ownedProducts.values(),
				].map((entitlement) => ({
					product: products.find((product) => product.id === entitlement.product),
					entitlement,
				}))
			: products
					.filter((product) => product.type === channel)
					.map((product) => ({
						product,
						entitlement: ownedProducts.get(product.id),
					}));
	const entries =
		channel === "community"
			? packs
					.filter((pack) => pack.channel === "community")
					.map((pack) => ({
						pack,
					}))
			: selectedProducts.map(({ product, entitlement }) => ({
					product,
					entitlement,
					pack: packs.find(
						(pack) =>
							pack.channel === product?.type && pack.projectId === product?.pack,
					),
					owned: ownership === "ready" ? entitlement !== undefined : undefined,
				}));
	// The accepted Hub snapshot presents entry actions; Game acquisition retains its own admission.
	const games: readonly useMyCatalogController.Entry[] = entries.map((entry) => {
		const playable = match(entry.pack)
			.with(undefined, () => false)
			.with(
				{
					channel: "community",
				},
				() => features.has("serakki"),
			)
			.otherwise(
				(pack) =>
					"owned" in entry &&
					entry.owned === true &&
					features.has(pack.runtime === "mini" ? "mini" : "serakki"),
			);
		return {
			...entry,
			playable,
		};
	});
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
