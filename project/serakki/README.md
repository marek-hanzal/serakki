# Serakki

## Notes

### Beagle vs. papírování

#### Hotovo: obyčejný Paper

Beaglovi lze dát obyčejný `Paper`.

Výsledek:
- Paper se spotřebuje,
- Beagle zůstane,
- vznikne `Shredded Paper` (`paper-shredded`).

Artwork:
- `paper-shredded`

Tohle je obyčejný easter egg / interakce bez dalšího speciálního lifecycle.

#### Později: Quest a Order

Quest a Order budou mít vlastní specifičtější setup a lifecycle, takže je zatím **neimplementovat jako obyčejný Paper clone**.

Připravené artworky:
- `quest`
- `quest-shredded`
- `order`
- `order-shredded`

Budoucí směr:
- Beagle může roztrhat Quest / Order;
- roztrhaná varianta má respektovat význam původního gameplay objektu;
- „pes mi snědl domácí úkol“ zůstává schválený tón. 😄

_Linked: Beagle, Paper - Tier 1, Shredded Paper, Paper Shredded, Quest, Quest Shredded, Order, Order Shredded._

### Haunted Castle, Ghosts & Ectoplasm

#### Základní směr

Chceme zachovat **duchovní výrobní větev** jako vedlejší systém, který se mechanicky liší od běžného dřevo/kámen/kov progressionu.

Existuje:
- `ghost`
- `grim-reaper`
- artwork `haunted-castle`

Neexistuje zatím:
- item Haunted Castle
- item / artwork Ectoplasm

#### Ghost dnes

Ghost je stochastic Clock entita:
- každých 5 s losuje chování;
- většinou zůstane na místě;
- občas se přesune náhodně po boardu.

`Lit Carved Pumpkin` může Ghosta spotřebovat pouze z **near-close**, takže duchové už nejsou globální teleportující resource.

Grim Reaper může Ghosty vytvářet.

#### Haunted Castle

Haunted Castle má být budoucí **ghost-catcher / duchovní výrobní budova**.

Preferovaný směr:
- pracuje jen s Ghosty v rozumné lokální vzdálenosti, ne cross-board;
- přes Clock může Ghosta zachytit / spotřebovat;
- chycený Ghost se stane vstupem do další výrobní větve;
- Castle může mít vlastní stochastic chování nebo malou minihru místo obyčejné statické production line.

Nechceme z něj jen obyčejný převodník `Ghost -> loot`; má působit jako zvláštní duchovní infrastruktura.

#### Ectoplasm

Nový plánovaný resource:
- `ectoplasm`

Primární zdroj:
- Haunted Castle z chycených Ghostů.

Design role:
- samostatná vzácnější výrobní větev;
- materiál pro neobvyklé / spirituální / pozdější vzácné recepty;
- může fungovat jako spojovací resource mezi ghost gameplayem a dalšími systémy.

Možný charakter produkce:
- běžný Ghost -> malé množství Ectoplasmy;
- vzácnější stochastic outcome -> extra Ectoplasm nebo jiný vzácný duchovní materiál;
- přesné výstupy a použití zatím nejsou rozhodnuté.

#### Důležité pravidlo

Duchovní systém má být **lokální a boardový** stejně jako ostatní emergentní systémy:
- Ghost fyzicky putuje po boardu;
- Castle reaguje na Ghosty ve svém okolí;
- žádné automatické vysávání duchů odkudkoliv z univerza.

Cíl je vytvořit z Ghostů skutečný pohyblivý resource, který je zároveň trochu problém, trochu příležitost a trochu naprosto neseriózní průmyslová surovina. 👻

_Linked: Ghost, Grim Reaper, Haunted Castle._

### Školství, Knowledge & Labor

#### Základní model

- **Knowledge** vyjadřuje, jak pokročilé znalosti osada má a kolik odborného know-how dokáže investovat do nového projektu.
- **Labor** vyjadřuje dostupnou schopnost skutečně práci provést.
- Vyšší tiery nejsou jen „víc tokenů“, ale vyšší úroveň schopností.
- **Knowledge T4** = mistrovská úroveň znalostí.
- **Labor T4** = mistr oboru / výjimečně schopný specialista. Token nemusí být globálně unikátní.

#### Pevné pravidlo tokenů

##### Labor
- Labor se externě nepovyšuje.
- Tier Laboru je přímo svázaný s tierem House.
- House T1 produkuje Labor T1, vyšší House odpovídající vyšší tier.
- Labor je **spotřební kapacita práce**: použitím na stavbě / projektu se spotřebuje.

##### Knowledge
- Knowledge **není permanentní unlock token** a nemá se pouze rezervovat.
- Knowledge se při použití na významném projektu spotřebuje.
- Výklad není „lidé zapomněli“, ale „osada investovala výuku, plánování, specialisty a know-how do konkrétního pokroku“.
- Díky tomu zůstávají Schools dlouhodobě užitečné a jedna vyrobená Knowledge nesmaže celý vzdělávací systém.

#### Implementovaný Labor T1 loop

`Hunter -> Hunted Game -> Raw Steak -> Copper Pan -> Copper Pan With Raw Steak -> Burning Campfire -> Copper Pan With Cooked Steak -> House T1 -> Labor T1 + Dirty Copper Pan`

Konkrétně:
- Hunted Game při zpracování dává mimo jiné Raw Steak.
- Foundation Chest obsahuje jednu Copper Pan jako bootstrap.
- Raw Steak + Copper Pan -> Copper Pan With Raw Steak.
- Copper Pan With Raw Steak + Burning Campfire -> Copper Pan With Cooked Steak.
- House T1 spotřebuje Copper Pan With Cooked Steak a za 60 s vytvoří Labor T1 + Dirty Copper Pan.
- Soapy Scrubbing Brush vyčistí Dirty Copper Pan zpět na Copper Pan.

Tím je Labor T1 napojený na lov, ruční vaření, bydlení i cleaning loop.

`meal` je legacy item a nemá být používán v novém progressionu.

#### School T1 jako late-TH1 teaser

School T1 už existuje a produkuje Knowledge T1.

Item:
- `school-t1`

Blueprint:
- `school-t1-blueprint`

Aktuální výroba:
- Paper ×1
- Labor T1 ×1
- runtime 90 s
- Knowledge T1 ×1

School T1 má fungovat hlavně jako **pozdní teaser TH1** pro společenskou / vzdělávací progression další éry, ne jako rozsáhlá vzdělávací větev už během early TH1.

Books zatím School T1 nepotřebuje.

#### Přechod TH1 -> TH2 — implementováno

