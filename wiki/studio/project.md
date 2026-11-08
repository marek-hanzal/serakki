# Set up a world

**Project sets the game’s identity, opening scene, and player-facing text.** Start here once your first interaction works.

## Choose the beginning

| In Project | Set it for |
| --- | --- |
| **General — Title** | The name players recognize. |
| **General — Initial time** | The clock for a new game. Enter **13** for 13:00 or **13:30**. Loading a save keeps its saved time. |
| **General — Default [Space](../glossary.md#space) width / height** | Starting dimensions for newly created Spaces. Existing Spaces keep their size. |
| **[Board](../glossary.md#board) — Starting Space** | Where a new game opens. |
| **Board — Initialize at startup** | Global rooms that should begin simulating immediately, even before a visit. |
| **[Images](../glossary.md#image)** | Welcome and About pictures from the Images library. |

Other global rooms start on their first successful use. Each [Item](../glossary.md#item)’s [Inventory](../glossary.md#inventory) starts through its own first interaction. This matters for [Item timers and spawning](examples/living-space.md).

> **Keep Project ID stable.** Changing it creates a separate game identity with separate saves. Renaming the title does not.

## Welcome the player

Write **Project → Introduction** as a short letter: what the player wants, how to begin, and one useful hint. Use headings, bold text, lists, and [pictures](media.md#put-a-picture-in-text).

Save, then use **View** to inspect the letter and any missing pictures. Players see it on first entry; an existing acknowledged save skips it. Leave it empty to continue after the tutorial without a letter.

[Item](../glossary.md#item) descriptions also support Markdown. Put your own design reminders in [Notes](inspect-and-build.md#keep-design-notes), which stay in Studio.

## Translate the world

1. Write the original content in English.
2. Open **Project → Translations**, select **Czech** or **Simplified Chinese**, and choose **Export JSON**.
3. Fill the translation fields in the file, then **Import JSON**. The file identifies its language.
4. Test it with **Preview language** on Studio’s [Board](../glossary.md#board).

Import saves immediately and replaces that language’s translations. Other languages stay intact. After changing English text, export a fresh file: still-matching translations are retained, and changed text needs a new translation.

[Test, export, and build your world.](inspect-and-build.md)
