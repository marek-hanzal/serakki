import { Effect } from "effect";
import { useState } from "react";
import { LinkButton } from "~/ui/ui/LinkButton";
import type { BrowserAuth } from "../type/BrowserAuth";

export function SignOutButton({ signOutFx }: { readonly signOutFx: BrowserAuth["signOutFx"] }) {
	const [pending, setPending] = useState(false);
	const [failed, setFailed] = useState(false);
	return (
		<span data-ui="SignOut">
			<LinkButton
				disabled={pending}
				onClick={() => {
					setPending(true);
					setFailed(false);
					void Effect.runPromise(signOutFx)
						.catch(() => setFailed(true))
						.finally(() => setPending(false));
				}}
			>
				{pending ? "Signing out…" : "Sign out"}
			</LinkButton>
			{failed && <span> Sign out failed. Try again.</span>}
		</span>
	);
}
