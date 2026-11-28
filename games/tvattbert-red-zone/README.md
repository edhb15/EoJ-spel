# TVÄTTBERT: RED ZONE

Ett förstapersons överlevnadsspel (FPS) i ett zombiedrabbat Göteborg. Spelvärlden är genererad direkt
från den bifogade STL-modellen (`stl/gothenburg-4000x4000m.stl`, CitySlicer, 4 × 4 km).
Spelet körs i webbläsaren (Three.js / WebGL, WebAudio) utan byggsteg.

## Starta

**Spela online:** https://edhb15.github.io/EoJ-spel/games/tvattbert-red-zone/index.html

Lokalt (från den här mappen):

```bash
npm start
```

Öppna sedan http://localhost:8080 (kräver Node 18+). Alternativ: `npx serve .` eller valfri statisk webbserver.
Grafiknivå väljs i menyn (Automatisk, Mobil, Låg, Medel, Hög) eller med `?quality=mobile|low|medium|high` i adressen.
"Automatisk" ger Hög på dator och Mobil på telefon/surfplatta.

**Mobil:** öppna länken i telefonens webbläsare och håll telefonen liggande. Spelet visar egna pekkontroller.

## Kontroller

| Tangent | Funktion |
|---|---|
| W A S D | Gå |
| Shift | Springa (kostar stamina) |
| Mellanslag | Hoppa |
| C / Ctrl | Huka (tystare, svårare att upptäcka) |
| Vänster mus / höger mus | Skjut/slå · sikta (kikarsikte på jaktgeväret) |
| R | Ladda om |
| 1–5 / mushjul | Kniv · Glock 17 · Pumphagelgevär · Automatkarbin 5 · Jaktgevär .308 |
| E | Interagera: dörrar, sök i bilar/skåp (håll), prata, handla, vila, ta motgift |
| F | Ficklampa (batteri laddas ur) |
| H | Snabbanvänd: motgift om infekterad, annars bandage/förbandslåda |
| Tab / I | Inventarie (använd/släng) |
| M | Karta |
| Esc | Paus (infektionens nedräkning fortsätter i verklig tid) |
| E vid ett fordon | Kör (fungerande bilar, polisbilar, ambulanser och militärfordon finns i staden) |
| I fordonet | W/S gas/broms/back · A/D styr · Space handbroms · V byt kamera (bakom/förarplats) · G tuta · E kliv ur · mus = titta runt |

**Pekskärm:** dra på vänstra halvan = gå (tryck spaken hela vägen fram = spring), dra på högra halvan = titta.
Knappar: 🔫 skjut (håll för automateld), ◎ sikta, ⤒ hoppa, ⤓ huka, R ladda om, ✋ använd (lyser när något går att
använda, håll för att söka), ⇄ byt vapen, ✚ förband, 🔦 ficklampa, och 🎒 / 🗺 / ⏸ överst. I fordon: spaken styr och
ger gas/broms, ⛔ handbroms, 🚪 kliv ur, 🎥 kamera, 📯 tuta.

## Hur STL-filen används

`tools/build-world.mjs` (Node, inga beroenden) läser STL-filen och skriver komprimerad speldata till `data/`:

1. **Analys:** binär STL, 275 768 trianglar, 180 × 180 mm = 4000 × 4000 m → 22,22 m/mm. Kontroll mot
   Masthuggskyrkan (tornet ≈ 58 m på en höjd ≈ 59 m över älven) visar att höjdskalan är 1:1.
2. **Segmentering:** hela modellen är ett sammanhängande nät. Uppåtvända trianglar som skiljs av lodräta väggar
   grupperas i 4 695 ytor ("patches").
3. **Terräng:** de största lutande ytorna är gator/mark. En höjdmodell (DEM) rekonstrueras och fylls ut under hus.
   Parker/skog är i utskriftsmodellen upphöjda ≈ 0,9 mm (20 m) och gräsytor ≈ 0,4 mm – dessa lager sänks
   tillbaka till marknivå och blir yttyper (asfalt, gräs, skog/granithällar).
4. **Vatten:** plana ytor under DEM (Göta älv, dammar i Slottsskogen och Änggårdsbergen) – exakta former från STL.
5. **Byggnader:** 3 332 plana tak ovanför DEM. Takets trianglar och konturkanter tas direkt från STL; väggar
   extruderas ned till marken. Konturerna blir kollisionsväggar (2,5D-kollision) för spelare, zombier, kulor och sikt.
6. **Rekvisita:** bilar längs fasader, vägspärrar tvärs över gator, gatlyktor och träd placeras utifrån avståndsfält
   till husen.

Kör om med `npm run build-world` (eller `node tools/build-world.mjs <fil.stl>` för en annan ruta).

