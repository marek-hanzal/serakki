import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useMotionValue, useTransform, type MotionValue } from "motion/react";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace useItemDetailLayoutController {
	export interface Props {
		readonly firstLineUid?: IdSchema.Type;
	}

	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly measured: boolean;
		readonly opacity: MotionValue<number>;
		readonly y: MotionValue<number>;
	}
}

/** The first physical row reserves its height; native scroll hands identity to the header. */
export const useItemDetailLayoutController = ({
	firstLineUid,
}: useItemDetailLayoutController.Props): useItemDetailLayoutController.Output => {
	const hostRef = useRef<HTMLDivElement>(null);
	const [measured, setMeasuredFn] = useState(false);
	const progress = useMotionValue(0);
	const opacity = useTransform(
		progress,
		[
			0,
			0.55,
			1,
		],
		[
			0,
			0,
			1,
		],
	);
	const y = useTransform(
		opacity,
		[
			0,
			1,
		],
		[
			-8,
			0,
		],
	);
	useLayoutEffect(() => {
		const host = hostRef.current;
		const panel = host?.closest<HTMLElement>('[data-ui="ItemDetailPanel"]');
		const info = host?.querySelector<HTMLElement>('[data-ui="ItemInfo"]');
		const header = host?.querySelector<HTMLElement>('[data-ui="ItemDetailHeader"]');
		if (!host || !panel || !info || !header) return;
		const firstLine = Array.from(host.querySelectorAll<HTMLElement>("[data-line-uid]")).find(
			(line) => firstLineUid !== undefined && line.dataset.lineUid === String(firstLineUid),
		);
		const footer = host.querySelector<HTMLElement>('[data-ui="ItemLinesEnd"]');
		let reserved = -1;
		let end = 1;
		const projectScrollFn = () => progress.set(Math.max(0, Math.min(1, panel.scrollTop / end)));
		const measureFn = () => {
			const nextReserved =
				(firstLine?.offsetHeight ?? 0) + (firstLine ? (footer?.offsetHeight ?? 0) : 0);
			if (nextReserved !== reserved) {
				reserved = nextReserved;
				host.style.setProperty("--ak-item-detail-line-space", `${reserved}px`);
			}
			end = Math.max(1, info.offsetTop + info.offsetHeight - header.offsetHeight);
			projectScrollFn();
		};
		const observer = new ResizeObserver(measureFn);
		observer.observe(info);
		observer.observe(panel);
		if (firstLine) observer.observe(firstLine);
		if (footer) observer.observe(footer);
		panel.addEventListener("scroll", projectScrollFn, {
			passive: true,
		});
		measureFn();
		// Establish native bounds before enabling transitions or the parent's initial alignment drifts.
		setMeasuredFn(true);
		return () => {
			observer.disconnect();
			panel.removeEventListener("scroll", projectScrollFn);
		};
	}, [
		progress,
		firstLineUid,
	]);
	return {
		hostRef,
		measured,
		opacity,
		y,
	};
};
