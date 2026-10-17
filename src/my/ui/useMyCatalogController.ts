import { usePrefetchQuery, useQueryClient, useSuspenseQueries } from "@tanstack/react-query";
import { useState } from "react";
import { packCatalogQueryOptions } from "~/pack-catalog/query/packCatalogQueryOptions";
import { stripeCatalogQueryOptions } from "~/stripe/query/stripeCatalogQueryOptions";
import { stripeLicensesQueryOptions } from "~/stripe/query/stripeLicensesQueryOptions";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";

export namespace useMyCatalogController {
	export interface Props {
		readonly userId: IdSchema.Type;
		readonly catalogUrls: readonly string[];
		readonly fetchFn: typeof fetch;
	}

	export type Source =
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
		readonly commerce: "ready" | "error";
		readonly ownership: "ready" | "error";
		readonly errors: ReadonlyArray<
			Extract<
				Source,
				{
					readonly status: "error";
				}
			>
		>;
		readonly onChannelChangeFn: (channel: PackCatalogSchema.Type["channel"]) => void;
		readonly retryFn: () => void;
	}
}

/** Query owns server reads; this controller only selects the visible channel and projects exact offers. */
export const useMyCatalogController = ({
	userId,
	catalogUrls,
	fetchFn,
}: useMyCatalogController.Props): useMyCatalogController.Output => {
	const [channel, setChannel] = useState<PackCatalogSchema.Type["channel"]>("premium");
	const queryClient = useQueryClient();
	const catalogOptions = stripeCatalogQueryOptions({
		userId,
		fetchFn,
	});
	const licenseOptions = stripeLicensesQueryOptions({
		userId,
		fetchFn,
	});
	const sourceOptions = catalogUrls.map((url) =>
		packCatalogQueryOptions({
			userId,
			url,
			fetchFn,
		}),
	);
	// Start the fixed reads before the dynamic source group can suspend.
	usePrefetchQuery(catalogOptions);
	usePrefetchQuery(licenseOptions);
	const collections = useSuspenseQueries({
		queries: sourceOptions,
	});
	const [catalog, account] = useSuspenseQueries({
		queries: [
			catalogOptions,
			licenseOptions,
		],
	});
	const commerce = catalog.data._tag === "Success" ? "ready" : "error";
	const ownership = account.data._tag === "Success" ? "ready" : "error";
	const products = catalog.data._tag === "Success" ? catalog.data.success : [];
	const licenses = account.data._tag === "Success" ? account.data.success : [];
	const sources: readonly useMyCatalogController.Source[] = collections.map(({ data }, index) =>
		data._tag === "Success"
			? {
					url: catalogUrls[index],
					status: "ready",
					catalog: data.success,
				}
			: {
					url: catalogUrls[index],
					status: "error",
				},
	);
	const retryFn = () => {
		for (const { queryKey } of [
			catalogOptions,
			licenseOptions,
			...sourceOptions,
		])
			void queryClient.refetchQueries({
				queryKey,
				exact: true,
			});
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
