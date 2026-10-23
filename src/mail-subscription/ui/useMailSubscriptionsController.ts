import { Cause, Effect, Exit, Option } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useAtomRef } from "@effect/atom-react";
import { useCallback, useLayoutEffect, useMemo } from "react";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { MailCategorySchema } from "../schema/MailCategorySchema";
import type { MailSubscriptionChangeSchema } from "../schema/MailSubscriptionChangeSchema";
import { MailSubscriptionError } from "../error/MailSubscriptionError";
import { readMailSubscriptionsFn } from "../serverfn/readMailSubscriptionsFn";
import { changeMailSubscriptionFn } from "../serverfn/changeMailSubscriptionFn";

export namespace useMailSubscriptionsController {
	export interface Props {
		readonly auth: BrowserAuth;
	}
	export interface Output {
		readonly subscriptions: readonly MailCategorySchema.Type[] | undefined;
		readonly status: "loading" | "ready" | "saved" | "saving" | "read-error" | "save-error";
		readonly changeFn: (change: MailSubscriptionChangeSchema.Type) => void;
		readonly retryFn: () => void;
		readonly reloadFn: () => void;
	}
}

type State =
	| {
			readonly kind: "retired" | "read-error";
	  }
	| {
			readonly kind: "loading";
			readonly controller: AbortController;
	  }
	| {
			readonly kind: "ready" | "saved";
			readonly subscriptions: readonly MailCategorySchema.Type[];
	  }
	| {
			readonly kind: "saving";
			readonly subscriptions: readonly MailCategorySchema.Type[];
			readonly change: MailSubscriptionChangeSchema.Type;
			readonly controller: AbortController;
	  }
	| {
			readonly kind: "save-error";
			readonly subscriptions: readonly MailCategorySchema.Type[];
			readonly change: MailSubscriptionChangeSchema.Type;
	  }
	| {
			readonly kind: "fatal";
			readonly cause: Cause.Cause<MailSubscriptionError>;
	  };

const requestFx = (auth: BrowserAuth, change?: MailSubscriptionChangeSchema.Type) =>
	Effect.gen(function* () {
		const requestController = new AbortController();
		return yield* Effect.tryPromise({
			try: async () =>
				MailCategorySchema.array().parse(
					await (change === undefined
						? readMailSubscriptionsFn({
								fetch: auth.fetchFn,
								signal: requestController.signal,
							})
						: changeMailSubscriptionFn({
								data: change,
								fetch: auth.fetchFn,
								signal: requestController.signal,
							})),
				),
			catch: () => new MailSubscriptionError(),
		}).pipe(
			// The SDK can reject at headers; the operation owns the transfer through decoding and failure.
			Effect.ensuring(Effect.sync(() => requestController.abort())),
		);
	});

/** Each visit projects confirmed SQL only; retirement cannot cancel an accepted server transaction. */
export function useMailSubscriptionsController({
	auth,
}: useMailSubscriptionsController.Props): useMailSubscriptionsController.Output {
	const owner = useMemo(
		() =>
			AtomRef.make<State>({
				kind: "retired",
			}),
		[
			auth,
		],
	);
	const state = useAtomRef(owner);
	const executeFn = useCallback(
		async (
			request: Extract<
				State,
				{
					kind: "loading" | "saving";
				}
			>,
		) => {
			owner.set(request);
			const exit = await Effect.runPromiseExit(
				requestFx(auth, request.kind === "saving" ? request.change : undefined),
				{
					signal: request.controller.signal,
				},
			);
			if (owner.value !== request) {
				if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
					console.error("Email preference request failed after retirement.", exit.cause);
				return;
			}
			if (Exit.isSuccess(exit)) {
				owner.set({
					kind: request.kind === "saving" ? "saved" : "ready",
					subscriptions: exit.value,
				});
				return;
			}
			const failure = readExactCauseFailureFn(exit.cause);
			if (!(Option.isSome(failure) && failure.value instanceof MailSubscriptionError)) {
				owner.set({
					kind: "fatal",
					cause: exit.cause,
				});
				return;
			}
			owner.set(
				request.kind === "saving"
					? {
							kind: "save-error",
							subscriptions: request.subscriptions,
							change: request.change,
						}
					: {
							kind: "read-error",
						},
			);
		},
		[
			auth,
			owner,
		],
	);
	useLayoutEffect(() => {
		void executeFn({
			kind: "loading",
			controller: new AbortController(),
		});
		return () => {
			const current = owner.value;
			owner.set({
				kind: "retired",
			});
			if (current.kind === "loading" || current.kind === "saving") current.controller.abort();
		};
	}, [
		executeFn,
		owner,
	]);
	if (state.kind === "fatal") throw state.cause;
	return {
		subscriptions: "subscriptions" in state ? state.subscriptions : undefined,
		status: state.kind === "retired" ? "loading" : state.kind,
		changeFn: (change) => {
			const current = owner.value;
			if (current.kind !== "ready" && current.kind !== "saved") return;
			void executeFn({
				kind: "saving",
				subscriptions: current.subscriptions,
				change,
				controller: new AbortController(),
			});
		},
		retryFn: () => {
			const current = owner.value;
			if (current !== state) return;
			if (current.kind === "read-error")
				void executeFn({
					kind: "loading",
					controller: new AbortController(),
				});
			if (current.kind === "save-error")
				void executeFn({
					kind: "saving",
					subscriptions: current.subscriptions,
					change: current.change,
					controller: new AbortController(),
				});
		},
		reloadFn: () => {
			if (owner.value === state && state.kind === "save-error")
				void executeFn({
					kind: "loading",
					controller: new AbortController(),
				});
		},
	};
}
