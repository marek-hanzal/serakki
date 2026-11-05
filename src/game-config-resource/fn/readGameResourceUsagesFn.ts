import { readMaterialTextureChannelsFn } from "~/artwork-material/fn/readMaterialTextureChannelsFn";
import { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";
import { CursorSlotLabels } from "~/game-config/constant/CursorSlotLabels";
import { Order } from "effect";
import { match, P } from "ts-pattern";

import type { GameConfig } from "~/game-config/type/GameConfig";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";
import { SfxEventEnumSchema } from "~/sfx-event/schema/SfxEventEnumSchema";
import { readMarkdownResourcesFn } from "~/game-config-resource/fn/readMarkdownResourcesFn";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";

export namespace readGameResourceUsagesFn {
	export type Usage =
		| {
				readonly resourceUid: string;
				readonly resourceType: "artwork" | "image" | "music" | "sfx" | "material";
				readonly owner: "project";
				readonly ownerLabel: "Project";
				readonly roleLabel: string;
				readonly path: DiagnosticPathSchema.Type;
				/** Decorative Markdown references may remain unresolved without rejecting a project or Build. */
				readonly optional?: true;
		  }
		| {
				readonly resourceUid: string;
				readonly resourceType: "artwork" | "image" | "music";
				readonly owner: "item";
				readonly ownerId: string;
				readonly ownerUid: string;
				readonly ownerLabel: string;
				readonly roleLabel: string;
				readonly path: DiagnosticPathSchema.Type;
				/** Decorative Markdown references do not block source admission. */
				readonly optional?: true;
		  };
}

const projectRoles = [
	{
		id: "hero",
		label: "Hero",
	},
	{
		id: "avatar-01",
		label: "Avatar 1",
	},
	{
		id: "avatar-02",
		label: "Avatar 2",
	},
	{
		id: "avatar-03",
		label: "Avatar 3",
	},
	{
		id: "avatar-04",
		label: "Avatar 4",
	},
	{
		id: "avatar-05",
		label: "Avatar 5",
	},
	{
		id: "avatar-06",
		label: "Avatar 6",
	},
	{
		id: "avatar-07",
		label: "Avatar 7",
	},
	{
		id: "avatar-08",
		label: "Avatar 8",
	},
] as const;

/** Projects every canonical config-to-resource reference in deterministic presentation order. */
export const readGameResourceUsagesFn = (config: GameConfig): readGameResourceUsagesFn.Usage[] => {
	const usages: readGameResourceUsagesFn.Usage[] = [];
	const addMarkdownFn = (
		text: string,
		path: DiagnosticPathSchema.Type,
		label: string,
		itemUid?: string,
	) => {
		const item = itemUid === undefined ? undefined : config.itemById.get(itemUid);
		if (itemUid !== undefined && item === undefined) return;
		for (const reference of readMarkdownResourcesFn(text)) {
			const usage = {
				...reference,
				roleLabel: label,
				path: [
					...path,
					reference.resourceType,
					reference.resourceUid,
				],
				optional: true as const,
			};
			if (item === undefined || itemUid === undefined)
				usages.push({
					...usage,
					owner: "project",
					ownerLabel: "Project",
				});
			else
				usages.push({
					...usage,
					owner: "item",
					ownerId: itemUid,
					ownerUid: item.uid,
					ownerLabel: item.title,
				});
		}
	};
	const introduction = config.meta.introduction;
	if (introduction !== undefined && introduction.trim().length > 0) {
		addMarkdownFn(
			introduction,
			[
				"meta",
				"introduction",
			],
			"Introduction",
		);
	}
	for (const slot of CursorSlotEnumSchema.options) {
		const cursor = config.cursors[slot];
		if (cursor === undefined) continue;
		usages.push({
			resourceUid: cursor.artwork,
			resourceType: "artwork",
			owner: "project",
			ownerLabel: "Project",
			roleLabel: CursorSlotLabels[slot],
			path: [
				"cursors",
				slot,
				"artwork",
			],
		});
	}
	if (config.resources.icon !== undefined)
		usages.push({
			resourceUid: config.resources.icon,
			resourceType: "artwork",
			owner: "project",
			ownerLabel: "Project",
			roleLabel: "Preview icon",
			path: [
				"resources",
				"icon",
			],
		});
	for (const role of projectRoles) {
		const resourceUid = config.resources[role.id];
		if (resourceUid === undefined) continue;
		usages.push({
			resourceUid,
			resourceType: "image",
			owner: "project",
			ownerLabel: "Project",
			roleLabel: role.label,
			path: [
				"resources",
				role.id,
			],
		});
	}
	config.music?.playlist.forEach((resourceUid, index) => {
		usages.push({
			resourceUid,
			resourceType: "music",
			owner: "project",
			ownerLabel: "Project",
			roleLabel: `Random playlist track ${index + 1}`,
			path: [
				"music",
				"playlist",
				index,
			],
		});
	});
	for (const [playlistUid, playlist] of Object.entries(config.music?.playlists ?? {}).sort(
		([left], [right]) => Order.String(left, right),
	)) {
		playlist.tracks.forEach((resourceUid, index) => {
			usages.push({
				resourceUid,
				resourceType: "music",
				owner: "project",
				ownerLabel: "Project",
				roleLabel: `Playlist ${playlist.title} track ${index + 1}`,
				path: [
					"music",
					"playlists",
					playlistUid,
					"tracks",
					index,
				],
			});
		});
	}
	for (const event of SfxEventEnumSchema.options) {
		const resourceUid = config.sfx?.events[event];
		if (resourceUid === undefined) continue;
		usages.push({
			resourceUid,
			resourceType: "sfx",
			owner: "project",
			ownerLabel: "Project",
			roleLabel: event,
			path: [
				"sfx",
				"events",
				event,
			],
		});
	}
	config.materials.forEach((material, index) => {
		if (material.baked !== undefined)
			for (const channel of readMaterialTextureChannelsFn(material))
				usages.push({
					resourceUid: readMaterialBakeResourceUidFn(material.uid, channel),
					resourceType: "material",
					owner: "project",
					ownerLabel: "Project",
					roleLabel: `Material ${channel}`,
					path: [
						"materials",
						index,
					],
					optional: true,
				});
		usages.push({
			resourceUid: material.artworkUid,
			resourceType: "artwork",
			owner: "project",
			ownerLabel: "Project",
			roleLabel: `Material ${material.title}: Artwork`,
			path: [
				"materials",
				index,
				"artworkUid",
			],
		});
		for (const channel of [
			"normal",
			"roughness",
			"metallic",
			"specular",
			"emissive",
			"glow",
		] as const) {
			const resourceUid = material[channel]?.artworkUid;
			if (resourceUid === undefined) continue;
			usages.push({
				resourceUid,
				resourceType: "artwork",
				owner: "project",
				ownerLabel: "Project",
				roleLabel: `Material ${material.title}: ${channel}`,
				path: [
					"materials",
					index,
					channel,
					"artworkUid",
				],
			});
		}
	});
	for (const [itemUid, item] of Array.from(config.itemById.entries()).sort(([left], [right]) =>
		Order.String(left, right),
	)) {
		if (item.description?.trim())
			addMarkdownFn(
				item.description,
				[
					"items",
					itemUid,
					"description",
				],
				"Item description",
				itemUid,
			);
		if (item.music !== undefined) {
			usages.push({
				resourceUid: item.music,
				resourceType: "music",
				owner: "item",
				ownerId: itemUid,
				ownerUid: item.uid,
				ownerLabel: item.title,
				roleLabel: "Item detail music",
				path: [
					"items",
					itemUid,
					"music",
				],
			});
		}
		(item.production?.lines ?? []).forEach((production, index) => {
			if (production.artwork === undefined) return;
			usages.push({
				resourceUid: production.artwork,
				resourceType: "artwork",
				owner: "item",
				ownerId: itemUid,
				ownerUid: item.uid,
				ownerLabel: item.title,
				roleLabel: `Production artwork: ${production.line.title}`,
				path: [
					"items",
					itemUid,
					"production",
					"lines",
					index,
					"artwork",
				],
			});
		});
	}
	for (const [language, entries] of Object.entries(config.translations ?? {}))
		entries.forEach((entry, index) => {
			if (entry.translation.trim().length === 0) return;
			const path: DiagnosticPathSchema.Type = [
				"translations",
				language,
				index,
				"translation",
			];
			const target = entry.target;
			match(target)
				.with(
					{
						type: "game",
						field: "introduction",
					},
					() => {
						if (introduction?.trim() && entry.value === introduction)
							addMarkdownFn(entry.translation, path, `Introduction (${language})`);
					},
				)
				.with(
					{
						type: "item",
						field: "description",
						itemUid: P.select(),
					},
					(itemUid) => {
						const description = config.itemById.get(itemUid)?.description;
						if (description?.trim() && entry.value === description)
							addMarkdownFn(
								entry.translation,
								path,
								`Item description (${language})`,
								itemUid,
							);
					},
				)
				.otherwise(() => undefined);
		});
	return usages;
};
