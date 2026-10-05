# MCP — průběžné nálezy z práce na obsahu

Konkrétní tření při vývoji Serakki Mini. Nové nálezy přidávat s pozorováním, dopadem a očekávaným chováním; vyřešené položky odmazávat. Tento soubor je pracovní seznam, ne nový produktový kontrakt ani náhrada GitHub Issues.

## Otevřené

### Příliš velká schémata authoring vstupů

- Pozorováno 5. 10. 2026: `schema_json` pro `create-item-input` překročilo 90 MB a selhal přenos přes IPC, i při požadavku `resolveDepth: 0`. Bylo nutné přečíst schéma přímo ze zdrojů.
- Dopad: agent nemůže běžným nástrojem zjistit přesný vstup pro vytvoření itemu; obrovské odpovědi také zbytečně spotřebovávají kontext.
- Cíl: malý kořenový dokument se skutečnými odkazy na samostatně čitelné definice; hloubka rozbalení a velikost odpovědi musí být omezené.
