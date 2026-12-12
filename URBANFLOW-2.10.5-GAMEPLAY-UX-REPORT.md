# UrbanFlow Atlas 2.10.5 — raport techniczny i UX

## Status

**NO GO dla pełnego odbioru zakresu 2.10.5.** Działający, zweryfikowany podzbiór jest dostępny na gałęzi `feature/alpha-2.10.5-unified-vector-gameplay`. Główne testy kampanii, pięciu workspace i renderera wektorowego przechodzą. Nieukończone pozostają trwała edycja przebiegu autobusu przez waypointy, grupowanie węzłów przesiadkowych oraz korekta zgłaszanych pętli tras autobusowych.

## Baza i dostarczenie

- Baza implementacji: `0358cdfb95c922f79452ee69378502a84f80ec21`.
- Pierwszy commit kandydata: `210cb24847d816145cfbdabe4756870baa6d436f`.
- Commit raportu i wybranych dowodów: `c6ad86e695ea0f718c79cf396763c43c7b22e315`.
- Wersja `package.json` i `/health`: `2.10.5-alpha`.
- Gałąź robocza: `feature/alpha-2.10.5-unified-vector-gameplay`.
- `main`, produkcja i Raspberry Pi nie były modyfikowane.
- Lokalny kandydat działa pod `http://127.0.0.1:3122/`.
- Po ostatnim restarcie lokalny `/health` potwierdza commit `c6ad86e695ea0f718c79cf396763c43c7b22e315` i środowisko `alpha-test`.

## Zaimplementowane

1. Atlas Vector pozostaje aktywny podczas przełączania pięciu workspace oraz perspektywy Regional; nie tworzy nowych instancji mapy i nie zmienia stanu kampanii.
2. Do warstwy MapLibre trafiają bieżąca geometria linii, przystanki, podgląd trasy oraz warstwy analityczne oparte na stanie gry.
3. Dodano oddzielne definicje stylu Atlas City, Atlas Network i Atlas Midnight. Motyw zapisuje się poza zapisem kampanii, a jego przełączenie zachowuje kampanię i kamerę.
4. Panel pozostaje zsynchronizowany z szerokością mapy przy zmianie rozmiaru; zwinięcie panelu odzyskuje miejsce mapy i ukrywa uchwyt zmiany szerokości.
5. Test prawdziwej kampanii Krakowa buduje autobus zwykłym interfejsem, uruchamia symulację i potwierdza zgodność ID oraz geometrii trasy z zapisem kampanii. Pojazd rusza po ticku i jego pozycja pozostaje na zapisanej trasie (maks. zmierzona odległość w próbce: poniżej `0.000001 m`).
6. MapLibre używa lokalnego, wersjonowanego PMTiles Shortbread; Leaflet pozostaje fallbackiem.
7. Preferencje Atlas i zmiana widoku nie są dodawane do schematu kampanii; schemat pozostaje 13.

## Naprawione problemy weryfikacji

- Test demonstracyjny odpytywał ogólne `queryRenderedFeatures()` i filtrował po nazwie źródła, przez co odczyt był wrażliwy na synchronizację renderera. Teraz oczekuje na konkretną warstwę `urbanflow-transit-routes` oraz ID trasy-fixture; test jest nadal jawnie oznaczony jako demonstracyjny, nie dowód rozgrywki.
- Pierwsza asercja prawdziwej kampanii porównywała pozycję znacznika aktualizowanego co klatkę z pozycją GeoJSON odświeżaną w rzadszym snapshotcie (220 ms). Różnica w próbkach wynikała z różnych momentów odczytu, nie z trasy opuszczającej jezdnię. Zmieniono ją na dwa oddzielne warunki: pojazd rusza po ticku kampanii, a aktualny znacznik pozostaje na geometrii zapisanej trasy.

## Dane geograficzne

Wektorowe dane miasta pochodzą z zatwierdzonego, lokalnego ekstraktu PMTiles Shortbread. Oryginalny plik nie jest pobierany ani aktualizowany przez uruchomioną grę. UI zachowuje atrybucję OpenStreetMap i ODbL 1.0. Osobny test Leaflet zweryfikował w tym uruchomieniu kafelki publicznego `tile.openstreetmap.org`; Playwright w pozostałych scenariuszach używa lokalnych atrap, co nie jest przedstawiane jako dowód działania zewnętrznej usługi.

