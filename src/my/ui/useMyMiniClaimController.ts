import { useAtomRef } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import { type RefObject, useLayoutEffect, useMemo, useRef } from "react";

import { EntitlementError } from "~/entitlement/error/EntitlementError";
import type { MyCatalog } from "~/my/service/MyCatalog";
import { readConfiguredOfferFn } from "~/stripe/fn/readConfiguredOfferFn";
import { readConfiguredProductStageFn } from "~/stripe/fn/readConfiguredProductStageFn";
import { canCheckoutFn } from "~/stripe/fn/canCheckoutFn";
import { readProductStageLabelFn } from "~/stripe/fn/readProductStageLabelFn";

export namespace useMyMiniClaimController {
	export interface Props {
		readonly catalog: MyCatalog;
		readonly onClaimedFn: () => void;
	}
	export interface Claim {
		readonly origin: "hero" | "footer";
		readonly attempt: number;
	}
	export interface Output {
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

interface AcceptedClaim extends useMyMiniClaimController.Claim {
	readonly onClaimedFn: () => void;
}

/** Owns account-bound acceptance; the mounted Checkout retains purchase and refresh settlement. */
export const useMyMiniClaimController = ({
	catalog,
	onClaimedFn,
}: useMyMiniClaimController.Props): useMyMiniClaimController.Output => {
	const storyRef = useRef<HTMLElement>(null);
	const offer = readConfiguredOfferFn("serakki-mini");
	const stage = readConfiguredProductStageFn("serakki-mini");
	const available = offer !== undefined && canCheckoutFn(offer.stage);
	const unavailableLabel =
		stage === "development" ? readProductStageLabelFn(stage) : "Currently unavailable";
	const owner = useMemo(
		() => ({
			catalog,
			active: false,
			claim: AtomRef.make<AcceptedClaim | undefined>(undefined),
		}),
		[
			catalog,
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
				if (!grants.some(({ feature }) => feature === "mini"))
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
		storyRef,
		available,
		unavailableLabel,
		claim,
		completeClaimFx,
		claimFn: (origin) => {
			if (!owner.active || !available || owner.claim.value !== undefined) return;
			owner.claim.set({
				origin,
				attempt: 0,
				onClaimedFn,
			});
		},
		retryClaimFn: () => {
			if (!owner.active || claim === undefined || owner.claim.value !== claim) return;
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
