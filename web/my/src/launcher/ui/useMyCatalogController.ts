import { Effect } from "effect";
import { useCallback, useEffect, useRef, useState } from "react";
import { readHttpPackCatalogFx } from "~/pack-catalog/fx/readHttpPackCatalogFx";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";

export namespace useMyCatalogController {
	export interface Props {
		readonly apiUrl: string;
		readonly catalogUrls: readonly string[];
		readonly fetchFn: typeof fetch;
	}

	export type Channel = PackCatalogSchema.Type["channel"];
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

	export interface Output {
		readonly channel: Channel;
		readonly sources: readonly Source[];
		readonly onChannelChangeFn: (channel: Channel) => void;
		readonly retryFn: () => void;
	}
}

/** Owns one discovery generation; retirement aborts every source before another can publish. */
export const useMyCatalogController = ({
	apiUrl,
	catalogUrls,
	fetchFn,
}: useMyCatalogController.Props): useMyCatalogController.Output => {
	const [channel, setChannel] = useState<useMyCatalogController.Channel>("premium");
	const [sources, setSources] = useState<readonly useMyCatalogController.Source[]>([]);
	const [attempt, setAttempt] = useState(0);
	const active = useRef<AbortController | null>(null);
	const retryFn = useCallback(() => {
		active.current?.abort();
		setAttempt((current) => current + 1);
	}, []);
	useEffect(() => {
		const controller = new AbortController();
		active.current = controller;
		setSources(
			catalogUrls.map((url) => ({
				url,
				status: "loading",
			})),
		);
		for (const url of catalogUrls) {
			void Effect.runPromise(
				readHttpPackCatalogFx({
					apiUrl,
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
		apiUrl,
		catalogUrls,
		fetchFn,
		attempt,
	]);
	return {
		channel,
		sources,
		onChannelChangeFn: setChannel,
		retryFn,
	};
};