TH1 končí právě vzděláním a schopností společnosti udělat další krok.

##### School jako závěrečný TH1 gate

School T1 Blueprint se v Townhall I zobrazí až po postavení:
- House T1
- Well
- Sawmill
- Stoneworks
- Carpenter
- Architect T1
- Charcoal Kiln
- Waste Incinerator

School je tedy poslední nová infrastruktura TH1.

##### Townhall II Blueprint

Townhall II Blueprint je v Townhall I vidět od začátku a přes hinty průběžně ukazuje, které povinné budovy ještě chybí, včetně School T1.

Discovery stojí:
- Paper ×3
- 3 units Inkwell
- Goose Quill reserved
- runtime 45 s

##### Stavba Townhall II

Townhall II Blueprint spotřebuje:
- Townhall I ×1
- blueprint unit ×1
- Planks ×6
- Stone Block ×6
- **Labor T1 ×2**
- **Knowledge T1 ×2**
- runtime 180 s

Tím se propojí:
- **Knowledge = víme, jak to udělat**
- **Labor = máme schopnost to skutečně udělat**

Oba tokeny se při realizaci upgradu spotřebují.

Po upgrade vznikne `townhall-t2`.

**Townhall II zatím nemá žádné production/discovery linky.** Je záměrně prázdným koncem aktuálně authorované progression a výchozím bodem další rundy.

#### Books & Scriptorium

Existující itemy:
- `book-t1` .. `book-t4`
- `scriptorium`

Scriptorium už umí Book T1.

Pravidlo:
- School T1 knihu nepotřebuje.
- Books budou explicitní požadavky až pro vyšší School tiery / University / pokročilejší Knowledge.
- Vyšší Book tiery mají vyžadovat lepší psací infrastrukturu a materiály.

Připravené path-specific Scriptorium artworky:
- `faith-paper-scriptorium`
- `magic-scriptorium`
- `steam-paper-scriptorium`

Ty patří až do **Choose the Path**.

#### Další směr

1. TH1 je uzavřená školou, Labor T1, Knowledge T1 a upgradem na Townhall II.
2. Townhall II je zatím prázdný konec authorované progression.
3. Builder's Yard / Construction Set T1 řešit až v další vrstvě; Construction Set není současný TH2 gate.
4. Knihy použít až při přechodu na vyšší vzdělání.
5. University a vysoké Book/Knowledge tiery nechat na pozdější progression.

_Linked: House - Tier 1, Scriptorium, Knowledge - Tier 1, Knowledge - Tier 2, Knowledge - Tier 3, Knowledge - Tier 4, Labor - Tier 1, Labor - Tier 2, Labor T3, Labor - Tier 4, School - Tier 1, School - Tier 1 Blueprint, Hunted Game, Raw Steak, Copper Pan, Copper Pan With Raw Steak, Copper Pan With Cooked Steak, Dirty Copper Pan, Soapy Scrubbing Brush, Townhall II, Townhall II Blueprint, School T1, School T2, School T3, University, Faith Paper Scriptorium, Magic Scriptorium, Steam Paper Scriptorium, Townhall - Tier 2._

### Townhall supply chests

Townhall upgrades may award a small **era teaser chest**.

Purpose:
- preview systems and resources that are about to become relevant;
- provide a tiny bootstrap sample without replacing their real production chains;
- create curiosity instead of explaining every upcoming mechanic in UI text.

#### Implemented: Townhall I

Item: `townhall-t1-supply-chest`
Artwork: `treasure-chest-t1`

Contents:
- Construction Set - Tier 1 ×1
- Grain Seed ×1
- Book - Tier 1 ×1
- Knowledge - Tier 1 ×1
- Labor - Tier 1 ×1

The chest is emitted together with Townhall I when the Base Camp is upgraded.

#### Future pattern

Prepared artwork already exists:
- `treasure-chest-t2`
- `treasure-chest-t3`
- `treasure-chest-t4`
- `treasure-chest-t5`
- `treasure-chest-t6`

Future Townhall-tier chests should stay small and curated. They are **samples / teasers**, not compensation packs or shortcuts around the economy.

_Linked: Townhall I Supply Chest, Townhall I blueprint, Townhall I, Locked Chest, Treasure Chest T2, Treasure Chest T3, Treasure Chest T4, Treasure Chest T5, Treasure Chest T6._

### Waste, Bio-Waste & Charcoal

#### Základní rozdělení

Early TH1 nechceme přetěžovat farmingem jen kvůli odpadu.

1. **Charcoal** = záměrně vyráběné palivo / zdroj tepla.
2. **Waste** = early sink přes Waste Incinerator.
3. **Bio-Waste** = early sink také přes Waste Incinerator; později může přejít na Composting Workshop, až začne farming.

#### Charcoal — implementováno

Item:
- `charcoal`

Budova:
- `charcoal-kiln`

Blueprint:
- `charcoal-kiln-blueprint`

Produkce:
- **Firewood ×2 + Wood Fibers ×1 + 1 unit Flint & Steel -> Charcoal ×1**
- Flint & Steel musí být na boardu v `near-close` a ztratí 1 ze svých 24 units
- runtime **35 s**
- **20 %** šance na Air Pollution ×1
- **35 %** šance na Loose Ash ×1

Charcoal Kiln se v Townhall I objeví až po:
- Sawmill
- Stoneworks

Stavba:
- Planks ×2
- Stone Block ×3
- runtime 45 s

Po postavení umí Architect T1 objednat další blueprint za Paper ×1.

#### Waste Incinerator — implementováno

Blueprint se v Townhall I ukáže až po Charcoal Kiln.

Stavba:
- Planks ×3
- Stone Block ×4
- runtime 60 s

Architect T1 umí další blueprinty a respektuje limit.

##### Burn Waste

- Charcoal ×1
- Waste ×1–4
- runtime 40 s
- Air Pollution ×2–4
- 50 % šance na Loose Ash ×1

##### Burn Bio-Waste

- Charcoal ×1
- Bio-Waste ×1–4
- runtime 40 s
- Air Pollution ×2–4
- 50 % šance na Loose Ash ×1

Early TH1 tedy umí likvidovat oba typy odpadu bez nutnosti otevírat farming.

#### Air Pollution

- jednou za 60 s losuje Clock;
- váha 4: přesune se jinam po boardu;
- váha 1: rozptýlí se a zmizí.

Pollution je pohyblivý problém, ne statický timer.

#### Composting Workshop — později

`composting-workshop` už existuje a umí:
- Bio-Waste ×1–4 -> Compost ×1–2
- runtime 32 s

Ale **není součást early TH1 progressionu**.

