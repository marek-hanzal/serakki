import type { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/primitive/ui/Markdown";

export const PlaylistHelp = {
	title: "Playlists",
	content: (
		<Markdown>
			{
				"Give a group of songs a name and save it as a playlist.\n\n- Import songs in **Tracks**. Playlists select from the existing library.\n- A saved playlist opens read-only: its name, **Default on start** and its songs in playlist order. **Play** previews a song.\n- **Edit** opens the playlist draft. **General** holds the name and **Default on start**. Use **All**, **Playlist**, or **Unused** and click song rows to add or remove them.\n- **Save** keeps your changes and **Discard** drops them; both return to the read-only playlist. A new playlist opens read-only after its first **Save**.\n- Each song can belong to more than one playlist.\n- Open **Delete** on the read-only playlist to remove it. Its songs stay in the track library.\n- **Default on start** selects this playlist for new games. Leave every playlist unselected to start in silence. An empty playlist also plays silence. **Playlist** outcomes switch the game's background playlist with a smooth crossfade.\n"
			}
		</Markdown>
	),
} satisfies StudioPageHelp.Content;
