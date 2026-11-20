# Inspect, test, and share

**Check where a definition is used, then prove the interaction on the [Board](../glossary.md#board).** A reference in the editor describes a possibility; it does not prove the player can complete it.

## Find where something is used

| Open | It shows |
| --- | --- |
| **[Item](../glossary.md#item) → Delete** | Every authored reference that blocks deleting this Item. |
| **Item → [Group](../glossary.md#group)** | The Groups this Item belongs to; a Group's page lists its members. |
| **[Counter](../glossary.md#counter) → Overview** | Every authored reference to this Counter. |

For pictures and audio, use the library entry’s **Usage** to find assignments before replacing or deleting it.

While **desktop Studio** runs, an assistant can connect to the open project for inspection and authoring at `http://127.0.0.1:32310/api/mcp`. Check proposed interactions on the [Board](../glossary.md#board) just as you would with manual edits.

## Test a complete loop

1. Save the definitions and arrange a small starting layout.
2. [Run it on Studio’s Board](board.md), with ordinary timing first.
3. Try success, a missing ingredient, a full destination, and the opposite [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive) direction where relevant.
4. Check [Counter](../glossary.md#counter) limits, timer repetition, and returning to an [Inventory](../glossary.md#inventory).
5. Test translations through **Preview language**.

## Export or Build?

| Choose | Result | Give it to |
| --- | --- | --- |
| **[Export](../glossary.md#export)** | An editable project copy, including its resources. | Another author, or keep it as a backup. |
| **[Build](../glossary.md#build)** | A playable Serapack with its game resources. | Players. |

In desktop Studio, open **Build**, choose **Major / Minor / Suffix**, and run it. Resolve blocking validation errors and inspect diagnostics. Rebuild after edits when the result is marked stale. Use **Save as…** to save the playable output; **Install** is offered on supported native setups when available.

Saving an artifact does not publish it. Keep an editable Export alongside the version you share so you can continue authoring.
