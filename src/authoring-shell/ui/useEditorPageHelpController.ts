import { type ParsedLocation, useRouter, useRouterState } from "@tanstack/react-router";
import * as AtomRef from "effect/reactivity/AtomRef";
import {
	type RefObject,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

export namespace useEditorPageHelpController {
	export interface Output {
		readonly triggerRef: RefObject<HTMLButtonElement | null>;
		readonly openFn: () => void;
		readonly dialog:
			| {
					readonly key: number;
					readonly closeFn: () => void;
					readonly restoreFocusFn: () => void;
			  }
			| undefined;
	}
}

/** One opening owns its callbacks and focus; Router owns the page visit. */
export const useEditorPageHelpController = (): useEditorPageHelpController.Output => {
	const router = useRouter();
	const page = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	const triggerRef = useRef<HTMLButtonElement>(null);
	const [session] = useState(() => {
		const state = AtomRef.make<{
			readonly opening: number;
			readonly page: ParsedLocation | undefined;
		}>({
			opening: 0,
			page: undefined,
		});
		return {
			state,
			readFn: () => state.value,
			subscribeFn: (notifyFn: () => void) => state.subscribe(notifyFn),
		};
	});
	const opening = useSyncExternalStore(session.subscribeFn, session.readFn, session.readFn);
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			page,
			router,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const admitsFn = () =>
		owner.active &&
		router.state.status === "idle" &&
		router.state.location === page &&
		router.state.resolvedLocation === page;
	return {
		triggerRef,
		openFn: () => {
			if (!admitsFn() || session.state.value.page === page) return;
			session.state.set({
				opening: session.state.value.opening + 1,
				page,
			});
		},
		dialog:
			opening.page !== page
				? undefined
				: {
						key: opening.opening,
						closeFn: () => {
							// Dismissal remains harmless while a navigation waits; it can clear only this exact opening.
							if (!owner.active || session.state.value !== opening) return;
							session.state.set({
								opening: opening.opening,
								page: undefined,
							});
						},
						restoreFocusFn: () => {
							// An old exit must not focus a successor page or a newer opening's trigger.
							if (
								!admitsFn() ||
								session.state.value.opening !== opening.opening ||
								session.state.value.page !== undefined
							)
								return;
							triggerRef.current?.focus();
						},
					},
	};
};
