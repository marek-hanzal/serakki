# Serakki Web

This portable project owns the website's authored gameplay, Images, Artwork and
Music. The standalone CLI compiles and validates it into `build/`; Web's Nitro
publishes that exact directory under its manifest hash, with flat filenames.
Artwork uses the canonical Build's 512px limit; imported originals stay unchanged.

[`@web/site.json`](../../@web/site.json) selects website content through numeric UIDs:

- Images and Artwork for the named page illustration roles.
- Three Board Spaces: the campfire (`home-01`), pillow and puppy (`home-02`),
  and the Jáchymov story (`gameplay`).
- Four ordered gallery Items. Their Description, Material Artwork and scale
  remain authored here and are projected from the compiled pack.
- The production Board, workshop Item and exact line whose confirmed start heals
  the bear. The workshop must occur once on that Board and own the selected line.

Renaming a title does not change a binding. Update `site.json` when replacing a
referenced resource or definition with a new UID. Missing bindings reject the
page metadata; there is no title-based fallback or separate role diagnostic UI.
The browser Studio loads the complete pack with its authored start spaces and
requires no extra website binding.

The two opening demos use 3 × 3 Boards in square frames. Each Space owns its
own single-phase Atmosphere, Emberlight for the campfire and Sage Daylight for the pillow.

Large illustrations are Images; smaller gameplay compositions use Artwork.
The original lossless AVIF bodies, two Ogg/Opus Music examples, Hero and author
portrait remain project resources. Jáchymov art lives here too; identical wood,
stone, tree and Hero bodies reuse existing resource identities. The mobile
`mobile-gameplay-preview` Image shows the actual Jáchymov Board; the previous
capture remains as `Ghost Inn Mobile Preview`. Desktop Boards remain live.

Jáchymov is the website's example world, not Mini's adventure. The story compresses
centuries of trade to explain the origin of the name dollar, not a direct voyage
that founded the American currency. [Notes](#notes) below hold the walkthrough and
historical references. There is no separate Jáchymov source project.

See [website ownership and build](../../docs/domains/web.md).
Website output never becomes a new source project.

## Ghost Inn

The retained `Ghost Inn Workshop` Space definition owns a workshop and two Inventory portals. Woodland supplies
renewable wood, wool and wax; Guestrooms keep their state when revisited. Drag
cargo onto a portal to send it through, then activate the portal to follow it.
The return portal leads to the workshop. The two construction plans consume
their own single Unit when they finish, leaving permanent workshops.

Wood feeds the Carpenter; apply one plank to another to make a bed. Wool feeds the Loom;
apply one yarn to another to make cloth, and wool on cloth makes a teddy bear. A teddy on a
bed prepares it for a guest. A bare bed becomes haunted; its guest escapes
after 18 seconds unless a teddy settles it. Each settled guest gives one key;
apply one key to another to make the chest key.

Scissors on cloth cut wicks. Wick on wax makes an unlit candle; flint lights
it, and the candle fills the empty lantern. The reusable lantern lights the
chest, which then accepts the assembled key. The chest pays a guaranteed Loom
upgrade, three coins and a toy. Apply the upgrade to an idle Loom for twice
the yarn per wool and faster production. Coins on the beehive buy one of two
supply bundles; toys on settled guests earn wool.

All 38 Ghost Inn Items are separate from the existing website slot Items.
Their descriptions contain discovery hints. Loading `Ghost Inn Workshop` in Studio
starts this older example; its additional rooms initialize lazily through their
owning portals. The project and browser Studio start with Jáchymov.

## Notes

### Jáchymov — záměr prototypu

Hlavní landing Board a počáteční scéna browser Studia v jediném projektu Serakki Web. Původní Ghost Inn a ostatní ukázky zůstávají jako samostatné Spaces. Jeden Board: nález stříbra → Štěpán Šlik založí Joachimsthal → město otevře doly → stavba mincovny → tolar → loď a obchod → dolar. Pouze současné Apply/Receive, Lines, Rules, Lifetime a Spaces, bez změny enginu.

Dřevo, kámen a ruda jsou obnovitelné, volné zásoby mají limity 3 / 2 / 2. Šlik přichází jednou. Získání dolaru atomicky přestaví současnou instanci Jáchymova podle koncové definice Space: modernější Jáchymov, původní tolar, bankovka a připomínky celé cesty. Staré identity, materiál a práce se zahodí; další výroba je vypnutá.

### Průchod k dolaru

1. Klikni na hory: ruda a Šlik.
2. Šlik → vesnice; Joachimsthal → hory.
3. Strom vydá dřevo, ložisko kámen.
4. Dřevo → základy mincovny; kámen → dřevěná konstrukce.
5. Klikni na mincovnu: sama si vezme rudu a vyrobí slitek.
6. Slitek → mincovna: tolar a loděnice.
7. Dřevo → loděnice: loď.
8. Tolar → loď; naložená loď → oceán.
9. Po přistání dej připlouvající loď do amerického přístavu.
10. Koncový obraz: Jáchymov, původní tolar a zelený doláč. Výroba už neběží.

Ve Studiu použij Default, nebo v Manual posouvej Tick. Reset vrací původní stav.

### Historie a záměrná zkratka

Město je Joachimsthal; Joachimsthaler označuje minci. Těžiště je původ jména: Joachimsthaler → Thaler/Taler → nizozemské daalder a anglické dollar. Pozdější americký dolar navazuje bezprostředně na španělský stříbrný dolar. Plavba zhušťuje několik staletí obchodu; neprohlašuje, že konkrétní jáchymovská mince přímo založila americkou měnu. Finální zelená bankovka je úmyslné vizuální rozlišení od stříbrného tolaru. Uran je mimo rozsah.

Zdroje: https://www.mestojachymov.cz/mesto/historie-mesta/ ; https://www.cnb.cz/cs/cnb-news/tiskove-zpravy/Stribrna-mince-k-500.-vyroci-jachymovskych-tolaru ; https://www.bankofcanadamuseum.ca/collection/artefact/view/1966.0098.00973.000/german-states-joseph-ii-holy-roman-emperor-1-thaler-1768 ; https://www.usmint.gov/learn/coins-and-medals/circulating-coins/dollar-coins

### Ověření prototypu

Nativní Studio, vlastní port 32419 a oddělená data .out/jachymov/native. Engine sestaven z b1f7babbf. Přes MCP prošel celý řetězec od čistého startu do dolaru, opačný směr Apply/Receive bez spotřeby, jednorázový nález a limity zásob. Ověřeno i zrušení skutečně běžícího tavení: spotřebovaná ruda se nevrátí, důl dodá novou a další pokus normálně uspěje. Nezávislá strukturální revize nenašla P1/P2 ani softlock.

Nejde o napojení na landing, produkční publikaci ani ověření finální landing kompozice. Notes jsou pouze pro Studio a do Build se nepřibalují.
