# Open a door with a lever

Click a lever; a conditional Interval changes a closed door into its open form.

## Create the Items

Follow [Studio setup](../overview.md), then create four Items with distinct Artwork:

| Item | Purpose |
| --- | --- |
| Lever off | The player clicks this |
| Lever on | The pulled lever |
| Closed door | Watches the lever |
| Open door | The visible result |

## Set it up

1. Edit **Lever off → Behavior → Production** and choose **Enable → View Production Lines → Create Production action → Outcomes**. Choose **Create outcome → Replace** and select **Item → Lever on**.
2. Return to **Production Line**, name it **Pull**, and keep this as its only Production recipe. In the **Item** section, set **Primary activation → Action**.
3. Edit **Closed door → Behavior → Interval → Create interval** and set **Period (mm:ss) → 1**. Choose **Available → Set up rules → Item exists**. Set **Item → Lever on**, **Search area → Any**.
4. Choose **View outcomes → Create outcome → Replace**. Select **Item → Open door**. Save all Items.

## Try it

Place **Lever off** and **Closed door** in one Space. Open Board in **Default** mode and click the lever. It switches on; the door opens on its next eligible one-second pulse. Its new identity has no opening timer, so it stays open.

> **Pitfall:** Any watches the whole Space. Use Close for a nearby switch. Replace creates fresh copies; an Open door still occupies its cell and does not automatically create a walking path.

Next: [Rules and Conditions](../rules.md) · [Outcomes](../outcomes.md)