Přivést ho až společně s farmingem, kdy Compost začne mít okamžitý smysl jako vstup do polí / zemědělství.

Do té doby je legitimní Bio-Waste prostě spálit.

#### Později

Charcoal má být další vstup pro high-heat výrobu:
- Foundry
- Blacksmith / Smithing
- další raný průmysl

Coal je pozdější technologický krok, ne přejmenované Charcoal.

Loose Ash / Ash se může napojit do chemistry, např. Lye / Soap.

#### TH1 progression

Aktuální směr:
1. Sawmill + Stoneworks
2. Carpenter / Architect
3. Charcoal Kiln
4. Waste Incinerator pro Waste i Bio-Waste
5. Labor / School / Knowledge
6. později Foundry / další pokročilejší infrastruktura
7. Composting Workshop až s farmingem

Construction Set T1 z TH1 teaser chesty zatím nepoužívat jako povinný jednorázový gate, dokud není opakovatelně vyráběný.

_Linked: Waste, Bio-Waste, Waste Incinerator, Air Pollution, Composting Workshop, Foundry, Charcoal, Charcoal Kiln, Charcoal Kiln Blueprint, Waste Incinerator Blueprint, Waste, Bio Waste, Waste Incinerator, Air Pollution, Faith Waste Incinerator, Magic Waste Incinerator, Steam Waste Incinerator, Glowing Charcoal, Charcoal Kiln, Compost, Composting Workshop._

### TH1 Soap & Cleaning minihra

#### Bootstrap

`Empty Cauldron` je teaser/bootstrap item z **Townhall I Supply Chest**. Není ve Foundation Chest.

Carpenter umí vyrábět:
- Cutting Board
- Scrubbing Brush
- Empty Bucket

Hunter / Hunted Game dodává:
- Animal Fat
- Raw Steak
- další maso / kosti

#### Lye

Celý lye krok je ruční a boardový:

`Empty Cauldron + Bucket With Water -> Cauldron With Water + Empty Bucket`

`Cauldron With Water + Burning Campfire -> Cauldron With Boiling Water`

`Empty Sack + Loose Ash -> Ash`

Loose Ash je neuklizený popel na boardu a před chemickým použitím se musí nejdřív sebrat do pytle.

`Ash + Cauldron With Boiling Water -> Cauldron With Lye + Empty Sack`

Pytel se po vysypání popela vrací a může se použít znovu.

Foundation Chest obsahuje **Empty Sack ×1** jako bootstrap sběru popela.

Loose Ash tedy dostává další smysl mimo odpad:
- Campfire
- Charcoal Kiln
- Waste Incinerator
- další ohnivé systémy

#### Soap

`Animal Fat + Cutting Board -> Cutting Board With Animal Fat`

Standalone Animal Fat nejde přímo do lye.

`Cutting Board With Animal Fat + Cauldron With Lye -> Cauldron With Soap + Dirty Cutting Board`

Fresh fat i board varianta se mohou zkazit do odpovídajících spoiled variant.

#### Soapy water

`Cauldron With Soap` má **4 units**.

`Empty Bucket + Cauldron With Soap -> Bucket With Soapy Water`
- odebere 1 unit z cauldronu;
- po poslední unit se cauldron změní na Dirty Cauldron.

`Scrubbing Brush + Bucket With Soapy Water -> Soapy Scrubbing Brush + Empty Bucket`

Stará přímá zkratka Brush -> Cauldron With Soap se nepoužívá.

#### Cleaning

Soapy Scrubbing Brush je aktivní cleaning nástroj.

Aktuálně umí čistit mimo jiné:
- Dirty Copper Pan -> Copper Pan
- Dirty Pig -> Pig
- Toilet With Bio-Waste -> Toilet

Po čištění vzniká Dirty Scrubbing Brush.

Cleaning coverage se může postupně rozšiřovat na další dirty itemy bez změny základní mechaniky.

#### Designový princip

Mýdlo je early TH1 ruční chemická minihra. Hráč musí fyzicky:
1. ohřát vodu,
2. sebrat Loose Ash do Empty Sack a vzniklý Ash zpracovat v horké vodě na lye,
3. připravit Animal Fat na Cutting Board,
4. vyrobit Soap,
5. nabrat Soapy Water do bucketu,
6. namočit brush,
7. až potom čistit.

Žádné craft UI a žádná abstraktní cleaning měna.

_Linked: Empty Cauldron, Cauldron With Water, Cauldron With Boiling Water, Cauldron With Lye, Animal Fat, Cutting Board, Cutting Board With Animal Fat, Cauldron With Soap, Bucket With Soapy Water, Scrubbing Brush, Soapy Scrubbing Brush, Dirty Scrubbing Brush, Loose Ash, Townhall I Supply Chest, Ash, Empty Sack, Empty Cauldron, Cauldron With Water, Cauldron With Boiling Water, Cauldron With Lye, Animal Fat, Cutting Board With Animal Fat, Cauldron With Soap, Bucket With Soapy Water, Scrubbing Brush, Soapy Scrubbing Brush, Dirty Scrubbing Brush, Loose Ash, Ash, Empty Sack._

### Townhall II — široká agrární a zásobovací éra

#### Hlavní tón

Townhall II není krátký teaser farmingu.

TH2 je široká agrární éra, ve které se osada učí **sama sebe dlouhodobě zásobovat**:
- farming,
- základní chov,
- compost / půda,
- včely / vosk,
- základní léčitelství,
- Knowledge / Labor progression přes House T2 a School T2,
- vodu jako skutečný provozní vstup do zemědělství.

Šířka není problém, protože Townhall discovery může obsah odemykat postupně podle existujících budov a produktů.

#### 1. První stabilní farming

Základ:
- Composting Workshop
- Grain Farm / Grain Field
- Vegetable Farm / Vegetable Garden
- Fruit Farm / Fruit Garden

TH1 Supply Chest už dává Grain Seed jako teaser.

Původní design pro fields:
- Empty Field se nejdřív pohnojí Compostem;
- až potom se použije seed / plant;
- tím vznikne aktivní field.

Bio-Waste se v early TH1 spaloval. V TH2 se otevře civilizovanější cesta:

`Bio-Waste -> Compost -> fertilized field -> crop`.

#### 2. Voda jako provozní zdroj farmingu

Každý standardní harvest job v crop větvi spotřebuje:
- `1x Bucket with Water`;
- po dokončení vrátí `1x Empty Bucket`.

Tím farmy nejsou bezplatné automaty: planted field dodává konečnou zásobu units a hráč musí průběžně zajišťovat vodu. Vegetable a Fruit Farm navíc dál spotřebovávají `Empty Crate`.

