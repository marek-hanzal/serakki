import { Clock, Effect, Schedule } from "effect";
import { useCallback, useEffect, useRef, useState } from "react";
import { readHttpPackCatalogFx } from "~/pack-catalog/fx/readHttpPackCatalogFx";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import { readHttpUserLicensesFx } from "~/license/fx/readHttpUserLicensesFx";
import type { UserLicenseSchema } from "~/license/schema/UserLicenseSchema";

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
		readonly licenses:
			| {
					readonly status: "loading";
			  }
			| {
					readonly status: "ready";
					readonly grants: readonly UserLicenseSchema.Type[];
			  }
			| {
					readonly status: "error";
			  };
		readonly now: number;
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
	const [licenses, setLicenses] = useState<useMyCatalogController.Output["licenses"]>({
		status: "loading",
	});
	const [now, setNow] = useState(0);
	const [attempt, setAttempt] = useState(0);
	const active = useRef<AbortController | null>(null);
	const retryFn = useCallback(() => {
		active.current?.abort();
		setAttempt((current) => current + 1);
	}, []);
	useEffect(() => {
		const controller = new AbortController();
		active.current = controller;
		setLicenses({
			status: "loading",
		});
		// Time-only presentation updates share this generation's retirement, without polling the API.
		void Effect.runPromise(
			Clock.currentTimeMillis.pipe(
				Effect.tap((time) => Effect.sync(() => setNow(time))),
				Effect.repeat(Schedule.spaced("1 minute")),
			),
			{
				signal: controller.signal,
			},
		).catch(() => undefined);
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
		void Effect.runPromise(
			readHttpUserLicensesFx({
				apiUrl,
				fetchFn,
			}),
			{
				signal: controller.signal,
			},
		).then(
			(grants) => {
				if (!controller.signal.aborted)
					setLicenses({
						status: "ready",
						grants,
					});
			},
			() => {
				if (!controller.signal.aborted)
					setLicenses({
						status: "error",
					});
			},
		);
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
		licenses,
		now,
		onChannelChangeFn: setChannel,
		retryFn,
	};
};