## Nieukończone wymagania i ograniczenia

- **Przesuń trasę / trwałe routing waypoints:** niezaimplementowane. Nie ma jeszcze narzędzia przeciągania odcinka autobusu na inną drogę, wiązania waypointu z grafem, podglądu/akceptacji takiej zmiany ani migracji i odtwarzania waypointów. Istniejące wstawianie przystanku pozostaje odrębną operacją.
- **Pętle autobusowe zgłoszone przez właściciela:** algorytm routingu nie został zmieniony. Brak konkretnego zapisu lub fixture’u trasy zgłoszonej jako wadliwa; obecne testy tras pokazują prawidłowe przykłady, lecz nie dowodzą naprawienia wszystkich pętli.
- **Węzły przesiadkowe:** logiczne perony pozostają osobne, ale warstwa wizualna nie grupuje ich według środka transportu w jeden węzeł z wyborem stanowiska.
- **Atlas Vector w edycji:** wspólna mapa i warstwy podglądu działają, natomiast pełna obsługa przeciągania przebiegu i punktów edycji nie jest jeszcze dostępna w Vector. Zaawansowane narzędzia nadal mogą wymagać Leaflet.
- **Animacja:** znaczniki DOM aktualizują się z pozycji wyliczanej przez stan gry i pętlę renderowania. Nie wdrożono osobnej interpolacji w rendererze MapLibre. Nie deklaruję płynności wszystkich prędkości/pauzy/ukrytej karty jako w pełni odebranej.
- **Wydajność:** pojedyncza próbka headless 1,276 ms dała medianę klatki 16,7 ms, p95 66,7 ms i heap 92,9 MB. Odświeżenie geometrii budynków przetworzyło 8 783 obiekty OSM, a przebieg tej próbki raportował 4,02 s czasu ściennego. To nie jest porównywalny benchmark z 2.10.3 ani gwarancja wydajności na Surface Book 3; p95 wskazuje potrzebę pomiarów sprzętowych i optymalizacji.
- **Wizualna wierność referencjom:** wdrożono odrębne style i lokalne ilustracyjne warstwy, ale zrzuty nie stanowią zatwierdzenia artystycznego. Nie deklaruję zakończenia Atlas City ani Fundamentu II.

## Testy i walidacja

| Kontrola | Wynik |
|---|---|
| `npm ci` | sukces, lockfile zgodny; 0 podatności zgłoszonych podczas instalacji |
| `npm test` | **359/359** |
| `npm run test:browser` | **65/65** |
| `npm run build:maplibre` | sukces |
| `npm run audit:all` | **0 podatności** |
| `npm run audit:production` | **0 podatności** |
| `git diff --check` | sukces; wyłącznie ostrzeżenia Git o konwersji LF/CRLF w vendor bundle |
| Rzeczywiste kafelki OSM | **16 unikalnych kafelków, 16 odpowiedzi HTTP 200, 0 błędów JS**; osobny test Leaflet online |
| WebGL | test dotykowy sprawdził fallback Leaflet po utracie kontekstu WebGL |
| CI push, commit `210cb24847d816145cfbdabe4756870baa6d436f` | **6/6 SUCCESS**: Node 18/20/22, browser-test, security-audit, container-health |
| CI push, commit raportu/dowodów `c6ad86e695ea0f718c79cf396763c43c7b22e315` | **6/6 SUCCESS**: Node 18/20/22, browser-test, security-audit, container-health |

