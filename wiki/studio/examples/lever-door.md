# Open a door with a lever

Click a lever; a Reaction changes a closed door into its open form.

## Create the Items

Follow [Studio setup](../overview.md), then create four Items with distinct Artwork:

| Item | Purpose |
| --- | --- |
| Lever off | The player clicks this |
| Lever on | The pulled lever |
| Closed door | Watches the lever |
| Open door | The visible result |

## Set it up

1. Edit **Lever off → Behavior → Production**, choose **Enable → View Production Lines → Create Production Line**, and name it **Pull**. Leave its Inputs empty. Under **Outcomes**, choose **Set up outcomes → Direct outcomes → Create outcome → Replace** and select **Item → Lever on**.
2. On Pull, set **Duration (mm:ss)** to **0** and set **Default → Yes**. In the **Item** section, set **Primary activation → Default Production**.
3. Edit **Closed door → Behavior → Reactions**. Create **Open when pulled**, choose **Condition → Set up rules → Item exists**. Set **Item → Lever on**, **Search area → Any**.
4. In **Open when pulled**, choose **View lines → Create Line**. Name it **Open**, keep **Weight → 1**, and add a **Replace** under **Direct outcomes**. Select **Item → Open door**. Save all Items.

## Try it

Place **Lever off** and **Closed door** in one Space. Open Board in **Default** mode and click the lever. It switches on; the door opens.

> **Pitfall:** Any watches the whole Space. Use Close for a nearby switch. Replace creates fresh copies; an Open door still occupies its cell and does not automatically create a walking path.

Next: [Rules and Conditions](../rules.md) · [Outcomes](../outcomes.md)
