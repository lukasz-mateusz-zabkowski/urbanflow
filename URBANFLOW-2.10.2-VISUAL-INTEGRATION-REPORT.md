# UrbanFlow Atlas 2.10.2 — Atlas City Visual Integration

## Status

**Kandydat technicznie gotowy do przeglądu; wizualna zgodność z referencjami pozostaje częściowa.** Nie oznaczam Atlas City ani Fundamentu II jako wizualnie ukończonych. Integracja do `main`, tag i wdrożenie nie były wykonywane.

## Zakres

- Baza: `510aac8730f7be56da888a4a9f96696c970fedd8` (2.10.1 art direction).
- Gałąź: `feature/alpha-2.10.2-city-visual-integration`.
- Wersja aplikacji: `2.10.2-alpha`.
- Końcowy SHA: `557ae5dcfe913c7c4f44c27c050181b14c04083f`.
- OSM: lokalny, wersjonowany PMTiles Shortbread, 18,880,481 bajtów; OSM replication `2026-11-28`, ekstrakt BBBike `2026-11-29`, bbox `[19.756,49.963,20.156,50.136]`, SHA-256 `8f399704a7a9b2e85d76f84b85d3b888a9095086a5d1831f38aae76e1462aa8e`.

MapLibre rysuje dane z tego ekstraktu, a Leaflet pozostaje działającym mechanizmem powrotu. Obrysy budynków są rzeczywistą geometrią OSM. Krótkie ekstruzje i pastelowe warianty są ilustracyjne, ponieważ Shortbread w tym ekstrakcie nie zawiera pomiarów wysokości. Dwie oznaczone lokalizacje dziedzictwa są punktami odniesienia, nie granicami prawnymi ani kompletnym rejestrem zabytków. Dane źródłowe OSM nie są modyfikowane.

## Zmiany i naprawione problemy

- Dodano lewy, responsywny pasek pięciu workspace Atlas w widoku wektorowym. Przełącza te same rzeczywiste widoki i nie zmienia kampanii.
- Dostosowano HUD i panele Atlas City do głębokiego turkusu, poprawiono ikony nawigacji (jawny obrys zamiast odziedziczonego wypełnienia SVG) oraz kontrast kart diagnostycznych, profilu obszaru i mobilnego HUD.
- Oddzielono akcję paska mapy od selektora istniejącej nawigacji, aby globalne selektory automatyzacji i linki celów nadal trafiały w pojedynczy przycisk.
- Test potwierdza synchronizację ARIA i widoku obu nawigacji, ich style kontrastu oraz powrót z MapLibre do Leaflet.
- Porównanie pozycji markera z cechą pojazdu używa tolerancji `1e-9°`; wcześniejsza bitowa równość odrzucała różnicę zaokrąglenia `7e-15°`, bez znaczenia geograficznego.
- Zachowano cache rysowania budynków, brak wcześniejszego limitu 12,000 obiektów oraz użycie geometrii OSM. Dodane asercje sprawdzają cache i kompletność widocznych obiektów.

## Dowód rzeczywistej rozgrywki

Playwright uruchamia nową kampanię Krakowa przez zwykły ekran gry, tworzy autobusową linię przez standardowe narzędzia, zatwierdza koszt, uruchamia czas symulacji i przełącza Atlas Vector. Test porównuje ID i pełną kolejność współrzędnych trasy MapLibre z zapisanym stanem kampanii oraz weryfikuje pozycje rzeczywistych markerów autobusów względem cech transportowych.

- Kampania: `Kraków`; linia `line-1`; przystanki `zielonki → krowodrza`.
- Zapisana i renderowana geometria: 147 współrzędnych, zgodność geometrii potwierdzona.
- Po 342 minutach symulacji pojawiły się pojazdy `vehicle:line-1:0` i `vehicle:line-1:1`; marker odpowiadał cesze pojazdu.
- Mapa Wawelu: 2,941 widocznych obrysów budynków, 2 punkty odniesienia chronionych miejsc, kamera `[19.9347031,50.0537945]`, zoom 16, pitch 42.
- Test demonstracyjnego `visual-proof` pozostaje odrębny i nie jest traktowany jako dowód gameplayu.
- Rasterowe kafelki w deterministycznych Playwright są atrapą testową. Osobny live OSM test pobrał 16 różnych kafelków `tile.openstreetmap.org` z odpowiedzią HTTP 200; błędy strony: 0. To jest rzeczywisty zewnętrzny test Leaflet, oddzielony od lokalnych wektorowych PMTiles.