Voda je tak společný logistický náklad celé agrární TH2 větve.

#### 3. Apiary / beekeeping jako cross-branch

Apiary patří do Herders Guild, zatímco Flower Farm / Flower Field zůstává v Growers Guild.

Discovery vazba:
`Growers Guild -> Flower Farm -> Herders Guild -> Apiary`

`Apiary Blueprint` se v Herders Guild zobrazí až po existenci `flower-farm`.

Honeycomb produkce vyžaduje, aby byly současně v dosahu Apiary:
- `Beehive`
- aktivní `Flower Field`

`Beehive` i `Flower Field` musí být v dosahu Apiary a každý Honeycomb job odečte `1 unit` z obou. Aktivní Beehive má 24 units; po vyčerpání se změní na `Empty Beehive`. Flower Field používá stejný 20-unit pool pro sklizeň i nektar.

##### Obnova Beehive

`Apiary` umí obnovit nearby `Empty Beehive`:
- spotřebuje `1x Flowers`;
- odečte jediný unit z `Empty Beehive`;
- `Empty Beehive` nemá žádný depletion output; nový aktivní `Beehive` je výstupem samotného `Restore Beehive` jobu.

`Flowers` lze získat i ručně:
`Scissors + Flower Field -> Flowers`
- Scissors zůstávají;
- Flower Field ztratí `1 unit`;
- při posledním unit se stejně jako při běžné sklizni vrátí `Empty Flower Field`.

Tím vzniká uzavřený včelařský loop: květiny živí jak produkci nektaru, tak obnovu vyčerpaného včelstva.

Existující navazující obsah:
- Honeycomb
- Honey
- Beeswax
- Candle chain

Důležité: infrastruktura pro výrobu `Wick` patří až do TH3. TH2 proto nemusí uzavírat kompletní obnovitelnou Candle výrobu; beekeeping je v TH2 legitimní i jako samostatná produkční větev a základ pro pozdější zpracování.

#### 4. Zpracovatelský průmysl až od TH3

Windmill / Bakery, Dairy, Butcher, Smokehouse, Winery, Brewery, Oil Press, Sugar Refinery, Dye Workshop a další processing větve patří do TH3+.

TH2 se soustředí na získávání primárních surovin, chov, základní léčitelství a logistiku. Zpracování těchto surovin je přirozený další technologický krok.

#### 5. Zvířata

Herders Guild aktuálně pokrývá:
- Chicken Farm / Chicken Coop
- Pig Farm / Pig Pen
- Goose Farm / Goose Pen
- Sheep Farm / Sheep Pen
- Cow Farm / Cow Pen
- Animal Feed Workshop

##### Canonický livestock lifecycle

Zvířecí enclosure je jednodušší obdoba crop fieldu:

`Farm -> Empty Enclosure -> Clock -> Populated Enclosure [units]`

- Farm připraví nový empty pen / coop.
- Empty enclosure je `ui: default`, má `1 unit` a vlastní stocking job. Job spotřebuje tento self-unit. Populated enclosure je první drop přímo z této line, následovaný `Empty Bucket`; depletion už pouze odstraní vyčerpanou empty enclosure. Pořadí dropů je záměrné, protože line output se vyhodnocuje před depletion cleanupem.
- Populated enclosure drží units reprezentující počet zvířat.

Empty enclosure už není pasivní bezplatný timer. Má `ui: default` a jednu explicitní `Stock ...` line:
- spotřebuje `1x Animal Feed`;
- spotřebuje `1x Bucket with Water`;
- po původním stocking runtime vytvoří populated enclosure;
- vrátí `1x Empty Bucket`.

Tím je prvotní naplnění ohrádky viditelné v UI a skutečně stojí zásoby.
- Farm odebírá 1 unit z přilehlého enclosure a po vlastním runtime vydá přesně 1 samostatné zvíře.

Release cost je species-specific:
- Cow: `1x Hay + 1x Bucket with Water` -> Cow + Empty Bucket.
- Pig: `1x Grain + 1x Bucket with Water` -> Pig + Empty Bucket.
- Sheep: `1x Hay` -> Sheep.
- Chicken: `1x Grain` -> Chicken.
- Goose: `1x Cut Grass + 1x Bucket with Water` -> Goose + Empty Bucket.

`Shepherd's Crook` zůstává ruční alternativou bez tohoto automatizačního resource costu; hráč za ni platí aktivní merge interakcí místo farmového jobu.
- Po vyčerpání posledního unit se enclosure vrátí do empty varianty a cyklus začíná znovu.
- Každá livestock Farm si umí skicovat vlastní blueprint.

Prepare enclosure lines spotřebují stavební materiál; ohrádky se nestaví ze vzduchu:
- Cow Pen: 3x Planks.
- Pig Pen: 2x Planks.
- Sheep Pen: 2x Planks.
- Chicken Coop: 3x Planks.
- Goose Pen: 2x Planks.

Každá Farm release line používá artwork cílového zvířete (`cow`, `pig`, `sheep`, `chicken`, `goose`), aby byl produkční výstup vizuálně čitelný už v seznamu linek.

Aktuální kapacity / časy:
- Cow: Empty Pen 40 s -> Cow Pen 6 units; Farm release 36 s.
- Pig: Empty Pen 34 s -> Pig Pen 8 units; Farm release 30 s.
- Sheep: Empty Pen 36 s -> Sheep Pen 8 units; Farm release 32 s.
- Chicken: Empty Coop 24 s -> Chicken Coop 12 units; Farm release 20 s.
- Goose: Empty Pen 28 s -> Goose Pen 8 units; Farm release 24 s.

`Shepherd's Crook` je ruční alternativa k čekání na Farm:
- crook je reusable tool vyráběný u Carpentera;
- použití na populated enclosure okamžitě odečte 1 unit a vydá odpovídající zvíře;
- depletion enclosure funguje stejně jako při odběru přes Farm.

Navazující primární produkty zvířat začínají vznikat už v TH2 jako součást samotného chovu:
- Cow lze ručně podojit kompatibilní prázdnou nádobou; naplněná nádoba vznikne a Cow se změní na Hungry Cow.
- Chicken Farm umí automatizovat Eggs, pokud je poblíž populated Chicken Coop. Job spotřebuje `1x Empty Basket + 2x Grain Seed` a vyrobí `Eggs`; samotný coop se nevyčerpává.
- Sheep už dává Wool při stříhání Scissors.

Další produkty jako goose quill/feather a meat processing se řeší samostatně.