Workflowy: [implementacja — 6/6](https://github.com/lukasz-mateusz-zabkowski/urbanflow/actions/runs/48981740677) oraz [raport i dowody — 6/6](https://github.com/lukasz-mateusz-zabkowski/urbanflow/actions/runs/48982517505).

## Dowody ekranowe

Wszystkie obrazy pochodzą z rzeczywistej aplikacji i testów przeglądarkowych. Deterministyczne Playwright używa lokalnych atrap kafelków; oddzielny zrzut `desktop-live-osm-1366x768.png` pochodzi z testu prawdziwych kafelków.

- Pięć workspace: [Transport](artifacts/alpha-2.10.5-unified-vector-gameplay/atlas-vector-transport-1366x768.png), [Planowanie](artifacts/alpha-2.10.5-unified-vector-gameplay/atlas-vector-planning-1366x768.png), [Pasażerowie](artifacts/alpha-2.10.5-unified-vector-gameplay/atlas-vector-passengers-1366x768.png), [Rozwój miasta](artifacts/alpha-2.10.5-unified-vector-gameplay/atlas-vector-development-1366x768.png), [Operacje](artifacts/alpha-2.10.5-unified-vector-gameplay/atlas-vector-operations-1366x768.png).
- Motyw: [Midnight](artifacts/alpha-2.10.5-unified-vector-gameplay/atlas-vector-midnight-1366x768.png).
- Prawdziwa linia i pojazdy: [Kampania Krakowa, widok mapy](artifacts/alpha-2.10.5-unified-vector-gameplay/actual-krakow-campaign-bus-atlas-vector-1366x768.png), [zaznaczona linia](artifacts/alpha-2.10.5-unified-vector-gameplay/actual-krakow-campaign-selected-line-1672x941.png), [mobile](artifacts/alpha-2.10.5-unified-vector-gameplay/actual-krakow-campaign-selected-line-mobile-390x844.png).
- Miasto i mobilność: [widok miasta 1672×941](artifacts/alpha-2.10.5-unified-vector-gameplay/actual-atlas-city-overview-1672x941.png), [zieleń i Wisła](artifacts/alpha-2.10.5-unified-vector-gameplay/actual-krakow-green-river-city-1672x941.png), [Wawel na mobile](artifacts/alpha-2.10.5-unified-vector-gameplay/actual-krakow-wawel-old-town-390x844.png), [pełny ekran z prawdziwymi kafelkami OSM](artifacts/alpha-2.10.5-unified-vector-gameplay/desktop-live-osm-1366x768.png).
- Landmarki i układ mobilny: [Wawel](artifacts/alpha-2.10.5-unified-vector-gameplay/actual-wawel-inspector-1672x941.png), [Sukiennice](artifacts/alpha-2.10.5-unified-vector-gameplay/actual-sukiennice-main-market-1672x941.png), [Bazylika Mariacka](artifacts/alpha-2.10.5-unified-vector-gameplay/actual-st-marys-basilica-1672x941.png), [mobilny widok Atlas Vector](artifacts/alpha-2.10.5-unified-vector-gameplay/atlas-vector-mobile-360x800.png).
- Dane dowodowe: [kampania i pomiar klatek](artifacts/alpha-2.10.5-unified-vector-gameplay/actual-gameplay-proof.json), [warstwa miasta](artifacts/alpha-2.10.5-unified-vector-gameplay/actual-city-map-proof.json).

## Różnica między wcześniejszym zrzutem a ekranem właściciela

Zrzut testowy z etykietą `ALPHA TEST · 2.10.4-alpha` pokazywał lokalny kandydat w trybie **Atlas Vector**. Ekran właściciela na `game.zabkowscy.pl` wyświetlał **Leaflet** i jego kafelki rasterowe. To różne wersje/rendererery oraz różne zapisy kampanii, czasy gry, zoom i kadry; drugi obraz zawiera też chrom przeglądarki, a pierwszy był samym viewportem. Nie oznacza to awarii konta właściciela. Ta praca nie zmienia hostowanej produkcji, więc nie powinna ona automatycznie pokazywać zmian z lokalnego kandydata.

## Następny krok

Najpierw dostarczyć trwałe edytowanie przebiegu autobusu przez waypointy powiązane z grafem i regresję dla konkretnej zapętlonej trasy. Następnie dodać grupowanie węzłów, test touch drag dla zmiany drogi oraz osobne testy stabilności animacji podczas pauzy, zmiany prędkości i powrotu z ukrytej karty. Dopiero po tych pracach ponowić ocenę pełnego zakresu 2.10.5.

## CI końcowego commita raportu i dowodów

Commit `c6ad86e695ea0f718c79cf396763c43c7b22e315` zawiera wyłącznie raport oraz zrzuty. Jego własny workflow zakończył się wynikiem 6/6 SUCCESS. Jeżeli raport zostanie później zmieniony, nowy SHA wymaga osobnego sprawdzenia CI.
