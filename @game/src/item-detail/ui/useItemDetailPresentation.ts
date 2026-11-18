import { addTransitionType, startTransition, useLayoutEffect, useRef, useState } from "react";

import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";

export namespace useItemDetailPresentation {
	export interface Props {
		readonly disabled: boolean;
		readonly target: ItemDetailControl.Target;
		readonly detail?: useItemDetailSceneController.Detail;
		readonly stale: boolean;
	}

	export interface ContentProps extends Props {
		readonly detail: useItemDetailSceneController.Detail;
	}

	export interface Output extends Omit<Props, "disabled"> {
		readonly pending: boolean;
		readonly key: string;
	}
}

const readPresentationKeyFn = ({ target, detail, stale }: useItemDetailPresentation.Props) =>
	`runtime:${target.itemId}:${detail?.itemUid}:${stale}`;

/** Coalesces identity, definition and Gone changes; ordinary live values bypass the visual handoff. */
export const useItemDetailPresentation = (
	props: useItemDetailPresentation.Props,
): useItemDetailPresentation.Output => {
	const [settled, setSettledFn] = useState(() => ({
		key: readPresentationKeyFn(props),
		value: props,
	}));
	const latestRef = useRef(props);
	const visibleRef = useRef(settled);
	const liveKey = readPresentationKeyFn(props);
	const pending = liveKey !== settled.key;
	// A deadline-batched successor can arrive before this Transition commits. Keep its exact projection.
	const retained = visibleRef.current.key === settled.key ? visibleRef.current : settled;
	const visible = pending ? retained.value : props;
	useLayoutEffect(() => {
		latestRef.current = props;
		visibleRef.current = {
			key: settled.key,
			value: visible,
		};
	}, [
		props,
		visible,
		settled.key,
	]);
	useLayoutEffect(() => {
		if (!pending || props.disabled) return;
		// Later changes replace the pending value without extending this deadline.
		const timeout = setTimeout(() => {
			const value = latestRef.current;
			startTransition(() => {
				addTransitionType("serakki-item-detail");
				setSettledFn({
					key: readPresentationKeyFn(value),
					value,
				});
			});
		}, 200);
		return () => clearTimeout(timeout);
	}, [
		pending,
		props.disabled,
		settled.key,
	]);
	return {
		target: visible.target,
		detail: visible.detail,
		stale: visible.stale,
		pending,
		key: settled.key,
	};
};
