import {
	CloudSun,
	Clock,
	Gauge,
	ListMusic,
	ListOrdered,
	LockKeyhole,
	Map as MapIcon,
	Trash2,
} from "lucide-react";
import { match } from "ts-pattern";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { readOutcomePresentationFn } from "~/production-authoring/fn/readOutcomePresentationFn";

/** Item thumbnails collapse repeated identities; navigation and space occurrences remain ordered. */
const readOutcomePreviewsFn = (entries: readonly readOutcomePresentationFn.Output[]) => {
	const itemUids = new Set<IdSchema.Type>();
	const spaces: string[] = [];
	const playlists: string[] = [];
	const removals: string[] = [];
	const counters: string[] = [];
	const times: string[] = [];
	const atmospheres: string[] = [];
	const orders: string[] = [];
	const locks: string[] = [];
	for (const { outcome, label, summary } of entries) {
		match(outcome)
			.with(
				{
					type: "order",
				},
				() => {
					orders.push(`${label} · ${summary}`);
				},
			)
			.with(
				{
					type: "atmosphere",
				},
				() => {
					atmospheres.push(label);
				},
			)
			.with(
				{
					type: "time",
				},
				() => {
					times.push(label);
				},
			)
			.with(
				{
					type: "item",
					subject: "self",
				},
				() => {
					spaces.push(label);
				},
			)
			.with(
				{
					type: "counter",
				},
				() => {
					counters.push(label);
				},
			)
			.with(
				{
					type: "playlist",
				},
				() => {
					playlists.push(label);
				},
			)
			.with(
				{
					type: "remove",
				},
				() => {
					removals.push(label);
				},
			)
			.with(
				{
					type: "lock",
				},
				() => {
					locks.push(`${label} · ${summary}`);
				},
			)
			.with(
				{
					type: "move",
				},
				() => {
					spaces.push(label);
				},
			)
			.with(
				{
					type: "item",
					subject: "item",
				},
				{
					type: "replace",
				},
				({ itemUid }) => {
					itemUids.add(itemUid);
				},
			)
			.with(
				{
					type: "space",
				},
				() => {
					spaces.push(label);
				},
			)
			.with(
				{
					type: "space-reset",
				},
				() => {
					spaces.push(label);
				},
			)
			.exhaustive();
	}
	return {
		itemUids: [
			...itemUids,
		],
		spaces,
		playlists,
		removals,
		counters,
		times,
		atmospheres,
		orders,
		locks,
	};
};

/** Renders the parent's authored projection without resolving labels or requirements itself. */
export const OutcomeOption = ({
	label,
	entries,
	items,
	summary,
}: {
	readonly label: string;
	readonly entries: readonly readOutcomePresentationFn.Output[];
	readonly items: GameConfig["itemById"];
	readonly summary?: string;
}) => {
	const previews = readOutcomePreviewsFn(entries);
	return (
		<StudioCollectionOption
			label={label}
			details={
				summary === undefined ? undefined : (
					<span className="text-xs text-subtle">{summary}</span>
				)
			}
		>
			{previews.locks.map((label, index) => (
				<span
					key={`lock:${index}`}
					className="flex items-center gap-1 text-xs"
				>
					<LockKeyhole className="size-4" />
					{label}
				</span>
			))}
			{previews.orders.map((label, index) => (
				<span
					key={`order:${index}`}
					className="flex items-center gap-1 text-xs"
				>
					<ListOrdered className="size-4" />
					{label}
				</span>
			))}
			{previews.atmospheres.map((label, index) => (
				<span
					key={`atmosphere:${index}`}
					className="flex items-center gap-1 text-xs"
				>
					<CloudSun className="size-4" />
					{label}
				</span>
			))}
			{previews.times.map((label, index) => (
				<span
					key={`time:${index}`}
					className="flex items-center gap-1 text-xs"
				>
					<Clock className="size-4" />
					{label}
				</span>
			))}
			{previews.counters.map((counter, index) => (
				<span
					key={`counter:${index}`}
					className="flex items-center gap-1 text-xs"
				>
					<Gauge className="size-4" />
					{counter}
				</span>
			))}
			{previews.itemUids.map((id) => (
				<StudioItemThumbnail
					key={id}
					size="md"
					className="rounded-md"
					materialUid={items.get(id)?.artwork.materialUid ?? ""}
				/>
			))}
			{previews.spaces.map((space, index) => (
				<span
					key={`space:${index}`}
					className="flex items-center gap-1 text-xs"
				>
					<MapIcon className="size-4" />
					{space}
				</span>
			))}
			{previews.playlists.map((playlist, index) => (
				<span
					key={`playlist:${index}`}
					className="flex items-center gap-1 text-xs"
				>
					<ListMusic className="size-4" />
					{playlist}
				</span>
			))}
			{previews.removals.map((label, index) => (
				<span
					key={`remove:${index}`}
					className="flex items-center gap-1 text-xs"
				>
					<Trash2 className="size-4" />
					{label}
				</span>
			))}
		</StudioCollectionOption>
	);
};
