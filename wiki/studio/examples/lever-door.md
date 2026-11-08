# Open a door with a lever

Click a lever; a conditional [Interval](../../glossary.md#interval) changes a closed door into its open form.

## Create the Items

Follow [Studio setup](../overview.md), then create four [Items](../../glossary.md#item) with distinct [Artwork](../../glossary.md#artwork):

| Item | Purpose |
| --- | --- |
| Lever off | The player clicks this |
| Lever on | The pulled lever |
| Closed door | Watches the lever |
| Open door | The visible result |

## Set it up

1. Edit **Lever off → Behavior → [Production](../../glossary.md#production)** and choose **Enable → View [Production Lines](../../glossary.md#production-recipe) → Create Production recipe → View outcomes**. Choose **Create outcome → [Replace](../../glossary.md#replace)** and select **[Item](../../glossary.md#item) → Lever on**.
2. Return to **Production Line**, name it **Pull**, and keep this as its only Production recipe. In the **Item** section, set **[Primary activation](../../glossary.md#primary-activation) → [Action](../../glossary.md#action)**.
3. Edit **Closed door → Behavior → [Interval](../../glossary.md#interval) → Create interval** and set **Period (mm:ss) → 1**. Choose **[Available](../../glossary.md#available) → Set up rules → Item exists**. Set **Item → Lever on**, **[Search area](../../glossary.md#search-area) → Any**.
4. Choose **View outcomes → Create outcome → Replace**. Select **Item → Open door**. Save all Items.

## Try it

Place **Lever off** and **Closed door** in one [Space](../../glossary.md#space). Open [Board](../../glossary.md#board) in **Default** mode and click the lever. It switches on; the door opens on its next eligible one-second pulse. Its new identity has no opening timer, so it stays open.

> **Pitfall:** Any watches the whole Space. Use Close for a nearby switch. [Replace](../../glossary.md#replace) creates fresh copies; an Open door still occupies its cell and does not automatically create a walking path.

Next: [Rules and Conditions](../rules.md) · [Outcomes](../outcomes.md)
