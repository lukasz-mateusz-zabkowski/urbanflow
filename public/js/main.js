import { getCity, loadStops } from './cities.js?v=11';
import { UrbanFlowGame } from './game.js?v=15';
import { GameMap } from './map.js?v=22';
import { UI, confirmAction } from './ui.js?v=25';
import { TRANSPORT_TYPES } from './transport.js?v=10';
import { SIMULATION } from './simulation.js?v=10';
import { applyAtlasTheme, loadAtlasTheme } from './theme.js?v=11';
import { loadGame, saveGame, clearSave, SAVE_KEY, SAVE_VERSION } from './storage.js?v=15';
import { loadRoutingGraph } from './routing.js?v=15';
import { CAMPAIGN_CHALLENGES, getCampaignChallenge } from './campaign-challenges.js?v=1';

let game, gameMap, ui, timer, removeStarterRoutes;
let storage, storageWarningShown = false;
let saveExportedForReplacement = false;
const gameplayTechnicalErrors = { scriptErrors: 0, unhandledRejections: 0 };
window.addEventListener('error', event => { if (event instanceof ErrorEvent && event.error) gameplayTechnicalErrors.scriptErrors += 1; });
window.addEventListener('unhandledrejection', () => { gameplayTechnicalErrors.unhandledRejections += 1; });
try { storage = window.localStorage; } catch { /* Private mode can refuse storage entirely. */ }
const city = getCity('krakow');
applyAtlasTheme(loadAtlasTheme());
await loadStops(city);
let appVersion = 'unknown';
let appCommit = '';
let alphaTestMode = false;
try {
  const healthResponse = await fetch('/health', { cache: 'no-store' });
  if (healthResponse.ok) {
    const health = await healthResponse.json();
    if (typeof health.version === 'string') appVersion = health.version;
    if (typeof health.commit === 'string') appCommit = health.commit;
    alphaTestMode = health.environment === 'alpha-test';
  }
} catch { /* A static preview may not provide the optional server health route. */ }
const cityScreen = document.getElementById('cityScreen');
const gameElement = document.getElementById('game');
const initial = loadGame(storage, city);

function persist() {
  if (!game) return;
  const result = saveGame(storage, game.state, city.id);
  const status = document.getElementById('saveStatus');
  status.textContent = result.ok ? '✓ Zapisano na tym urządzeniu' : '⚠ Zapis niedostępny';
  status.classList.toggle('negative', !result.ok);
  if (!result.ok && !storageWarningShown && ui) { ui.toast(result.message, 'warn'); storageWarningShown = true; }
}