Cow používá stejný Clock-driven behavior model jako Sheep, ale s vlastní vahou chování: je línější a méně často wanderuje, může vyhladovět nebo onemocnět, hladová si sama najde nearby Hay / Cut Grass, recovering stav se může uzdravit nebo relapsnout a sick stav může zemřít nebo šířit Disease. Wolves mohou napadnout i Cow, ale s výrazně nižší vahou než Sheep; hungry/sick cow je zranitelnější. Ruční krmení Hay i Cut Grass zůstává možné.

#### Crop katalog

Artwork už počítá s širokou sadou:
- Grain
- Corn
- Vegetables
- Fruit
- Grass / Hay
- Herbs
- Flowers
- Pumpkin
- Flax
- Cotton
- Grapes
- Hops
- Rapeseed
- Sunflower
- Sugar Beet
- Sugar Cane
- Coffee
- Cacao
- Dye plants

TH2 může být široká éra s postupnými sub-odemykáními:
- basic food crops,
- feed crops,
- textile crops,
- drink / luxury crops,
- industrial crops.

#### Mining až od TH3+

Copper Mine, Iron Mine, Mining Portal a plný Candle/Lantern mining loop nejsou součástí uzavřené TH2 éry. Těžba a navazující metalurgie přichází až v TH3 nebo později.

#### Co nechat na TH3

TH3 nemá existovat jen proto, že jsme část farmingu administrativně odřízli.

Přirozenější tón TH3:
- mining a metalurgie,
- food processing,
- textilní průmysl,
- Dye Workshop a další specializované zpracování,
- pokročilé řemeslo,
- stavební materiály,
- větší trhy / ekonomika,
- další systematická industrializace.

#### Designové pravidlo

Townhall tier není počet budov.

Je to **vývojová fáze společnosti**.

TH2 může mít desítky větví, pokud:
- se zobrazují postupně;
- každá má jasný důvod vzniknout;
- nové větve jsou tažené potřebou již známých systémů;
- hráč není zasypán seznamem blueprintů najednou.

Preferovat dependency-driven discovery před umělým přesouváním obsahu do vyššího Townhall tieru.

#### Blueprint routing a guildy

Blueprint discovery je rozdělené podle odpovědnosti:

- Base Camp / Townhall I / Townhall II jsou obecné discovery gates.
- Townhall může držet common civilní budovy a odemykat specializované instituce.
- Townhall II nejdřív odemyká `Composting Workshop`. `Growers Guild Blueprint` je v TH2 viditelný od začátku, ale disabled, dokud na stejném boardu neexistuje `composting-workshop`. `Animal Feed Workshop Blueprint` pochází také přímo z TH2 a odemkne se až přítomností `growers-guild`. `Herders Guild Blueprint` zůstává v TH2 viditelný, ale odemkne se až po postavení `animal-feed-workshop`.
- `Growers Guild` je autorita pro crop farm/garden blueprinty a pro `Gardener`.
- `Herders Guild` je autorita pro livestock farmy a beekeeping: Chicken, Pig, Goose, Sheep, Cow Farm a Apiary. `Apiary Blueprint` se zobrazí po existenci `flower-farm`. Animal Feed Workshop už nepochází z Herders Guild; jeho blueprint je přímo v Townhall II.
- Konkrétní crop farmy si připravují vlastní empty field/garden/grove a livestock farmy vlastní empty pen/coop; obě skupiny si umí skicovat vlastní blueprint.
- Architect T1 byl odpojen z Townhall I discovery. Obecný Architect už není potřeba jako centrální kopírka blueprintů.

##### Composting Workshop gate

TH2 farming začíná společnou infrastrukturní branou a potom se větví:

`Townhall II -> Composting Workshop -> Growers Guild -> Animal Feed Workshop -> Herders Guild`

- `Composting Workshop Blueprint` je common discovery přímo v Townhall II.
- `Growers Guild Blueprint` je v TH2 viditelný, ale není enabled před postavením Composting Workshopu.
- `Animal Feed Workshop Blueprint` pochází přímo z TH2, ale není enabled před postavením Growers Guild.
- `Herders Guild Blueprint` pochází přímo z TH2, ale není enabled před postavením Animal Feed Workshopu.
- Animal Feed Workshop tak tvoří skutečnou infrastrukturní bránu mezi crop farmingem a livestock větví.
- Composting Workshop umí skicovat vlastní další blueprint.
- Základní recept je pevný `2x Bio-Waste -> 1x Compost`; žádné variabilní množství vstupu ani náhodný výstup.
- Nově umí samostatnou pomalejší linku `Spoiled Raw Game Meat -> Compost`, aby první spoiled food chain nebyl čistý dead-end. Maso je v kontrolovaném kompostovacím provozu použitelné, jen není stejně pohodlné jako běžný Bio-Waste.

##### Growers Guild crop groups

Growers Guild discovery je rozdělené do tří postupných skupin. Gardener je infrastruktura a zůstává před nimi.

**Group 1 — foundational crops** jsou dostupné hned:
- Grain Farm
- Grass Farm
- Corn Farm
- Vegetable Farm
- Fruit Farm

**Group 2 — diversified farming** se zobrazí, jakmile na stejném boardu existuje `grain-farm`.
- Herbalist
- Flower Farm — kromě sklizně Flowers tvoří také crop-side infrastrukturu pro Apiary; aktivní `flower-field` musí být v dosahu Apiary pro Honeycomb produkci.
- Pumpkin Farm
- Flax Farm
- Cotton Farm
- Rapeseed Farm
- Sunflower Farm

**Group 3 — specialty / trade crops** se zobrazí, jakmile na stejném boardu existuje alespoň jedna z mid-tier farem: `flax-farm`, `cotton-farm`, `rapeseed-farm` nebo `sunflower-farm`.
- Grape Farm
- Hop Farm
- Sugar Beet Farm
- Sugar Cane Farm
- Coffee Farm
- Cacao Farm
- Dye Farm

Tím Growers Guild nezačne jako dlouhý katalog všeho. Hráč nejdřív rozchodí základní zemědělství, potom diverzifikované plodiny a nakonec speciality navázané na další processing a trade větve.

##### Gardener

`Gardener` vzniká přes `Growers Guild`, ne přímo z Townhallu.

Je jediným prodejním místem pro crop planting material:
- Gardener prodává pouze loose seed za 1 Coin;
- zabalení do seed sacku řeší hráč ručně přes `seed + empty-sack`;
- loose seed se kazí za 5 min;
- bagged seed se kazí za 15 min.