## Porównanie z REF-01 i REF-05

Oryginalne PNG znajdują się w lokalnym katalogu audytu `../urbanflow-alpha-2.9.1-visual-fidelity/docs/visual-references/`. Nie zostały zmienione ani dodane do repozytorium. Zestawienie side-by-side: [visual-comparison.html](artifacts/alpha-2.10.2-city-visual-integration/visual-comparison.html). HTML wskazuje do sąsiedniego worktree, więc jest lokalnym artefaktem audytu.

| Obszar | Referencja | Stan 2.10.2 | Pozostała różnica |
|---|---|---|---|
| REF-01, mapa City | Gęsta, ilustracyjna mapa z kremową zabudową, wyraźną zielenią, drzewami-symbolami, miejskimi drogami i szerokimi liniami. | Prawdziwa lokalna geometria OSM; pastelowe bryły i oznaczony Wawel na MapLibre; poprawiony ciemny HUD i pasek widoków. | Obrysy i wysokości nie odtwarzają w pełni ilustracyjnych dachów/kształtów. Brak symbolicznych koron drzew, pełnej ilustracji parków, landmark assets i gęstości kompozycyjnej referencji. Zwykła zabudowa nie ma prawdziwych wysokości. |
| REF-05, wybrana linia | Duża mapa, kolorowe linie i węzły, autobus/tramwaj na trasie, rozbudowany panel linii oraz dolne podsumowania i wykres. | Prawdziwa wybrana linia i symbol autobusu pochodzą z kampanii; szczegóły pozostają w istniejącym panelu UrbanFlow; ikonografia i dark-mode kontrast zostały poprawione. | Panel i kompozycja są nadal reorganizacją obecnego UI, bez pełnego układu REF-05, bogatych informacji na mapie i dolnych wykresów. To nie jest wierne odtworzenie referencji. |
| Interakcje | Przyciski, wybór linii, wskaźniki i nawigacja osadzone w ilustracyjnej mapie. | Zachowano akcje kampanii, wybór linii, edytor, map layers, klawiaturę, touch i fallback. | Animacje i panelowe przejścia są subtelne; pełen nowy atlas component system oraz kompletny zestaw ikon nie są gotowe. |

Kopie SHA-256 referencji (oryginały właściciela, tylko odczyt):

| Referencja | SHA-256 |
|---|---|
| REF-01 | `7336c1709709ea995ac41e52e62eef0110815c3af79dc5040badc9a94841f271` |
| REF-02 | `1419ffca85d19897009b2198f6eac9c3d57dd639602e698de34ad96a6ff2ef89` |
| REF-03 | `d504c03220dd87cd07d87c31ef2f6a461825afc549b2103df9bf62acfd918511` |
| REF-04 | `721baee332cb52c245c4e5480289e287e6c8eeffc6deb5499ed9ca8283502b0e4` |
| REF-05 | `ad367bde895d4ecc8f9ebd1661e62e51198b386d39b1b43cca1905622213c97d` |
| REF-06 | `048435077e6f2bed521a13db18908b6b786270d35cb09992ba69b016cd003778` |
| REF-07 | `f1574c9e1d92211872660fc60b7b5b207bbbf2d855c1a84f28591038a74f554c` |
| REF-08 | `6fc2f22db55b3fe50e521fa014543fd84ee83d2cb32815f633a6347bfe32845d` |

## Zrzuty rzeczywistej aplikacji