function renderCityScreen(error = null) {
  const grid = document.getElementById('cityGrid');
  const hasSaveToProtect = Boolean(game || initial.state || initial.error);
  const choices = [
    { id: 'classic', name: 'Kampania Kraków', difficulty: 'Klasyczna', description: 'Pełna kampania samouczkowa: od pierwszej linii do połączeń metropolitalnych.', start: 'Losowa miejscowość · standardowy budżet i flota.', goals: '8 celów · bez limitu czasu' },
    ...CAMPAIGN_CHALLENGES.map(item => ({ id: item.id, name: item.name, difficulty: item.difficulty, description: item.description,
      start: `${item.startingBudget.toLocaleString('pl-PL')} zł · ${item.startingBusFleet} autobusów · start: ${item.startScenarioId}`,
      goals: `${item.objectives.length} cele · ${item.deadlineWeeks} tyg.` }))
  ];
  grid.innerHTML = `${game ? '<button class="city-card resume-card" id="startKrakow" type="button"><span class="city-number">↩</span><span><strong>Wznów obecną kampanię</strong><small>Dotychczasowy zapis pozostaje aktywny.</small></span><i>Wróć do gry →</i></button>' : ''}
    ${hasSaveToProtect ? '<div class="save-protection"><p>Przed rozpoczęciem nowej kampanii wyeksportuj aktywny zapis. UrbanFlow utrzymuje jeden lokalny slot kampanii.</p><button id="exportCampaignSave" class="secondary-button" type="button">Pobierz kopię zapisu</button></div>' : ''}
    <div class="campaign-choice-grid">${choices.map((choice, index) => `<article class="campaign-choice"><div><span class="campaign-choice-index">${String(index + 1).padStart(2, '0')}</span><span class="campaign-difficulty">${choice.difficulty}</span></div><h2>${choice.name}</h2><p>${choice.description}</p><small>${choice.start}</small><small>${choice.goals}</small><button class="${index === 0 ? 'secondary-button' : 'primary-button'}" ${choice.id === 'classic' && !game ? 'id="startKrakow"' : ''} data-start-campaign="${choice.id}" type="button" ${hasSaveToProtect ? 'disabled' : ''}>Rozpocznij kampanię</button></article>`).join('')}</div>`;
  const buildBadge = document.getElementById('buildBadge');
  buildBadge.classList.toggle('is-hidden', !alphaTestMode);
  buildBadge.textContent = alphaTestMode ? `ALPHA TEST · ${appVersion}${appCommit ? ` · ${appCommit.slice(0, 12)}` : ''}` : '';
  document.getElementById('playtestGuideButton').hidden = !alphaTestMode;
  document.getElementById('playtestGuideFeedback').hidden = !game;
  document.getElementById('playtestBuildInfo').textContent = alphaTestMode
    ? `Wersja ${appVersion}${appCommit ? ` · commit ${appCommit}` : ''}. Stan gry i raport pozostają lokalne; nic nie jest wysyłane.`
    : 'Informacje o prywatnym teście.';
  document.querySelector('.resume-card')?.addEventListener('click', () => {
    cityScreen.classList.add('is-hidden'); gameElement.classList.remove('is-hidden');
    gameMap.setVisible(true); gameMap.invalidate(); ui.render();
    window.dispatchEvent(new Event('urbanflow:campaign-ready'));
  });
  document.getElementById('exportCampaignSave')?.addEventListener('click', () => {
    try {
      const raw = game ? JSON.stringify({ version: SAVE_VERSION, cityId: city.id, savedAt: Date.now(), state: game.state }) : storage?.getItem(SAVE_KEY);
      if (!raw) throw new Error('Brak danych zapisu do wyeksportowania.');
      const href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = href; link.download = 'urbanflow-campaign-backup.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      saveExportedForReplacement = true;
      grid.querySelectorAll('[data-start-campaign]').forEach(button => { button.disabled = false; });
      grid.querySelector('.save-protection p').textContent = 'Kopia została pobrana. Możesz rozpocząć kampanię; dotychczasowy slot zostanie zastąpiony.';
    } catch (exportError) { window.alert(exportError.message); }
  });
  grid.querySelectorAll('[data-start-campaign]').forEach(button => button.addEventListener('click', () => startSelectedCampaign(button.dataset.startCampaign, error)));
  if (error) { const warning = document.createElement('p'); warning.className = 'city-description'; warning.textContent = error; grid.append(warning); }
}