### Vilken del av Göteborg?
Rutan täcker sydvästra/centrala Göteborg: Göta älv med kajerna (hamnen) och Eriksberg på Hisingen, Masthugget,
Stigberget, Majorna, Linnéstaden, Haga, södra kanten av Vallgraven, Slottsskogen, Änggården, Sahlgrenska och
Änggårdsbergen. Platsnamnen är placerade utifrån det som syns i höjdkartan (älven, Masthuggskyrkan, Slottsskogens
dammar, Vallgraven, sjukhusområdet med gångbroar); utan tillgång till OpenStreetMap är distriktens mittpunkter
ungefärliga (±100 m).

**Avenyn, Liseberg, Brunnsparken, Nordstan och Ullevi ligger utanför den bifogade rutan** (nordost om den).
Bara en STL-fil bifogades – den andra som nämndes saknades. Vid kanten finns avspärrningsstängslet med skyltar
mot dessa platser. Med den andra STL-filen kan byggverktyget köras på den och världen utökas.

## Grafik

- **Efterbehandling:** HDR-rendering med skärmrymds-ambient occlusion (SSAO), bloom, filmisk färggradering,
  vinjett, filmkorn och kantutjämning (MSAA, eller FXAA på mobil).
- **Atmosfär:** höjdbaserad dimma (tjockare i dalar och över älven), procedurella moln som lyses av solen,
  stjärnor på klara nätter, svävande aska/damm, regn med stänk och våta, reflekterande gator med pölar.
- **Material:** normalkartor på alla ytor (asfalt, gatsten, granit, gräs, skogsmark, tak, fasader, trä, tyg, hud),
  fönster som speglar himlen, trottoarer med kantsten och rännsten längs fasaderna (räknas fram ur avståndet till husen).
- **Modeller:** bilar med riktiga silhuetter, tonade rutor, krom och lampor (polisbilar i svensk blå/gul), träd med
  bark och vindanimerade löv (senhöstfärger, många kala), gräs som vajar i parkerna, kornischer och detaljer på taken,
  bänkar, papperskorgar, busshållplatser, pollare och återvinningsstationer, rundade zombier med ansikten, händer och
  fötter (en del saknar en arm), detaljerade vapen med händer.
- **Prestanda:** stadens delar byggs i 128 m-rutor i bakgrunden (max ~4 ms per bild), terrängen har detaljnivåer.
  På Hög ritas ca 370 ritanrop / 1,1 miljoner trianglar per bild (inklusive skuggor), på Mobil ca 270 / 0,57 miljoner.

## Fordon

Ett par hundra av de övergivna fordonen går att köra – fler nära de säkra zonerna. Arkadfysik som följer terrängen
(lutning i backar), drift med handbromsen, kollisioner mot hus, bilar, barrikader och älvkanten, skador
(motorn kan dö), bensin som tar slut (bensindunkar finns som loot), handskfack med saker. Man kan köra över
zombier (militärfordon plöjer igenom), zombier slår på en långsam bil men kan inte bita dig inne i den, och
motorljudet lockar dit fler. Procedurellt motor-, sladd-, krock- och tutljud.

## Vad som är implementerat och testat

Automatiska tester (`npm test`) – 6 enhetstester + 40 spelkontroller + 9 körkontroller + 9 mobilkontroller som kör
det riktiga spelet i headless Chromium (alla gröna vid senaste körningen):

- **Värld:** STL-baserad stad, terrängströmning i 128 m-rutor, kollision mot hus/vatten/fordon/barrikader,
  avspärrningsstängsel. ✔ testat (gå, springa, hoppa, huka, väggar stoppar)
- **Vapen:** kniv, Glock 17 (9 mm), pumphagelgevär (12/70, laddas patron för patron), Automatkarbin 5 (5,56 mm,
  automateld), jaktgevär .308 (kikarsikte, slutstycke). Spridning, rekyl, magasin, omladdning, olika ammunition. ✔ testat
- **Zombier:** vanlig, snabb, tålig (pansar, knuffar), skrikare (larmar hela kvarteret + kallar på fler),
  spottare (frätande spott på avstånd). Syn (synfält, ljus, huka, väder, siktlinje), hörsel (skott, spring, dörrar,
  larm), förföljelse runt hus via flödesfält, sökning, vandring, attacker, bett, krossar dörrar.
  En stadsomfattande population (~1 250) vandrar även långt från spelaren. ✔ testat
- **Överlevnad:** hälsa, stamina, hunger, törst, blödning, inventarie med vikt, mat/dryck/medicin/batterier,
  sökbara bilar, polisbilar, ambulanser, militärfordon, soptunnor, skåp. ✔ testat