Seed nabídka není otevřená najednou. Každá crop family se u Gardenera zobrazí až ve chvíli, kdy na stejném boardu existuje její příslušná farma / crop autorita. Není potřeba kontrolovat všechny lifecycle stavy pole. Grain seed tedy odemyká `grain-farm`, Corn seed `corn-farm`, Herbs `herbalist` atd.

Aktivní Gardener coverage:
Grain, Corn, Vegetables, Fruit, Cotton, Flax, Grass, Herbs, Flowers, Pumpkin, Grapes, Hops, Rapeseed, Sunflower, Sugar Beet, Sugar Cane, Coffee, Cacao a Dye Plants.

#### Seed konvence a inventura

##### Pevné pravidlo

Každá pěstovaná crop family má vlastní samostatný loose planting-material item.

Pro gameplay se všechno bere jako `seed`, i když botanicky může jít o jiný typ sadby. Výjimka je Corn, kde kanonický planting material zůstává `corn-kernels`, protože stejný fyzický item dává smysl i jako potravinová surovina.

Loose seed:
- má skutečný seed artwork;
- standardně má 5min Clock;
- po expiraci přechází na vlastní spoiled seed variantu;
- lze přetáhnout na `empty-sack` a zabalit do seed sacku.

Seed sack:
- používá composite `sack-with-seeds + crop artwork`;
- standardně má 15min Clock;
- po expiraci přechází na `spoiled-sack`;
- při zasetí vrací `empty-sack`.

Preferovaný naming:
- `<crop>-seed`;
- `spoiled-<crop>-seed`;
- `sack-with-<crop>-seed`.

##### Aktuální seed coverage

Hotové loose seed + spoiled variant + seed sack:
- Grain -> `grain-seed` -> `sack-with-grain-seed`
- Corn -> `corn-kernels` -> `sack-with-corn-kernels`
- Vegetables -> `vegetable-seed` -> `sack-with-vegetable-seed`
- Fruit -> `fruit-seed` -> `sack-with-fruit-seed`
- Grass -> `grass-seed` -> `sack-with-grass-seed`
- Herbs -> `herb-seed` -> `sack-with-herb-seed`
- Flowers -> `flower-seed` -> `sack-with-flower-seed`
- Pumpkin -> `pumpkin-seed` -> `sack-with-pumpkin-seed`
- Flax -> `flax-seed` -> `sack-with-flax-seed`
- Cotton -> `cotton-seed` -> `sack-with-cotton-seed`
- Grapes -> `grape-seed` -> `sack-with-grape-seed`
- Hops -> `hop-seed` -> `sack-with-hop-seed`
- Rapeseed -> `rapeseed-seed` -> `sack-with-rapeseed-seed`
- Sunflower -> `sunflower-seed` -> `sack-with-sunflower-seed`
- Sugar Beet -> `sugar-beet-seed` -> `sack-with-sugar-beet-seed`
- Sugar Cane -> `sugar-cane-seed` -> `sack-with-sugar-cane-seed`
- Coffee -> `coffee-seed` -> `sack-with-coffee-seed`
- Cacao -> `cacao-seed` -> `sack-with-cacao-seed`
- Dye Plants -> `dye-seed` -> `sack-with-dye-seed`

Tree není součást crop seed inventury. Standalone `tree-seed` byl odstraněn.

#### Field / Farm lifecycle

##### Canonický model

Crop field/garden je pasivní zásoba sklizně:
- `empty field -> compost -> fertilized field`;
- loose seed **nebo** seed sack na fertilized field okamžitě vytvoří planted field;
- seed sack při zasetí vrátí `empty-sack`;
- planted field nemá vlastní production line, pouze `units`;
- crop-specific Farm sklízí jednotky z planted field v `close` vzdálenosti;
- runtime Farm line reprezentuje dobu růstu / další sklizně;
- po vyčerpání units se planted field změní zpět na empty field.

Každá crop-specific Farm nabízí:
- Harvest z přilehlého planted field/garden/grove;
- přípravu vlastního empty field/garden/grove;
- vlastní blueprint pro replikaci budovy.

Loose seed prodává Gardener podle existence příslušné farmy. Hráč jej může ručně zabalit přes `seed + empty-sack`; loose seed se kazí za 5 min a seed sack za 15 min. Loose seed je navíc vhodný pro další systémy, např. krmení drůbeže nebo Animal Feed.

##### Aktuálně zapojené rodiny

Všechny níže uvedené harvest lines spotřebují navíc `1x Bucket with Water` a vrátí `1x Empty Bucket`. To je společný provozní náklad celé crop větve; field/garden/grove units zůstávají druhým omezením produkce.

Fruit a Vegetables mají navíc explicitní packaging dependency: Carpenter vyrábí `empty-crate` a příslušná Farm spotřebuje jednu bedýnku na jeden sklizený crate. Tím se sklizeň propojuje s dřevozpracující větví bez dalšího speciálního UI.

- Grain: 16 field units, Farm harvest 24 s; každý harvest dává přesně `1x grain` jako loose item. Hráč si jej případně ručně zabalí přes `grain + empty-sack -> sack-with-grain`.
- Corn: 12 field units, Farm harvest 30 s.
- Vegetables: 24 garden units, Vegetable Farm harvest 26 s; každý harvest spotřebuje `empty-crate` a vrací `vegetable-crate`.
- Fruit: 16 garden units, Fruit Farm harvest 30 s; každý harvest spotřebuje `empty-crate` a vrací `fruit-crate`.
- Cotton: 24 field units, Farm harvest 24 s.
- Flax: 20 field units, Farm harvest 26 s.
- Grass: 32 field units, Farm harvest 18 s.
- Flowers: 20 field units, Farm harvest 28 s.
- Rapeseed: 24 field units, Farm harvest 26 s.
- Sunflower: 16 field units, Farm harvest 30 s.
- Herbs: 16 garden units, Herbalist harvest 28 s.
- Grapes: 32 field units, Grape Farm harvest 32 s.
- Hops: 24 field units, Hop Farm harvest 26 s.
- Sugar Beet: 32 field units, Sugar Beet Farm harvest 30 s.
- Sugar Cane: 24 field units, Sugar Cane Farm harvest 28 s.
- Coffee: 16 field units, Coffee Farm harvest 36 s.
- Cacao: 8 grove units, Cacao Farm harvest 32 s.
- Dye Plants: 20 field units, Dye Farm harvest 28 s.

Gardener je jediná autorita pro nákup crop-specific loose seeds. Seed sacky u něj nejsou samostatná nabídka; hráč je vyrábí ručně přes `seed + empty-sack`. Farmy semínka nevyrábějí; starají se o sklizeň, přípravu vlastních polí a replikaci vlastního blueprintu.

