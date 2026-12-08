# UrbanFlow Atlas 2.10.3 — City Visual Fidelity & Performance

## Wynik

**Kandydat technicznie zweryfikowany; zgodność wizualna z REF-01/REF-05 pozostaje częściowa.** Nie jest to akceptacja artystyczna ani zamknięcie wizualnego Fundamentu II.

- Baza: `96c9efeb86bd646c092a3ca2256496e43f3e5cb2` (`2.10.2-alpha`)
- Kod kandydata: `d151fb5373516fccdd688852fc61e2f95eaceb70`
- Gałąź: `feature/alpha-2.10.3-city-visual-fidelity`
- Wersja `/health`: `2.10.3-alpha`
- CI dla kodowego SHA: [GitHub Actions 48075823713](https://github.com/lukasz-mateusz-zabkowski/urbanflow/actions/runs/48075823713) — **6/6 SUCCESS**
- `main`, tagi wydań i środowisko produkcyjne nie były zmieniane.

## Co zmieniono

- `public/js/maplibre-atlas-adapter.js`: kosztowny odczyt i deduplikacja geometrii budynków są liczone w jednym przebiegu; dodano stabilne identyfikatory geometrii, warstwowanie szczegółowości, warstwę wzoru koron wyłącznie na rzeczywistych poligonach OSM `land`, cache wyników widoku oraz porcjowanie dużych przebiegów z anulowaniem nieaktualnych zadań. Przybliżone bryły są wyłączane przy dalszym zoomie; źródłowa warstwa obrysów budynków pozostaje dostępna. Aktualizacje pojazdów nie przesyłają ponownie niezmiennej geometrii linii i przystanków.
- `public/js/map.js`: stabilny podpis geometrii i osobny podpis statycznej warstwy transportowej ograniczają niepotrzebne odświeżenia.
- `public/styles.css`: wybrana linia i jej inspektor mają bardziej użyteczną kolejność i wymiary panelu.
- `public/index.html`, `public/main.js`, `package.json`, `package-lock.json`: metadane/cache bust wersji `2.10.3-alpha` oraz benchmark renderera.
- `test/maplibre-atlas.test.js`, `e2e/maplibre-atlas.spec.js`, `test/feedback.test.js`: testy stylizacji, cache, dużej liczby budynków, realnej kampanii, geometrii i markerów pojazdów; poprawiono testową asercję wersji.
- `scripts/benchmark-atlas-visual.mjs`: powtarzalny benchmark z trzema kamerami, medianą/p95 klatek, stallami, czasem pracy geometrii i pamięcią sterty.

Wysokości i zróżnicowanie brył pozostają **ilustracyjne**, wyliczane z obrysu; nie są danymi pomiarowymi. Wzór zieleni to symboliczna dystrybucja na istniejących zielonych obszarach, nie inwentaryzacja drzew.

## Rzeczywista rozgrywka i mapa

Playwright rozpoczął nową kampanię Krakowa przez standardowy interfejs, wybrał dwa przystanki, zatwierdził linię, uruchomił symulację, przełączył renderer na Atlas Vector i odczytał stan kampanii. Dowód zawiera `line-1`, dwa wybrane przystanki, 265 współrzędnych trasy, identyczność geometrii warstwy z geometrią zapisu kampanii, dwa rzeczywiste identyfikatory pojazdów oraz zgodność współrzędnych markerów z cechami pojazdów. W teście nie wystąpił błąd JavaScript. Weryfikacja obejmuje geometrię i stan, nie twierdzi, że OSM zawiera wszystkie przepisy drogowe.

![Rzeczywista kampania Krakowa w Atlas Vector, 1672×941](artifacts/alpha-2.10.3-visual-fidelity/actual-atlas-city-overview-1672x941.png)

![Zaznaczona linia w kampanii, 1672×941](artifacts/alpha-2.10.3-visual-fidelity/actual-krakow-campaign-selected-line-1672x941.png)

![Rzeczywista kampania Atlas Vector, mobile 390×844](artifacts/alpha-2.10.3-visual-fidelity/actual-krakow-campaign-bus-atlas-vector-mobile-390x844.png)

![Wawel i Stare Miasto, ujęcie mobile](artifacts/alpha-2.10.3-visual-fidelity/actual-krakow-wawel-old-town-390x844.png)

![Zieleń i tkanka miejska, ujęcie mobile](artifacts/alpha-2.10.3-visual-fidelity/actual-krakow-green-river-city-390x844.png)

Dowód maszynowy: [actual-gameplay-proof.json](artifacts/alpha-2.10.3-visual-fidelity/actual-gameplay-proof.json). Dodatkowy kadr przy trasie: [actual-krakow-campaign-route-detail-1672x941.png](artifacts/alpha-2.10.3-visual-fidelity/actual-krakow-campaign-route-detail-1672x941.png).

### Porównanie z zatwierdzonymi referencjami

Oryginały REF-01 i REF-05 pozostają w lokalnym katalogu audytowym w sąsiednim worktree: `../urbanflow-alpha-2.9.1-visual-fidelity/docs/visual-references/atlas-reference-01.png` i `atlas-reference-05.png`. Referencji nie skopiowano ani nie zmieniono.

| Obszar | REF-01 / REF-05 | Rzeczywista aplikacja 2.10.3 | Ocena |
|---|---|---|---|
| Kompozycja | Rozległa mapa w centrum, górny HUD, pionowe narzędzia, inspektor po prawej i dolne analizy | Zachowuje dużą mapę, górne KPI, lewy rail, prawy panel kontekstowy oraz dolny pasek; mapa i panele są rzeczywistą aplikacją | **Częściowa zgodność**: układ jest bliższy, ale brakuje docelowego, gęstego dolnego dashboardu i dopracowanego zestawu ikon/kart z referencji |
| Kolor i typografia | Kremowa mapa, nasycone pastele, ciemny turkus, duże zaokrąglone komponenty i wyraziste napisy | Kremowe OSM, pastelowe obrysy, zielone obszary i ciemnoturkusowe chrome; stan kampanii oraz etykieta wersji są widoczne | **Częściowa zgodność**: paleta zbliżona, hierarchia tekstu i bogactwo komponentów nadal prostsze |
| Geografia | Ilustrowany plan miasta z Wisłą, ulicami i parkami | Wersjonowane obiekty OSM w PMTiles/Shortbread, rzeczywiste ulice, poligony budynków i zielonych terenów | **Zgodna geografia, inny język ilustracji** |
| Zabudowa | Widoczne bryły pastelowych budynków i zróżnicowane dachy | Zachowane rzeczywiste obrysy OSM; przybliżone bryły/obrysy pojawiają się w bliskim zoomie | **Częściowa**: brak stylizowanych dachów, cieniowania i bogatego zróżnicowania fasad; wysokości nie pochodzą z pomiaru |
| Zieleń i Wisła | Rozpoznawalne korony drzew, parki o ilustracyjnej fakturze i mocno wyróżniona rzeka | Wzór koron jest powiązany z poligonami zieleni OSM; rzeka i zieleń bazują na wektorach mapy | **Częściowa**: brak autorskich symboli drzew i parków, szczególnie widocznych w REF-01 |
| Wawel / Stare Miasto | Rozpoznawalne, stylizowane landmarki i historyczna tkanka | OSM-owe obrysy i etykiety oraz punktowe oznaczenie Wawelu | **Częściowa**: nie ma rozpoznawalnych modeli Wawelu, Sukiennic i Bazyliki; punkt nie jest granicą ochrony |
| Sieć i pojazdy | Liczne, grube, kolorowe linie, czytelne węzły i ilustracyjne autobusy/tramwaje | Rzeczywista geometria linii/pojazdów kampanii; wyróżnienie linii i ikony pojazdów | **Częściowa**: mechanika i pozycje są rzeczywiste, ale widoczna sieć ma mniejszą gęstość, a symbole nie osiągają poziomu ilustracji referencji |
| Mobile | Zachowuje kompozycję mapy i narzędzi | Oddzielny układ mobilny i dotykowy; zrzuty 390×844 | **Działa, lecz nie jest wizualnie zaakceptowany**: w gęstym centrum etykiety mogą się nakładać, a dolne kontrolki zajmują część mapy |

W tej iteracji nie dodano kompozytowych mockupów ani obrazów generowanych. Tabela opiera się na oględzinach oryginalnych referencji i zrzutów rzeczywistej gry. Pliki referencji nie są częścią tego commita.

## Wawel, Stare Miasto i ochrona geograficzna

Rzeczywisty wycinek to `public/data/atlas-city/krakow-shortbread.pmtiles`, manifest `public/data/atlas-city/manifest.json`, bbox `[19.756,49.963,20.156,50.136]`, OSM replication timestamp `2026-11-28T00:00:00Z`, SHA-256 `8f399704a7a9b2e85d76f84b85d3b888a9095086a5d1831f38aae76e1462aa8e`. Atrybucja i nota ODbL 1.0 są widoczne w mapie i `public/data/atlas-city/LICENSE-OSM.md`.

`protected-sites.geojson` oraz markery/etykiety wskazują wybrane kotwice OSM. Nie są kompletnym rejestrem zabytków ani legalnymi granicami ochrony. Nie ingerowano w źródłową geometrię OSM; nie zaimplementowano jeszcze osobnej warstwy przyszłej zabudowy symulowanej.

### Osobny test rzeczywistych kafelków

Test `npm run verify:osm:live` został wykonany oddzielnie od testów z lokalnymi atrapami SVG. Dla aktywnego kandydata `/health` zwrócił `2.10.3-alpha` i pełny SHA `d151fb5…`; przeglądarka odebrała 16/16 odpowiedzi HTTP 200 z `tile.openstreetmap.org`, bez błędów JS. Zrzut: [desktop-live-osm-1366x768.png](artifacts/alpha-2.10.3-visual-fidelity/desktop-live-osm-1366x768.png). To potwierdza dostępność zewnętrznych kafelków w tym teście, nie gwarantuje ich dostępności w przyszłości.

## Benchmark

Porównanie headless Chromium 159, viewport 1672×941, deterministyczna kampania Krakowa w pauzie i te same trzy ujęcia. Każda faza miała 6 sekund próbkowania po animacji kamery. To pomiar rAF/renderera w tym środowisku, **nie wynik fizycznego Surface Book 3** ani FPS symulacji.

| Ujęcie | 2.10.2: FPS / p95 / max / stall >50 ms / czas skanu budynków / sterta | 2.10.3: FPS / p95 / max / stall >50 ms / czas skanu budynków / sterta |
|---|---|---|
| Przegląd z14.2 | 3.3 / 899.9 ms / 900 ms / 8 / 818 ms / 98.2 MB | 60.1 / 16.8 ms / 16.8 ms / 0 / pominięty skan brył / 82.4 MB |
| Stare Miasto z16 | 60.0 / 16.8 ms / 16.8 ms / 0 / 273.1 ms / 98.2 MB | 59.6 / 16.8 ms / 50 ms / 0 / 204.0 ms / 82.4 MB |
| Zielony korytarz z15.2 | 60.0 / 16.8 ms / 16.8 ms / 0 / 558.6 ms / 98.2 MB | 59.2 / 16.8 ms / 50 ms / 0 / 447.1 ms / 82.4 MB |

Przy oddalonym widoku skan **pochodnych brył** jest pomijany poniżej progu zoom; bazowa mapa i jej obrysy OSM pozostają widoczne. W bliskich ujęciach koszt skanu zmalał o około 25% i 20%. Pomiar ma charakter porównawczy w headless Chromium; systemowa zmienność i różnice obciążenia nie pozwalają przenosić wyniku na sprzęt użytkownika bez lokalnego benchmarku. Dane źródłowe: [baseline-2.10.2-repeat.json](artifacts/alpha-2.10.3-visual-fidelity/baseline-2.10.2-repeat.json), [candidate-2.10.3-code-commit.json](artifacts/alpha-2.10.3-visual-fidelity/candidate-2.10.3-code-commit.json).

## Walidacja

- `npm ci`: PASS, 101 pakietów; brak podatności w instalacji. npm zgłosił oczekujące zatwierdzenie skryptu instalacyjnego `esbuild`; build MapLibre mimo tego zakończył się powodzeniem.
- `npm test`: **345/345 PASS**.
- `npm run test:browser`: **65/65 PASS**, pełna przeglądarkowa regresja.
- Skupione testy MapLibre: **5/5 PASS**; dedykowany real-campaign proof po zmianie wersji: **1/1 PASS**.
- `npm run build:maplibre`: PASS.
- `npm run audit:all`: zero podatności.
- `npm run audit:production`: zero podatności.
- `git diff --check`: PASS.
- `npm run verify:osm:live`: **16/16** prawdziwych kafelków HTTP 200, bez błędów strony.
- WebGL w kandydacie: aktywny; fallback Leaflet i przełączanie workspace objęte pełnym suite Playwright.
- GitHub Actions dla `d151fb5…`: **6/6 SUCCESS** — browser-test, Node 18/20/22, container-health i security-audit.

Pełny suite obejmuje desktop/mobile, m.in. 1920×1080, 1366×768, 1280×720, 390×844 i 360×800. Emulacja Playwright nie jest testem fizycznego telefonu.

## Zakres statusu

**Ukończone:** optymalizacja skanu budynków i odświeżania danych; prawdziwa kampania z linią i pojazdami w Atlas Vector; geometria źródłowa zgodna z zapisem; rzeczywisty OSM z atrybucją; podstawowe pastelowe budynki, zielone poligony i kotwice heritage; testy jednostkowe, e2e, build, audyty i CI.

**Częściowe:** ilustracyjna zabudowa oparta o prawdziwe obrysy; zielone symbole; Wawel jako punkt/etykieta; podobieństwo kompozycji City do REF-01/05; mobilna czytelność gęstych etykiet.

**Niewdrożone:** dedykowane, rozpoznawalne zasoby Wawelu/Sukiennic/Bazyliki; dachy i fasady z autorskimi detalami; rzeczywisty rejestr/granice ochrony konserwatorskiej; pełna ilustracja ulic, parków i pojazdów zgodna z referencjami; warstwa zabudowy rozwijanej w kampanii. Te elementy wymagają osobno licencjonowanych zasobów lub wiarygodnych danych i odbioru artystycznego.

## Stan lokalny i ograniczenia

Kandydat działa pod `http://127.0.0.1:3119/`, nasłuchuje tylko na loopback; `/health` zwraca wersję i dokładny commit `d151fb5373516fccdd688852fc61e2f95eaceb70`. Istniejąca instancja 2.10.2 na `127.0.0.1:3118` pozostała uruchomiona. Nie wykonano integracji, tagowania ani wdrożenia.

Ograniczenia: wizualna zgodność wymaga dalszych iteracji i zatwierdzenia właściciela; wysokości budynków są tylko ilustracyjne; punkty heritage nie wyznaczają obszarów prawnej ochrony; mobilny kadr centrum może mieć kolizje etykiet; realny OSM zależy od publicznej usługi kafelkowej. Fundament III nie był rozpoczynany.

**Rekomendacja:** zaakceptować 2.10.3 jako mierzalny krok w stabilności i wydajności renderera oraz poprawny proof integracji z kampanią. Pierwszym kolejnym zadaniem wizualnym powinny być licencjonowane, proporcjonalne landmarki Starego Miasta i zagęszczenie/priorytety etykiet w mobile; wymaga to odrębnego zakresu i odbioru, nie zamyka jeszcze docelowego Atlas City.
