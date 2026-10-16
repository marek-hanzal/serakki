import { Effect } from "effect";
import { useCallback, useEffect, useRef, useState } from "react";
import { readHttpPackCatalogFx } from "~/pack-catalog/fx/readHttpPackCatalogFx";
import { readHttpStripeCatalogFx } from "~/stripe/fx/readHttpStripeCatalogFx";
import { readHttpStripeLicensesFx } from "~/stripe/fx/readHttpStripeLicensesFx";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import type { LicenseSchema } from "~/stripe/schema/LicenseSchema";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";

export namespace useMyCatalogController {
	export interface Props {
		readonly catalogUrls: readonly string[];
		readonly fetchFn: typeof fetch;
	}

	export type Source =
		| {
				readonly url: string;
				readonly status: "loading";
		  }
		| {
				readonly url: string;
				readonly status: "ready";
				readonly catalog: PackCatalogSchema.Type;
		  }
		| {
				readonly url: string;
				readonly status: "error";
		  };

	export interface Entry {
		readonly product?: ProductSchema.Type;
		readonly pack?: PackCatalogSchema.Type["games"][number] & {
			readonly catalogUrl: string;
		};
		readonly owned?: boolean;
	}

	export interface Output {
		readonly channel: PackCatalogSchema.Type["channel"];
		readonly sources: readonly Source[];
		readonly games: readonly Entry[];
		readonly commerce: "loading" | "ready" | "error";
		readonly ownership: "loading" | "ready" | "error";
		readonly errors: ReadonlyArray<
			Extract<
				Source,
				{
					readonly status: "error";
				}
			>
		>;
		readonly loading: boolean;
		readonly onChannelChangeFn: (channel: PackCatalogSchema.Type["channel"]) => void;
		readonly retryFn: () => void;
	}
}

/** Owns one discovery generation; retirement aborts every source before another can publish. */
export const useMyCatalogController = ({
	catalogUrls,
	fetchFn,
}: useMyCatalogController.Props): useMyCatalogController.Output => {
	const [channel, setChannel] = useState<PackCatalogSchema.Type["channel"]>("premium");
	const [sources, setSources] = useState<readonly useMyCatalogController.Source[]>([]);
	const [attempt, setAttempt] = useState(0);
	const [products, setProducts] = useState<readonly ProductSchema.Type[]>([]);
	const [licenses, setLicenses] = useState<readonly LicenseSchema.Type[]>([]);
	const [commerce, setCommerce] = useState<useMyCatalogController.Output["commerce"]>("loading");
	const [ownership, setOwnership] =
		useState<useMyCatalogController.Output["ownership"]>("loading");
	const active = useRef<AbortController | null>(null);
	const retryFn = useCallback(() => {
		active.current?.abort();
		setAttempt((current) => current + 1);
	}, []);
	useEffect(() => {
		const controller = new AbortController();
		active.current = controller;
		setProducts([]);
		setLicenses([]);
		setCommerce("loading");
		setOwnership("loading");
		void Effect.runPromise(
			Effect.all(
				[
					readHttpStripeCatalogFx(fetchFn).pipe(Effect.result),
					readHttpStripeLicensesFx(fetchFn).pipe(Effect.result),
				],
				{
					concurrency: 2,
				},
			),
			{
				signal: controller.signal,
			},
		).then(
			([catalog, account]) => {
				if (controller.signal.aborted) return;
				setCommerce(catalog._tag === "Success" ? "ready" : "error");
				setOwnership(account._tag === "Success" ? "ready" : "error");
				if (catalog._tag === "Success") setProducts(catalog.success);
				if (account._tag === "Success") setLicenses(account.success);
			},
			() => {},
		);
		setSources(
			catalogUrls.map((url) => ({
				url,
				status: "loading",
			})),
		);
		for (const url of catalogUrls) {
			void Effect.runPromise(
				readHttpPackCatalogFx({
					url,
					fetchFn,
				}),
				{
					signal: controller.signal,
				},
			).then(
				(catalog) => {
					if (controller.signal.aborted) return;
					setSources((current) =>
						current.map((source) =>
							source.url === url
								? {
										url,
										status: "ready",
										catalog,
									}
								: source,
						),
					);
				},
				() => {
					if (controller.signal.aborted) return;
					setSources((current) =>
						current.map((source) =>
							source.url === url
								? {
										url,
										status: "error",
									}
								: source,
						),
					);
				},
			);
		}
		return () => {
			controller.abort();
			if (active.current === controller) active.current = null;
		};
	}, [
		catalogUrls,
		fetchFn,
		attempt,
	]);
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
	const loading =
		channel === "community"
			? sources.some((source) => source.status === "loading")
			: commerce === "loading";
	return {
		games,
		commerce,
		ownership,
		errors,
		loading,
		channel,
		sources,
		onChannelChangeFn: setChannel,
		retryFn,
	};
};
