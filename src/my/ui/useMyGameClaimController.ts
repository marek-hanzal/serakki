import { useAtomRef } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import { type RefObject, useLayoutEffect, useMemo, useRef } from "react";

import { EntitlementError } from "~/entitlement/error/EntitlementError";
import type { MyCatalog } from "~/my/service/MyCatalog";
import { readConfiguredOfferFn } from "~/stripe/fn/readConfiguredOfferFn";
import { useMyVisitNavigation } from "./useMyVisitNavigation";

export namespace useMyGameClaimController {
	export interface Props {
		readonly catalog: MyCatalog;
		readonly license: "serakki-mini" | "serakki";
		readonly onClaimedFn: () => void;
	}
	export interface Claim {
		readonly origin: "hero" | "footer";
		readonly attempt: number;
	}
	export interface Output {
		readonly navigation: useMyVisitNavigation.Output;
		readonly storyRef: RefObject<HTMLElement | null>;
		readonly available: boolean;
		readonly unavailableLabel: string;
		readonly claim: Claim | undefined;
		readonly claimFn: (origin: Claim["origin"]) => void;
		readonly retryClaimFn: () => void;
		readonly completeClaimFx: Effect.Effect<void, EntitlementError>;
		readonly scrollToStoryFn: () => void;
	}
}

interface AcceptedClaim extends useMyGameClaimController.Claim {
	readonly onClaimedFn: () => void;
}

/** Owns account-bound acceptance; the mounted Checkout retains purchase and refresh settlement. */
export const useMyGameClaimController = ({
	catalog,
	license,
	onClaimedFn,
}: useMyGameClaimController.Props): useMyGameClaimController.Output => {
	const navigation = useMyVisitNavigation();
	const storyRef = useRef<HTMLElement>(null);
	const offer = readConfiguredOfferFn(license);
	const available = offer?.amount === 0;
	const unavailableLabel = "Currently unavailable";
	const owner = useMemo(
		() => ({
			catalog,
			license,
			active: false,
			claim: AtomRef.make<AcceptedClaim | undefined>(undefined),
		}),
		[
			catalog,
			license,
		],
	);
	const claim = useAtomRef(owner.claim);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	// The click admits its continuation with the attempt. Callback-only rerenders cannot replay a confirmed purchase.
	const completeClaimFx = useMemo(
		() =>
			Effect.gen(function* () {
				if (!owner.active || claim === undefined || owner.claim.value !== claim) return;
				const grants = yield* owner.catalog.readEntitlementsFx;
				if (!owner.active || owner.claim.value !== claim) return;
				const runtime = owner.license === "serakki-mini" ? "mini" : "serakki";
				if (!grants.some(({ feature }) => feature === runtime))
					return yield* Effect.fail(
						new EntitlementError({
							reason: "unavailable",
						}),
					);
				claim.onClaimedFn();
			}),
		[
			owner,
			claim,
		],
	);
	return {
		navigation,
		storyRef,
		available,
		unavailableLabel,
		claim,
		completeClaimFx,
		claimFn: (origin) => {
			if (
				!owner.active ||
				!navigation.readAdmittedFn() ||
				!available ||
				owner.claim.value !== undefined
			)
				return;
			owner.claim.set({
				origin,
				attempt: 0,
				onClaimedFn,
			});
		},
		retryClaimFn: () => {
			if (
				!owner.active ||
				!navigation.readAdmittedFn() ||
				claim === undefined ||
				owner.claim.value !== claim
			)
				return;
			owner.claim.set({
				...claim,
				attempt: claim.attempt + 1,
				onClaimedFn,
			});
		},
		scrollToStoryFn: () => {
			if (!owner.active) return;
			storyRef.current?.scrollIntoView({
				behavior: "smooth",
				block: "start",
			});
		},
	};
};
