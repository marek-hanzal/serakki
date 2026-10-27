import { useLayoutEffect, useRef, useState } from "react";

import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";

export namespace useItemDetailPresentation {
	export interface Props {
		readonly target: ItemDetailControl.Target;
		readonly detail?: useItemDetailSceneController.Detail;
		readonly stale: boolean;
	}

	export interface Output extends Props {
		readonly pending: boolean;
		readonly key: string;
	}
}

const readPresentationKeyFn = ({ target, detail, stale }: useItemDetailPresentation.Props) =>
	`${target.kind}:${target.kind === "runtime" ? target.itemId : target.itemUid}:${detail?.itemUid}:${stale}`;

/** Coalesces identity, definition and Gone changes in fixed windows; ordinary live values stay live. */
export const useItemDetailPresentation = (
	props: useItemDetailPresentation.Props,
): useItemDetailPresentation.Output => {
	const [settledKey, setSettledKeyFn] = useState(() => readPresentationKeyFn(props));
	const latestRef = useRef(props);
	const visibleRef = useRef(props);
	const liveKey = readPresentationKeyFn(props);
	const pending = liveKey !== settledKey;
	useLayoutEffect(() => {
		latestRef.current = props;
		if (!pending) visibleRef.current = props;
	}, [
		props,
		pending,
	]);
	useLayoutEffect(() => {
		if (!pending) return;
		// Later changes replace the pending value without extending this deadline.
		const timeout = setTimeout(() => {
			visibleRef.current = latestRef.current;
			setSettledKeyFn(readPresentationKeyFn(latestRef.current));
		}, 200);
		return () => clearTimeout(timeout);
	}, [
		pending,
		// A deadline-batched target can stay pending after the preceding window settles.
		settledKey,
	]);
	const visible = pending ? visibleRef.current : props;
	return {
		target: visible.target,
		detail: visible.detail,
		stale: visible.stale,
		pending,
		key: settledKey,
	};
};