- [Kraków: prawdziwa kampania, linia i pojazd na MapLibre — desktop 1366×768](artifacts/alpha-2.10.2-city-visual-integration/actual-krakow-campaign-bus-atlas-vector-1366x768.png)
- [Kraków: linia i pojazd — mobile 390×844](artifacts/alpha-2.10.2-city-visual-integration/actual-krakow-campaign-bus-atlas-vector-mobile-390x844.png)
- [Szczegóły rzeczywistej linii](artifacts/alpha-2.10.2-city-visual-integration/actual-krakow-campaign-route-detail-1366x768.png)
- [Wawel i Stare Miasto — mobile 390×844](artifacts/alpha-2.10.2-city-visual-integration/actual-krakow-wawel-old-town-390x844.png)
- [Atlas City tool rail — desktop](artifacts/alpha-2.10.2-city-visual-integration/atlas-city-workspace-rail-1366x768.png)
- [Rzeczywiste zewnętrzne kafelki OSM — Leaflet](artifacts/alpha-2.10.2-city-visual-integration/desktop-live-osm-1366x768.png)
- [Dowód rozgrywki JSON](artifacts/alpha-2.10.2-city-visual-integration/actual-gameplay-proof.json)

Playwright używa emulowanego viewportu, nie fizycznego telefonu. Fizyczny odbiór Surface Book/telefon pozostaje do wykonania przez właściciela.

## Testy i wydajność

- `npm ci`: PASS.
- `npm test`: **338/338 PASS**.
- `npm run test:browser`: **65/65 PASS** po poprawce selektora i tolerancji współrzędnych; obejmuje desktop, 360×800, 390×844, 1280×720, 1366×768 i 1920×1080.
- `npm run audit:all`: 0 podatności.
- `npm run audit:production`: 0 podatności.
- `npm run build:maplibre`: PASS; bundle, worker, stylesheet i licencje wygenerowane lokalnie.
- `git diff --check`: PASS.
- Benchmark `benchmark:atlas`, 1366×768, 60 pomiarów przełączenia warstwy Passenger Flow po rozgrzaniu, naprzemienna kolejność 2.10.1/2.10.2: mediana 30.4 ms vs 30.5 ms (+0.3%); p95 47.0 ms vs 47.2 ms. Mierzy selekcję warstwy do dwóch klatek paint, nie pełne renderowanie MapLibre.
- W gameplay browser probe MapLibre miał heap 61 MB, 3 próbki klatek w oknie 1.440 s (mediana 483.4 ms, p95 516.6 ms). To bardzo wolny wynik headless Chromium i mała próbka; nie przedstawiam tego jako pomiaru sprzętowego ani dowodu braku regresji. Wymaga porównania na Surface Book z identycznym seedem/scenariuszem przed finalnym odbiorem płynności.
- Zmierzone dane z 2.10.1 (`actual-gameplay-proof.json`) używały innego przebiegu, długości trasy i próbki, więc nie są bezpośrednio porównywalne z powyższym pomiarem.

## OSM i ograniczenia

PMTiles jest ładowany lokalnie przez zakresowe odczyty; nie wymaga serwera kafelków wektorowych. Manifest i `LICENSE-OSM.md` podają źródło, daty, bbox, checksum, autorstwo OSM i ODbL 1.0. Live OSM test używa tylko 16 kafelków i nie aktualizuje ekstraktu.

Znane ograniczenia: ekstrakt ma granice bbox; relief terenu i chronione zespoły historyczne nie są modelowane jako kompletny rejestr; Wawel/Old Town są ilustracyjnymi punktami odniesienia; brak specjalnie zaprojektowanych assetów landmarków i drzew; panel nie osiąga kompozycji referencji; MapLibre pozostaje opcjonalne i jest niedostępne w trybie Planning/Regional; brak potwierdzonego pomiaru FPS na urządzeniu deweloperskim.

## Następny krok

Właściciel powinien ocenić side-by-side REF-01/05. Kolejna implementacja powinna skupić się na własnych assetach drzew, dachu i landmarków opartych na wersjonowanej geometrii OSM oraz dedykowanym układzie panelu linii — z testami oraz pomiarem wydajności na Surface Book. Pełnej zgodności wizualnej nie należy zatwierdzać na podstawie obecnych zrzutów.

## GitHub Actions

Workflow push #156 dla dokładnego SHA `557ae5dcfe913c7c4f44c27c050181b14c04083f`: [Tests](https://github.com/lukasz-mateusz-zabkowski/urbanflow/actions/runs/48053279635) — **SUCCESS, 6/6** (`test (18)`, `test (20)`, `test (22)`, `browser-test`, `security-audit`, `container-health`).

Raport uzupełniono po zakończeniu CI. Ten dokument-only commit wymaga własnego workflow; nie traktuję wcześniejszego wyniku jako walidacji nowego SHA.