- **Infektion:** bett → omedelbar infektion, varning, 05:00-timer i **verklig tid** (väggklocka, fortsätter vid paus
  och även över sparning/omladdning), gradvisa skärmeffekter (färgskiftning, vågor, kromatisk aberration,
  hjärtslag, mörkläggning) och ljudeffekter (hjärtslag, tinnitus, dämpat ljud), tydlig hänvisning till Sahlgrenska.
  Inget botemedel de två första speldygnen; därefter finns Motgift ZX-7 i kylskåpet i *Laboratoriet – Virologi*
  (fast plats). Plocka upp → inventarie → använd: infektionen stoppas och nedräkningen försvinner. Vid 00:00
  förvandlas spelaren och spelet slutar. ✔ testat
- **Sjukhuset:** Sahlgrenska som utforskbar byggnad (96 × 64 m) med ~20 rum: reception, vårdsalar, akuten,
  röntgen, operationssalar, bårhus, apotek, laboratorium, korridorer med flimrande lysrör, dörrar, möbler,
  blod, zombier i patientkläder och läkarrockar. ✔ testat (gå i korridor, ta motgift)
- **Byggnader att gå in i:** 72 hus med dörrar till lägenheter, matbutiker, apotek, jaktbutiker, kontor och en
  polisstation (genererade interiörer med loot och zombier; jagande zombier följer efter in). ✔ testat
- **Levande värld:** dag/natt (justerbar dygnslängd), väder (klart, mulet, dimma, regn, storm med blixtar),
  brinnande bilar, rökpelare, utbrända och raserade hus, militärbas i Slottsskogen, forskningsanläggning på
  Medicinareberget, tre säkra zoner (Masthuggskyrkan, Stigbergskajen, koloniområdet) med vakter som skjuter
  zombier, handlare, sjuksköterska, sängar för vila/sparning. Slumpmässiga händelser: helikopterlådor, horder,
  billarm, nödrop från överlevande, avlägsen skottlossning. Radiosändningar. Fler zombier för varje ny dag,
  loot fylls delvis på. ✔ testat (natt, storm, vakter, händelser)
- **Ljud (WebAudio, helt syntetiserat):** vapen med eko mellan husen, steg som låter olika på asfalt/gräs/skog/
  kakel, 3D-placerade zombieläten (formantsyntes), skrik, vind, regn, åska, sirener, kråkor, hundar, efterklang
  som ändras inomhus/i trånga gator. (Ljudmotorn körs utan fel i testerna; själva ljudet går inte att höra i
  automatiska tester.)
- **Fordon** – gå in/ur med E, gas, styrning, bränsleförbrukning, köra över zombier, tanka med bensindunk. ✔ testat
  (Att bilen stannar mot hinder har kontrollerats med en bildruta-för-bildruta-spårning; krockskador har ingen egen automatisk kontroll.)
- **Mobil** – automatisk mobilgrafik, spak, dra för att titta, skjutknapp, inventarie, kliva in i och köra bil
  med pekskärm. ✔ testat (emulerad telefon)

## Begränsningar (ärligt)

- Grafiken är kraftigt uppgraderad men byggd helt av kod (inga inskannade texturer, inga handgjorda 3D-modeller
  eller motion capture) i en webbläsare – den når inte samma nivå som stora studiors konsolspel.
- Byggnaderna från STL är solida volymer; de 72 enterbara husen använder separata genererade interiörer
  (dörren "teleporterar"), medan sjukhuset är sömlöst i världen. Sjukhuset har ett spelbart plan.
- STL-modellen saknar gatunamn/vägtyp – trottoarer läggs längs alla fasader, men körfält och vägmarkeringar finns inte.
  Gångbroar mellan sjukhusbyggnader i STL blir smala byggnader ned till marken.
- Mobilstödet är testat med emulerad telefon (Pixel 7, liggande, riktiga pekhändelser) i headless Chromium – inte
  på en fysisk telefon. Prestandan på riktiga telefoner är därför inte uppmätt.
- Headless-testmiljön renderar i mjukvara (~2 bilder/s), så bildfrekvensen på ett riktigt grafikkort är inte uppmätt här.
- Sparning sker i webbläsarens localStorage.

## Struktur

```
tools/build-world.mjs   STL → speldata          src/world/   terräng, byggnader, kollision, sjukhus, interiörer, rekvisita
tools/serve.mjs         lokal webbserver         src/ai/      zombier, flödesfält, NPC:er
data/                   genererad världsdata     src/player/  spelare, vapen
stl/                    bifogad STL              src/game/    spel-loop, infektion, inventarie, loot, händelser, sparning
tests/                  enhets-, spel-, kör-     src/render/  texturer, miljö/väder/moln, gräs, partiklar, efterbehandling
                        och mobiltester          src/audio/   ljudmotor   src/ui/  HUD, karta, inventarie, dialog, pekkontroller
vendor/                 three.js + tillägg       src/core/    indata, grafiknivåer   src/game/vehicles.js  fordon
```
