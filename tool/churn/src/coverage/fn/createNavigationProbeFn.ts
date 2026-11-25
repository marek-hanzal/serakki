import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";
import { NavigationProbe } from "../constant/NavigationProbe";

/** The Archivist prepares a new Board whose Guide can take the player to the previous Space. */
export const createNavigationProbeFn = () =>
	[
		{
			...itemFn(Uids.archivist, "Archivist"),
			ui: "production",
			artwork: {
				materialUid: Uids.material,
				scale: 1,
				alternatives: [
					{
						conditionUid: Uids.archiveStyle,
						materialUid: Uids.archiveMaterial,
					},
				],
			},
			conditions: [
				{
					uid: Uids.archiveStyle,
					title: "Seal on display",
					root: {
						type: "time",
						...NavigationProbe.window,
					},
				},
			],
			production: {
				lines: [
					lineFn(
						Uids.archiveJob,
						"Open and stock the archive",
						[],
						[
							{
								type: "space",
								space: "previous",
							},
							{
								type: "space",
								space: {
									type: "space",
									spaceUid: Uids.archive,
								},
							},
							{
								type: "space-reset",
								targetSpaceUid: Uids.archive,
								spaceUid: Uids.archiveLayout,
							},
							{
								type: "remove",
							},
						],
					),
				],
			},
		},
		{
			...itemFn(Uids.archiveGuide, "Archive guide"),
			ui: "production",
			production: {
				lines: [
					lineFn(
						Uids.returnJob,
						"Return to the previous Space",
						[],
						[
							{
								type: "space",
								space: "previous",
							},
							{
								type: "remove",
							},
						],
					),
				],
			},
		},
	] satisfies readonly z.input<ItemSchema>[];
