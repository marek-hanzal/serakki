import { RegistryContext, useAtom } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import { Effect } from "effect";
import { use, useLayoutEffect, useMemo, type MouseEventHandler } from "react";
import { z } from "zod";
import { useMyAuth } from "~/my/ui/useMyAuth";
import { useMyVisitNavigation } from "~/my/ui/useMyVisitNavigation";
import type { DesktopDownloadSchema } from "../schema/DesktopDownloadSchema";
import { readDesktopDownloadUnavailableReasonFn } from "../fn/readDesktopDownloadUnavailableReasonFn";

const responseSchema = z.strictObject({
	url: z.url(),
});

export namespace useDesktopDownloadController {
	export interface Props {
		readonly file: DesktopDownloadSchema.Type;
		readonly disabled?: boolean;
	}
	export interface Output {
		readonly disabled: boolean;
		readonly unavailableReason: string | undefined;
		readonly failed: boolean;
		readonly downloadFn: MouseEventHandler<HTMLButtonElement>;
	}
}

/** Owns one account/file issuance; its exact Atom registry and view lease retire together. */
export const useDesktopDownloadController = ({
	file,
	disabled = false,
}: useDesktopDownloadController.Props): useDesktopDownloadController.Output => {
	const auth = useMyAuth();
	const navigation = useMyVisitNavigation();
	const registry = use(RegistryContext);
	const unavailableReason = readDesktopDownloadUnavailableReasonFn(file);
	const { atom, lifetime } = useMemo(() => {
		const lifetime = {
			active: false,
		};
		return {
			lifetime,
			atom: Atom.fn((_: void) =>
				Effect.tryPromise(async (signal) => {
					if (!lifetime.active || !navigation.readAdmittedFn() || auth.isRevokedFn())
						return;
					const response = await auth.fetchFn("/api/my/download", {
						method: "POST",
						headers: {
							"Content-Type": "application/json",
						},
						body: JSON.stringify({
							file,
						}),
						signal,
					});
					if (!response.ok) throw new Error("Download is unavailable.");
					const { url } = responseSchema.parse(await response.json());
					signal.throwIfAborted();
					if (lifetime.active && navigation.readAdmittedFn() && !auth.isRevokedFn())
						window.location.assign(url);
				}),
			).pipe(Atom.setIdleTTL(0)),
		};
	}, [
		auth,
		file,
		registry,
		navigation.readAdmittedFn,
	]);
	useLayoutEffect(() => {
		lifetime.active = true;
		return () => {
			// Retained callbacks cannot revive an Atom after its committed owner retires.
			lifetime.active = false;
		};
	}, [
		lifetime,
	]);
	const [result, downloadFn] = useAtom(atom);
	return {
		disabled:
			disabled || unavailableReason !== undefined || result.waiting || navigation.blocked,
		unavailableReason,
		failed: result._tag === "Failure",
		downloadFn: (event) => {
			if (
				unavailableReason !== undefined ||
				!lifetime.active ||
				!navigation.readAdmittedFn() ||
				event.currentTarget.disabled ||
				auth.isRevokedFn() ||
				registry.get(atom).waiting
			)
				return;
			downloadFn();
		},
	};
};