##### Zatím mimo plný field lifecycle

Cacao Grove je zapojený do stejného farming modelu jako ostatní crops: Cacao Farm připravuje Empty Cacao Grove, Compost jej mění na Fertilized Cacao Grove, Gardener prodává Cacao Seed po existenci farmy a Cacao Farm sklízí units z přilehlého planted grove.

- Pumpkin je plně zapojený: Pumpkin Farm připravuje Empty Pumpkin Field, Compost jej fertilizuje a existence Pumpkin Farm odemyká Pumpkin Seed u Gardenera.
- Fruit a Vegetables jsou zapojené do stejného lifecycle jako ostatní crops: příslušná Farm připravuje Empty Garden, Compost ji fertilizuje, Gardener prodá seed a Farm sklízí units z planted Garden.

_Linked: Townhall II, Composting Workshop, Grain Farm, Grain Field, Vegetable Garden, Fruit Garden, Apiary, Beehive, Honeycomb, Beeswax, Unlit Candle, Candle, Iron Mine, Copper Mine, Pig Farm, Cow Farm, Bakery, Butcher, Dairy, Animal Feed Workshop, Cacao Farm, Composting Workshop Blueprint, Sheep Farm, Chicken Farm, Goose Farm, Shepherd's Crook, Townhall - Tier 2, Composting Workshop, Compost, Grain Farm, Grain Field, Empty Grain Field, Fertilized Grain Field, Vegetable Garden, Fruit Garden, Apiary, Beehive, Honeycomb, Honey, Beeswax, Candle, Lantern, Windmill, Bakery, Butcher, Meat Drying House, Smokehouse, Dairy, Animal Feed Workshop, Brewery, Winery, Oil Press, Sugar Refinery, Corn Field, Grass Farm, Grass Field, Herb Garden, Flower Farm, Flower Field, Flax Farm, Flax Field, Cotton Farm, Cotton Field, Grape Farm, Grape Field, Hop Farm, Hop Field, Rapeseed Farm, Rapeseed Field, Sunflower Farm, Sunflower Field, Sugar Beet Farm, Sugar Beet Field, Sugar Cane Farm, Sugar Cane Field, Coffee Farm, Coffee Field, Cacao Grove, Pig Farm, Pig Pen, Cow Farm, Chicken, Sheep, Copper Mine, Iron Mine, Mining Portal, Sack With Seeds, Coffee Plant, Rapeseed Seed, Spoiled Rapeseed Seed, Rapeseed, Tree, Sugar Beet, Cacao Farm, Fertilized Cacao Grove, Sheep Farm, Chicken Farm, Goose Farm, Shepherds Crook, Empty Cow Pen, Cow Pen, Empty Pig Pen, Empty Sheep Pen, Sheep Pen, Empty Chicken Coop, Chicken Coop, Empty Goose Pen, Goose Pen._

### TODO — překreslit zvířecí ohrádky

Současné enclosure artworky jsou funkční, ale vizuálně slabé a před finálním průchodem potřebují redraw.

Týká se hlavně:
- `empty-cow-pen` / `cow-pen`
- `empty-pig-pen` / `pig-pen`
- `empty-sheep-pen` / `sheep-pen`
- `empty-chicken-coop` / `chicken-coop`
- `empty-goose-pen` / `goose-pen`

Cíl:
- sjednotit styl s novějšími farm/building assety;
- zachovat jasné rozlišení empty vs populated;
- zlepšit siluetu a čitelnost v herní velikosti;
- držet stejnou kameru, paletu a materiálový jazyk jako zbytek aktuálního Serakki artu.

Mechaniku při redraw neměnit; jde čistě o vizuální refresh.

_Linked: Empty Cow Pen, Cow Pen, Empty Pig Pen, Pig Pen, Empty Sheep Pen, Sheep Pen, Empty Chicken Coop, Chicken Coop, Empty Goose Pen, Goose Pen._

### Farmers Market — quest contracts

#### Role

Farmers Market is not a fixed exchange table and not a generic currency converter.

It periodically creates authored trade-contract items. Each contract is a real board item with its own requirements, reward and tier.

Market:
- item: `farmers-market`
- artwork: `crop-market`
- `ui: simple`
- Clock interval: 90 s
- Clock uses weighted hidden lines plus a deliberately strong idle result. The current idle weight is 32, so early trade is sparse and the market naturally becomes busier as more quest categories unlock.
- Existing Quest items do not globally disable generation of other quests. Multiple unresolved quests may accumulate on the board; disposal and recycling are part of the system rather than a global spawn lock.
- Quest families enter the random pool only after the relevant farm infrastructure exists. These local unlock rules stay attached only to their own quest line; adding a new quest does not require editing every existing quest line.

The blueprint is discovered in Growers Guild after `grain-farm` exists.

#### Quest convention

Canonical naming:
- `quest-<primary>-t<tier>`
- title: `Quest - <Primary> - Tier <N>`

Artwork is composite:
- base `quest`
- primary requested item as overlay

Quest:
- `ui: default`
- lives on board
- owns 1 unit
- completion line consumes that self-unit plus requested goods
- completion emits the authored reward
- tier is explicit in ID/title so later pools and balancing can scale independently

A quest may request secondary materials, but the artwork continues to communicate the primary requested item.

#### Initial quest pool

- Grain T1: 6x Grain -> 4x Coin
- Vegetables T1: 2x Vegetable Crate -> 1x Sack With Salt
- Fruit T1: 2x Fruit Crate -> 5x Coin
- Wool T1: 2x Wool -> 1x Unlit Candle + 2x Coin
- Pumpkin T1: 3x Pumpkin -> 1x Sack With Salt + 2x Coin
- Wool T2: 5x Wool + 2x Cotton -> 1x Diamond

These are authored contracts, not a universal exchange-rate table.

#### Rejecting / recycling a quest

Every authored Quest owns the same local discard interactions, so Beagle itself does not need one merge entry per quest.

##### Beagle

`Quest + Beagle -> Shredded Quest`

- Quest is consumed.
- Beagle is kept.
- output: `quest-shredded`

`quest-shredded + Campfire Burning -> Loose Ash` is instant.

##### Fire

`Quest + Campfire Burning -> Burning Quest`

- campfire is kept;
- `burning-quest` burns for 10 s;
- then becomes `loose-ash`.

##### Water / paper recycling

`Quest + Bucket With Water -> Wet Quest + Empty Bucket`

The contract is destroyed as a contract, but the paper remains reusable.

A second wash converts it into the existing paper-making intermediate:

`Wet Quest + Bucket With Water -> Paper Pulp Bucket`

