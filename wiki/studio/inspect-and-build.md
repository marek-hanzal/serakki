# Inspect, test, and share

**Use the inspection tools to understand your design, then prove the interaction on the [Board](../glossary.md#board).** A connection in the editor describes a possibility; it does not prove the player can complete it.

## Find a relationship

Open an [Item](../glossary.md#item)’s **Explore** menu:

| Tool | Ask it |
| --- | --- |
| **[Connections](../glossary.md#connections)** | Where is this Item used? What requires or produces it? Which Items can [Apply](../glossary.md#apply) or [Receive](../glossary.md#receive)? |
| **Chain** | What can follow from this Item over several steps? What are the amounts, alternatives, chances, and requirements? |
| **Paths** | What is one shortest discovered structural route to each destination? |
| **Diagnostics** | Are there known authoring pitfalls in the saved configuration? |
| **[Group](../glossary.md#group)** | Which Items should a shared material or [Rule](../glossary.md#rule) selector accept? |

Use a relationship’s source link to open the exact place that authors it. Chain can look **1–12 steps** deep. Paths does not enumerate every route, and a limit notice means the displayed search is incomplete.

Diagnostics offers non-blocking advisories and text export. It reads accepted saved configuration, not unsaved drafts or live simulation state. A clean report is useful feedback, not proof that every interaction works.

For pictures and audio, use the library entry’s **Usage** to find assignments before replacing or deleting it.

## Keep design notes

Use **[Notes](../glossary.md#notes)** for plans, unfinished puzzles, and art direction. A Note can attach to several [Items](../glossary.md#item) or resources; editing it updates that same Note everywhere. Removing an attachment keeps it. Deleting the Note removes it everywhere.

Notes support Markdown and stay out of the playable build. Player instructions belong in the [Introduction or Item descriptions](project.md#welcome-the-player).

In **desktop Studio**, the **MCP** workspace connects an assistant to the current project for inspection and authoring. Use the connection details shown there; check proposed interactions on the [Board](../glossary.md#board) just as you would with manual edits.

## Test a complete loop

1. Save the definitions and arrange a small starting layout.
2. [Run it on Studio’s Board](board.md), with ordinary timing first.
3. Try success, a missing ingredient, a full destination, and the opposite [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive) direction where relevant.
4. Check [Counter](../glossary.md#counter) limits, timer repetition, and returning to an [Inventory](../glossary.md#inventory).
5. Test translations through **Preview language**.

## Export or Build?

| Choose | Result | Give it to |
| --- | --- | --- |
| **[Export](../glossary.md#export)** | An editable project copy, including [Notes](../glossary.md#notes) and resources. | Another author, or keep it as a backup. |
| **[Build](../glossary.md#build)** | A playable Serapack with its game resources. Notes are excluded. | Players. |

In desktop Studio, open **Build**, choose **Major / Minor / Suffix**, and run it. Resolve blocking validation errors and inspect diagnostics. Rebuild after edits when the result is marked stale. Use **Save as…** to save the playable output; **Install** is offered on supported native setups when available.

Saving an artifact does not publish it. Keep an editable Export alongside the version you share so you can continue authoring.
