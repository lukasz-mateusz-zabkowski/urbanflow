import { formatMoney } from './economy.js?v=10';
import { TRANSPORT_TYPES, eligibleCounts, lineCost, unlockedTypes, lineMetrics } from './transport.js?v=10';
import { totalWaiting, diagnoseTransitRelation } from './passengers.js?v=11';
import { calendarAt, gameClock, demandMultiplier } from './simulation.js?v=10';
import { campaignObjectives } from './campaign.js?v=12';
import { getCampaignChallenge } from './campaign-challenges.js?v=1';
import { diagnosticSnapshot, networkProblems, FAILURE_LABELS } from './analytics.js?v=12';
import { activeCityEvents, upcomingCityEvents, describeEventImpact } from './city-events.js?v=10';
import { fleetSnapshot } from './fleet.js?v=10';
import { latentDemand } from './demand.js?v=10';
import { describePlace } from './place-profiles.js?v=10';
import { clampPanelWidth, DEFAULT_PANEL_WIDTH, loadPanelWidth, savePanelWidth } from './ui-preferences.js?v=10';
import { createFeedbackReport, feedbackJson } from './feedback.js?v=14';
import { TIMETABLE_PROFILES, SERVICE_DAY_TYPES, SERVICE_DAY_LABELS, formatTimetableTime, periodAt, timetableForDay } from './timetable.js?v=10';
import { mobilitySnapshot } from './mobility.js?v=11';
import { cityEvolutionSnapshot } from './city-evolution.js?v=3';
import { LAND_USE_TYPES, landUseDominantUse, landUseDirection, landUseLabel } from './land-use.js?v=1';
import { INVESTMENT_CATALOG } from './investments.js?v=1';
import { contextualHints, getOnboardingStep, onboardingProgress, onboardingStatus } from './onboarding.js?v=1';
import { ATLAS_VIEWS, filterAndSortLines, loadAtlasPreferences, regionalNetworkSummary, saveAtlasPreferences } from './atlas.js?v=2';

const ATLAS_VIEW_ICONS = Object.freeze({
  transport: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18 9 6l6 12 5-12M4 18h16M9 6h11"/><circle cx="4" cy="18" r="1.5"/><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="18" r="1.5"/><circle cx="20" cy="6" r="1.5"/></svg>',
  planning: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 10 5h4l5 14M7 14h10M4 19h16"/><circle cx="10" cy="5" r="1.5"/><circle cx="19" cy="19" r="1.5"/></svg>',
  passengers: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="7" r="3"/><circle cx="17" cy="8" r="2.5"/><path d="M2.5 19a5.5 5.5 0 0 1 11 0M14 14a4.5 4.5 0 0 1 7.5 5"/></svg>',
  development: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V9l5-3v14M9 20V4l6 3v13M15 20v-9l5-3v12M2 20h20M6 12h1m5-4h1m-1 4h1m5 1h1"/></svg>',
  operations: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18a8 8 0 1 1 16 0M12 12l5-4M7 18h10"/><circle cx="12" cy="12" r="1.5"/></svg>'
});
import { applyOperationalDecisionSafely, compareOperationalDecision, fleetManagementSnapshot, operationalDecisionFingerprint } from './operations.js?v=2';
import { financeForecast, financeGoals, financeHistory, financeSnapshot, plannedFinancialCommitments } from './finance.js?v=1';
import { appendSessionDecision, buildGameplayDecisionJournal, buildGameplaySessionReport } from './gameplay-insights.js?v=2';
import { planningStudioSnapshot } from './atlas-studio.js?v=1';
import { applyAtlasTheme, loadAtlasTheme, saveAtlasTheme } from './theme.js?v=11';
import { SAVE_VERSION } from './storage.js?v=15';

export function downloadJsonFile(value, filename, { documentObject = globalThis.document, urlApi = globalThis.URL, BlobClass = globalThis.Blob } = {}) {
  let objectUrl = '';
  try {
    const blob = new BlobClass([typeof value === 'string' ? value : JSON.stringify(value, null, 2)], { type: 'application/json' });
    objectUrl = urlApi.createObjectURL(blob);
    const link = documentObject.createElement('a');
    link.href = objectUrl; link.download = filename; link.hidden = true;
    documentObject.body.append(link); link.click(); link.remove();
    setTimeout(() => { try { urlApi.revokeObjectURL(objectUrl); } catch { /* Browser cleanup is best effort. */ } }, 1000);
    return { ok: true };
  } catch {
    if (objectUrl) { try { urlApi.revokeObjectURL(objectUrl); } catch { /* Keep export failure non-fatal. */ } }
    return { ok: false, message: 'Nie udało się pobrać pliku. Skopiuj widoczny JSON albo spróbuj ponownie.' };
  }
}

const $ = selector => document.querySelector(selector);
const formatNumber = value => new Intl.NumberFormat('pl-PL').format(Math.round(Number(value) || 0));
const decimal = value => new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 }).format(Number(value) || 0);
const money = value => formatMoney(Number(value) || 0);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const shortNames = { bus: 'Autobus', tram: 'Tramwaj', metro: 'Metro', suburban: 'Kolej agl.', intercity: 'Kolej IC' };
const finite = value => Number.isFinite(Number(value)) ? Number(value) : 0;

export function confirmAction(message, label = 'Potwierdź') {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'summary-dialog confirm-dialog';
    dialog.setAttribute('aria-labelledby', 'confirmTitle');
    dialog.innerHTML = '<h2 id="confirmTitle">Potwierdzenie</h2><p></p><div class="confirm-actions"><button type="button" class="secondary-button">Anuluj</button><button type="button" class="primary-button"></button></div>';
    dialog.querySelector('p').textContent = message;
    const [cancel, confirm] = dialog.querySelectorAll('button');
    confirm.textContent = label;
    let accepted = false;
    cancel.addEventListener('click', () => dialog.close());
    confirm.addEventListener('click', () => { accepted = true; dialog.close(); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(accepted); }, { once: true });
    document.body.append(dialog); dialog.showModal(); cancel.focus();
  });
}

export class UI {
  constructor(game, map, { onNewGame = () => {}, appVersion = 'unknown', appCommit = '', alphaTestMode = false, technicalErrors = () => ({}) } = {}) {
    this.game = game;
    this.map = map;
    this.onNewGame = onNewGame;
    this.appVersion = appVersion;
    this.appCommit = appCommit;
    this.alphaTestMode = alphaTestMode;
    this.technicalErrors = technicalErrors;
    this.sessionStartedAt = performance.now();
    this.sessionDecisions = [];
    this.dismissedHints = new Set();
    this.activeHintId = null;
    this.selectedLineId = null;
    this.routeEditingActive = false;
    this.routeEditSegmentIndex = 0;
    this.selectedServiceDayType = null;
    this.abortController = new AbortController();
    this.timers = new Set();
    this.previousGoals = null;
    this.summaryShown = false;
    this.detailLineId = null;
    this.selectedPlaceId = null;
    this.selectedEvolutionDistrict = null;
    this.selectedComparisonDistrict = null;
    this.selectedLandUseDistrict = null;
    this.selectedInvestmentDistrict = null;
    this.opsDecisionPreviewed = false;
    this.opsDecisionPreviewFingerprint = null;
    this.opsDecisionLineId = null;
    this.activeWorkspaceLayout = null;
    this.activeWorkspaceView = null;
    this.analyticsModesSignature = '';
    this.atlasPreferences = { view: 'transport', lineFilter: 'all', lineSort: 'load', perspective: 'city', analyticsMode: 'off' };
    this.panelStorage = null;
    try { this.panelStorage = window.localStorage; this.atlasPreferences = loadAtlasPreferences(this.panelStorage); } catch { /* Preferences are optional. */ }
    this.map.setAnalyticsMode?.(this.atlasPreferences.analyticsMode);
    const themeControl = $('#atlasThemeSelect');
    const theme = loadAtlasTheme(this.panelStorage);
    if (themeControl) themeControl.value = theme;
    this.map.setAtlasTheme?.(theme);
    const perspectiveControl = $('#atlasPerspectiveSelect');
    if (perspectiveControl) perspectiveControl.value = this.atlasPreferences.perspective;
    document.documentElement.dataset.atlasPerspective = this.atlasPreferences.perspective;
    const hasRouteDraft = Boolean(game.state.editingLineId)
      || (game.state.selectedNodes?.length || 0) >= 2
      || (game.state.tramControlPoints?.length || 0) > 0;
    if (hasRouteDraft && this.atlasPreferences.view !== 'planning') {
      this.atlasPreferences = saveAtlasPreferences({ ...this.atlasPreferences, view: 'planning' }, this.panelStorage);
    }
    this.setupPanelWidth();
    this.setupTutorialPreviewTracking();
    this.bind();
  }

  setupTutorialPreviewTracking() {
    const target = $('#lineDecisionSummary');
    if (!target || typeof IntersectionObserver !== 'function') return;
    this.tutorialPreviewObserver = new IntersectionObserver(entries => {
      const entry = entries[0];
      if (!entry?.isIntersecting || entry.intersectionRatio < 0.5 || target.hidden
        || this.game.state.status !== 'playing' || this.game.state.selectedNodes.length < 2) return;
      const preview = this.game.previewLine();
      if (preview.ok && this.game.markTutorialAction('costPreview').ok) this.renderTutorial();
    }, { threshold: [0.5] });
    this.tutorialPreviewObserver.observe(target);
  }