The second bucket becomes the pulp bucket, so no Empty Bucket is returned from that step.

#### Reward direction

Rewards may include:
- Coins
- Diamonds
- imported materials such as Salt
- useful items from the near future
- deliberately annoying manual crafts such as Unlit Candle

The point is variety and useful external trade, not a single universal market currency.

_Linked: Farmers Market, Farmers Market Blueprint, Sack With Salt, Shredded Quest, Wet Quest, Burning Quest, Quest - Grain - Tier 1, Quest - Vegetables - Tier 1, Quest - Fruit - Tier 1, Quest - Wool - Tier 1, Quest - Pumpkin - Tier 1, Quest - Wool - Tier 2, Crop Market, Quest, Quest Shredded, Wet Quest, Sack With Salt._

### Other notes

- Knowledge jako rezervace; je pravda, ze pri pouziti v praci znalost nemizi
- Coffee pipeline - plant, processing, cafe -> labor as output
- Hudebni nastroje?
- Pouzit svicku k zapalovani veci?
- Banany? ..kdyz uz mame kakao...
- .... Opice?
- Bylinky/herbs/hmozdir?
- Cajova plantaz + cajova vetev?
- Bublifuk pujde doplnit mydlovou vodou - z vany, cauldron, kde kurva zrovna bude
- Vyroba sroubu jako cesta ke komplikovanejsim strojum?
- Jezirko/vodni zdroj (+ rybi prumysl?)
- Horka cokolada -> domek -> labor token + zlatak?
- Kafe -> domek -> labor token + zlatak?
- Blueprinty budou v architect's budove s tim, ze rezervuje budovu, kterou chce kreslit

  nebo neco jako research budova, ktera bude tlacit celou eru dopredu - e.g. steampunk -> modern -> xxx
- Prvni steampunk: wood processing - rovnou generuje jak logs, sticks, tak i planks (tzn. slouci pilu a lumberjacka)
- Seed -> seeds jako pytel se seminky (porad zustane graficke kombo)
- Neco na cisteni veci (spoiled / ...) ?

  + vyroba cisticiho prostredku
- Mame flow pripravy pancake - to same s feast - multistep + respektovat suroviny na vstupu
- Pouzit shnile/plesnive veci pro vyrobu v bylinkarstvi?

  - varianta nemocnych zvirat + antibiotika?
- Plague jako mor, na ktery pouzijeme herbs cadt prumyslu
- Chlast magu - co?
- olej na mazani stroju v ramci engineers
- Mana / faith pro magy/faith
- Beehive bude mit podminku flowers policko pobliz, aby makaly
- Zdroj "many" pro engineers (budova) + produkt
- Faith vetev - udelat budovu, co bude prelevat vodu na vino (haha, joke)

  Dve budovy proti sobe, kde horni "cura" do druhe (jako klasicka pumpa)
- Faith: Charakteristika bude, ze funguje na viru, ale bude davat chance veci, vc. eventuelne korupce, kterou bude potreba odsvetit krizem/necim
- Faith: Kriz a korupce jako bordel a jeho reseni (holy water?)
- Steam: Compressed milk/others - varianta nadob, ktere nejenze uchovaji veci dele, ale nebudou se kazit
- Mage: Magicke nadoby, ktere uchovaji suroviny a nebudou se kazit

  Stejne tak neco jako ochranna bublina bo tak neco, co ochrani ne-tekute veci
- Kdyz pouzijes "Dirty Scrubbing Brush" na "cisteni" neceho dalsiho, zaprasi se to
- Bio-Waste Bucket + Composting Workshop → Compost + Empty Bucket
  To je podle mě správná civilizovaná cesta. Bordel nezmizel, zpracoval ses ho a dostal nádobu zpět.

  tohle dava perfektni smysl
- Pestovani kukurice (pro prasata?)
- Elektrina? (mozna pro steampunk) - nebo dokonce slouceni vetvi zpet do jedne a pokracovat "moderni" elektro dobou?
- Budovu na cisteni spinabych veci?
- Pouzit "pot" jako mini-easter egg pro schovani zlataku (pripadne many/faith)
- Faith: bio-odpad -> zpovednice -> faith (mena)
- Magic bio-waste
- Faith: Faith + policko vyroste surovina + vypadnou plody
- clay/stone/sand/... deposits -> single mining building ?
- Vselijake ozdoby - krovinky, cesty a jine picoviny - jenom dekorace, bez vyznamu

  e.g. kroviska, lavicky, sochy, ...
- Mana umi ozivit zkazeny predmet / pripadne vycistit - nebo mit magic brush, ktery to zvladne bez spineni
- Magie / faith ? - uzdravi nemocne zvire
- Hodne viry muze vylecit corruption?
- Demonicke veci/portaly... ?
- Pes sezere zkazene jidlo - nemocny pes (bezi casovac, nez chcipne)
- Zvireci krmivo
- Bonemeal - do mysticky u herbalistu _(Animal Bones - Tier 1, Herbalist)_
- Kontinualni quest item, ktery pak dropne sam sebe s dalsim variantou toho, co muzes/mas delat; tim se da udelat doprovodna linka, ktera pomuze s progressem _(Quest)_
- Pokud zabijes zvire cistym nozem - normalni maso

  Pokud zabijes zvire spinavym nozem - spoioled vystup
- Dynamit na strom/do lesa - ash + wood + firewood random po boardu _(Air Pollution)_
- Dynamit + skala - sutry + ash + air pollution
- Co s nim? Bude bouchat samo? Bude generovat pollution? _(Explosive Egg)_
- Quest hozeny do vody, po case zase vyschne _(Wet Quest)_
- Mince + varianty studni - vygenerovat obrazky + budou clock generovat e.g. dzbanky s mlikem, smetanu, piva a pod
- Prekreslit, aby byla vic "serakkiovska" _(University)_
- Zaradit k zivym bytostem _(Grim Reaper)_
- ## Armed Beagle wildlife behavior

  Future idea: armed Beagle variants can use weighted hidden Clock lines to automatically attack hostile wildlife. Keep it systemic: eligibility by nearby wildlife query/rules, weighted target choice, zero-runtime attack jobs where appropriate. This should feel like emergent autonomous protection, not a separate combat-AI subsystem.

  Do this after the basic Hunter / wildlife loop is settled.
  _(Beagle With Sword, Armored Beagle With Sword And Shield, Beagle With Battle Axe And Shield)_
- Duch se muze schovat pod postel
- Tohle bude slouzit pro rucni lov zvirat po boardu _(Bow And Arrows)_
- Prekreslit _(Pottery Market)_