async function startSelectedCampaign(id, error = null) {
  const hasSaveToProtect = Boolean(game || initial.state || initial.error);
  if (hasSaveToProtect && !saveExportedForReplacement) { window.alert('Najpierw pobierz kopię dotychczasowego zapisu.'); return; }
  if (hasSaveToProtect && !await confirmAction('Rozpoczęcie nowej kampanii zastąpi jedyny lokalny slot. Kopia zapisu została pobrana. Kontynuować?', 'Zastąp kampanię')) return;
  if (error && !hasSaveToProtect && !await confirmAction('Poprzedni zapis jest nieprawidłowy. Rozpocząć nową kampanię? Oryginalne dane pozostaną dostępne do odzyskania.', 'Rozpocznij')) return;
  if (hasSaveToProtect) {
    const result = clearSave(storage);
    if (!result.ok && storage) { window.alert(result.message); return; }
  }
  saveExportedForReplacement = false;
  startCity(null, id === 'classic' ? null : id);
}
async function startCity(savedState = null, challengeId = null) {
  if (!window.L) { window.alert('Nie udało się uruchomić lokalnej biblioteki mapy. Odśwież stronę.'); return; }
  let routingError = null;
  const routingStatus = document.createElement('p'); routingStatus.className = 'city-description';
  routingStatus.textContent = 'Ładowanie lokalnego grafu ulic Krakowa…'; document.getElementById('cityGrid').append(routingStatus);
  try { await loadRoutingGraph(city.id); } catch (error) { routingError = error; }
  routingStatus.remove();
  clearInterval(timer); ui?.destroy(); removeStarterRoutes?.(); gameMap?.destroy();
  ui = null; storageWarningShown = false;
  cityScreen.classList.add('is-hidden'); gameElement.classList.remove('is-hidden');
  game = new UrbanFlowGame(city, {
    challengeId,
    onSave: persist,
    onChange: () => ui?.render(),
    onLineCreated: line => {
      removeStarterRoutes?.();
      ui?.event(`Uruchomiono ${line.name}. Wpływy pojawią się po dotarciu pasażerów do celu.`);
      ui?.toast(`Linia ${line.name} działa.`, 'celebrate');
    },
    onUnlock: type => { ui?.event(`Odblokowano: ${TRANSPORT_TYPES[type].name}.`); ui?.toast(`Nowy transport: ${TRANSPORT_TYPES[type].name}`, 'celebrate'); },
    onAirportUnlocked: () => { ui?.event('Balice są dostępne. Doprowadź kolej lub metro do lotniska.'); ui?.toast('Lotnisko czeka na połączenie.', 'celebrate'); },
    onStopsRevealed: stops => {
      const names = stops.slice(0, 3).map(s => s.name).join(', ');
      ui?.event(`Nowe przystanki na mapie: ${stops.length} (${names}${stops.length > 3 ? '…' : ''}).`);
      ui?.toast(`Odkryto ${stops.length} nowych przystanków`, 'celebrate');
    },
    onCityEvent: event => ui?.event(`${event.title}: ${event.message}`),
    onCityEventPlanned: event => ui?.event(`Zapowiedź: ${event.title}. ${event.message}`),
    onStressPhase: (phase, index, count) => ui?.toast(`Test ${index}/${count}: ${phase.title}`, 'celebrate'),
    onTick: result => {
      if (game.state.budget < 0) ui?.event('Ujemny budżet! Zmniejsz koszty. Zadłużenie 50 000 zł oznacza bankructwo.');
      else if (game.state.satisfaction < 25) ui?.event(`Kryzys zadowolenia: ${game.state.lowQualityMinutes}/360 min. Połącz oczekujących pasażerów.`);
      else if (result.overcrowded.length && game.state.elapsedMinutes % 60 === 0) ui?.event(`Przeciążone przystanki: ${result.overcrowded.length}. Sprawdź kolejki i częstotliwości linii.`);
    }
  }, savedState);
  const routeRefresh = routingError ? { updated: [], unavailable: [] } : game.refreshRoutesFromGraph('bus');
  gameMap = new GameMap('map', id => { game.selectNode(id); ui?.selectPlace(id); }, id => {
    ui.selectedLineId = id; ui.renderNetwork(); gameMap.highlightLine(id); ui.openPanel();
    document.getElementById('lineDetail').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, (lineId, segmentIndex, stopId) => {
    ui.selectedLineId = lineId; gameMap.highlightLine(lineId);
    const result = game.stageStopInsertion(lineId, segmentIndex, stopId);
    if (!result.ok) { ui.toast(result.message, 'warn'); return; }
    ui.openPanel();
    if (result.preview?.ok) ui.toast(`Przystanek wstawiony do podglądu. Koszt przebudowy: ${Math.round(result.preview.cost).toLocaleString('pl-PL')} zł.`, 'warn');
    else ui.toast(result.preview?.message || 'Podgląd trasy wymaga sprawdzenia.', 'warn');
    document.getElementById('buildSection').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  gameMap.setTramControlHandlers({
    move: (index, latlng) => game.moveTramControlPoint(index, latlng.lat, latlng.lng),
    select: index => game.selectTramControlPoint(index),
    remove: index => game.removeTramControlPoint(index),
    cancel: () => game.events.onChange?.()
  });
  gameMap.setMapClickHandler(latlng => {
    if (game.state.selectedType !== 'tram' || game.state.tramBuildMode !== 'manual') return;
    const result = game.addTramControlPoint(latlng.lat, latlng.lng);
    if (!result.ok) ui?.toast(result.message, 'warn');
  });
  gameMap.loadCity(city);
  ui = new UI(game, gameMap, { appVersion, appCommit, alphaTestMode, technicalErrors: () => ({ ...gameplayTechnicalErrors }), onNewGame: () => {
    game.setPaused(true); gameMap.setVisible(false); gameElement.classList.add('is-hidden'); cityScreen.classList.remove('is-hidden');
    saveExportedForReplacement = false; renderCityScreen();
  } });
  if (routingError) ui.toast(`Graf ulic jest niedostępny. Nowe trasy są zablokowane: ${routingError.message}`, 'warn');
  else if (routeRefresh.unavailable.length) ui.toast(`${routeRefresh.unavailable.length} zapisanych linii nie ma połączenia w grafie OSM; zachowano ich dotychczasową geometrię.`, 'warn');
  const challengeDefinition = getCampaignChallenge(game.state.campaign.challenge?.id);
  document.getElementById('objectiveTitle').textContent = challengeDefinition?.name || `${game.startScenario.name} → ${game.pointName(game.startScenario.localHubId)}`;
  document.getElementById('objectiveCopy').textContent = challengeDefinition?.description || 'Zbuduj pierwszą linię dowozową. Trasa na mapie prowadzi po lokalnym korytarzu drogowym.';
  const selectStarter = id => { const result = game.selectStarterRoute(id); if (!result.ok) ui.toast(result.message, 'warn'); return result; };
  ui.renderStarterRoutes(selectStarter);
  if (!game.state.lines.length && game.state.elapsedMinutes === 0) removeStarterRoutes = gameMap.showStarterRoutes({ ...city, starterRoutes: game.starterRoutes }, id => { selectStarter(id); ui.openPanel(); ui.scrollToBuild(); });
  else removeStarterRoutes = null;
  document.getElementById('mapLegend').innerHTML = Object.values(TRANSPORT_TYPES).map(type => `<span><i style="background:${type.color}"></i>${type.name}</span>`).join('');
  ui.render(); gameMap.invalidate(); persist();
  if (savedState) ui.event('Wczytano zapis kampanii. Czas nie upływa, gdy karta jest ukryta.');
  timer = setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]') && !gameElement.classList.contains('is-hidden')) game.tick(); }, SIMULATION.realTickMs);
  window.dispatchEvent(new Event('urbanflow:campaign-ready'));
}

document.getElementById('backToCities').addEventListener('click', () => {
  game.setPaused(true); gameMap.setVisible(false); ui.closePanel();
  gameElement.classList.add('is-hidden'); cityScreen.classList.remove('is-hidden'); renderCityScreen();
});
document.getElementById('playtestGuideButton').addEventListener('click', () => document.getElementById('playtestGuideDialog').showModal());
document.getElementById('playtestGuideClose').addEventListener('click', () => document.getElementById('playtestGuideDialog').close());
document.getElementById('playtestGuideCloseAction').addEventListener('click', () => document.getElementById('playtestGuideDialog').close());
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
window.addEventListener('pagehide', persist);
renderCityScreen(initial.error);
if (initial.state) await startCity(initial.state);

const rendererDevTools = document.getElementById('atlasRendererDevTools');
const rendererToggle = document.getElementById('atlasRendererToggle');
const rendererStatus = document.getElementById('atlasRendererStatus');
if (rendererDevTools && rendererToggle && rendererStatus) {
  rendererDevTools.hidden = true;
  const refreshRendererControls = () => {
    const active = Boolean(gameMap?.mapLibrePreviewActive);
    const campaignActive = Boolean(gameMap && !gameElement.classList.contains('is-hidden'));
    rendererDevTools.hidden = !campaignActive;
    const cityToolRail = document.getElementById('atlasCityToolRail');
    if (cityToolRail) cityToolRail.hidden = !active;
    rendererToggle.setAttribute('aria-pressed', String(active));
    rendererToggle.textContent = active ? 'Mapa: Atlas Vector' : 'Mapa: Leaflet';
    rendererToggle.disabled = !campaignActive;
  };
  window.addEventListener('urbanflow:campaign-ready', refreshRendererControls);
  window.addEventListener('urbanflow:atlas-view-change', refreshRendererControls);
  window.addEventListener('urbanflow:atlas-perspective-change', refreshRendererControls);
  rendererToggle.addEventListener('click', async () => {
    if (!gameMap || rendererToggle.disabled) return;
    if (gameMap.mapLibrePreviewActive) {
      gameMap.disableMapLibrePreview();
      rendererStatus.textContent = 'Leaflet przywrócony; kamera i zaznaczenie linii zachowane.';
      refreshRendererControls();
      return;
    }
    rendererToggle.disabled = true;
    rendererStatus.textContent = 'Ładowanie lokalnego wektorowego podkładu Krakowa…';
    try {
      const { MapLibreAtlasCityAdapter } = await import('/vendor/atlas-maplibre.js?v=2106');
      const adapter = new MapLibreAtlasCityAdapter({
        pmtilesUrl: new URL('/data/atlas-city/krakow-shortbread.pmtiles', location.origin).href,
        onLineSelect: id => { ui.selectedLineId = id; gameMap.highlightLine(id); ui.renderNetwork(); ui.openPanel(); },
        onStopSelect: id => gameMap.onPointClick?.(id),
        onMapClick: latlng => gameMap.onMapClick?.(latlng),
        onRouteWaypointDrop: (lineId, segmentIndex, latlng) => {
          const result = game.stageRouteWaypoint(lineId, segmentIndex, latlng.lat, latlng.lng);
          if (!result.ok) { ui?.toast(result.message, 'warn'); return; }
          ui.selectedLineId = lineId; gameMap.highlightLine(lineId); ui.renderNetwork();
          if (result.preview?.ok) ui.toast(`Podgląd przebiegu po wskazanej drodze: ${result.preview.distanceKm.toFixed(2)} km · ${result.preview.metrics.travelMinutes.toFixed(1)} min · koszt ${Math.round(result.preview.cost).toLocaleString('pl-PL')} zł. Zapisz dopiero po sprawdzeniu.`, 'warn');
          else ui.toast(result.preview?.message || result.preview?.routeDetails?.reason || 'Nie można połączyć trasy przez wskazaną drogę.', 'warn');
        },
        onLandmarkSelect: landmark => ui.toast(`${landmark.name} · ilustracyjny punkt odniesienia; położenie obiektu pochodzi z rejestru źródeł.`),
        onFallback: error => {
          gameMap.disableMapLibrePreview(); refreshRendererControls();
          rendererStatus.textContent = `Przywrócono Leaflet: ${error.message}`;
        }
      });
      window.__urbanflowAtlasVector = adapter;
      const active = gameMap.enableMapLibrePreview(adapter);
      if (!active) throw new Error('Nie można włączyć mapy wektorowej dla tej kampanii.');
      rendererStatus.textContent = 'OSM lokalnie · kampania bez zmian.';
      refreshRendererControls();
    } catch (error) {
      rendererStatus.textContent = `Nie udało się uruchomić Atlas Vector; Leaflet pozostał aktywny: ${error.message}`;
      refreshRendererControls();
    }
  });
  refreshRendererControls();
}