  bind() {
    const signal = this.abortController.signal;
    window.addEventListener('urbanflow:select-land-use', event => {
      this.selectedLandUseDistrict = event.detail?.id || null;
      this.renderLandUsePanel(this.game.visiblePoints());
    }, { signal });
    window.addEventListener('urbanflow:select-city-evolution', event => {
      this.selectedEvolutionDistrict = event.detail?.id || null;
      this.renderCityEvolutionPanel(this.game.visiblePoints());
    }, { signal });
    window.addEventListener('urbanflow:select-investment-area', event => {
      this.selectedInvestmentDistrict = event.detail?.id || null;
      this.renderInvestmentsPanel(this.game.visiblePoints());
    }, { signal });
    document.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      const { action, line, index, type, route } = button.dataset;
      if (route) {
        const result = this.onStarterSelect ? this.onStarterSelect(route) : this.game.selectStarterRoute(route);
        if (result?.ok === false) this.toast(result.message, 'warn');
        else { this.setAtlasView('planning'); this.openPanel(); this.scrollToBuild(); }
        return;
      }
      if (button.id === 'opsDecisionPreviewButton') {
        this.opsDecisionPreviewed = true;
        this.opsDecisionPreviewFingerprint = operationalDecisionFingerprint(this.game.state, $('#opsDecisionLine').value, this.operationalProposal());
        this.renderOperationsDashboard();
        return;
      }
      if (button.id === 'opsDecisionCancelButton') {
        this.opsDecisionPreviewed = false;
        this.opsDecisionPreviewFingerprint = null;
        this.renderOperationsDashboard();
        return;
      }
      if (button.id === 'opsDecisionApplyButton') {
        await this.applyOperationalDecision();
        return;
      }
      if (button.dataset.tramMode) {
        const mode = button.dataset.tramMode;
        if (mode === 'existing') {
          if (this.game.state.tramInfrastructure?.segments?.length) {
            this.checkResult(this.game.setTramBuildMode(mode)); return;
          }
          button.disabled = true;
          loadRoutingGraph(this.game.city.id, 'tram').then(() => {
            this.checkResult(this.game.setTramBuildMode(mode)); this.render();
          }).catch(error => this.toast(`Nie można załadować lokalnego grafu torowisk OSM: ${error.message}`, 'warn'))
            .finally(() => { button.disabled = false; });
        } else this.checkResult(this.game.setTramBuildMode(mode));
        return;
      }
      if (action === 'clear-tram-controls') { this.checkResult(this.game.clearTramControlPoints()); return; }
      if (action === 'undo-tram-control') { this.checkResult(this.game.undoTramControlEdit()); return; }
      if (action === 'redo-tram-control') { this.checkResult(this.game.redoTramControlEdit()); return; }
      if (action === 'remove-tram-control') { this.checkResult(this.game.removeTramControlPoint()); return; }
      if (action === 'restore-tram-controls') { this.checkResult(this.game.restoreTramControlPoints()); return; }
      if (type) {
        this.checkResult(this.game.setTransport(type));
        return;
      }
      if (action === 'analytics-mode') { this.setAnalyticsModeFromControl(button.dataset.mode); return; }
      if (action === 'atlas-view' || action === 'atlas-rail-view') { this.setAtlasView(button.dataset.view); return; }
      if (action === 'regional-center') { this.map.focusRegional(); return; }
      if (action === 'regional-select') {
        this.selectPlace(button.dataset.point);
        this.map.focusRegional(button.dataset.point);
        return;
      }
      if (action === 'regional-plan') {
        this.setAtlasView('planning');
        this.map.focusRegional(button.dataset.point);
        this.openPanel();
        this.toast('Obszar wycentrowany. Wybierz przystanki na mapie; sama zmiana perspektywy nie zmienia kampanii.');
        return;
      }
      if (action === 'studio-tool') { this.openStudioTool(button.dataset.studioTool); return; }
      if (action === 'living-city-plan') {
        this.setAtlasView('planning');
        this.openPanel(); this.scrollToBuild();
        return;
      }
      if (action === 'finance-plan-line') {
        this.setAtlasView('planning');
        this.openPanel(); this.scrollToBuild();
        return;
      }
      if (action === 'finance-open-investments') {
        this.setAnalyticsModeFromControl('investments');
        this.openPanel();
        $('#investmentCatalog')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return;
      }
      if (action === 'plan-investment') {
        const result = this.game.planInvestment(this.selectedInvestmentDistrict, button.dataset.investmentType);
        if (this.checkResult(result)) {
          const project = result.project || this.game.state.investments.projects.at(-1);
          const districtName = this.game.state.cityEvolution.districts[project?.districtId]?.name || project?.districtId;
          this.recordSessionDecision({ type: 'investment', atMinute: this.game.state.elapsedMinutes,
            subjectId: project?.districtId, plannedCost: project?.cost,
            summary: `Zaplanowano ${INVESTMENT_CATALOG[project?.type]?.label || 'inwestycję'} w ${districtName || 'obszar'}; środki nie zostały pobrane.` });
          this.toast('Projekt zaplanowano. Zatwierdź go po sprawdzeniu kosztu i warunków.');
        }
        return;
      }
      if (action === 'approve-investment') {
        const project = this.game.state.investments.projects.find(item => item.id === button.dataset.project);
        if (!project) return;
        const effect = INVESTMENT_CATALOG[project.type];
        const currentBudget = this.game.state.budget;
        const risk = project.type === 'hub'
          ? `Utrzymanie wynosi ${money(effect.weeklyMaintenance)} tygodniowo i pozostaje po usunięciu linii.`
          : `Pojemność rośnie przed rzeczywistym, stopniowym zasiedleniem; projekt zużyje ${effect.reserve} pp. rezerwy.`;
        const confirmed = await confirmAction(`Budżet teraz: ${money(currentBudget)}. Koszt: ${money(project.cost)}. Po decyzji: ${money(currentBudget - project.cost)}. Modelowany rezultat: ${effect.effect} w ${this.game.state.cityEvolution.districts[project.districtId]?.name || project.districtId}; realizacja potrwa ${project.durationWeeks} tyg. ${risk} Możesz anulować projekt później zgodnie z zasadami zwrotu.`, 'Zatwierdź projekt');
        if (!confirmed) return;
        const result = this.game.approveInvestment(button.dataset.project);
        if (this.checkResult(result)) this.toast('Projekt zatwierdzony. Koszt pobrano jeden raz; realizacja postępuje w czasie gry.');
        return;
      }
      if (action === 'cancel-investment') {
        const result = this.game.cancelInvestment(button.dataset.project);
        if (this.checkResult(result)) this.toast(`Projekt anulowano. Zwrot: ${money(result.refund)}.`);
        return;
      }
      if (action === 'diagnose-mobility') { this.renderMobilityRelation(); return; }
      if (action === 'open-line') {
        this.selectedLineId = line;
        this.opsDecisionLineId = line;
        this.renderNetwork();
        this.map.highlightLine?.(line);
        return;
      }
      if (action === 'select-line') {
        this.selectedLineId = line;
        if (this.game.state.carried > 0 && this.selectedLineId) this.game.markTutorialAction('fleetDetails');
        this.renderNetwork();
        this.map.highlightLine?.(this.selectedLineId);
        if (this.selectedLineId) {
          this.openPanel();
          this.later(() => $('#lineDetail').scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
        }
        return;
      }
      if (action === 'stop-up' || action === 'stop-down') {
        this.checkResult(this.game.moveSelectedStop(Number(index), action === 'stop-up' ? -1 : 1));
        return;
      }
      if (action === 'stop-remove') { this.checkResult(this.game.removeSelectedStop(Number(index))); return; }
      if (action === 'open-panel') { this.openPanel(); this.scrollToBuild(); return; }
      if (action === 'pick-on-map') {
        this.closePanel();
        this.toast('Klikaj przystanki w kolejności przejazdu. Podgląd pokaże koszt.');
        return;
      }
      if (action === 'edit-line') {
        this.routeEditingActive = false; this.map.setRouteEditing?.(null, false);
        this.setAtlasView('planning', { updateLayer: false });
        this.checkResult(this.game.beginEditLine(line));
        this.openPanel(); this.scrollToBuild(); return;
      }
      if (action === 'route-edit-toggle') {
        if (!this.map.mapLibrePreviewActive) { this.toast('Włącz Atlas Vector, aby przeciągać przebieg. Tryb edycji nie przełącza mapy automatycznie.', 'warn'); return; }
        if (this.routeEditingActive) {
          this.routeEditingActive = false; this.map.setRouteEditing?.(null, false); this.renderDetails();
          this.toast('Narzędzie „Zmień przebieg” wyłączone.'); return;
        }
        this.setAtlasView('planning', { updateLayer: false });
        const result = this.game.beginEditLine(line);
        if (!this.checkResult(result)) return;
        this.routeEditingActive = this.map.setRouteEditing?.(line, true) || false;
        this.openPanel(); this.render();
        this.toast(this.routeEditingActive ? 'Przeciągnij żółty odcinek trasy na inną drogę. Zmiana pozostaje podglądem do zatwierdzenia.' : 'Atlas Vector jest jeszcze ładowany. Spróbuj ponownie za chwilę.', 'warn');
        return;
      }
      if (action === 'route-waypoint-undo') { this.checkResult(this.game.undoRouteWaypoint()); return; }
      if (action === 'route-waypoint-redo') { this.checkResult(this.game.redoRouteWaypoint()); return; }
      if (action === 'route-waypoint-remove') {
        const segment = Number($('#lineDetail [data-route-edit-segment]').value);
        const waypointIndex = Number(button.dataset.waypointIndex);
        this.checkResult(this.game.removeRouteWaypoint(line, segment, Number.isInteger(waypointIndex) ? waypointIndex : null)); return;
      }
      if (action === 'route-waypoint-restore') {
        const segment = Number($('#lineDetail [data-route-edit-segment]').value);
        this.checkResult(this.game.restoreAutomaticRoute(line, segment)); return;
      }
      if (action === 'insert-stop-line') {
        this.setAtlasView('planning', { updateLayer: false });
        const root = $('#lineDetail');
        const segmentIndex = Number(root.querySelector('[data-edit-segment]').value);
        const stopId = root.querySelector('[data-edit-stop]').value;
        const result = this.game.stageStopInsertion(line, segmentIndex, stopId);
        if (this.checkResult(result)) {
          this.selectedLineId = line;
          this.openPanel(); this.render(); this.scrollToBuild();
          if (result.preview?.ok) this.toast(`Podgląd przebudowy: ${money(result.preview.cost)}. Zatwierdź dopiero po sprawdzeniu trasy.`);
        }
        return;
      }
      if (action === 'delete-line') {
        const item = this.game.state.lines.find(item => item.id === line);
        if (item && await confirmAction(`Usunąć linię ${item.name || line}? Pasażerowie poszukają innych połączeń. Koszt infrastruktury nie podlega zwrotowi.`, 'Usuń linię')) {
          this.checkResult(this.game.deleteLine(line));
          this.selectedLineId = null;
          this.renderNetwork();
        }
        return;
      }
      if (action === 'buy-vehicle') {
        const item = this.game.state.lines.find(candidate => candidate.id === line);
        if (!item) return;
        const cost = TRANSPORT_TYPES[item.type].vehicleCost;
        const clock = gameClock(this.game.state.elapsedMinutes, this.game.state.calendar);
        const metrics = lineMetrics(item, this.game.city, clock.minuteOfDay, { serviceDayType: clock.dayType });
        if (!await confirmAction(`Budżet teraz: ${money(this.game.state.budget)}. Koszt pojazdu: ${money(cost)}. Po decyzji: ${money(this.game.state.budget - cost)}. Jeden dodatkowy pojazd może zwiększyć dostępną flotę linii; obecny rozkład wymaga ${metrics.requiredVehicles} pojazdów.`, 'Kup pojazd')) return;
        const result = this.game.buyVehicle(line);
        if (this.checkResult(result)) {
          this.recordSessionDecision({ type: 'fleet', atMinute: this.game.state.elapsedMinutes, subjectId: line, summary: `Kupiono i przydzielono pojazd do ${item.name || line}.` });
          this.toast('Nowy pojazd dołączył do linii.');
        }
        return;
      }
      if (action === 'purchase-fleet') {
        const vehicleType = button.dataset.vehicleType;
        const cost = TRANSPORT_TYPES[vehicleType]?.vehicleCost || 0;
        if (!await confirmAction(`Budżet teraz: ${money(this.game.state.budget)}. Koszt: ${money(cost)}. Po decyzji: ${money(this.game.state.budget - cost)}. Pojazd trafi do rezerwy; sam zakup nie przypisze go do linii.`, 'Kup do rezerwy')) return;
        const result = this.game.purchaseFleetVehicle(vehicleType);
        if (this.checkResult(result)) {
          this.recordSessionDecision({ type: 'fleet', atMinute: this.game.state.elapsedMinutes, summary: `Kupiono pojazd ${TRANSPORT_TYPES[vehicleType]?.name || vehicleType} do rezerwy.` });
          this.toast('Pojazd trafił do rezerwy.');
        }
        return;
      }
      if (action === 'assign-vehicle' || action === 'unassign-vehicle') {
        const result = action === 'assign-vehicle' ? this.game.assignVehicle(line) : this.game.unassignVehicle(line);
        if (this.checkResult(result)) {
          const lineName = this.game.state.lines.find(item => item.id === line)?.name || line;
          this.recordSessionDecision({ type: 'fleet', atMinute: this.game.state.elapsedMinutes, subjectId: line,
            summary: action === 'assign-vehicle' ? `Przeniesiono pojazd z rezerwy do ${lineName}.` : `Przeniesiono pojazd z ${lineName} do rezerwy.` });
          this.renderNetwork();
        }
        return;
      }
      if (action === 'restore-timetable') { this.checkResult(this.game.restoreTimetable(line)); return; }
      if (action === 'copy-timetable-day') {
        const sourceDay = $('#lineDetail [data-timetable-copy-source]').value;
        const targetDay = $('#lineDetail [data-service-day]').value;
        this.selectedServiceDayType = targetDay;
        this.checkResult(this.game.copyTimetableDay(line, sourceDay, targetDay));
        this.renderDetails();
        return;
      }
      if (action === 'toggle-special-today' || action === 'toggle-special-next') {
        const current = gameClock(this.game.state.elapsedMinutes, this.game.state.calendar);
        const target = action === 'toggle-special-next'
          ? calendarAt(this.game.state.elapsedMinutes + 1440, this.game.state.calendar) : current;
        this.checkResult(this.game.setSpecialDay(target.date, target.dayType !== 'special'));
        if (target.dayType !== 'special') this.selectedServiceDayType = 'special';
        return;
      }
      switch (button.id) {
        case 'createLineButton': {
          const editing = this.game.state.editingLineId;
          const oldIds = new Set(this.game.state.lines.map(line => line.id));
          const result = this.game.createSelectedLine();
          if (this.checkResult(result)) {
            this.routeEditingActive = false; this.map.setRouteEditing?.(null, false);
            this.selectedLineId = editing || this.game.state.lines.find(line => !oldIds.has(line.id))?.id || this.selectedLineId;
            if (editing) this.toast('Przebieg linii zaktualizowany.');
            this.closePanel(); this.renderNetwork();
          }
          break;
        }
        case 'clearSelectionButton': this.routeEditingActive = false; this.map.setRouteEditing?.(null, false); this.game.cancelEdit(); break;
        case 'pauseButton':
          this.game.setPaused(!this.game.state.paused);
          this.event(this.game.state.paused ? 'Pauza. Możesz spokojnie planować sieć.' : 'Miasto znów jest w ruchu.');
          break;
        case 'speedButton': this.game.setSpeed(this.game.state.speed === 1 ? 2 : this.game.state.speed === 2 ? 4 : 1); break;
        case 'toggleGoalsButton': this.game.setPreference('goalsCollapsed', !this.game.state.preferences?.goalsCollapsed); break;
        case 'toggleTutorialButton': this.game.setPreference('tutorialCollapsed', !this.game.state.preferences?.tutorialCollapsed); break;
        case 'tutorialSkip': this.game.setTutorialStatus('skipped'); break;
        case 'tutorialRestart': this.game.setTutorialStatus('active'); break;
        case 'contextHintDismiss':
          if (this.activeHintId) this.dismissedHints.add(this.activeHintId);
          this.renderContextHint();
          break;
        case 'mobilePanelButton': this.openPanel(); break;
        case 'panelClose': case 'panelScrim': this.closePanel(); break;
        case 'panelCollapseButton': this.collapsePanel(); break;
        case 'panelExpandButton': this.expandPanel(); break;
        case 'placeProfileClose': this.selectedPlaceId = null; this.renderPlaceProfile(); break;
        case 'feedbackButton': this.openFeedback(); break;
        case 'feedbackClose': $('#feedbackDialog').close(); break;
        case 'feedbackCopy': this.copyFeedback(); break;
        case 'feedbackDownload': this.downloadFeedback(); break;
        case 'feedbackSessionReport': this.prepareGameplaySessionReport(); break;
        case 'feedbackExportSave': this.downloadCampaignSave(); break;
        case 'playtestGuideGameButton': $('#playtestGuideDialog').showModal(); break;
        case 'playtestGuideFeedback': $('#playtestGuideDialog').close(); this.openFeedback(); break;
        case 'mobileCenterButton': this.map.centerCity(); break;
        case 'newGameButton': case 'summaryNewGameButton': this.onNewGame(); break;
        case 'summaryCloseButton': $('#summaryDialog').close(); break;
      }
    }, { signal });
    document.addEventListener('change', event => {
      if (event.target.matches('#atlasThemeSelect')) {
        this.setAtlasTheme(event.target.value);
      } else if (event.target.matches('#atlasPerspectiveSelect')) {
        this.setAtlasPerspective(event.target.value);
      } else if (event.target.matches('[data-frequency]')) {
        const lineId = event.target.dataset.frequency;
        const line = this.game.state.lines.find(item => item.id === lineId);
        const before = line?.frequency;
        if (this.checkResult(this.game.setFrequency(lineId, Number(event.target.value))) && before !== Number(event.target.value)) {
          this.recordSessionDecision({ type: 'frequency', atMinute: this.game.state.elapsedMinutes, subjectId: lineId,
            summary: `Zmieniono częstotliwość ${line?.name || lineId} na ${Number(event.target.value)} kursów/h.` });
          this.toast(`Rozkład ${line?.name || lineId} zaktualizowany. Obserwuj kolejki i wynik w kolejnych okresach; bieżący pomiar nie jest prognozą.`);
        }
      } else if (event.target.matches('[data-timetable-frequency]')) {
        const { line: lineId, timetableFrequency: period, dayType } = event.target.dataset;
        const line = this.game.state.lines.find(item => item.id === lineId);
        const before = line?.timetable?.[dayType]?.[period];
        if (this.checkResult(this.game.setTimetableFrequency(lineId, period, Number(event.target.value), dayType)) && before !== Number(event.target.value)) {
          this.recordSessionDecision({ type: 'frequency', atMinute: this.game.state.elapsedMinutes, subjectId: lineId,
            summary: `Zmieniono rozkład ${line?.name || lineId} (${dayType}) na ${Number(event.target.value)} kursów/h.` });
          this.toast(`Rozkład ${line?.name || lineId} zaktualizowany. Obserwuj kolejki i wynik w kolejnych okresach.`);
        }
      } else if (event.target.matches('[data-timetable-profile]')) {
        const lineId = event.target.dataset.line;
        const line = this.game.state.lines.find(item => item.id === lineId);
        const before = line?.timetableProfiles?.[event.target.dataset.dayType];
        if (this.checkResult(this.game.setTimetableProfile(lineId, event.target.value, event.target.dataset.dayType)) && before !== event.target.value) {
          this.recordSessionDecision({ type: 'frequency', atMinute: this.game.state.elapsedMinutes, subjectId: lineId,
            summary: `Zastosowano profil rozkładu ${event.target.value} dla ${line?.name || lineId}.` });
          this.toast(`Profil rozkładu zastosowany do ${line?.name || lineId}. Rzeczywiste skutki będą widoczne w dalszych obserwacjach.`);
        }
      } else if (event.target.matches('[data-service-day]')) {
        this.selectedServiceDayType = event.target.value;
        this.renderDetails();
      } else if (event.target.matches('[data-same-every-day]')) {
        this.checkResult(this.game.setSameTimetableEveryDay(event.target.dataset.line, event.target.checked, this.selectedServiceDayType));
      } else if (event.target.matches('[data-timetable-copy-source]')) {
        const button = $('#lineDetail [data-action="copy-timetable-day"]');
        button.disabled = event.target.value === this.selectedServiceDayType || this.game.state.status !== 'playing';
      } else if (event.target.matches('#cityEvolutionDistrict')) {
        this.selectedEvolutionDistrict = event.target.value;
        this.renderCityEvolutionPanel(this.game.visiblePoints());
      } else if (event.target.matches('#cityEvolutionCompareDistrict')) {
        this.selectedComparisonDistrict = event.target.value || null;
        this.renderCityEvolutionPanel(this.game.visiblePoints());
      } else if (event.target.matches('#landUseDistrict')) {
        this.selectedLandUseDistrict = event.target.value;
        this.renderLandUsePanel(this.game.visiblePoints());
      } else if (event.target.matches('#investmentDistrict')) {
        this.selectedInvestmentDistrict = event.target.value;
        this.renderInvestmentsPanel(this.game.visiblePoints());
      } else if (event.target.matches('#atlasLineFilter')) {
        this.atlasPreferences = saveAtlasPreferences({ ...this.atlasPreferences, lineFilter: event.target.value }, this.panelStorage);
        this.renderNetwork();
      } else if (event.target.matches('#atlasLineSort')) {
        this.atlasPreferences = saveAtlasPreferences({ ...this.atlasPreferences, lineSort: event.target.value }, this.panelStorage);
        this.renderNetwork();
      } else if (event.target.matches('#opsDecisionLine')) {
        this.opsDecisionLineId = event.target.value || null;
        this.selectedLineId = this.opsDecisionLineId;
        this.opsDecisionPreviewed = false;
        this.opsDecisionPreviewFingerprint = null;
        this.map.highlightLine?.(this.selectedLineId);
        this.renderNetwork();
      } else if (event.target.matches('#opsDecisionKind')) {
        this.opsDecisionPreviewed = false;
        this.opsDecisionPreviewFingerprint = null;
        this.renderOperationsDashboard();
      } else if (event.target.matches('#opsDecisionProfile')) {
        this.opsDecisionPreviewed = false;
        this.opsDecisionPreviewFingerprint = null;
      } else if (event.target.matches('#financeReserveTarget')) {
        const result = this.game.setFinanceReserveTarget(event.target.value);
        if (result.ok) this.renderOperationsDashboard();
        else this.toast(result.message, 'warn');
      }
    }, { signal });
    document.addEventListener('input', event => {
      if (event.target.matches('#opsDecisionFrequency')) {
        this.setText('opsDecisionFrequencyValue', `${decimal(event.target.value)} kursów/h`);
        this.opsDecisionPreviewed = false;
        this.opsDecisionPreviewFingerprint = null;
        this.renderOperationsDecisionResult();
      }
      if (event.target.matches('[data-frequency]')) $('#frequencyValue').textContent = `${decimal(event.target.value)} kursów/h`;
      if (event.target.matches('[data-timetable-frequency]')) {
        const output = event.target.closest('.timetable-row')?.querySelector('[data-frequency-value]');
        if (output) output.textContent = Number(event.target.value) ? `${decimal(event.target.value)} kursów/h` : 'Kursy wyłączone';
      }
    }, { signal });
    document.addEventListener('keydown', event => {
      const target = event.target;
      const typing = target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (this.game.state.selectedType === 'tram' && this.game.state.tramBuildMode === 'manual' && !typing) {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
          event.preventDefault(); this.checkResult(event.shiftKey ? this.game.redoTramControlEdit() : this.game.undoTramControlEdit()); return;
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); this.checkResult(this.game.redoTramControlEdit()); return; }
        if (event.key === 'Delete' && Number.isInteger(this.game.state.tramSelectedControlIndex)) {
          event.preventDefault(); this.checkResult(this.game.removeTramControlPoint()); return;
        }
      }
      if (event.key === 'Escape' && this.game.state.editingLineId && !document.querySelector('dialog[open]')) {
        this.routeEditingActive = false; this.map.setRouteEditing?.(null, false);
        this.game.cancelEdit(); return;
      }
      if (event.key === 'Escape') this.closePanel();
    }, { signal });
    const panel = $('#buildPanel');
    let gesture = null;
    panel.addEventListener('touchstart', event => {
      const point = event.touches[0];
      gesture = panel.scrollTop <= 1 && (event.target.closest('.panel-head') || event.target.closest('.sheet-handle'))
        ? { x: point.clientX, y: point.clientY } : null;
    }, { passive: true, signal });
    panel.addEventListener('touchend', event => {
      const point = event.changedTouches[0];
      if (gesture && point.clientY - gesture.y > 70 && Math.abs(point.clientX - gesture.x) < 100) this.closePanel();
      gesture = null;
    }, { passive: true, signal });
    const resizer = $('#panelResizer');
    let resizing = false;
    resizer.addEventListener('pointerdown', event => {
      if (window.matchMedia('(max-width: 760px)').matches || $('#playfield').classList.contains('panel-collapsed')) return;
      resizing = true; resizer.setPointerCapture(event.pointerId); event.preventDefault();
    }, { signal });
    resizer.addEventListener('pointermove', event => {
      if (resizing) this.setPanelWidth(window.innerWidth - event.clientX, false);
    }, { signal });
    const endResize = () => { if (!resizing) return; resizing = false; this.setPanelWidth($('#playfield').style.getPropertyValue('--panel-width'), true); this.map.invalidate?.(); };
    resizer.addEventListener('pointerup', endResize, { signal });
    resizer.addEventListener('pointercancel', endResize, { signal });
    resizer.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const current = parseFloat($('#playfield').style.getPropertyValue('--panel-width')) || DEFAULT_PANEL_WIDTH;
      this.setPanelWidth(current + (event.key === 'ArrowLeft' ? 20 : -20), true);
    }, { signal });
    window.addEventListener('resize', () => {
      if (!window.matchMedia('(max-width: 760px)').matches) this.setPanelWidth($('#playfield').style.getPropertyValue('--panel-width') || DEFAULT_PANEL_WIDTH, false);
      this.map.invalidate?.();
    }, { signal });
    $('#feedbackForm').addEventListener('submit', event => this.prepareFeedback(event), { signal });
    $('#feedbackDialog').addEventListener('click', event => { if (event.target === $('#feedbackDialog')) $('#feedbackDialog').close(); }, { signal });
  }

  checkResult(result) {
    if (result?.ok === false) { this.toast(result.message || 'Nie można wykonać tej operacji.', 'warn'); return false; }
    return true;
  }

  setText(id, value) { const element = document.getElementById(id); if (element && element.textContent !== String(value)) element.textContent = value; }
  setHtml(id, value) { const element = document.getElementById(id); if (element && element.innerHTML !== value) element.innerHTML = value; }
  later(callback, delay) {
    const timer = setTimeout(() => { this.timers.delete(timer); callback(); }, delay);
    this.timers.add(timer); return timer;
  }
  openPanel() {
    $('#playfield').classList.remove('panel-collapsed');
    $('#buildPanel').classList.add('open'); $('#panelScrim').classList.add('open');
    if (window.matchMedia('(max-width: 760px)').matches) {
      $('#toastStack').replaceChildren();
      $('#toastStack').classList.add('panel-open');
    }
    $('#mobilePanelButton').setAttribute('aria-expanded', 'true');
    $('#panelCollapseButton').setAttribute('aria-expanded', 'true'); $('#panelExpandButton').setAttribute('aria-expanded', 'true');
    this.schedulePanelResizerPosition();
    this.map.invalidate?.();
  }
  closePanel() {
    $('#buildPanel').classList.remove('open'); $('#panelScrim').classList.remove('open');
    $('#toastStack').classList.remove('panel-open');
    $('#mobilePanelButton').setAttribute('aria-expanded', 'false');
    this.map.invalidate?.();
  }
  setupPanelWidth() {
    const width = loadPanelWidth(this.panelStorage, window.innerWidth);
    $('#playfield').style.setProperty('--panel-width', `${width}px`);
    $('#panelResizer').setAttribute('aria-valuenow', String(width));
    this.observePanelLayout();
    this.schedulePanelResizerPosition();
  }
  observePanelLayout() {
    if (this.panelLayoutObserver || typeof ResizeObserver !== 'function') return;
    this.panelLayoutObserver = new ResizeObserver(() => this.schedulePanelResizerPosition());
    this.panelLayoutObserver.observe($('#playfield'));
    this.panelLayoutObserver.observe($('#buildPanel'));
  }
  schedulePanelResizerPosition() {
    if (this.panelResizerPositionFrame) cancelAnimationFrame(this.panelResizerPositionFrame);
    this.panelResizerPositionFrame = requestAnimationFrame(() => {
      this.panelResizerPositionFrame = 0;
      const field = $('#playfield'), panel = $('#buildPanel'), handle = $('#panelResizer');
      if (!field || !panel || !handle) return;
      const fieldRect = field.getBoundingClientRect(), panelRect = panel.getBoundingClientRect();
      const center = panelRect.left - fieldRect.left;
      if (Number.isFinite(center) && fieldRect.width > 0) {
        handle.style.left = `${Math.round(center - handle.offsetWidth / 2)}px`;
        handle.style.right = 'auto';
      }
    });
  }
  setPanelWidth(value, persist = true) {
    const width = persist ? savePanelWidth(this.panelStorage, value, window.innerWidth) : clampPanelWidth(value, window.innerWidth);
    $('#playfield').style.setProperty('--panel-width', `${width}px`);
    $('#panelResizer').setAttribute('aria-valuenow', String(width));
    this.schedulePanelResizerPosition();
    this.map.invalidate?.();
    return width;
  }
  collapsePanel() {
    if (window.matchMedia('(max-width: 760px)').matches) { this.closePanel(); return; }
    $('#playfield').classList.add('panel-collapsed');
    $('#panelCollapseButton').setAttribute('aria-expanded', 'false'); $('#panelExpandButton').setAttribute('aria-expanded', 'false');
    this.schedulePanelResizerPosition();
    this.map.invalidate?.();
  }
  expandPanel() { $('#playfield').classList.remove('panel-collapsed'); $('#panelCollapseButton').setAttribute('aria-expanded', 'true'); $('#panelExpandButton').setAttribute('aria-expanded', 'true'); this.schedulePanelResizerPosition(); this.map.invalidate?.(); }
  selectPlace(id) {
    this.selectedPlaceId = id;
    this.renderPlaceProfile();
    const tutorialStep = getOnboardingStep(this.game);
    if (tutorialStep && ['first-goal', 'plan-bus', 'review-cost', 'build-line'].includes(tutorialStep.id)
      && this.atlasPreferences.view !== 'planning') {
      this.atlasPreferences = saveAtlasPreferences({ ...this.atlasPreferences, view: 'planning' }, this.panelStorage);
      this.render();
      this.openPanel();
    }
    if (window.matchMedia('(max-width: 760px)').matches) {
      this.openPanel(); this.later(() => $('#placeProfile').scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
    }
  }
  renderPlaceProfile() {
    const section = $('#placeProfile');
    const point = this.game.city.points.find(item => item.id === this.selectedPlaceId);
    const profile = describePlace(point, this.game.city, this.game.state.lines,
      gameClock(this.game.state.elapsedMinutes, this.game.state.calendar).minuteOfDay);
    section.hidden = !profile;
    if (!profile) return;
    this.setText('placeProfileName', profile.name); this.setText('placeProfileType', `${profile.type} · profil ${profile.profile}`);
    this.setText('placeProfileDescription', profile.description); this.setText('placeProfileSignificance', profile.significance);
    this.setText('placeProfileDemand', `${profile.demand.label}: ${decimal(profile.demand.score)}`);
    this.setHtml('placeProfileConnections', profile.connections.length
      ? `<strong>Powiązania</strong><ul>${profile.connections.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
      : '<span>Brak zapisanych połączeń z innymi miejscami.</span>');
  }
  openFeedback() {
    $('#feedbackForm').reset(); $('#feedbackError').textContent = ''; $('#feedbackExport').hidden = true;
    $('#playtestSurvey').hidden = !this.alphaTestMode;
    $('#feedbackSaveStatus').textContent = '';
    this.setText('feedbackExportLabel', `Gotowe zgłoszenie JSON · wersja gry ${this.appVersion}`);
    $('#feedbackDialog').showModal();
  }
  downloadCampaignSave() {
    const payload = { version: SAVE_VERSION, cityId: this.game.city.id, savedAt: Date.now(), state: this.game.state };
    const result = downloadJsonFile(payload, `urbanflow-campaign-${new Date().toISOString().slice(0, 10)}.json`);
    $('#feedbackSaveStatus').textContent = result.ok
      ? 'Pobrano kopię bieżącej kampanii. Plik pozostaje na tym urządzeniu.' : result.message;
    return result;
  }
  recordSessionDecision(decision) {
    this.sessionDecisions = appendSessionDecision(this.sessionDecisions, decision);
    this.renderOperationsDashboard();
  }
  prepareGameplaySessionReport() {
    const form = new FormData($('#feedbackForm'));
    const report = buildGameplaySessionReport(this.game.state, {
      appVersion: this.appVersion,
      scenarioId: this.game.state.campaign?.challenge?.id || this.game.state.startScenarioId || 'classic',
      sessionDurationSeconds: (performance.now() - this.sessionStartedAt) / 1000,
      sessionDecisions: this.sessionDecisions,
      technicalErrors: this.technicalErrors(),
      feedback: { category: form.get('category'), rating: form.get('rating'), description: form.get('description') },
      playtestSurvey: this.alphaTestMode ? Object.fromEntries(['firstImpression', 'nextStepClear', 'costsClear', 'frustratingMoment', 'likedMost', 'playAgain']
        .map(key => [key, form.get(key)])) : undefined
    });
    $('#feedbackJson').value = JSON.stringify(report, null, 2);
    $('#feedbackExport').hidden = false;
    this.setText('feedbackExportLabel', 'Anonimowy raport sesji · JSON');
    $('#feedbackStatus').textContent = 'Raport zawiera wybrane agregaty, wpisy księgowe i liczniki błędów. Dobrowolne odpowiedzi tekstowe mogą ujawnić dane osobowe — przejrzyj JSON. Pozostaje lokalny; nic nie zostało wysłane.';
  }
  prepareFeedback(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = Object.fromEntries(form.entries()); input.includeDiagnostics = form.has('includeDiagnostics');
    input.includeContext = form.has('includeContext');
    const state = this.game.state;
    const tutorial = onboardingStatus(this.game);
    const diagnostics = {
      city: this.game.city.id, lineCount: state.lines.length,
      activeLines: state.lines.filter(line => !line.routingUnavailable).length,
      elapsedMinutes: state.elapsedMinutes, budget: Math.round(state.budget),
      waiting: Math.round(totalWaiting(state.passengers)), carried: state.carried
    };
    const context = {
      device: window.matchMedia('(max-width: 760px)').matches ? 'mobile' : 'desktop',
      resolution: `${window.innerWidth}x${window.innerHeight}`, screen: 'campaign',
      tutorialStep: tutorial.status === 'skipped' ? 'skipped' : tutorial.step?.id || 'completed'
    };
    const result = createFeedbackReport(input, diagnostics, { version: this.appVersion, context });
    $('#feedbackError').textContent = result.ok ? '' : result.errors.join(' ');
    if (!result.ok) return;
    $('#feedbackJson').value = feedbackJson(result.report); $('#feedbackExport').hidden = false;
    $('#feedbackStatus').textContent = 'Zgłoszenie jest przygotowane lokalnie. Nic nie zostało wysłane.';
  }
  async copyFeedback() {
    const value = $('#feedbackJson').value;
    try { await navigator.clipboard.writeText(value); }
    catch { $('#feedbackJson').select(); document.execCommand('copy'); }
    $('#feedbackStatus').textContent = 'Skopiowano JSON.';
  }
  downloadFeedback() {
    let reportType = '';
    try { reportType = JSON.parse($('#feedbackJson').value).reportType || ''; } catch { /* The normal feedback export is validated before display. */ }
    const result = downloadJsonFile($('#feedbackJson').value, `urbanflow-${reportType ? 'session' : 'feedback'}-${new Date().toISOString().slice(0, 10)}.json`);
    $('#feedbackStatus').textContent = result.ok ? 'Pobrano plik JSON.' : result.message;
    return result;
  }
  scrollToBuild() { this.later(() => $('#buildSection').scrollIntoView({ block: 'start', behavior: 'smooth' }), 40); }

  openStudioTool(tool) {
    const lineId = this.game.state.editingLineId || this.selectedLineId;
    const line = this.game.state.lines.find(item => item.id === lineId);
    if (['timetable', 'fleet', 'compare'].includes(tool) && !line) return;
    if (line) {
      this.selectedLineId = line.id;
      this.opsDecisionLineId = line.id;
    }
    if (tool === 'route') {
      this.setAtlasView('planning', { updateLayer: false });
      this.openPanel(); this.scrollToBuild();
      return;
    }
    if (tool === 'timetable') {
      this.setAtlasView('planning', { updateLayer: false });
      this.openPanel();
      this.later(() => $('#lineDetail .timetable-control')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
      return;
    }
    if (tool === 'fleet' || tool === 'compare') {
      this.setAtlasView('operations');
      this.openPanel();
      const target = tool === 'fleet' ? $('#operationsFleetTypes') : $('.decision-simulator');
      this.later(() => target?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
      return;
    }
    if (tool === 'investments') {
      this.setAtlasView('development');
      this.setAnalyticsModeFromControl('investments');
      this.openPanel();
      this.later(() => $('#investmentCatalog')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
    }
  }

  renderPlanningStudio(currentPreview) {
    const panel = $('#atlasStudioPanel');
    if (!panel) return;
    const active = this.atlasPreferences.view === 'planning';
    panel.hidden = !active;
    if (!active) return;
    const snapshot = planningStudioSnapshot(this.game, this.selectedLineId, currentPreview);
    const labels = { empty: 'ROZPOCZNIJ', incomplete: 'DRAFT', ready: 'GOTOWE DO PODGLĄDU', unavailable: 'SPRAWDŹ TRASĘ', selected: 'WYBRANA LINIA', editing: 'EDYCJA' };
    const status = $('#studioStatus');
    status.textContent = labels[snapshot.status] || 'PLANOWANIE';
    status.dataset.status = snapshot.status;
    const cost = snapshot.constructionCost !== null && snapshot.constructionCost !== undefined
      ? `<div><dt>Koszt budowy / przebudowy</dt><dd>${money(snapshot.constructionCost)}</dd></div>`
      : snapshot.costPerHour !== null && snapshot.costPerHour !== undefined
        ? `<div><dt>${snapshot.costSource === 'observed' ? 'Obserwowany koszt operacyjny' : 'Modelowany koszt operacyjny'}</dt><dd>${money(snapshot.costPerHour)}/h</dd></div>`
        : '';
    const route = snapshot.route?.length ? snapshot.route.map(escapeHtml).join(' → ') : 'Nie wybrano jeszcze przystanków.';
    const distance = snapshot.distanceKm === null || snapshot.distanceKm === undefined ? '—' : `${decimal(snapshot.distanceKm)} km`;
    const time = snapshot.travelMinutes === null || snapshot.travelMinutes === undefined ? '—' : `${decimal(snapshot.travelMinutes)} min`;
    const vehicles = snapshot.requiredVehicles === null || snapshot.requiredVehicles === undefined ? '—' : `${formatNumber(snapshot.requiredVehicles)} poj.`;
    const lineControlsDisabled = !['line', 'editing'].includes(snapshot.kind);
    this.setHtml('studioContext', `<div class="studio-context-heading"><strong>${escapeHtml(snapshot.title)}</strong><span>${escapeHtml(snapshot.transport || '')} · ${snapshot.stopCount} przyst.</span></div>
      <p>${escapeHtml(route)}</p>
      <dl><div><dt>Długość</dt><dd>${distance}</dd></div><div><dt>Przejazd</dt><dd>${time}</dd></div><div><dt>Flota w modelu</dt><dd>${vehicles}</dd></div>${cost}</dl>
      <small>${escapeHtml(snapshot.note || '')}</small>`);
    panel.querySelectorAll('[data-studio-tool]').forEach(button => {
      button.disabled = lineControlsDisabled && ['timetable', 'fleet', 'compare'].includes(button.dataset.studioTool);
      button.setAttribute('aria-disabled', String(button.disabled));
    });
  }

  renderStarterRoutes(onSelect) {
    this.onStarterSelect = onSelect;
    this.setHtml('routeOptions', this.game.starterRoutes.map(route => {
      const preview = this.game.previewLine('bus', route.stops, null);
      return `<button type="button" data-route="${escapeHtml(route.id)}"><i></i><span><strong>${escapeHtml(route.label)}</strong><small>${decimal(preview.distanceKm || route.distanceKm)} km · ${money(preview.cost || lineCost('bus', route.distanceKm))}</small></span><b aria-hidden="true">→</b></button>`;
    }).join(''));
  }

  render() {
    const { state, city } = this.game;
    const clock = gameClock(state.elapsedMinutes, state.calendar);
    const preview = this.game.previewLine();
    const unlocked = this.game.availableTypes();
    const counts = eligibleCounts(state.lines, state.satisfaction);
    const balance = state.lines.reduce((sum, line) => sum + finite(line.stats?.balancePerHour), 0);
    this.setText('budgetStat', money(state.budget));
    $('#budgetStat').classList.toggle('negative', state.budget < 0);
    this.setText('networkBalanceStat', `${balance > 0 ? '+' : ''}${money(balance)}`);
    $('#networkBalanceStat').className = balance < 0 ? 'negative' : balance > 0 ? 'positive' : '';
    this.setText('populationStat', formatNumber(city.population));
    this.setText('waitingStat', formatNumber(totalWaiting(state.passengers)));
    this.setText('carriedStat', formatNumber(state.carried));
    this.setText('linesStat', state.lines.length);
    this.setText('happinessStat', `${formatNumber(state.satisfaction)}%`);
    $('#happinessStat').classList.toggle('negative', state.satisfaction < 40);
    this.setText('timeStat', clock.label); this.setText('mobileTimeStat', clock.label);
    this.setText('weekdayStat', `${clock.weekday} · ${clock.dayTypeLabel} · T${clock.week}`);
    this.setText('weekdayMobileStat', `${clock.weekday} · ${clock.dayType === 'special' ? 'Specjalny' : clock.dayTypeLabel}`);
    this.setText('cityName', city.name);
    this.setText('pauseButton', state.paused || state.status !== 'playing' ? '▶' : 'Ⅱ');
    $('#pauseButton').disabled = state.status !== 'playing';
    $('#pauseButton').setAttribute('aria-label', state.paused ? 'Wznów grę' : 'Wstrzymaj grę');
    $('#pauseButton').title = state.paused ? 'Wznów grę' : 'Wstrzymaj grę';
    const buildBadge = $('#gameBuildBadge');
    buildBadge.classList.toggle('is-hidden', !this.alphaTestMode);
    buildBadge.textContent = this.alphaTestMode ? `ALPHA TEST · ${this.appVersion}${this.appCommit ? ` · ${this.appCommit.slice(0, 12)}` : ''}` : '';
    $('#playtestGuideFeedback').hidden = !this.alphaTestMode;
    $('#playtestGuideGameButton').hidden = !this.alphaTestMode;
    this.setText('speedButton', `×${state.speed}`);
    $('#speedButton').disabled = state.status !== 'playing';
    this.setText('trafficStatus', state.status !== 'playing' ? 'Koniec kampanii' : state.paused ? 'Pauza' : demandMultiplier(clock.minuteOfDay) > 1.5 ? 'Godziny szczytu' : clock.hour >= 22 || clock.hour < 5 ? 'Nocne kursy' : 'Ruch zwykły');
    $('.map-context').classList.toggle('rush', demandMultiplier(clock.minuteOfDay) > 1.5);
    this.renderCampaign();
    this.renderTutorial(unlocked, preview);
    this.renderContextHint();
    this.renderAnalytics(clock.minuteOfDay);
    this.renderCityEvolutionPanel(this.game.visiblePoints());
    this.renderLandUsePanel(this.game.visiblePoints());
    this.renderInvestmentsPanel(this.game.visiblePoints());
    this.renderDraft(unlocked, counts, preview);
    this.renderNetwork();
    this.renderPlanningStudio(preview);
    this.renderFleet();
    this.renderProgress(unlocked, counts);
    this.renderPlaceProfile();
    $('#objective').classList.toggle('completed', state.lines.length > 0 || state.selectedNodes.length > 0 || state.status !== 'playing');
    this.map.render(this.game.visiblePoints(), state);
    this.map.highlightLine?.(this.selectedLineId);
    if (state.status === 'won' || state.status === 'lost') this.renderSummary();
  }

  renderDraft(unlocked, counts, currentPreview = this.game.previewLine()) {
    const { state, city } = this.game;
    const type = TRANSPORT_TYPES[state.selectedType];
    const editing = Boolean(state.editingLineId);
    this.setHtml('transportList', Object.values(TRANSPORT_TYPES).map(item => {
      const enabled = unlocked.includes(item.id);
      const title = enabled ? item.description : this.unlockCopy(item.id, counts);
      return `<button class="transport-button ${state.selectedType === item.id ? 'active' : ''}" data-type="${item.id}" ${!enabled || editing || state.status !== 'playing' ? 'disabled' : ''} style="--transport:${item.color}" title="${escapeHtml(title)}" aria-label="${escapeHtml(item.name)}. ${escapeHtml(title)}" aria-pressed="${state.selectedType === item.id}"><b>${item.short}</b><span>${shortNames[item.id]}</span>${enabled ? '' : '<i aria-hidden="true">⌑</i>'}</button>`;
    }).join(''));
    this.setText('selectionLabel', type.name);
    this.setText('transportDescription', type.description);
    const tramTools = $('#tramBuildTools');
    tramTools.classList.toggle('is-hidden', state.selectedType !== 'tram');
    tramTools.querySelectorAll('[data-tram-mode]').forEach(button => {
      button.classList.toggle('active', button.dataset.tramMode === state.tramBuildMode);
      button.setAttribute('aria-pressed', String(button.dataset.tramMode === state.tramBuildMode));
    });
    this.setText('tramDraftHint', state.tramBuildMode === 'manual'
      ? `Ręczny przebieg: ${state.tramControlPoints.length} punktów pośrednich. Kliknij mapę, aby dodać uchwyt; przeciągnij ponumerowany punkt, aby zmienić geometrię.`
      : state.tramBuildMode === 'existing' ? 'Trasa może wykorzystać lokalne tory OSM i torowiska już zapisane w tej kampanii; bez ponownej opłaty za istniejące odcinki.'
        : 'Torowisko zostanie zbudowane wzdłuż dróg dostępnych w lokalnym grafie; wspólne odcinki nie będą naliczane ponownie.');
    const controlUndo = $('#tramBuildTools [data-action="undo-tram-control"]');
    const controlRedo = $('#tramBuildTools [data-action="redo-tram-control"]');
    const controlRemove = $('#tramBuildTools [data-action="remove-tram-control"]');
    const controlRestore = $('#tramBuildTools [data-action="restore-tram-controls"]');
    if (controlUndo) controlUndo.disabled = !this.game.tramControlUndo.length;
    if (controlRedo) controlRedo.disabled = !this.game.tramControlRedo.length;
    if (controlRemove) controlRemove.disabled = !Number.isInteger(state.tramSelectedControlIndex)
      || state.tramSelectedControlIndex < 0 || state.tramSelectedControlIndex >= state.tramControlPoints.length;
    if (controlRestore) controlRestore.disabled = !editing || !state.lines.find(line => line.id === state.editingLineId)?.tramControlPoints;
    this.setText('buildTitle', editing ? 'Edytuj przebieg linii' : 'Zaplanuj linię');
    const selected = state.selectedNodes.map(id => city.points.find(point => point.id === id)).filter(Boolean);
    this.setText('draftStopCount', `${selected.length} przystanków`);
    this.setHtml('draftStopList', selected.map((point, index) => `<li><span class="stop-index">${index + 1}</span><strong>${escapeHtml(point.name)}</strong><div class="stop-actions"><button type="button" data-action="stop-up" data-index="${index}" aria-label="Przenieś ${escapeHtml(point.name)} wyżej" ${index === 0 ? 'disabled' : ''}>↑</button><button type="button" data-action="stop-down" data-index="${index}" aria-label="Przenieś ${escapeHtml(point.name)} niżej" ${index === selected.length - 1 ? 'disabled' : ''}>↓</button><button type="button" data-action="stop-remove" data-index="${index}" aria-label="Usuń ${escapeHtml(point.name)} z trasy">×</button></div></li>`).join(''));
    this.setText('draftHint', selected.length ? 'Dodaj kolejny punkt z mapy lub zmień kolejność strzałkami.' : 'Kliknij pierwszy punkt na mapie lub wybierz trasę startową.');
    const preview = currentPreview;
    const hasRoute = selected.length >= 2;
    const detourWarnings = preview.routeDetails?.segments?.filter(segment => segment.detourWarning) || [];
    this.setText('previewDistance', hasRoute ? `${decimal(preview.distanceKm)} km` : '—');
    this.setText('previewTime', hasRoute && preview.metrics ? `${decimal(preview.metrics.travelMinutes)} min` : '—');
    this.setText('previewCost', hasRoute ? money(preview.cost) : '—');
    const decision = $('#lineDecisionSummary');
    decision.hidden = !hasRoute || !preview.ok;
    if (!decision.hidden) {
      this.setText('lineDecisionBudget', `Budżet teraz: ${money(state.budget)} · po zatwierdzeniu: ${money(state.budget - preview.cost)} · koszt: ${money(preview.cost)}.`);
      this.setText('lineDecisionBenefit', `Połączenie obejmie ${selected.length} wybrane przystanki; szacowana przepustowość: ${formatNumber(preview.metrics?.capacityPerHour || 0)} miejsc/h. To parametr modelu, nie gwarancja przewozu.`);
      const risks = [
        !preview.affordable ? `Brakuje ${money(preview.cost - state.budget)}.` : null,
        preview.vehiclesToBuy ? `Koszt obejmuje ${preview.vehiclesToBuy} nowych pojazdów (${money(preview.fleetCost)}).` : 'Pojazdy zostaną przydzielone z rezerwy.',
        editing ? 'Zmiana przebiegu resetuje statystyki postępu tej linii.' : null,
        detourWarnings.length ? `${detourWarnings.length} odcinków ma ostrzeżenie o objazdach.` : null
      ].filter(Boolean);
      this.setText('lineDecisionRisk', `Ryzyka i warunki: ${risks.join(' ')}`);
    }
    this.setText('previewRoutingSource', hasRoute ? preview.routeDetails?.source || '—' : '—');
    this.setText('previewRoutingAlgorithm', hasRoute ? preview.routeDetails?.algorithm || '—' : '—');
    this.setText('previewRoutingReason', hasRoute ? preview.routeDetails?.reason || '' : '');
    this.setText('previewRoutingSnap', hasRoute && preview.routeDetails?.mode !== 'direct'
      ? `${decimal(preview.routeDetails?.snappedDistanceKm || 0)} km (do najbliższej krawędzi jezdni, limit 0,12 km na punkt)` : 'nie dotyczy');
    const fleetCopy = preview.vehiclesToBuy ? ` W cenie: zakup ${preview.vehiclesToBuy} pojazdów (${money(preview.fleetCost)}).` : ' Pojazdy zostaną przydzielone z rezerwy.';
    const message = hasRoute ? preview.message || (!preview.affordable ? `Brakuje ${money(preview.cost - state.budget)} na budowę.` : editing ? 'Przebudowa resetuje statystyki tej trasy i wymaga ponownego wykorzystania do odblokowań.' : `Trasa korzysta z routingu: ${preview.routingMode === 'road' ? 'drogi' : preview.routingMode === 'tramway' ? 'torowisko' : preview.routingMode === 'rail-corridor' ? 'korytarz kolejowy' : 'tunel bezpośredni'}.${fleetCopy}`) : 'Co najmniej dwa przystanki tworzą połączenie.';
    this.setText('previewMessage', state.status === 'playing' ? message : 'Kampania zakończona. Możesz obejrzeć swoją sieć.');
    $('#previewMessage').classList.toggle('negative', hasRoute && (!preview.ok || !preview.affordable));
    if (hasRoute && preview.ok && detourWarnings.length) {
      this.setText('previewMessage', `Ostrzeżenie: ${detourWarnings.length} odc. ma objazd powyżej progu. ${detourWarnings[0].reason}`);
    }
    $('#previewMessage').classList.toggle('route-warning', hasRoute && preview.ok && detourWarnings.length > 0);
    $('#createLineButton').disabled = !preview.ok || !preview.affordable || state.status !== 'playing';
    this.setText('createLineButton', !hasRoute ? 'Zaznacz przystanki' : `${editing ? 'Zapisz zmiany' : 'Zbuduj linię'} · ${money(preview.cost)}`);
    this.setText('clearSelectionButton', editing ? 'Anuluj edycję' : 'Wyczyść wybór');
    $('#clearSelectionButton').disabled = !selected.length && !editing;
    $('#mapBuildHint').classList.toggle('is-hidden', !selected.length || state.status !== 'playing');
    this.setText('mapBuildHintText', `${editing ? 'Edycja' : 'Plan'}: ${selected.length} przyst. ${hasRoute ? `· ${money(preview.cost)}` : '· dodaj kolejny punkt'}`);
    this.setText('mobilePanelLabel', selected.length ? `Podgląd (${selected.length})` : 'Sieć i budowa');
  }

  renderCampaign() {
    const goals = campaignObjectives(this.game);
    const completed = goals.filter(goal => goal.completed);
    const active = goals.find(goal => !goal.completed);
    const state = this.game.state;
    const challenge = state.campaign.challenge;
    const challengeDefinition = getCampaignChallenge(challenge?.id);
    const campaignLabel = challengeDefinition ? challengeDefinition.name : 'Plan dla Krakowa';
    $('.campaign-card .section-kicker').textContent = campaignLabel;
    $('#goalsTitle').textContent = challengeDefinition ? 'Cele wyzwania' : 'Cele kampanii';
    this.setText('goalCount', `${completed.length}/${goals.length}`);
    this.setText('activeGoal', active?.title || (challengeDefinition ? 'Wszystkie cele wyzwania zrealizowane.' : 'Wszystkie cele Krakowa zrealizowane.'));
    this.setHtml('campaignTrack', goals.map(goal => `<i class="${goal.completed ? 'done' : ''}" style="--progress:${Math.max(0, Math.min(1, goal.progress)) * 100}%"></i>`).join(''));
    this.setHtml('goalList', goals.map((goal, index) => {
      const remaining = challenge && Number.isFinite(goal.deadlineRemainingMinutes) && !goal.completed
        ? ` Termin za ${Math.ceil(goal.deadlineRemainingMinutes / 10080)} tyg. czasu symulacji.` : '';
      return `<li class="${goal.completed ? 'done' : ''}"><span class="goal-number">${goal.completed ? '✓' : String(index + 1).padStart(2, '0')}</span><div><strong>${escapeHtml(goal.title)}</strong><small>${escapeHtml(`${goal.description}${remaining}`)}</small>${goal.completed ? '' : `<div class="goal-progress"><i style="width:${Math.max(0, Math.min(1, goal.progress)) * 100}%"></i></div>`}${!goal.completed && goal.workspace ? `<button class="goal-workspace-link" type="button" data-action="atlas-view" data-view="${escapeHtml(goal.workspace)}">Otwórz właściwy widok Atlas →</button>` : ''}</div></li>`;
    }).join(''));
    const buses = eligibleCounts(state.lines, state.satisfaction).bus;
    const blockers = {
      gateway: state.lines.length ? 'Połączenie startowe nie obsługuje jeszcze wymaganego węzła.' : 'Wybierz przystanki i sprawdź dostępność trasy przed budową.',
      center: 'Brakuje połączenia z węzłem centralnym; wspólny przystanek umożliwia przesiadkę.',
      passengers: `Brakuje ${formatNumber(Math.max(0, 500 - state.carried))} przewozów do celu.`,
      buses: `Użyteczne linie autobusowe: ${Math.min(2, buses)}/2. Sprawdź czas pracy, przewozy i zadowolenie.`,
      tram: state.unlocked.includes('tram') ? 'Uruchom tramwaj i daj mu czas na zebranie przewozów.' : 'Najpierw potrzebne są dwie użyteczne linie autobusowe.',
      huta: 'Połącz Nową Hutę z Dworcem i sprawdź przewozy tej linii.',
      airport: state.airportUnlocked ? 'Doprowadź odblokowany transport do Balic i obsłuż pasażerów.' : 'Lotnisko odblokuje się po rozwoju użytecznej sieci.',
      stress: 'Egzamin zacznie się po ukończeniu wcześniejszych celów.'
    };
    const next = goals.filter(goal => !goal.completed).slice(1, 3);
    const achievements = completed.slice(-2).map(goal => goal.title);
    this.setHtml('campaignOverview', `<p><strong>Przeszkoda:</strong> ${escapeHtml(active ? blockers[active.id] || active.description : 'Brak. Kampania została ukończona.')}</p><p><strong>Osiągnięcia:</strong> ${completed.length ? escapeHtml(achievements.join(' · ')) : 'Pierwsze osiągnięcie czeka na działanie sieci.'}</p><p><strong>Dalej:</strong> ${next.length ? escapeHtml(next.map(goal => goal.title).join(' → ')) : active ? 'Najpierw ukończ bieżący cel.' : 'Możesz dalej rozwijać sieć.'}</p>`);
    const collapsed = Boolean(this.game.state.preferences?.goalsCollapsed);
    $('#goalsBody').hidden = collapsed;
    $('#toggleGoalsButton').setAttribute('aria-expanded', String(!collapsed));
    if (this.previousGoals) completed.filter(goal => !this.previousGoals.has(goal.id)).forEach(goal => {
      this.toast(`Cel ukończony: ${goal.title}`, 'celebrate');
      $('.campaign-card').classList.add('goal-complete');
      this.later(() => $('.campaign-card')?.classList.remove('goal-complete'), 1000);
    });
    this.previousGoals = new Set(completed.map(goal => goal.id));
  }

  renderTutorial(_unlocked, preview = null) {
    const status = onboardingStatus(this.game, preview);
    const steps = onboardingProgress(this.game, preview);
    const step = getOnboardingStep(this.game, preview);
    const index = step ? steps.findIndex(item => item.id === step.id) : steps.length;
    const collapsed = Boolean(this.game.state.preferences?.tutorialCollapsed);
    const ended = status.status === 'unavailable';
    this.setText('stepNumber', step ? String(index + 1).padStart(2, '0') : status.status === 'skipped' ? '—' : ended ? 'Ⅱ' : '✓');
    this.setText('tutorialTitle', ended ? 'Samouczek wstrzymany po zakończeniu kampanii' : status.status === 'skipped' ? 'Samouczek pominięty' : step?.title || 'Samouczek ukończony');
    this.setText('tutorialText', ended ? 'Kampania jest zakończona. Samouczek nie uruchamia ponownie symulacji ani nie zmienia jej wyniku.' : status.status === 'skipped' ? 'Gra działa normalnie. Możesz wrócić do samouczka w dowolnym momencie.' : step?.text || 'Wykonałeś wszystkie kroki w tej kampanii. Możesz nadal grać i rozwijać sieć.');
    this.setText('tutorialTip', ended ? 'Możesz obejrzeć zapis, ale czynności wymagające działającej kampanii są wyłączone.' : status.status === 'skipped' ? 'Postęp kampanii i zapis pozostają bez zmian.' : step?.tip || 'Dalsze cele kampanii znajdziesz powyżej.');
    this.setText('tutorialProgressCopy', `${status.completed} z ${status.total} kroków${status.status === 'skipped' ? ' · pominięto' : ''}`);
    $('#tutorialProgress').setAttribute('aria-valuenow', String(status.completed));
    $('#tutorialProgressBar').style.width = `${Math.round(status.completed / status.total * 100)}%`;
    $('#tutorialBody').hidden = collapsed || status.status === 'skipped';
    $('#toggleTutorialButton').hidden = status.status === 'skipped';
    $('#toggleTutorialButton').setAttribute('aria-expanded', String(!collapsed));
    $('#tutorialSkip').hidden = status.status !== 'active';
    $('#tutorialRestart').hidden = !['skipped', 'completed'].includes(status.status);
  }

  renderContextHint() {
    const hint = contextualHints(this.game).find(item => !this.dismissedHints.has(item.id));
    const root = $('#contextHint');
    root.classList.toggle('is-hidden', !hint);
    root.classList.toggle('warning', hint?.kind === 'warning');
    this.activeHintId = hint?.id || null;
    if (hint) this.setText('contextHintText', hint.text);
  }

  setAtlasView(view, { updateLayer = true } = {}) {
    const selected = ATLAS_VIEWS.find(item => item.id === view) || ATLAS_VIEWS[0];
    this.map.setAtlasWorkspace?.(selected.id);
    const analyticsMode = updateLayer ? selected.analyticsMode : this.atlasPreferences.analyticsMode;
    this.atlasPreferences = saveAtlasPreferences({ ...this.atlasPreferences, view: selected.id, analyticsMode }, this.panelStorage);
    this.map.setAnalyticsMode?.(analyticsMode);
    this.render();
    window.dispatchEvent(new Event('urbanflow:atlas-view-change'));
  }

  setAtlasTheme(theme) {
    const selected = saveAtlasTheme(theme, this.panelStorage);
    applyAtlasTheme(selected);
    this.map.setAtlasTheme?.(selected);
    const control = $('#atlasThemeSelect');
    if (control && control.value !== selected) control.value = selected;
    return selected;
  }

  setAtlasPerspective(perspective) {
    const selected = perspective === 'regional' ? 'regional' : 'city';
    const previous = this.atlasPreferences.perspective;
    this.atlasPreferences = saveAtlasPreferences({ ...this.atlasPreferences, perspective: selected }, this.panelStorage);
    document.documentElement.dataset.atlasPerspective = selected;
    const control = $('#atlasPerspectiveSelect');
    if (control && control.value !== selected) control.value = selected;
    if (previous !== selected) this.map.setPerspective?.(selected);
    this.renderRegionalPanel(true);
    window.dispatchEvent(new Event('urbanflow:atlas-perspective-change'));
    return selected;
  }

  setAnalyticsModeFromControl(mode) {
    if (!['off', 'demand', 'queues', 'load', 'profit', 'travel', 'access', 'flow', 'overload', 'unmet', 'cityEvolution', 'landUse', 'investments'].includes(mode)) return;
    const view = ['flow', 'queues', 'unmet', 'load', 'travel', 'demand'].includes(mode) ? 'passengers'
      : ['cityEvolution', 'landUse', 'investments'].includes(mode) ? 'development'
        : mode === 'profit' ? 'operations' : null;
    this.atlasPreferences = saveAtlasPreferences({ ...this.atlasPreferences, ...(view ? { view } : {}), analyticsMode: mode }, this.panelStorage);
    this.map.setAnalyticsMode?.(mode);
    // Explicitly opening a diagnostic is a tutorial action; the map preference
    // itself stays outside the campaign state.
    if (['cityEvolution', 'landUse'].includes(mode)) this.game.markTutorialAction?.('opportunities');
    if (mode === 'investments') this.game.markTutorialAction?.('investment');
    if (mode !== 'off') this.game.markTutorialDiagnosisViewed?.(mode);
    const clock = gameClock(this.game.state.elapsedMinutes, this.game.state.calendar);
    const points = this.game.visiblePoints();
    this.renderAnalytics(clock.minuteOfDay);
    this.renderCityEvolutionPanel(points);
    this.renderLandUsePanel(points);
    this.renderInvestmentsPanel(points);
    this.map.render(points, this.game.state);
    this.map.highlightLine?.(this.selectedLineId);
  }

  renderAtlasNavigation() {
    const active = this.atlasPreferences.view;
    const perspective = this.atlasPreferences.perspective === 'regional' ? 'regional' : 'city';
    document.documentElement.dataset.atlasPerspective = perspective;
    if (this.map.perspective !== perspective) this.map.setPerspective?.(perspective);
    const nav = $('#atlasViewNav');
    const rail = $('#atlasCityToolRail');
    const buttonMarkup = (view, railButton = false) => `<button type="button" data-action="${railButton ? 'atlas-rail-view' : 'atlas-view'}" data-view="${view.id}" aria-pressed="false" title="${view.description}" aria-label="${view.label}">${ATLAS_VIEW_ICONS[view.id] || ''}<span>${view.label}</span></button>`;
    const navNeedsBuild = nav.children.length !== ATLAS_VIEWS.length
      || ATLAS_VIEWS.some((view, index) => nav.children[index]?.dataset.view !== view.id);
    if (navNeedsBuild) this.setHtml('atlasViewNav', ATLAS_VIEWS.map(view => buttonMarkup(view)).join(''));
    const railNeedsBuild = rail.children.length !== ATLAS_VIEWS.length
      || ATLAS_VIEWS.some((view, index) => rail.children[index]?.dataset.view !== view.id);
    if (railNeedsBuild) rail.innerHTML = ATLAS_VIEWS.map(view => buttonMarkup(view, true)).join('');
    document.documentElement.dataset.atlasView = active;
    const selected = ATLAS_VIEWS.find(view => view.id === active) || ATLAS_VIEWS[0];
    const index = ATLAS_VIEWS.indexOf(selected) + 1;
    if (this.activeWorkspaceView !== active) {
      [[nav, 'atlas-view'], [rail, 'atlas-rail-view']].forEach(([container, action]) => container.querySelectorAll(`[data-action="${action}"]`).forEach(button => {
        const selectedView = button.dataset.view === active;
        button.classList.toggle('active', selectedView);
        button.setAttribute('aria-pressed', String(selectedView));
      }));
      this.setText('atlasWorkspaceEyebrow', selected.eyebrow);
      this.setText('atlasWorkspaceTitle', selected.title);
      this.setText('atlasWorkspaceDescription', selected.description);
      this.setText('atlasWorkspaceIndex', `${String(index).padStart(2, '0')} / ${String(ATLAS_VIEWS.length).padStart(2, '0')}`);
      $('#buildPanel').setAttribute('aria-label', `${selected.title} — ${this.game.city.name}`);
      this.activeWorkspaceView = active;
    }
    // Move task modules only when the workspace changes. Reordering these DOM
    // nodes on every simulation render caused avoidable layout work.
    if (this.activeWorkspaceLayout !== active) {
      const campaign = $('.campaign-card');
      const progress = $('.progress-section');
      ['.analytics-section', '.fleet-section', '#buildSection', '.network-section'].forEach(selector => {
        const section = $(selector);
        if (section && progress) progress.before(section);
      });
      const prioritySections = {
        transport: ['.network-section', '.analytics-section'],
        planning: ['#buildSection', '.network-section'],
        passengers: ['.analytics-section'],
        development: ['.analytics-section'],
        operations: ['.analytics-section', '.fleet-section', '.network-section'],
      }[active] || [];
      prioritySections.forEach(selector => {
        const section = $(selector);
        if (section && campaign) campaign.before(section);
      });
      this.activeWorkspaceLayout = active;
    }
    $('#buildSection').hidden = active !== 'planning';
    $('.analytics-section').hidden = active === 'planning';
    $('.fleet-section').hidden = active !== 'operations';
    $('.progress-section').hidden = active !== 'planning';
    $('.network-section').hidden = !['transport', 'planning', 'operations'].includes(active);
    $('.analytics-section > .section-title').hidden = active === 'planning';
    $('#analyticsModes').hidden = active === 'planning';
    $('#networkLegend').hidden = active === 'planning';
    $('#operationsDashboard').hidden = active !== 'operations';
    $('.network-problems').hidden = !['transport', 'passengers', 'operations'].includes(active);
    $('.network-history').hidden = !['passengers', 'operations'].includes(active);
    $('.analytics-section > .diagnostic-grid').hidden = active !== 'passengers';
    $('.event-panel').hidden = !['transport', 'passengers'].includes(active);
    $('.mobility-panel').hidden = active !== 'passengers';
    const mode = this.atlasPreferences.analyticsMode;
    $('#cityEvolutionPanel').hidden = active !== 'development' || mode !== 'cityEvolution';
    $('#landUsePanel').hidden = active !== 'development' || mode !== 'landUse';
    $('#investmentsPanel').hidden = active !== 'development' || mode !== 'investments';
    this.renderRegionalPanel();
  }

  renderRegionalPanel(force = false) {
    const perspective = this.atlasPreferences.perspective === 'regional' ? 'regional' : 'city';
    const panel = $('#atlasRegionalPanel');
    if (!panel) return;
    panel.hidden = perspective !== 'regional';
    const control = $('#atlasPerspectiveSelect');
    if (control && control.value !== perspective) control.value = perspective;
    if (perspective !== 'regional') return;
    const summary = regionalNetworkSummary(this.game.city, this.game.state);
    this.setText('regionalSettlementCount', String(summary.modelledSettlementCount));
    this.setText('regionalServedCount', String(summary.directlyServedCount));
    const signature = JSON.stringify(summary.settlements.map(item => [item.id, item.activeLines, item.availableForNewGame]));
    if (!force && signature === this.regionalSummarySignature) return;
    this.regionalSummarySignature = signature;
    this.setHtml('atlasRegionalList', summary.settlements.map(item => {
      const service = item.directlyServed ? `Bezpośredni przystanek: ${item.activeLines.map(escapeHtml).join(', ')}` : 'Brak bezpośredniej obsługi aktywną linią';
      const starter = item.availableForNewGame ? '' : '<small class="regional-limitation">Nie jest dostępna jako początkowy scenariusz nowej kampanii.</small>';
      return `<li class="atlas-regional-place ${item.directlyServed ? 'is-served' : 'is-unserved'}"><div><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.profile)} · węzeł modelu: ${escapeHtml(item.localHubName)}</span><small>${service}</small>${starter}</div><div class="atlas-regional-actions"><button type="button" data-action="regional-select" data-point="${escapeHtml(item.id)}">Pokaż</button><button type="button" data-action="regional-plan" data-point="${escapeHtml(item.id)}">Planuj</button></div></li>`;
    }).join('') || '<li class="empty-mini">Brak modelowanych miejscowości dla tego miasta.</li>');
  }

  renderOperationsDashboard() {
    if (this.atlasPreferences.view !== 'operations') return;
    const state = this.game.state;
    const lines = state.lines || [];
    const revenue = lines.reduce((sum, line) => sum + finite(line.stats?.revenuePerHour), 0);
    const costs = lines.reduce((sum, line) => sum + finite(line.stats?.costPerHour), 0) + finite(state.fleetReserveCostPerHour);
    const fleet = fleetSnapshot(state);
    const owned = Object.values(fleet).reduce((sum, item) => sum + item.owned, 0);
    const assigned = Object.values(fleet).reduce((sum, item) => sum + item.assigned, 0);
    const overloaded = lines.filter(line => finite(line.stats?.load) >= 0.95).length;
    const values = { atlasBudget: money(state.budget), atlasRevenue: money(revenue), atlasCosts: money(costs),
      atlasCarried: formatNumber(state.carried), atlasFleet: `${assigned} / ${owned}`, atlasOverloaded: String(overloaded) };
    Object.entries(values).forEach(([id, value]) => this.setText(id, value));
    this.renderFinanceManagement();
    const problems = networkProblems(state, this.game.visiblePoints()).slice(0, 4);
    this.setHtml('atlasActions', problems.length
      ? problems.map(item => `<li><span><strong>${escapeHtml(item.label)}</strong> · ${escapeHtml(item.cause)}<small>${escapeHtml(item.impact)} ${escapeHtml(item.actions)}</small></span><b>${escapeHtml(item.observed)}</b></li>`).join('')
      : '<li class="empty-mini">Brak wykrytych problemów w bieżących obserwacjach.</li>');
    const snapshot = fleetManagementSnapshot(state);
    this.setHtml('operationsFleetTypes', snapshot.types.map(item => `<article class="operations-fleet-card" data-fleet-type="${item.id}">
      <strong>${escapeHtml(item.name)}</strong>
      <div><span>Własne</span><b>${item.owned}</b></div><div><span>Przydzielone</span><b>${item.assigned}</b></div>
      <div><span>Rezerwa</span><b>${item.reserve}</b></div><div><span>Wykorzystanie floty</span><b>${Math.round(item.assignmentRatio * 100)}%</b></div>
      <div><span>Koszt linii / h</span><b>${item.lineOperatingCostPerHour === null ? 'brak obserwacji' : money(item.lineOperatingCostPerHour)}</b></div>
      <div><span>Utrzymanie rezerwy / h</span><b>${money(item.reserveMaintenancePerHour)}</b></div>
    </article>`).join(''));
    const attentionLines = snapshot.types.flatMap(item => item.lines.map(line => ({ ...line, typeName: item.name })))
      .sort((a, b) => Number(b.needsCapacity) - Number(a.needsCapacity) || (b.load ?? 0) - (a.load ?? 0));
    this.setHtml('operationsFleetLines', attentionLines.length ? attentionLines.map(line => {
      const reason = line.needsCapacity
        ? `Sygnał niedoboru: obciążenie ${line.load === null ? 'brak obserwacji' : `${decimal(line.load * 100)}%`}, kolejka ${line.waiting === null ? 'brak obserwacji' : formatNumber(line.waiting)}, ${line.vehicles}/${line.requiredVehicles} wymaganych pojazdów.`
        : line.idleVehicles > 0
          ? `Możliwy zbędny przydział: ${line.idleVehicles} poj. niewykorzystanych w tym przedziale; wymaga ${line.requiredVehicles}.`
          : `Brak sygnału o niedoborze lub nadmiarze przydziału w tym okresie; wymaga ${line.requiredVehicles} pojazdów.`;
      const cost = line.observedOperatingCostPerHour === null ? 'Koszt nie ma jeszcze obserwacji.' : `Obserwowany koszt linii: ${money(line.observedOperatingCostPerHour)}/h.`;
      return `<li class="operations-line-row"><span><strong>${escapeHtml(line.name)}</strong><small>${escapeHtml(line.typeName)} · ${escapeHtml(reason)} ${escapeHtml(cost)}</small></span><button type="button" class="text-button" data-action="open-line" data-line="${escapeHtml(line.id)}">Otwórz linię</button></li>`;
    }).join('') : '<li class="empty-mini">Brak aktywnych linii.</li>');

    const journal = buildGameplayDecisionJournal(state, this.sessionDecisions, 12);
    this.setHtml('gameplayDecisionJournal', journal.length ? journal.map(item => {
      const time = `T+${Math.floor(finite(item.atMinute) / 60)}h ${Math.floor(finite(item.atMinute) % 60)}m symulacji`;
      const details = Number.isFinite(item.actualCost)
        ? `Rzeczywisty wydatek: ${money(item.actualCost)} (księga finansowa).`
        : Number.isFinite(item.actualCashInflow)
          ? `Rzeczywisty wpływ: ${money(item.actualCashInflow)} (księga finansowa).`
          : Number.isFinite(item.plannedCost)
            ? `Koszt planowany: ${money(item.plannedCost)}; jeszcze niepobrany.`
        : Number.isFinite(item.modelledCostPerHourDelta)
          ? `Zmiana modelowego kosztu: ${money(item.modelledCostPerHourDelta)}/h.`
          : 'Decyzja z tej karty; efekt należy ocenić na podstawie dalszych obserwacji.';
      const observation = item.currentObservation
        ? `<small>Obecnie: obciążenie ${item.currentObservation.load === null ? '—' : `${decimal(item.currentObservation.load * 100)}%`}, kolejka ${item.currentObservation.waiting === null ? '—' : formatNumber(item.currentObservation.waiting)}, wpływy/koszt ${item.currentObservation.revenuePerHour === null ? '—' : `${money(item.currentObservation.revenuePerHour)}/h`} / ${item.currentObservation.costPerHour === null ? '—' : `${money(item.currentObservation.costPerHour)}/h`}. Bieżący pomiar nie dowodzi związku przyczynowego.</small>` : '';
      return `<li><span><strong>${escapeHtml(item.title)}</strong> · ${escapeHtml(item.subject)} · ${time}<small>${escapeHtml(item.summary || details)}</small><small>${escapeHtml(details)}</small>${observation}</span>${Number.isFinite(item.actualCost) ? `<b>${money(item.actualCost)}</b>` : ''}</li>`;
    }).join('') : '<li class="empty-mini">Decyzje pojawią się po wykonaniu działań. Wydatki pochodzą z księgi kampanii, pozostałe wpisy obejmują tylko tę kartę.</li>');

    const lineSelect = $('#opsDecisionLine');
    const signature = state.lines.map(line => `${line.id}:${line.name || ''}`).join('|');
    if (lineSelect.dataset.signature !== signature) {
      const preferred = this.opsDecisionLineId || this.selectedLineId || state.lines[0]?.id || '';
      lineSelect.innerHTML = state.lines.map(line => `<option value="${escapeHtml(line.id)}">${escapeHtml(line.name || line.id)} · ${escapeHtml(TRANSPORT_TYPES[line.type]?.name || line.type)}</option>`).join('');
      if (!state.lines.length) lineSelect.innerHTML = '<option value="">Najpierw utwórz linię</option>';
      this.opsDecisionLineId = state.lines.some(line => line.id === preferred) ? preferred : state.lines[0]?.id || null;
      lineSelect.value = this.opsDecisionLineId || '';
      lineSelect.disabled = !state.lines.length;
      lineSelect.dataset.signature = signature;
    } else if (this.opsDecisionLineId && state.lines.some(line => line.id === this.opsDecisionLineId)) {
      lineSelect.value = this.opsDecisionLineId;
    }
    const kind = $('#opsDecisionKind');
    const selectedLine = state.lines.find(line => line.id === lineSelect.value);
    const maxFrequency = TRANSPORT_TYPES[selectedLine?.type]?.maxFrequency || 8;
    const frequencyInput = $('#opsDecisionFrequency');
    frequencyInput.max = String(maxFrequency);
    if (Number(frequencyInput.value) > maxFrequency) frequencyInput.value = String(maxFrequency);
    $('#opsDecisionFrequencyGroup').hidden = kind.value !== 'frequency';
    $('#opsDecisionProfileGroup').hidden = kind.value !== 'profile';
    const profile = $('#opsDecisionProfile');
    if (!profile.dataset.ready) {
      profile.innerHTML = Object.entries(TIMETABLE_PROFILES).map(([id, value]) => `<option value="${id}">${escapeHtml(value.label)}</option>`).join('');
      profile.dataset.ready = 'true';
    }
    this.renderOperationsDecisionResult();
  }

  renderFinanceManagement() {
    const state = this.game.state;
    const snapshot = financeSnapshot(state);
    const history = financeHistory(state);
    const planned = plannedFinancialCommitments(state);
    const reserve = snapshot.cash.plannedReserve;
    const available = state.budget - reserve - planned;
    const financeInput = $('#financeReserveTarget');
    if (financeInput && document.activeElement !== financeInput) financeInput.value = String(reserve);
    this.setHtml('financeKpis', [
      ['Gotówka teraz', money(snapshot.cash.budget), 'stan budżetu kampanii'],
      ['Wynik operacyjny', money(snapshot.operating.balance), 'skumulowane obserwowane wpływy minus koszty operacyjne'],
      ['Koszty jednorazowe', money(snapshot.capital.lineConstruction + snapshot.capital.lineRebuild + snapshot.capital.fleetPurchase + snapshot.capital.investment - snapshot.capital.refunds),
        snapshot.capital.historyComplete ? 'księga od początku kampanii' : 'zarejestrowane od 1.8.0; starsza historia niedostępna'],
      ['Nagrody kampanii', money(snapshot.capital.campaignGrants), 'osobne wpływy jednorazowe; poza wynikiem operacyjnym'],
      ['Utrzymanie inwestycji', money(snapshot.capital.investmentMaintenance), 'zaksięgowane koszty tygodniowe od 1.8.0']
    ].map(([label, value, note]) => `<article><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(note)}</small></article>`).join(''));
    this.setText('financeAvailableDevelopment', money(available));

    const weeklyCommitments = (state.investments?.assets || []).reduce((sum, asset) => sum + Math.max(0, finite(asset.weeklyMaintenance)), 0);
    const forecastRows = [1, 7, 28].map(days => {
      const forecast = financeForecast(state, days, { weeklyCommitments });
      if (!forecast.available) return `<article><strong>${days === 1 ? '24 godziny' : `${days} dni`}</strong><span>Brak wystarczających danych (${forecast.observedDays}/${forecast.requiredDays} pełnych dni).</span></article>`;
      return `<article><strong>${days === 1 ? '24 godziny' : `${days} dni`}</strong><span>Modelowany wynik netto: ${money(forecast.expectedNet)}</span><small>Zakres obserwowanych scenariuszy: ${money(forecast.lowNet)} – ${money(forecast.highNet)} · koszty zobowiązań ${money(forecast.knownCommitments)}</small></article>`;
    }).join('');
    this.setHtml('financeForecast', `<div class="diagnostic-title"><strong>Prognoza finansowa</strong><span>model z pełnych dni i znanego utrzymania</span></div><div class="finance-forecast-grid">${forecastRows}</div>`);

    const recentDays = history.days.slice(-4).reverse();
    const recentWeeks = history.weeks.slice(-4).reverse();
    const rows = [
      ...recentWeeks.map(period => `<li><span><strong>Tydzień ${formatNumber(period.week)}</strong><small>Operacyjne wpływy / koszty ${money(period.revenue)} / ${money(period.cost)} · wynik ${money(period.balance)} · przepływ z zarejestrowanymi zdarzeniami ${money(period.cashFlow)}</small></span><b>${money(period.cashFlow)}</b></li>`),
      ...recentDays.map(period => `<li><span><strong>${escapeHtml(period.date)}</strong><small>Operacyjne wpływy / koszty ${money(period.revenue)} / ${money(period.cost)} · wynik ${money(period.balance)} · przepływ z zarejestrowanymi zdarzeniami ${money(period.cashFlow)}</small></span><b>${money(period.cashFlow)}</b></li>`)
    ];
    this.setHtml('financeHistory', rows.length ? rows.join('') : '<li class="empty-mini">Historia pojawi się po zarejestrowaniu pełnego okresu symulacji.</li>');
    const lineRows = (state.lines || []).map(line => ({ line,
      revenue: Number.isFinite(line.stats?.revenuePerHour) ? line.stats.revenuePerHour : null,
      cost: Number.isFinite(line.stats?.costPerHour) ? line.stats.costPerHour : null
    })).sort((a, b) => {
      const aBalance = a.revenue === null || a.cost === null ? -Infinity : a.revenue - a.cost;
      const bBalance = b.revenue === null || b.cost === null ? -Infinity : b.revenue - b.cost;
      if (aBalance === bBalance) return 0;
      return bBalance > aBalance ? 1 : -1;
    });
    this.setHtml('financeLineProfitability', lineRows.length ? lineRows.map(({ line, revenue, cost }) => {
      const observed = revenue !== null && cost !== null;
      const balance = observed ? revenue - cost : null;
      return `<li><span><strong>${escapeHtml(line.name || line.id)}</strong><small>${escapeHtml(TRANSPORT_TYPES[line.type]?.name || line.type)} · wpływy ${observed ? money(revenue) : 'brak obserwacji'}/h · koszt ${observed ? money(cost) : 'brak obserwacji'}/h</small></span><b class="${balance !== null && balance >= 0 ? 'positive' : 'negative'}">${balance === null ? '—' : `${money(balance)}/h`}</b></li>`;
    }).join('') : '<li class="empty-mini">Brak aktywnych linii.</li>');
    const goals = financeGoals(state).map(goal => `<span class="finance-goal ${goal.status}"><strong>${escapeHtml(goal.label)}</strong> · ${goal.value === null ? 'brak obserwacji' : money(goal.value)} <small>${escapeHtml(goal.source)}</small></span>`).join('');
    this.setHtml('financeGoals', `<strong>Cele i kondycja</strong>${goals}`);
  }

  operationalProposal() {
    const kind = $('#opsDecisionKind').value;
    if (kind === 'frequency') return { kind, value: Number($('#opsDecisionFrequency').value) };
    if (kind === 'profile') return { kind, profileId: $('#opsDecisionProfile').value };
    return { kind };
  }

  renderOperationsDecisionResult() {
    const lineId = $('#opsDecisionLine')?.value;
    const proposal = this.operationalProposal();
    const preview = this.opsDecisionPreviewed
      ? compareOperationalDecision(this.game.state, lineId, proposal) : null;
    const stale = Boolean(this.opsDecisionPreviewed && this.opsDecisionPreviewFingerprint
      && this.opsDecisionPreviewFingerprint !== operationalDecisionFingerprint(this.game.state, lineId, proposal));
    const result = $('#opsDecisionPreview');
    $('#opsDecisionCancelButton').hidden = !this.opsDecisionPreviewed;
    $('#opsDecisionApplyButton').hidden = !this.opsDecisionPreviewed || !preview?.ok;
    $('#opsDecisionApplyButton').disabled = this.game.state.status !== 'playing' || !preview?.ok || stale;
    $('#opsDecisionPreviewButton').textContent = stale ? 'Porównaj ponownie' : 'Porównaj wariant';
    if (!this.opsDecisionPreviewed) {
      this.setHtml('opsDecisionPreview', '<p>Wybierz linię i wariant, a następnie uruchom porównanie.</p>');
      return;
    }
    if (stale) {
      this.setHtml('opsDecisionPreview', '<p class="operations-error">Stan kampanii zmienił się od podglądu. Porównaj wariant ponownie przed otwarciem potwierdzenia.</p>');
      return;
    }
    if (!preview?.ok) {
      this.setHtml('opsDecisionPreview', `<p class="operations-error">${escapeHtml(preview?.reason || 'Wybierz działającą linię.')}</p>`);
      return;
    }
    const rate = (before, after) => `<div class="operations-comparison"><span>Obecnie</span><b>${before}</b><i aria-hidden="true">→</i><span>Wariant</span><b>${after}</b></div>`;
    const observed = preview.observed;
    const observedText = observed.load === null && observed.waiting === null
      ? 'Brak wystarczających obserwacji z kampanii.'
      : `Obserwacje teraz: obciążenie ${observed.load === null ? '—' : `${decimal(observed.load * 100)}%`}, kolejka ${observed.waiting === null ? '—' : formatNumber(observed.waiting)}, przychody ${observed.revenuePerHour === null ? '—' : `${money(observed.revenuePerHour)}/h`}.`;
    this.setHtml('opsDecisionPreview', `<strong>${escapeHtml(preview.description)} · ${escapeHtml(SERVICE_DAY_LABELS[preview.dayType] || preview.dayType)}</strong>
      ${rate(`${decimal(preview.before.requestedFrequency)} / ${decimal(preview.before.frequency)} kursów/h efektywnie`, `${decimal(preview.after.requestedFrequency)} / ${decimal(preview.after.frequency)} kursów/h efektywnie`)}
      ${rate(`${formatNumber(preview.before.capacityPerHour)} miejsc/h`, `${formatNumber(preview.after.capacityPerHour)} miejsc/h`)}
      ${rate(`${preview.before.requiredVehicles} poj. wymagane`, `${preview.after.requiredVehicles} poj. wymagane`)}
      ${rate(`${money(preview.before.costPerHour)}/h modelowo`, `${money(preview.after.costPerHour)}/h modelowo`)}
      <p>Zmiana modelowa: ${preview.delta.capacityPerHour >= 0 ? '+' : ''}${formatNumber(preview.delta.capacityPerHour)} miejsc/h; ${preview.delta.costPerHour >= 0 ? '+' : ''}${money(preview.delta.costPerHour)}/h.${preview.oneTimeCost ? ` Koszt zakupu: ${money(preview.oneTimeCost)} jednorazowo.` : ''}</p>
      <p>${escapeHtml(observedText)}</p><small>${escapeHtml(preview.assumptions.join(' '))}</small>`);
  }

  async applyOperationalDecision() {
    const lineId = $('#opsDecisionLine').value;
    const proposal = this.operationalProposal();
    const result = await applyOperationalDecisionSafely(this.game, lineId, proposal, preview => {
      const afterBudget = this.game.state.budget - preview.oneTimeCost;
      const message = preview.description + '. Zmiana miejsc/h: ' + (preview.delta.capacityPerHour >= 0 ? '+' : '') + formatNumber(preview.delta.capacityPerHour)
        + '; modelowy koszt operacyjny zmieni si\u0119 o ' + money(preview.delta.costPerHour) + '/h. '
        + (preview.oneTimeCost ? 'Zakup obni\u017Cy bud\u017Cet z ' + money(this.game.state.budget) + ' do ' + money(afterBudget) + '.' : 'Nie ma dodatkowego kosztu zakupu.')
        + ' Wyniki pasa\u017Cerskie nie s\u0105 prognozowane. Zatwierdzi\u0107 przy u\u017Cyciu mechaniki kampanii?';
      return confirmAction(message, 'Zatwierd\u017A wariant');
    }, this.opsDecisionPreviewFingerprint);

    if (!result?.ok) {
      if (!result?.cancelled) {
        this.opsDecisionPreviewed = false;
        this.opsDecisionPreviewFingerprint = null;
        this.renderOperationsDashboard();
        this.toast(result?.reason || result?.message || 'Stan kampanii si\u0119 zmieni\u0142. Wykonaj nowy podgl\u0105d decyzji.', 'warn');
      }
      return;
    }
    if (this.checkResult(result)) {
      const preview = result.preview;
      const selectedLine = this.game.state.lines.find(line => line.id === lineId);
      this.recordSessionDecision({
        type: proposal.kind === 'frequency' || proposal.kind === 'profile' ? 'frequency' : 'fleet',
        atMinute: this.game.state.elapsedMinutes,
        subjectId: lineId,
        summary: `${preview?.description || proposal.kind} · decyzja zatwierdzona dla ${selectedLine?.name || lineId}.`,
        ...(Number.isFinite(preview?.delta?.costPerHour) ? { estimatedCostPerHourDelta: preview.delta.costPerHour } : {}),
        ...(Number.isFinite(preview?.delta?.capacityPerHour) ? { modelledCapacityDelta: preview.delta.capacityPerHour } : {})
      });
      this.opsDecisionPreviewed = false;
      this.opsDecisionPreviewFingerprint = null;
      const modelled = preview ? `Model: ${preview.delta.capacityPerHour >= 0 ? '+' : ''}${formatNumber(preview.delta.capacityPerHour)} miejsc/h, koszt operacyjny ${preview.delta.costPerHour >= 0 ? '+' : ''}${money(preview.delta.costPerHour)}/h.` : 'Wariant został zastosowany przez model gry.';
      const oneTime = preview?.oneTimeCost ? ` Wydatek jednorazowy: ${money(preview.oneTimeCost)}.` : '';
      this.toast(`Decyzja zatwierdzona. ${modelled}${oneTime} Liczba pasażerów nie jest prognozowana; sprawdź późniejsze obserwacje.`);
      this.renderNetwork();
    }
  }

  renderAnalytics(minuteOfDay) {
    const { state } = this.game;
    const clock = gameClock(state.elapsedMinutes, state.calendar);
    const points = this.game.visiblePoints();
    const snapshot = diagnosticSnapshot(state, points, minuteOfDay);
    const mobility = mobilitySnapshot(state, points);
    if (this.game.markTutorialDiagnosisViewed()) this.renderTutorial();
    const originSelect = $('#mobilityOrigin'); const destinationSelect = $('#mobilityDestination');
    const originValue = originSelect?.value; const destinationValue = destinationSelect?.value;
    const options = points.filter(point => point.type !== 'stop').map(point => `<option value="${escapeHtml(point.id)}">${escapeHtml(point.name)}</option>`).join('');
    this.setHtml('mobilityOrigin', options);
    this.setHtml('mobilityDestination', options);
    if (originValue && points.some(point => point.id === originValue)) $('#mobilityOrigin').value = originValue;
    if (destinationValue && points.some(point => point.id === destinationValue)) $('#mobilityDestination').value = destinationValue;
    this.setText('mobilityActive', formatNumber(mobility.activeTrips));
    this.setText('mobilityCompleted', formatNumber(mobility.completedTrips));
    this.setText('mobilityWait', `${decimal(mobility.averageWaitMinutes)} min`);
    this.setText('mobilityJourney', `${decimal(mobility.averageJourneyMinutes)} min`);
    this.setText('mobilityTransfers', `${Math.round(mobility.transferShare * 100)}%`);
    this.setText('mobilitySatisfaction', mobility.completedSatisfaction === null ? '—' : `${decimal(mobility.completedSatisfaction)}/100`);
    this.setText('mobilityAccess', mobility.accessibility.score === null ? '—' : `${Math.round(mobility.accessibility.score * 100)}%`);
    this.setHtml('mobilityRelations', mobility.busiestRelations.length ? mobility.busiestRelations.map(item => `<li><span>${escapeHtml(item.label)}</span><b>${formatNumber(item.passengers || item.generated)}</b></li>`).join('') : '<li class="empty-mini">Relacje pojawią się po rozpoczęciu podróży.</li>');
    const mobilityFailures = mobility.failures.filter(item => item.passengers > 0);
    this.setHtml('mobilityFailures', mobilityFailures.length ? mobilityFailures.map(item => `<li><span>${escapeHtml(FAILURE_LABELS[item.reason] || item.reason)}</span><b>${formatNumber(item.passengers)}</b></li>`).join('') : '<li class="empty-mini">Brak zarejestrowanych niepowodzeń.</li>');
    const allModes = [['off', 'Zwykła'], ['demand', 'Popyt'], ['flow', 'Przewozy'], ['overload', 'Przeciążenia'], ['queues', 'Kolejki'], ['unmet', 'Braki popytu'], ['profit', 'Rentowność'], ['load', 'Odcinki'], ['travel', 'Czas'], ['access', 'Dostępność'], ['cityEvolution', 'Rozwój miasta'], ['landUse', 'Zagospodarowanie'], ['investments', 'Inwestycje']];
    const workspaceModes = {
      transport: ['off', 'overload', 'profit', 'load'],
      planning: ['off'],
      passengers: ['off', 'flow', 'overload', 'queues', 'unmet', 'load', 'travel', 'demand'],
      development: ['off', 'access', 'cityEvolution', 'landUse', 'investments'],
      operations: ['off', 'profit', 'overload', 'load']
    };
    const modes = allModes.filter(([id]) => (workspaceModes[this.atlasPreferences.view] || workspaceModes.transport).includes(id));
    const modeTitles = { off: 'Wyłącz warstwę analityczną', demand: 'Potencjał szacunkowy i wygenerowane podróże', flow: 'Zaobserwowane obciążenie pojazdów', overload: 'Podświetl odcinki o wysokim obciążeniu', queues: 'Liczba oczekujących na punktach', unmet: 'Zgromadzone niezrealizowane próby', profit: 'Obserwowany bilans linii', load: 'Wykorzystanie pojemności odcinków', travel: 'Czas oczekiwania', access: 'Dostępność punktów', cityEvolution: 'Modelowane zmiany obszarów miasta i ich dostępności', landUse: 'Model zagospodarowania i intensywności obszarów', investments: 'Planowanie i obserwacja projektów miejskich' };
    const modesSignature = `${this.atlasPreferences.view}:${modes.map(([id]) => id).join(',')}`;
    if (this.analyticsModesSignature !== modesSignature) {
      this.setHtml('analyticsModes', modes.map(([id, label]) => `<button type="button" data-action="analytics-mode" data-mode="${id}" class="${this.atlasPreferences.analyticsMode === id ? 'active' : ''}" aria-pressed="${this.atlasPreferences.analyticsMode === id}" title="${modeTitles[id]}">${label}</button>`).join(''));
      this.analyticsModesSignature = modesSignature;
    } else {
      $('#analyticsModes').querySelectorAll('[data-action="analytics-mode"]').forEach(button => {
        const selected = button.dataset.mode === this.atlasPreferences.analyticsMode;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
    }
    const legends = { demand: 'Popyt potencjalny jest estymacją modelu; obserwowane wygenerowane podróże pochodzą z symulacji.', flow: 'Grubość pokazuje zaobserwowane obciążenie pojazdów; zielony <65%, pomarańczowy 65–94%, czerwony ≥95%. To wykorzystanie miejsc, nie licznik przejazdów na segmencie.', overload: 'Czerwony odcinek osiągnął co najmniej 95% zaobserwowanego obciążenia.', queues: 'Rozmiar punktu pokazuje liczbę pasażerów aktualnie oczekujących.', unmet: 'Punkty pokazują zgromadzone, zaobserwowane niezrealizowane próby podróży.', profit: 'Kolor linii pokazuje obserwowany bilans operacyjny na godzinę.', load: 'Kolor odcinka pokazuje zaobserwowane wykorzystanie pojemności.', cityEvolution: 'Kolor oznacza atrakcyjność obszaru: czerwony niższą, żółty pośrednią, zielony wyższą. Rozmiar oznacza potencjał rozwoju. Wartości to parametry gry, nie dane demograficzne.', landUse: 'Kolor markera oznacza dominującą modelowaną funkcję terenu, rozmiar — intensywność zabudowy. Markery nie są poligonami dzielnic.', investments: 'Żółty marker oznacza projekt w realizacji, zielony ukończoną inwestycję. Podgląd nie pokazuje parceli ani dokładnego obrysu.' };
    this.setText('networkLegend', legends[this.atlasPreferences.analyticsMode] || 'Warstwa mapy korzysta z danych bieżącej symulacji. Potencjalny popyt w podsumowaniu jest estymacją.');
    this.renderAtlasNavigation();
    const problems = networkProblems(state, points);
    this.setText('networkProblemCount', `${problems.length} obserwacji`);
    this.setHtml('networkProblems', problems.length ? problems.map(item => `<li class="network-problem"><b>${escapeHtml(item.label)}</b><span>${escapeHtml(item.cause)} · ${escapeHtml(item.observed)}</span><small>${escapeHtml(item.impact)} ${escapeHtml(item.actions)}</small></li>`).join('') : '<li class="empty-mini">Brak wykrytych problemów na podstawie bieżących obserwacji.</li>');
    const history = state.networkHistory || []; const latest = history.at(-1); const previous = history.at(-2);
    const beforeChange = latest && [...history].reverse().find(item => item.networkVersion !== latest.networkVersion);
    const comparison = beforeChange || previous;
    const comparisonLabel = beforeChange ? 'przed zmianą sieci' : 'poprzedni tick';
    this.setText('networkHistorySummary', latest ? `Tick: ${formatNumber(latest.transported)} przewiezionych, ${formatNumber(latest.abandoned)} porzuconych, ${formatNumber(latest.denied)} bez dostepnej podr\u00f3\u017cy | pokrycie punkt\u00f3w ${Math.round(latest.coverage * 100)}% | dost\u0119pno\u015b\u0107 podr\u00f3\u017cy ${latest.tripAvailability === null ? 'brak obserwacji' : `${Math.round(latest.tripAvailability * 100)}%`} | wykorzystanie pojemno\u015bci ${Math.round(latest.utilization * 100)}% | przychody ${money(latest.revenue)} | koszty ${money(latest.cost)} | bilans ${money(latest.balance)}${comparison ? ` | ${comparisonLabel} (tick ${comparison.at}): ${formatNumber(comparison.transported)} przewiezionych, ${money(comparison.balance)} bilansu` : ''}` : 'Historia pojawi si\u0119 po wykonaniu ticku symulacji.');
    const daily = state.networkDailyHistory?.at(-1); const weekly = state.networkWeeklyHistory?.at(-1);
    const periodText = item => item ? `${formatNumber(item.transported)} przewiezionych | ${formatNumber(item.abandoned)} porzuconych | ${formatNumber(item.denied)} bez dostepnej podr\u00f3\u017cy | \u015brednie oczekiwanie ${decimal(item.averageWaitMinutes)} min | dost\u0119pno\u015b\u0107 podr\u00f3\u017cy ${item.tripAvailability === null ? 'brak obserwacji' : `${Math.round(item.tripAvailability * 100)}%`} | pokrycie ${Math.round(item.coverage * 100)}% | wykorzystanie miejsc ${Math.round(item.utilization * 100)}% | przychody ${money(item.revenue)} | koszty ${money(item.cost)} | bilans ${money(item.balance)}` : 'Dane pojawia sie po zako\u0144czeniu okresu.';
    this.setText('networkDailySummary', daily ? `Dzie\u0144 ${daily.date}: ${periodText(daily)}` : 'Agregat dobowy pojawi si\u0119 po pierwszym ticku.');
    this.setText('networkWeeklySummary', weekly ? `Tydzie\u0144 ${weekly.week}: ${periodText(weekly)}` : 'Agregat tygodniowy pojawi si\u0119 po pierwszym ticku.');
    this.setText('networkComparisonNote', comparison ? `tick ${comparison.at} → ${latest.at}; porównanie obserwacji, nie prognoza` : 'brak wcześniejszego okna do porównania');
    this.setHtml('topRelations', snapshot.relations.length ? snapshot.relations.map(relation => `<li><span>${escapeHtml(relation.label)}</span><b>${formatNumber(relation.count)}</b></li>`).join('') : '<li class="empty-mini">Relacje pojawią się po uruchomieniu miasta.</li>');
    const totalFailures = snapshot.failures.reduce((sum, item) => sum + item.count, 0);
    const failures = snapshot.failures.filter(item => item.count > 0);
    this.setHtml('failureReasons', failures.length ? failures.map(item => `<li title="${escapeHtml(FAILURE_LABELS[item.id])}"><span>${escapeHtml(item.label)}</span><b>${formatNumber(item.count)}</b></li>`).join('') : '<li class="empty-mini">Brak niezrealizowanych podróży.</li>');
    this.setText('failureTotal', totalFailures ? `${formatNumber(totalFailures)} rezygnacji` : 'brak rezygnacji');
    const capacity = state.lines.reduce((sum, line) => sum + lineMetrics(line, this.game.city, minuteOfDay,
      { events: state.cityEvents || [], elapsedMinutes: state.elapsedMinutes, serviceDayType: clock.dayType }).capacityPerHour, 0);
    this.setText('capacityComparison', `${formatNumber(totalWaiting(state.passengers))} oczekuje · ${formatNumber(capacity)} miejsc/h`);
    const events = [...activeCityEvents(state.cityEvents, state.elapsedMinutes), ...upcomingCityEvents(state.cityEvents, state.elapsedMinutes)];
    this.setHtml('activeEvents', events.length ? events.map(event => {
      const location = event.locationId ? this.game.city.points.find(point => point.id === event.locationId)?.name : 'Całe miasto';
      const planned = event.startMinute > state.elapsedMinutes;
      const hours = Math.max(1, Math.ceil(((planned ? event.startMinute : event.endMinute) - state.elapsedMinutes) / 60));
      return `<li class="${planned ? 'planned' : 'active'}"><b>${planned ? '◷ ' : '● '}${escapeHtml(event.title)}</b><span>${escapeHtml(location || 'Miasto')} · ${planned ? `za ${hours} h` : `jeszcze ${hours} h`}</span><small>${escapeHtml(describeEventImpact(event))}. ${escapeHtml(event.message)}</small></li>`;
    }).join('') : '<li class="empty-mini">Brak aktywnych i zapowiedzianych wydarzeń.</li>');
    const potential = latentDemand(this.game.city.points, state.lines, minuteOfDay, state.cityEvents, state.elapsedMinutes, clock.dayType, state.cityEvolution);
    const servedPotential = potential.filter(item => item.served).reduce((sum, item) => sum + item.potential, 0);
    const allPotential = potential.reduce((sum, item) => sum + item.potential, 0) || 1;
    this.setText('latentDemandSummary', `${Math.round(servedPotential / allPotential * 100)}% potencjalnego popytu w zasięgu`);
  }

  renderCityEvolutionPanel(points = this.game.visiblePoints()) {
    const panel = $('#cityEvolutionPanel');
    if (!panel) return;
    const { state } = this.game;
    const show = this.atlasPreferences.analyticsMode === 'cityEvolution';
    panel.hidden = !show;
    if (!show) return;
    const model = cityEvolutionSnapshot(state.cityEvolution);
    const visibleIds = new Set(points.filter(point => point.type !== 'stop').map(point => point.id));
    const zones = model.districts.filter(zone => visibleIds.has(zone.id));
    const select = $('#cityEvolutionDistrict');
    if (!zones.some(zone => zone.id === this.selectedEvolutionDistrict)) this.selectedEvolutionDistrict = zones[0]?.id || null;
    this.setHtml('cityEvolutionDistrict', zones.map(zone => `<option value="${escapeHtml(zone.id)}">${escapeHtml(zone.name)}</option>`).join(''));
    if (this.selectedEvolutionDistrict) select.value = this.selectedEvolutionDistrict;
    const compareSelect = $('#cityEvolutionCompareDistrict');
    if (!zones.some(zone => zone.id === this.selectedComparisonDistrict) || this.selectedComparisonDistrict === this.selectedEvolutionDistrict) this.selectedComparisonDistrict = null;
    this.setHtml('cityEvolutionCompareDistrict', `<option value="">Nie porównuj</option>${zones.filter(item => item.id !== this.selectedEvolutionDistrict).map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('')}`);
    compareSelect.value = this.selectedComparisonDistrict || '';
    const zone = model.districts.find(item => item.id === this.selectedEvolutionDistrict);
    if (!zone) { this.setHtml('cityEvolutionProfile', '<p class="empty-mini">Brak dostępnych obszarów do pokazania.</p>'); return; }
    const comparedZone = model.districts.find(item => item.id === this.selectedComparisonDistrict);
    const comparisonRows = [
      ['Mieszkańcy · model', item => formatNumber(item.residents)],
      ['Dostępność transportowa', item => `${item.transportAccess}%`],
      ['Jakość transportu', item => `${item.transportSatisfaction}/100`],
      ['Atrakcyjność mieszkaniowa', item => `${Math.round(item.residentialAttractiveness)}/100`],
      ['Atrakcyjność gospodarcza', item => `${Math.round(item.economicAttractiveness)}/100`],
      ['Potencjał rozwoju', item => `${item.growthPotential}/100`],
      ['Intensywność · rezerwa', item => `${item.landUse.intensity} · ${item.landUse.shares.reserve}%`],
      ['Popyt · model', item => `${decimal(item.demandFactor)}×`]
    ];
    this.setHtml('cityEvolutionAreaComparison', comparedZone
      ? `<div class="living-city-compare-card"><strong>${escapeHtml(zone.name)}</strong><dl>${comparisonRows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value(zone)}</dd></div>`).join('')}</dl></div><div class="living-city-compare-card"><strong>${escapeHtml(comparedZone.name)}</strong><dl>${comparisonRows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value(comparedZone)}</dd></div>`).join('')}</dl></div>`
      : '<p class="empty-mini">Wybierz drugi obszar, aby porównać bieżące wartości modelu.</p>');
    const change = value => `${value > 0 ? '+' : ''}${formatNumber(value)}`;
    const latest = model.weeklyReports.at(-1);
    const history = model.weeklyReports;
    const latestSnapshot = latest?.districtSnapshots?.find(item => item.id === zone.id);
    const priorSnapshot = [...history.slice(0, -1)].reverse().map(report => report.districtSnapshots?.find(item => item.id === zone.id)).find(Boolean);
    this.setHtml('cityEvolutionProfile', `<h3 class="living-city-area-name">${escapeHtml(zone.name)}</h3><dl class="detail-stats city-evolution-stats"><div><dt>Mieszkańcy · model</dt><dd>${formatNumber(zone.residents)} <small>(${change(zone.lastChange.residents)} w tym tygodniu)</small></dd></div><div><dt>Miejsca pracy · model</dt><dd>${formatNumber(zone.jobs)} <small>(${change(zone.lastChange.jobs)} w tym tygodniu)</small></dd></div><div><dt>Atrakcyjność mieszkaniowa</dt><dd>${Math.round(zone.residentialAttractiveness)}/100</dd></div><div><dt>Atrakcyjność gospodarcza</dt><dd>${Math.round(zone.economicAttractiveness)}/100</dd></div><div><dt>Dostępność pracy / mieszkań</dt><dd>${zone.jobAccess}% / ${zone.residentialAccess}%</dd></div><div><dt>Dostęp transportowa / jakość</dt><dd>${zone.transportAccess}% / ${zone.transportSatisfaction}/100</dd></div><div><dt>Potencjał rozwoju</dt><dd>${zone.growthPotential}/100</dd></div><div><dt>Zagospodarowanie · rezerwa</dt><dd>${escapeHtml(zone.landUse.intensity)} · ${zone.landUse.shares.reserve}%</dd></div><div><dt>Limit modelu · mieszkańcy / praca</dt><dd>${formatNumber(zone.capacity.residents)} / ${formatNumber(zone.capacity.jobs)}</dd></div></dl><p class="city-evolution-factor">Profil miejsca: ${escapeHtml(zone.profile)}. Parametry są modelowane, nie są danymi demograficznymi. Dostępność wymaga aktywnej usługi i osiągalnych, komplementarnych obszarów; przeciążenie i oczekiwanie ograniczają korzyść.</p>`);
    const delta = (key, suffix = '') => {
      const value = latestSnapshot && priorSnapshot ? latestSnapshot[key] - priorSnapshot[key] : null;
      return value === null ? '—' : `${value > 0 ? '+' : ''}${decimal(value)}${suffix}`;
    };
    this.setText('cityEvolutionComparison', latestSnapshot && priorSnapshot
      ? `Tydz. ${history.at(-2).week} → ${latest.week}: dostępność ${delta('transportAccess', ' pp')}, jakość ${delta('transportSatisfaction', ' pkt')}, atrakcyjność mieszkaniowa ${delta('residentialAttractiveness', ' pkt')}, mieszkańcy ${delta('residents')}, praca ${delta('jobs')}, popyt modelowany ${delta('demandFactor')}, inwestycje w obszarze ${delta('investmentCount')}.`
      : 'Brak porównywalnego zapisanego pomiaru dla wcześniejszego tygodnia. Historia Living City zaczyna się od pierwszego raportu po aktualizacji.');
    this.setText('cityEvolutionWeeklySummary', latest
      ? `Tydzień ${latest.week}: mieszkańcy ${change(latest.residentsDelta)}, miejsca pracy ${change(latest.jobsDelta)}, popyt modelowany ${latest.demandChangePercent > 0 ? '+' : ''}${decimal(latest.demandChangePercent)}%${latest.networkBalance === null ? '' : `, wynik sieci w tygodniu ${latest.networkWeek}: ${money(latest.networkBalance)}`}.`
      : 'Zmiany pojawią się po upływie pierwszego tygodnia symulacji.');
    const details = latest ? [
      ...latest.fastestGrowing.map(item => `Szybki wzrost: ${item.name} (${change(item.change)} mieszkańców).`),
      ...latest.declining.map(item => `Spadek: ${item.name} (${change(item.change)} mieszkańców).`),
      ...latest.transportIssues.map(item => `Problem transportowy: ${item.name} · dostępność ${item.access}% · zadowolenie ${item.satisfaction}/100.`)
    ] : [];
    this.setHtml('cityEvolutionWeeklyDetails', details.length ? details.map(item => `<li><span>${escapeHtml(item)}</span></li>`).join('') : '<li class="empty-mini">Brak tygodniowych obserwacji.</li>');
  }

  renderLandUsePanel(points = this.game.visiblePoints()) {
    const panel = $('#landUsePanel');
    if (!panel) return;
    const { state } = this.game;
    const show = this.atlasPreferences.analyticsMode === 'landUse';
    panel.hidden = !show;
    if (!show) return;
    const zones = Object.values(state.cityEvolution?.districts || {}).filter(zone => points.some(point => point.id === zone.id && point.type !== 'stop'));
    if (!zones.some(zone => zone.id === this.selectedLandUseDistrict)) this.selectedLandUseDistrict = zones[0]?.id || null;
    this.setHtml('landUseDistrict', zones.map(zone => `<option value="${escapeHtml(zone.id)}">${escapeHtml(zone.name)}</option>`).join(''));
    const select = $('#landUseDistrict'); if (this.selectedLandUseDistrict) select.value = this.selectedLandUseDistrict;
    const zone = zones.find(item => item.id === this.selectedLandUseDistrict);
    if (!zone?.landUse) { this.setHtml('landUseProfile', '<p class="empty-mini">Brak profilu zagospodarowania.</p>'); return; }
    const landUse = zone.landUse;
    const dominant = landUseDominantUse(landUse);
    const intensityLabel = { low: 'niska', medium: 'średnia', high: 'wysoka' }[landUse.intensity];
    const mix = LAND_USE_TYPES.map(use => `<div><dt>${escapeHtml(landUseLabel(use))}</dt><dd>${landUse.shares[use]}%</dd></div>`).join('');
    const direction = landUseDirection(landUse, zone);
    this.setHtml('landUseProfile', `<p class="city-evolution-factor">Dominująca funkcja: <strong>${escapeHtml(landUseLabel(dominant))}</strong> · intensywność ${intensityLabel}. Rezerwa: ${landUse.shares.reserve}% · postęp rozwoju: ${decimal(landUse.developmentProgress)}%.</p><dl class="detail-stats city-evolution-stats">${mix}<div><dt>Pojemność mieszkańców / pracy</dt><dd>${formatNumber(zone.capacity.residents)} / ${formatNumber(zone.capacity.jobs)}</dd></div><div><dt>Zasiedlenie mieszkańców / praca</dt><dd>${formatNumber(zone.residents)} / ${formatNumber(zone.jobs)}</dd></div><div><dt>Dostęp transportu / zadowolenie</dt><dd>${zone.transportAccess}% / ${zone.transportSatisfaction}/100</dd></div></dl><p class="city-evolution-factor">Kierunek modelu: ${escapeHtml(direction)}. Pojemność nie oznacza automatycznego zasiedlenia.</p>`);
    const latest = state.cityEvolution.weeklyReports.at(-1);
    this.setText('landUseWeeklySummary', latest ? `Tydzień ${latest.week}: ${latest.landUseChanges.length} zmian intensywności; ${latest.blockedByTransport.length} obszarów z rozwojem hamowanym przez transport.` : 'Zmiany pojawią się po upływie pierwszego tygodnia symulacji.');
    const selectedChange = latest?.landUseChanges.find(item => item.id === zone.id);
    const details = [
      selectedChange && `Tydzień ${selectedChange.week}: intensywność ${selectedChange.fromIntensity} → ${selectedChange.toIntensity}; +${selectedChange.reserveConverted} pp. ${landUseLabel(selectedChange.convertedUse)} z rezerwy.`,
      latest?.blockedByTransport.find(item => item.id === zone.id) && 'Rozwój obszaru jest obecnie hamowany przez niedostateczną obsługę transportową.',
      latest?.developmentPotential.find(item => item.id === zone.id) && 'Obszar należy do grupy z najwyższym bieżącym potencjałem rozwoju.'
    ].filter(Boolean);
    this.setHtml('landUseWeeklyDetails', details.length ? details.map(item => `<li><span>${escapeHtml(item)}</span></li>`).join('') : '<li class="empty-mini">W ostatnim tygodniu nie odnotowano zmiany dla tego obszaru.</li>');
  }

  renderInvestmentsPanel(points = this.game.visiblePoints()) {
    const panel = $('#investmentsPanel');
    if (!panel) return;
    const { state } = this.game;
    const show = this.atlasPreferences.analyticsMode === 'investments';
    panel.hidden = !show;
    if (!show) return;
    const zones = Object.values(state.cityEvolution?.districts || {}).filter(zone => points.some(point => point.id === zone.id && point.type !== 'stop'));
    if (!zones.some(zone => zone.id === this.selectedInvestmentDistrict)) this.selectedInvestmentDistrict = zones[0]?.id || null;
    this.setHtml('investmentDistrict', zones.map(zone => `<option value="${escapeHtml(zone.id)}">${escapeHtml(zone.name)}</option>`).join(''));
    const select = $('#investmentDistrict'); if (this.selectedInvestmentDistrict) select.value = this.selectedInvestmentDistrict;
    const zone = zones.find(item => item.id === this.selectedInvestmentDistrict);
    const served = (state.lines || []).some(line => line.stops?.includes(zone?.id));
    if (zone) {
      this.setHtml('investmentDistrictProfile', `<p class="city-evolution-factor">${escapeHtml(zone.profile)} · dostępność ${zone.transportAccess}% · rezerwa terenu ${zone.landUse.shares.reserve}% · pojemność mieszkańców/pracy ${formatNumber(zone.capacity.residents)} / ${formatNumber(zone.capacity.jobs)}. Modernizacja węzła: ${served ? 'obsługiwany przez linię' : 'wymaga istniejącej obsługi linią'}.</p>`);
    } else this.setHtml('investmentDistrictProfile', '<p class="empty-mini">Brak dostępnego obszaru.</p>');
    const options = [
      ['housing', 'Rozwój mieszkaniowy', 'Zużywa 6 pp. rezerwy i zwiększa pojemność mieszkaniową. Zasiedlenie pozostaje stopniowe i zależy od warunków miasta.'],
      ['economic', 'Rozwój gospodarczy', 'Zużywa 6 pp. rezerwy na biura, zwiększa pojemność pracy i przyszły popyt dojazdowy.'],
      ['hub', 'Modernizacja węzła', 'Zwiększa lokalny limit kolejki o 50% za poziom (maks. 2×, globalny limit 1 200 osób); wymaga obsługującej linii i kosztuje 400 zł/tydzień za poziom także po późniejszym usunięciu tej linii.']
    ];
    this.setHtml('investmentCatalog', options.map(([type, label, effect]) => {
      const item = INVESTMENT_CATALOG[type];
      return `<article class="investment-offer"><strong>${label}</strong><small>Koszt ${money(item.cost)} · ${item.weeks} tyg. · budżet po zatwierdzeniu ${money(state.budget - item.cost)}</small><p>${effect}</p><button type="button" class="secondary-button" data-action="plan-investment" data-investment-type="${type}" ${state.status !== 'playing' || !zone ? 'disabled' : ''}>Utwórz plan</button></article>`;
    }).join(''));
    this.setText('investmentBudgetSummary', `Dostępny budżet ${money(state.budget)} · nakłady miejskie ${money(state.investments.totalSpent)} · zwroty ${money(state.investments.totalRefunded)}.`);
    const current = state.investments.projects.map(project => {
      const definition = INVESTMENT_CATALOG[project.type];
      const progress = project.status === 'planned' ? 0 : Math.min(100, Math.round((state.elapsedMinutes - project.approvedAt) / (project.completesAt - project.approvedAt) * 100));
      const controls = project.status === 'planned'
        ? `<button type="button" data-action="approve-investment" data-project="${escapeHtml(project.id)}" ${state.status !== 'playing' || state.budget < project.cost ? 'disabled' : ''}>Zatwierdź · ${money(project.cost)}</button><button type="button" data-action="cancel-investment" data-project="${escapeHtml(project.id)}">Usuń plan</button>`
        : `<button type="button" data-action="cancel-investment" data-project="${escapeHtml(project.id)}" ${state.status !== 'playing' ? 'disabled' : ''}>Anuluj · zwrot 50%</button>`;
      return `<li class="investment-item"><span><b>${escapeHtml(definition.label)}</b><br>${escapeHtml(state.cityEvolution.districts[project.districtId]?.name || project.districtId)} · ${project.status === 'planned' ? 'plan' : `realizacja ${progress}%`}</span><span class="investment-actions">${controls}</span></li>`;
    });
    const completed = [...state.investments.history].filter(project => project.status === 'completed' || project.status === 'cancelled').reverse().slice(0, 4).map(project => {
      const definition = INVESTMENT_CATALOG[project.type];
      const result = project.result;
      const expected = project.expected;
      const resultText = project.status !== 'completed' || !result ? '' : project.type === 'housing'
        ? `Mieszkańcy ${formatNumber(result.residents)} · pojemność mieszkaniowa ${formatNumber(result.residentsCapacity)}${expected ? ` (Δ ${formatNumber(result.residentsCapacity - expected.residentsCapacity)})` : ''}`
        : project.type === 'economic'
          ? `Miejsca pracy ${formatNumber(result.jobs)} · pojemność pracy ${formatNumber(result.jobsCapacity)}${expected ? ` (Δ ${formatNumber(result.jobsCapacity - expected.jobsCapacity)})` : ''}`
          : `Obsługa kolejki ×${decimal(result.transportHandling)}${expected ? ` (przed ×${decimal(expected.transportHandling)})` : ''}`;
      return `<li><span><b>${escapeHtml(definition.label)}</b><br>${escapeHtml(state.cityEvolution.districts[project.districtId]?.name || project.districtId)} · ${project.status === 'completed' ? `ukończono · ${resultText}` : `anulowano · zwrot ${money(project.refund)}`}</span><span>${project.status === 'completed' ? `koszt ${money(project.cost)}` : ''}</span></li>`;
    });
    this.setHtml('investmentProjectList', [...current, ...completed].join('') || '<li class="empty-mini">Brak zaplanowanych projektów.</li>');
    const week = state.investments.weekly.at(-1);
    this.setText('investmentWeeklySummary', week ? `Tydzień ${week.week}: aktywne ${week.active}, ukończone ${week.completed}, anulowane ${week.cancelled}, nakłady ${money(week.costs)}, utrzymanie ${money(week.maintenance)}, zwroty ${money(week.refunds)}.` : 'Raport pojawi się po zamknięciu tygodnia symulacji.');
  }

  renderMobilityRelation() {
    const origin = $('#mobilityOrigin')?.value; const destination = $('#mobilityDestination')?.value;
    const clock = gameClock(this.game.state.elapsedMinutes, this.game.state.calendar);
    const context = { events: this.game.state.cityEvents || [], elapsedMinutes: this.game.state.elapsedMinutes,
      serviceDayType: clock.dayType, intervalMinutes: 0 };
    const result = diagnoseTransitRelation(this.game.state.lines, this.game.visiblePoints(), origin, destination, clock.minuteOfDay, context);
    const labels = { available: 'Dostępne połączenie', noConnection: 'Brak połączenia między tymi punktami', noService: 'Linie łączą punkty, ale teraz nie kursują',
      excessiveTime: 'Szacowany czas przekracza 100 minut', lowCapacity: 'Trasa działa, ale ma ograniczoną przepustowość', unknownPlace: 'Wybierz dwa dostępne miejsca' };
    const plan = result.plan;
    this.setText('mobilityRouteResult', `${labels[result.reason] || result.reason}${plan?.diagnostics?.totalMinutes ? ` · ${decimal(plan.diagnostics.totalMinutes)} min łącznie (oczekiwanie ${decimal(plan.diagnostics.expectedWaitMinutes)} min), ${plan.diagnostics.transfers} przesiadek, ${formatNumber(plan.diagnostics.capacityPerHour)} miejsc/h · ${plan.diagnostics.source} · ${plan.diagnostics.algorithm}` : ''}`);
  }

  renderFleet() {
    const snapshot = fleetSnapshot(this.game.state);
    this.setHtml('fleetList', Object.entries(snapshot).map(([id, fleet]) => {
      const type = TRANSPORT_TYPES[id];
      return `<div class="fleet-row"><span class="fleet-symbol" style="--transport:${type.color}">${type.short}</span><span><strong>${escapeHtml(type.name)}</strong><small>${fleet.assigned} z ${fleet.owned} używanych · rezerwa ${fleet.reserve}</small></span><button type="button" data-action="purchase-fleet" data-vehicle-type="${id}" ${this.game.state.status !== 'playing' || this.game.state.budget < type.vehicleCost ? 'disabled' : ''}>＋ ${money(type.vehicleCost)}</button></div>`;
    }).join(''));
  }

  renderNetwork() {
    const { state, city } = this.game;
    if (!state.lines.some(line => line.id === this.selectedLineId)) this.selectedLineId = null;
    const revenue = state.lines.reduce((sum, line) => sum + finite(line.stats?.revenuePerHour), 0);
    const costs = state.lines.reduce((sum, line) => sum + finite(line.stats?.costPerHour), 0);
    const visibleLines = filterAndSortLines(state.lines, this.atlasPreferences.lineFilter, this.atlasPreferences.lineSort);
    $('#atlasLineFilter').value = this.atlasPreferences.lineFilter;
    $('#atlasLineSort').value = this.atlasPreferences.lineSort;
    this.setText('networkCount', `${visibleLines.length} / ${state.lines.length} linii`);
    this.setHtml('networkSummary', state.lines.length ? `<span>Wpływy / h <b class="positive">${money(revenue)}</b></span><span>Koszty linii / h <b>${money(costs)}</b></span><span>Rezerwa / h <b>${money(state.fleetReserveCostPerHour || 0)}</b></span>` : '');
    this.setHtml('lineList', visibleLines.length ? visibleLines.map((line, index) => {
      const type = TRANSPORT_TYPES[line.type];
      const stats = line.stats || {};
      const from = city.points.find(point => point.id === line.stops[0]);
      const to = city.points.find(point => point.id === line.stops.at(-1));
      return `<button type="button" class="line-item ${line.id === this.selectedLineId ? 'selected' : ''} ${finite(stats.load) > .9 ? 'busy' : ''}" data-action="select-line" data-line="${escapeHtml(line.id)}" style="--transport:${line.color || type.color}" aria-expanded="${line.id === this.selectedLineId}"><b class="line-badge">${escapeHtml(line.name || `${type.short}${index + 1}`)}</b><span class="line-item-copy"><strong>${escapeHtml(from?.name)} → ${escapeHtml(to?.name)}</strong><small>${line.stops.length} przyst. · ${line.vehicles} poj. · ${decimal(finite(stats.load) * 100)}% zajętości</small></span><span class="line-profit ${finite(stats.balancePerHour) < 0 ? 'negative' : 'positive'}">${money(stats.balancePerHour)}<small>/ h</small></span></button>`;
    }).join('') : state.lines.length ? '<p class="empty-state">Brak linii dla wybranego filtra.</p>' : '<p class="empty-state">Pierwsza linia nada miastu rytm.<br>Wybierz połączenie dowozowe i zaplanuj trasę.</p>');
    this.renderDetails();
    const networkSection = $('.network-section');
    const lineDetail = $('#lineDetail');
    const lineList = $('#lineList');
    const inspectorSlot = $('#atlasLineInspectorSlot');
    if (this.selectedLineId && inspectorSlot) inspectorSlot.append(lineDetail);
    else networkSection.append(lineDetail);
    this.renderOperationsDashboard();
  }

  renderDetails() {
    const { state, city } = this.game;
    const line = state.lines.find(line => line.id === this.selectedLineId);
    const container = $('#lineDetail');
    container.classList.toggle('is-hidden', !line);
    if (!line) { this.detailLineId = null; return; }
    const type = TRANSPORT_TYPES[line.type];
    const stats = line.stats || {};
    const clock = gameClock(state.elapsedMinutes, state.calendar);
    this.selectedServiceDayType ||= clock.dayType;
    const metrics = lineMetrics(line, city, clock.minuteOfDay,
      { events: state.cityEvents || [], elapsedMinutes: state.elapsedMinutes, serviceDayType: clock.dayType });
    if (this.detailLineId !== line.id) {
      this.routeEditSegmentIndex = 0;
      container.innerHTML = `<header class="line-inspector-hero"><span class="line-inspector-mode" data-detail="transport-type"></span><div class="line-inspector-title"><span class="section-kicker">Inspektor linii</span><strong data-detail="name"></strong></div><span class="line-inspector-load" data-detail="hero-load"></span></header><p class="detail-route" data-detail="route"></p><ol class="line-route-stops" data-detail="route-stops" aria-label="Kolejność przystanków"></ol><div class="line-inspector-kpis"><div><span>Przewozy</span><strong data-detail="carried"></strong></div><div><span>Flota</span><strong data-detail="vehicles"></strong></div><div><span>Bilans / h</span><strong data-detail="balance"></strong></div></div><dl class="detail-stats"><div><dt>Długość</dt><dd data-detail="distance"></dd></div><div><dt>Przejazd w jedną stronę</dt><dd data-detail="travel"></dd></div><div><dt>Wpływy / h</dt><dd class="positive" data-detail="revenue"></dd></div><div><dt>Koszt / h</dt><dd data-detail="cost"></dd></div><div><dt>Dotacja pasażerokm</dt><dd data-detail="subsidy"></dd></div><div><dt>Średni czas oczekiwania</dt><dd data-detail="wait"></dd></div><div><dt>Kolejka tej linii</dt><dd data-detail="waiting"></dd></div></dl><div class="load-heading"><span>Wykorzystanie przepustowości</span><b data-detail="load"></b></div><div class="load-track"><i id="detailLoadBar"></i></div><p class="line-diagnosis" data-detail="diagnosis"></p><section class="timetable-control" aria-labelledby="timetableTitle"><div class="timetable-heading"><div><span class="section-kicker">Rozkład jazdy</span><strong id="timetableTitle">Częstotliwość w ciągu doby</strong></div><select data-timetable-profile data-line="${escapeHtml(line.id)}" aria-label="Gotowy profil rozkładu"></select></div><p class="timetable-current" data-current-period></p><p class="timetable-overview" data-detail="frequency"></p><div class="timetable-periods" data-timetable-periods></div><p class="timetable-capacity" data-timetable-capacity></p><button type="button" class="text-button timetable-restore" data-action="restore-timetable" data-line="${escapeHtml(line.id)}">Przywróć poprzednią konfigurację</button></section><div class="fleet-line-actions"><button type="button" data-action="unassign-vehicle" data-line="${escapeHtml(line.id)}">− Do rezerwy</button><button type="button" data-action="assign-vehicle" data-line="${escapeHtml(line.id)}">＋ Z rezerwy</button></div><button class="secondary-button" type="button" data-action="buy-vehicle" data-line="${escapeHtml(line.id)}" id="buyVehicleButton"></button><div class="line-actions"><button type="button" data-action="edit-line" data-line="${escapeHtml(line.id)}">${line.type === 'tram' ? 'Edytuj przebieg torów' : 'Edytuj przystanki'}</button><button type="button" class="danger-button" data-action="delete-line" data-line="${escapeHtml(line.id)}">Usuń linię</button></div>`;
      container.insertAdjacentHTML('beforeend', `<section class="line-stop-insert" aria-label="Wstaw przystanek do istniejącej linii"><strong>Wstaw przystanek na odcinku</strong><label>Odcinek<select data-edit-segment aria-label="Wybierz sąsiedni odcinek"></select></label><label>Przystanek<select data-edit-stop aria-label="Wybierz odkryty przystanek"></select></label><button type="button" class="secondary-button" data-action="insert-stop-line" data-line="${escapeHtml(line.id)}">Pokaż podgląd zmiany</button><small>Wstawienie pozostaje wersją roboczą. Koszt zostanie pobrany dopiero po zatwierdzeniu przebudowy.</small></section>`);
      if (line.type === 'bus') container.insertAdjacentHTML('beforeend', `<section class="route-waypoint-tools" aria-label="Zmień przebieg autobusu">
        <strong>Zmień przebieg</strong><p>Włącz narzędzie, a następnie przeciągnij żółty odcinek na wybraną drogę w Atlas Vector. To narzędzie zmienia drogę przejazdu, nie dodaje przystanku.</p>
        <label>Odcinek<select data-route-edit-segment aria-label="Odcinek do przywrócenia automatycznej trasy"></select></label>
        <div class="route-waypoint-actions"><button type="button" class="secondary-button" data-action="route-edit-toggle" data-line="${escapeHtml(line.id)}" aria-pressed="false">Zmień przebieg na mapie</button>
          <button type="button" data-action="route-waypoint-undo">Cofnij</button><button type="button" data-action="route-waypoint-redo">Ponów</button></div>
        <div class="route-waypoint-actions"><button type="button" data-action="route-waypoint-remove" data-line="${escapeHtml(line.id)}">Usuń punkt na wybranym odcinku</button><button type="button" data-action="route-waypoint-restore" data-line="${escapeHtml(line.id)}">Przywróć automatyczny przebieg</button></div>
        <ol data-route-waypoint-list aria-label="Zapisane punkty pośrednie"></ol>
        <small>Przeciąganie tworzy wyłącznie podgląd. Koszt zostanie pobrany dopiero po „Zapisz zmiany”. Anulowanie pozostawia linię i budżet bez zmian.</small>
      </section>`);
      this.detailLineId = line.id;
    }
    const segmentSelect = container.querySelector('[data-edit-segment]');
    segmentSelect.innerHTML = line.stops.slice(1).map((id, index) => {
      const from = city.points.find(point => point.id === line.stops[index]);
      const to = city.points.find(point => point.id === id);
      return `<option value="${index}">${escapeHtml(from?.name || line.stops[index])} → ${escapeHtml(to?.name || id)}</option>`;
    }).join('');
    const routeSegmentSelect = container.querySelector('[data-route-edit-segment]');
    if (routeSegmentSelect) {
      routeSegmentSelect.innerHTML = segmentSelect.innerHTML;
      this.routeEditSegmentIndex = Math.max(0, Math.min(line.stops.length - 2, this.routeEditSegmentIndex || 0));
      routeSegmentSelect.value = String(this.routeEditSegmentIndex);
      routeSegmentSelect.onchange = () => { this.routeEditSegmentIndex = Number(routeSegmentSelect.value); this.renderRouteWaypointList(line); };
      const active = this.routeEditingActive && state.editingLineId === line.id;
      const toggle = container.querySelector('[data-action="route-edit-toggle"]');
      toggle?.classList.toggle('active', active); toggle?.setAttribute('aria-pressed', String(active));
      if (toggle) toggle.textContent = active ? 'Wyłącz „Zmień przebieg”' : 'Zmień przebieg na mapie';
      const undo = container.querySelector('[data-action="route-waypoint-undo"]');
      const redo = container.querySelector('[data-action="route-waypoint-redo"]');
      if (undo) undo.disabled = !this.game.routeWaypointUndo.length;
      if (redo) redo.disabled = !this.game.routeWaypointRedo.length;
      const hasSegmentWaypoints = (this.game.routeWaypointDraft || []).some(item => item.afterStopIndex === this.routeEditSegmentIndex);
      container.querySelector('[data-action="route-waypoint-remove"]').disabled = !hasSegmentWaypoints;
      container.querySelector('[data-action="route-waypoint-restore"]').disabled = !hasSegmentWaypoints;
      this.renderRouteWaypointList(line);
    }
    const stopSelect = container.querySelector('[data-edit-stop]');
    const candidates = this.game.visiblePoints().filter(point => point.type === 'stop' && !line.stops.includes(point.id));
    stopSelect.innerHTML = candidates.map(point => `<option value="${escapeHtml(point.id)}">${escapeHtml(point.name)}</option>`).join('');
    stopSelect.disabled = candidates.length === 0;
    container.querySelector('[data-action="insert-stop-line"]').disabled = candidates.length === 0 || state.status !== 'playing';
    const timetableControl = container.querySelector('.timetable-control');
    if (!timetableControl.dataset.calendarReady) {
      timetableControl.innerHTML = `<div class="timetable-heading"><div><span class="section-kicker">Kalendarz kursowania</span><strong id="timetableTitle">Częstotliwość według typu dnia</strong></div></div><label class="calendar-field">Typ dnia<select data-service-day></select></label><label class="same-day-toggle"><input type="checkbox" data-same-every-day data-line="${escapeHtml(line.id)}">Taki sam rozkład każdego dnia</label><div class="calendar-copy"><label>Kopiuj rozkład z<select id="timetableCopySource" data-timetable-copy-source></select></label><button type="button" class="secondary-button" data-action="copy-timetable-day" data-line="${escapeHtml(line.id)}">Kopiuj do wybranego dnia</button></div><div class="calendar-special-actions"><button type="button" class="text-button" data-action="toggle-special-today" data-line="${escapeHtml(line.id)}"></button><button type="button" class="text-button" data-action="toggle-special-next" data-line="${escapeHtml(line.id)}"></button></div><p class="timetable-next-day" data-next-day></p><div class="timetable-heading"><strong>Gotowy profil</strong><select data-timetable-profile data-line="${escapeHtml(line.id)}" aria-label="Gotowy profil rozkładu"></select></div><p class="timetable-current" data-current-period></p><p class="timetable-overview" data-detail="frequency"></p><div class="timetable-periods" data-timetable-periods></div><p class="timetable-capacity" data-timetable-capacity></p><button type="button" class="text-button timetable-restore" data-action="restore-timetable" data-line="${escapeHtml(line.id)}">Przywróć poprzednią konfigurację</button>`;
      timetableControl.dataset.calendarReady = 'true';
    }
    const values = {
      name: `${line.name || type.name} · ${type.name}`,
      'transport-type': line.type === 'tram' ? 'TRAMWAJ' : 'AUTOBUS',
      route: line.stops.map(id => city.points.find(point => point.id === id)?.name || id).join(' → '),
      'hero-load': `${decimal(finite(stats.load) * 100)}% obciążenia`,
      distance: `${decimal(line.distanceKm)} km`, travel: `${decimal(metrics.travelMinutes)} min`,
      revenue: money(stats.revenuePerHour), cost: money(stats.costPerHour), balance: money(stats.balancePerHour),
      carried: formatNumber(stats.carried), wait: `${decimal(stats.avgWaitMinutes)} min`, waiting: `${formatNumber(stats.waiting)} os.`,
      subsidy: money(stats.subsidy), vehicles: `${metrics.activeVehicles}/${line.vehicles} aktywne · ${metrics.idleVehicles} rezerwa`, load: `${decimal(finite(stats.load) * 100)}%`,
      frequency: metrics.effectiveFrequency
        ? `Teraz: co ${decimal(metrics.intervalMinutes)} min · ${decimal(metrics.effectiveFrequency)} kursów/h.`
        : 'Teraz kursy są wyłączone. Następny aktywny przedział uruchomi linię ponownie.',
      diagnosis: this.lineDiagnosis(line, metrics)
    };
    Object.entries(values).forEach(([key, value]) => { const element = container.querySelector(`[data-detail="${key}"]`); if (element.textContent !== value) element.textContent = value; });
    const routeStops = container.querySelector('[data-detail="route-stops"]');
    const stopMarkup = line.stops.map((id, index) => {
      const name = city.points.find(point => point.id === id)?.name || id;
      return `<li><span>${index + 1}</span><b title="${escapeHtml(name)}">${escapeHtml(name)}</b></li>`;
    }).join('');
    if (routeStops.dataset.signature !== stopMarkup) { routeStops.innerHTML = stopMarkup; routeStops.dataset.signature = stopMarkup; }
    const heroLoad = container.querySelector('[data-detail="hero-load"]');
    heroLoad.dataset.busy = String(finite(stats.load) > .9);
    const heroCarried = container.querySelector('.line-inspector-kpis [data-detail="carried"]');
    const heroFleet = container.querySelector('.line-inspector-kpis [data-detail="vehicles"]');
    const heroBalance = container.querySelector('.line-inspector-kpis [data-detail="balance"]');
    heroCarried.textContent = values.carried;
    heroFleet.textContent = values.vehicles;
    heroBalance.textContent = values.balance;
    heroBalance.className = finite(stats.balancePerHour) < 0 ? 'negative' : 'positive';
    container.querySelector('[data-detail="balance"]').className = finite(stats.balancePerHour) < 0 ? 'negative' : 'positive';
    $('#detailLoadBar').style.width = `${Math.min(100, finite(stats.load) * 100)}%`;
    $('#detailLoadBar').classList.toggle('busy', finite(stats.load) > .9);
    this.renderTimetable(line, metrics, clock.minuteOfDay, state.status !== 'playing', clock);
    const vehicleCost = finite(type.vehicleCost);
    this.setText('buyVehicleButton', `＋ Kup pojazd${vehicleCost ? ` · ${money(vehicleCost)}` : ''}`);
    $('#buyVehicleButton').disabled = state.status !== 'playing';
    $('#buyVehicleButton').classList.toggle('unaffordable', vehicleCost > state.budget);
    const fleet = fleetSnapshot(state)[line.type];
    container.querySelector('[data-action="assign-vehicle"]').disabled = state.status !== 'playing' || fleet.reserve < 1 || line.vehicles >= 16;
    container.querySelector('[data-action="unassign-vehicle"]').disabled = state.status !== 'playing' || line.vehicles <= 1;
    container.querySelectorAll('.line-actions button').forEach(button => { button.disabled = state.status !== 'playing'; });
  }

  renderRouteWaypointList(line) {
    const root = $('#lineDetail [data-route-waypoint-list]');
    if (!root) return;
    const waypoints = this.game.state.editingLineId === line.id ? this.game.routeWaypointDraft : (line.routeWaypoints || []);
    const segmentItems = waypoints.map((item, index) => ({ item, index })).filter(entry => entry.item.afterStopIndex === this.routeEditSegmentIndex);
    root.innerHTML = segmentItems.length ? segmentItems.map((entry, localIndex) => `<li><span>Droga OSM ${escapeHtml(entry.item.wayId)} · punkt pośredni ${localIndex + 1}</span><button type="button" data-action="route-waypoint-remove" data-line="${escapeHtml(line.id)}" data-waypoint-index="${localIndex}" aria-label="Usuń punkt pośredni ${localIndex + 1}">Usuń</button></li>`).join('')
      : '<li class="empty-mini">Automatycznie wyznaczony przebieg dla tego odcinka.</li>';
  }

  renderTimetable(line, metrics, minuteOfDay, disabled, clock) {
    const timetable = this.game.state.lines.find(item => item.id === line.id)?.timetable;
    if (!timetable) return;
    const root = $('#lineDetail');
    const dayType = this.selectedServiceDayType || clock.dayType;
    const section = timetableForDay(timetable, dayType);
    const daySelect = root.querySelector('[data-service-day]');
    if (!daySelect.dataset.ready) {
      daySelect.innerHTML = SERVICE_DAY_TYPES.map(type => `<option value="${type}">${SERVICE_DAY_LABELS[type]}</option>`).join('');
      daySelect.dataset.ready = 'true';
    }
    daySelect.value = dayType;
    daySelect.disabled = disabled;
    const sameEveryDay = root.querySelector('[data-same-every-day]');
    sameEveryDay.checked = timetable.sameEveryDay;
    sameEveryDay.disabled = disabled;
    const copySource = root.querySelector('[data-timetable-copy-source]');
    if (!copySource.dataset.ready) {
      copySource.innerHTML = SERVICE_DAY_TYPES.map(type => `<option value="${type}">${SERVICE_DAY_LABELS[type]}</option>`).join('');
      copySource.dataset.ready = 'true';
    }
    if (copySource.value === dayType) copySource.value = SERVICE_DAY_TYPES.find(type => type !== dayType);
    copySource.disabled = disabled || timetable.sameEveryDay;
    const copyButton = root.querySelector('[data-action="copy-timetable-day"]');
    copyButton.disabled = disabled || timetable.sameEveryDay || copySource.value === dayType;
    const todayIsSpecial = clock.dayType === 'special';
    const nextDay = calendarAt(this.game.state.elapsedMinutes + 1440, this.game.state.calendar);
    root.querySelector('[data-action="toggle-special-today"]').textContent = todayIsSpecial ? 'Usuń oznaczenie dnia specjalnego' : 'Oznacz dziś jako dzień specjalny';
    root.querySelector('[data-action="toggle-special-today"]').disabled = disabled;
    root.querySelector('[data-action="toggle-special-next"]').textContent = nextDay.dayType === 'special' ? 'Usuń oznaczenie jutra jako specjalnego' : 'Oznacz jutro jako dzień specjalny';
    root.querySelector('[data-action="toggle-special-next"]').disabled = disabled;
    root.querySelector('[data-next-day]').textContent = `Dziś: ${clock.weekday}, ${clock.date} · jutro: ${nextDay.weekday}, ${nextDay.date} (${nextDay.dayTypeLabel}).`;
    const profile = root.querySelector('[data-timetable-profile]');
    const profileOptions = [
      ...Object.entries(TIMETABLE_PROFILES).map(([id, value]) => `<option value="${id}">${value.label}</option>`),
      '<option value="custom">Własny</option>', '<option value="legacy-uniform">Jednolity ze starszego zapisu</option>'
    ];
    if (!profile.dataset.ready) { profile.innerHTML = profileOptions.join(''); profile.dataset.ready = 'true'; }
    profile.dataset.dayType = dayType;
    profile.value = section.profileId;
    profile.disabled = disabled;
    const rows = root.querySelector('[data-timetable-periods]');
    if (!rows.dataset.ready) {
      rows.innerHTML = section.periods.map(period => `<div class="timetable-row" data-timetable-row="${escapeHtml(period.id)}"><div class="timetable-row-heading"><strong>${escapeHtml(period.label)}</strong><span>${formatTimetableTime(period.startMinute)}–${formatTimetableTime(period.endMinute)}</span></div><output data-frequency-value></output><input type="range" min="0" max="${TRANSPORT_TYPES[line.type].maxFrequency}" step="0.5" data-line="${escapeHtml(line.id)}" data-day-type="${dayType}" data-timetable-frequency="${escapeHtml(period.id)}" aria-label="${escapeHtml(period.label)} — kursy na godzinę"><small data-period-metrics></small></div>`).join('');
      rows.dataset.ready = 'true';
    }
    rows.querySelectorAll('[data-timetable-frequency]').forEach(input => { input.dataset.dayType = dayType; });
    const active = periodAt(section, minuteOfDay);
    root.querySelector('[data-current-period]').textContent = active
      ? `${dayType === clock.dayType ? 'Teraz' : SERVICE_DAY_LABELS[dayType]}: ${active.label} · ${active.frequency ? `co ${decimal(60 / active.frequency)} min` : 'kursy wyłączone'}` : 'Brak aktywnego przedziału.';
    for (const period of section.periods) {
      const row = rows.querySelector(`[data-timetable-row="${CSS.escape(period.id)}"]`);
      const input = row.querySelector('input');
      input.disabled = disabled;
      input.value = period.frequency;
      row.querySelector('[data-frequency-value]').textContent = period.frequency ? `${decimal(period.frequency)} kursów/h` : 'Kursy wyłączone';
      row.classList.toggle('is-current', active?.id === period.id);
      const periodLine = { ...line, timetable: { ...timetable, profiles: { ...timetable.profiles, [dayType]: section } } };
      const periodMetrics = lineMetrics(periodLine, this.game.city, period.startMinute,
        { events: this.game.state.cityEvents || [], elapsedMinutes: this.game.state.elapsedMinutes, serviceDayType: dayType });
      const deficit = Math.max(0, periodMetrics.requiredVehicles - line.vehicles);
      const capacityState = line.stats?.waiting > 0 || line.stats?.load >= 0.9 ? ' · możliwy niedobór przepustowości' : '';
      row.querySelector('[data-period-metrics]').textContent = `${money(periodMetrics.costPerHour)}/h · ${periodMetrics.requiredVehicles} poj. wymagane${deficit ? ` · brakuje ${deficit}` : ''}${capacityState}`;
    }
    const currentCapacity = metrics.capacityPerHour;
    const capacityNote = line.stats?.waiting > 0 || line.stats?.load >= 0.9
      ? `Kolejka ${formatNumber(line.stats.waiting)} os. · obciążenie ${decimal(finite(line.stats.load) * 100)}% wskazują na możliwy niedobór. `
      : 'Brak bieżącego sygnału przeciążenia. ';
    root.querySelector('[data-timetable-capacity]').textContent = `${capacityNote}Przepustowość w tym przedziale: ${formatNumber(currentCapacity)} miejsc/h. Koszt uwzględnia aktywną flotę, utrzymanie i kilometry według obecnego modelu.`;
    root.querySelector('[data-action="restore-timetable"]').disabled = disabled || !line.previousTimetable;
  }

  lineDiagnosis(line, metrics) {
    const stats = line.stats || {};
    if (line.routingUnavailable) return `TRASA NIEDOSTĘPNA — ${line.routingUnavailable} Zachowano zapis geometrii; brak kursów i obsłużonych przejazdów. Edytuj lub przebuduj linię, aby przywrócić usługę.`;
    if (metrics.eventCapacityMultiplier === 0) return 'Aktywne wydarzenie wstrzymało tę linię na wskazanym odcinku. Uruchom objazd albo wzmocnij alternatywne połączenia.';
    if (metrics.eventSpeedMultiplier < .8) return 'Lokalne zakłócenie mocno spowalnia trasę. Sprawdź wydarzenia i rozważ objazd lub dodatkową linię.';
    if (line.ageMinutes < 60) return 'Nowa linia zbiera pierwszych pasażerów. Daj jej godzinę czasu miejskiego i obserwuj wyniki.';
    if (finite(stats.load) > .88 && finite(stats.waiting) > 0) return 'Duży popyt i kolejka. Dodatkowy pojazd lub częstsze kursy mogą zwiększyć przepustowość.';
    if (finite(stats.balancePerHour) < 0 && finite(stats.carried) === 0) return 'Brak pasażerów. Sprawdź połączenie z pozostałą siecią i kierunki podróży.';
    if (finite(stats.balancePerHour) < 0) return 'Bilety nie pokrywają utrzymania. Ogranicz puste kursy lub połącz trasę z większą liczbą dzielnic.';
    if (metrics.effectiveFrequency + .05 < metrics.requestedFrequency) return 'Przydzielona flota ogranicza wybraną częstotliwość. Więcej pojazdów skróci odstępy między kursami.';
    return 'Wpływy pokrywają utrzymanie. Obserwuj kolejkę i zapełnienie w godzinach szczytu.';
  }

  renderProgress(unlocked, counts) {
    const rows = [['Tramwaj', counts.bus, 2, 'tram'], ['Metro', counts.tram, 3, 'metro'], ['Kolej aglomeracyjna', counts.tram, 3, 'suburban'], ['Kolej międzymiastowa', counts.tram, 4, 'intercity']];
    this.setHtml('progressList', rows.map(([name, value, target, type]) => `<div class="progress-row"><span>${name}</span><div><i style="width:${unlocked.includes(type) ? 100 : Math.min(100, finite(value) / target * 100)}%"></i></div><b>${unlocked.includes(type) ? '✓' : `${Math.min(finite(value), target)}/${target}`}</b></div>`).join(''));
    this.setText('nextUnlock', unlocked.length === 5 ? 'Pełny wybór transportu' : Object.values(TRANSPORT_TYPES).find(type => !unlocked.includes(type.id))?.name || '');
    this.setText('airportRule', this.game.visiblePoints().some(point => point.type === 'airport') ? 'Lotnisko dostępne. Dodaj Balice do swojej sieci.' : 'Lotnisko: 3 działające metro lub 2 koleje aglomeracyjne albo 1 kolej IC + 2 metro.');
  }

  unlockCopy(type, counts) {
    if (type === 'tram') return `${finite(counts.bus)}/2 użyteczne linie autobusowe`;
    if (type === 'metro' || type === 'suburban') return `${finite(counts.tram)}/3 użyteczne linie tramwajowe`;
    return `${finite(counts.tram)}/4 użyteczne linie tramwajowe`;
  }

  renderSummary() {
    if (this.summaryShown) return;
    this.summaryShown = true;
    const { state } = this.game;
    const won = state.status === 'won';
    const goals = campaignObjectives(this.game);
    const challenge = state.campaign.challenge;
    const challengeDefinition = getCampaignChallenge(challenge?.id);
    const challengeSummary = challenge?.summary;
    this.setText('summaryEmblem', won ? '✦' : '↘');
    this.setText('summaryEyebrow', challengeDefinition ? `${challengeDefinition.name} · ${won ? 'wynik' : 'koniec'}` : won ? 'Kampania ukończona' : 'Koniec kampanii');
    this.setText('summaryTitle', challengeDefinition ? (won ? 'Wyzwanie ukończone.' : 'Termin lub kondycja zakończyły wyzwanie.') : won ? 'Kraków w dobrych rękach.' : 'Miasto potrzebuje nowego planu.');
    const reasons = { bankruptcy: 'Budżet spadł poniżej dopuszczalnego zadłużenia.', satisfaction: 'Mieszkańcy zbyt długo czekali na sprawny transport.', unhappiness: 'Zadowolenie mieszkańców zbyt długo pozostawało na krytycznym poziomie.' };
    this.setText('summaryDescription', challengeDefinition
      ? `${challengeDefinition.description} ${state.lossReason || (won ? 'Zrealizowano wszystkie mierzone cele.' : 'Kampania została zakończona.')}`
      : won ? 'Połączyłeś dzielnice i lotnisko, przewiozłeś mieszkańców i zbudowałeś rentowną sieć. Kraków rusza dalej dzięki Tobie.' : `${reasons[state.lossReason] || state.lossReason || 'Nie udało się utrzymać sprawnej i wypłacalnej sieci.'} Spróbuj krótszych tras, wspólnych przystanków i ostrożniejszej rozbudowy.`);
    const sessionMinutes = finite(state.realElapsedSeconds || state.playSeconds) / 60;
    this.setHtml('summaryStats', [
      ['Przewiezieni pasażerowie', formatNumber(state.carried)], ['Zrealizowane cele', `${goals.filter(goal => goal.completed).length}/${goals.length}`],
      ['Zadowolenie', `${formatNumber(state.satisfaction)}%`], ['Budżet końcowy', money(state.budget)],
      ['Aktywne linie', `${state.lines.length}`], ['Czas kampanii', sessionMinutes ? `${decimal(sessionMinutes)} min` : gameClock(state.elapsedMinutes, state.calendar).label]
    ].map(([label, value]) => `<div><span>${label}</span><strong>${value}</strong></div>`).join(''));
    const challengeDetails = $('#challengeSummaryDetails');
    challengeDetails.hidden = !challengeDefinition;
    challengeDetails.innerHTML = challengeDefinition && challengeSummary ? `<h3>Bilans wyzwania</h3><div class="challenge-summary-grid"><p><strong>Czas symulacji</strong><span>${decimal(challengeSummary.elapsedMinutes / 60)} godz.</span></p><p><strong>Wynik operacyjny ostatniego tygodnia</strong><span>${money(challengeSummary.operatingBalance)}</span></p><p><strong>Zmiana mieszkańców · ${escapeHtml(challengeSummary.targetDistrict)}</strong><span>${formatNumber(challengeSummary.residentsDelta)}</span></p><p><strong>Zmiana miejsc pracy</strong><span>${formatNumber(challengeSummary.jobsDelta)}</span></p><p><strong>Ukończone inwestycje</strong><span>${challengeSummary.completedInvestments}</span></p></div><h4>Zrealizowane cele</h4><ul>${goals.filter(goal => challengeSummary.completedGoalIds.includes(goal.id)).map(goal => `<li>${escapeHtml(goal.title)}</li>`).join('') || '<li>Brak</li>'}</ul><h4>Niezrealizowane cele</h4><ul>${goals.filter(goal => challengeSummary.missedGoalIds.includes(goal.id)).map(goal => `<li>${escapeHtml(goal.title)}</li>`).join('') || '<li>Brak</li>'}</ul>` : '';
    const dialog = $('#summaryDialog');
    dialog.classList.toggle('won', won);
    if (!dialog.open) dialog.showModal();
  }

  event(message) {
    this.setText('eventMessage', message);
    this.setText('eventTime', gameClock(this.game.state.elapsedMinutes, this.game.state.calendar).label.split('·')[1]?.trim() || '06:00');
  }

  toast(message, kind = '') {
    if (!message) return;
    const stack = $('#toastStack');
    const mobile = window.matchMedia('(max-width: 760px)').matches;
    if (mobile) stack.replaceChildren();
    else while (stack.children.length >= 3) stack.firstElementChild.remove();
    stack.classList.toggle('panel-open', mobile && $('#buildPanel').classList.contains('open'));
    const toast = document.createElement('div');
    toast.className = `toast ${kind}`;
    toast.textContent = message;
    stack.append(toast);
    this.later(() => toast.remove(), kind === 'warn' ? 5000 : 3800);
  }

  destroy() {
    this.abortController.abort();
    this.tutorialPreviewObserver?.disconnect();
    this.timers.forEach(clearTimeout); this.timers.clear();
    this.closePanel();
    $('#summaryDialog').close();
    $('#toastStack').replaceChildren();
  }
}

import { loadRoutingGraph } from './routing.js?v=15';
