import { useAtom } from "@effect/atom-react";
import { useRouterState } from "@tanstack/react-router";
import * as Atom from "effect/reactivity/Atom";
import { Effect } from "effect";
import { useMemo, type PropsWithChildren } from "react";
import { z } from "zod";
import { useMyAuth } from "~/my/ui/MyAuthContext";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Button } from "~/ui/ui/Button";
import type { DesktopDownloadSchema } from "../schema/DesktopDownloadSchema";

const responseSchema = z.strictObject({
	url: z.url(),
});

/** One click owns fresh issuance and its audit; no destination survives as a reusable UI link. */
export const DesktopDownloadButton = ({
	file,
	children,
	disabled = false,
	variant = "link",
	className,
}: PropsWithChildren<{
	readonly file: DesktopDownloadSchema.Type;
	readonly disabled?: boolean;
	readonly variant?: "card" | "link";
	readonly className?: string;
}>) => {
	const auth = useMyAuth();
	const source = useRouterState({
		select: (state) => state.location.pathname,
	});
	const atom = useMemo(
		() =>
			Atom.fn((_: void) =>
				Effect.tryPromise(async (signal) => {
					const response = await auth.fetchFn("/api/my/download", {
						method: "POST",
						headers: {
							"Content-Type": "application/json",
						},
						body: JSON.stringify({
							file,
							source,
						}),
						signal,
					});
					if (!response.ok) throw new Error("Download is unavailable.");
					const { url } = responseSchema.parse(await response.json());
					signal.throwIfAborted();
					if (!auth.isRevokedFn()) window.location.assign(url);
				}),
			).pipe(Atom.setIdleTTL(0)),
		[
			auth,
			file,
			source,
		],
	);
	const [result, downloadFn] = useAtom(atom);
	const Control = variant === "card" ? Button : LinkButton;
	return (
		<span
			data-ui="DesktopDownloadButton"
			className="flex min-w-0 flex-col items-start"
		>
			<Control
				data-action={`download ${file}`}
				disabled={disabled || result.waiting}
				className={className}
				onClick={() => downloadFn()}
			>
				{children}
			</Control>
			{result._tag === "Failure" ? (
				<span className="mt-1 text-xs text-error">
					The download couldn’t start. Try again.
				</span>
			) : null}
		</span>
	);
};
