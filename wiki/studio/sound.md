# Music and sound effects

**Music sets the mood; [SFX](../glossary.md#sfx) make actions readable.** Import and preview both in their Studio libraries.

## Set the background music

1. Open **Audio → Tracks**, import music, and use **Play** to listen.
2. Open **Audio → [Playlists](../glossary.md#playlist)**, create a playlist, and select songs from the library.
3. In **Detail**, choose **Default on start** if this playlist should play for new games. **Save** commits the complete draft; **Discard** restores it.

There can be one default playlist or none. Without a default, the game starts in silence and can select music later through a Playlist [Outcome](../glossary.md#outcome).

The game shuffles the selected playlist. A track imported only into the library does not automatically play. Library **Volume** changes the preview, not the player’s sound settings.

## Change music during play

Open **Audio → [Playlists](../glossary.md#playlist)**, create a named pool such as **Danger**, choose its tracks, and Save. A [Line](../glossary.md#production-recipe)’s **Playlist** [Outcome](../glossary.md#outcome) selects that playlist with a crossfade. Select the opening playlist by its name to return to it.

Use a conditional [Interval](../glossary.md#interval) to switch while a threat is present, or a portal’s Line to change the mood when travelling. The selection stays active until another Outcome changes it and survives save/load. An empty selected pool is silent.

Opening or closing [Item](../glossary.md#item) Detail keeps the current background music playing.

## Assign sound effects

1. Open **Audio → [SFX](../glossary.md#sfx)** and import sounds. Import trims silence from their beginning and end.
2. Drag a sound from the library onto an event slot on the right.
3. Use **Play** to preview it. Click an assigned sound to reveal its library entry.
4. Clear the slot to remove that assignment.

Slots represent gameplay and interface events, such as work and [Item](../glossary.md#item) interaction. The same event assignment serves its occurrences; this screen does not give every recipe its own sound.

> **Test with the game running.** Preview proves the recording sounds right. Actual play proves that you chose the right event and that music changes at the right moment.
