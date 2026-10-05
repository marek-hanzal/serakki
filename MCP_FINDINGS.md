# MCP — průběžné nálezy z práce na obsahu

Konkrétní tření při vývoji Serakki Mini. Nové nálezy přidávat s pozorováním, dopadem a očekávaným chováním; vyřešené položky odmazávat. Tento soubor je pracovní seznam, ne nový produktový kontrakt ani náhrada GitHub Issues.

## Otevřené

### Příliš velká schémata authoring vstupů

- Pozorováno 5. 10. 2026: `schema_json` pro `create-item-input` překročilo 90 MB a selhal přenos přes IPC, i při požadavku `resolveDepth: 0`. Bylo nutné přečíst schéma přímo ze zdrojů.
- Dopad: agent nemůže běžným nástrojem zjistit přesný vstup pro vytvoření itemu; obrovské odpovědi také zbytečně spotřebovávají kontext.
- Cíl: malý kořenový dokument se skutečnými odkazy na samostatně čitelné definice; hloubka rozbalení a velikost odpovědi musí být omezené.

### Screenshot po merge někdy zachytí předchozí stav

- Pozorováno 5. 10. 2026: screenshot ve stejné dávce jako změna na Stone Excalixe ještě ukazoval předchozí stav; samostatný následující screenshot už ukázal správný obrázek. Zatím jednorázové pozorování, příčina není ověřená.
- Dopad: vizuální kontrola může nesouhlasit s aktuálním runtime snapshotem a vyžaduje další volání.
- Cíl: screenshot musí počkat na vykreslení stavu po předchozí dokončené akci, včetně načtení potřebného artworku.
