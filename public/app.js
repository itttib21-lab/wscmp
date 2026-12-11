(() => {
  const app = document.querySelector('#app');
  const dialog = document.querySelector('#entry-dialog');
  const form = document.querySelector('#entry-form');
  const toastElement = document.querySelector('#toast');
  const STORAGE_KEY = 'sc-duo-league-session-v1';
  const TACTIC_COPY = {
    balanced: { icon: '↔', note: 'Надёжная структура' },
    press: { icon: '↑', note: 'Давление выше' },
    counter: { icon: '↗', note: 'Игра на рывке' },
    lowBlock: { icon: '↓', note: 'Закрыть зоны' },
  };
  const state = {
    session: null,
    room: null,
    activeTab: 'overview',
    selectedRound: null,
    pending: false,
    polling: false,
    pollTimer: null,
    toastTimer: null,
  };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]);
  }

  function api(path, options = {}) {
    return fetch(path, {
      method: options.method || 'GET',
      headers: options.body ? { 'Content-Type': 'application/json' } : {},
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    }).then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(data.error || 'Не удалось выполнить запрос.');
        error.status = response.status;
        throw error;
      }
      return data;
    });
  }

  function teamById(id) {
    return state.room?.clubs?.find((club) => club.id === id) || null;
  }

  function currentPlayer() {
    return state.room?.you || null;
  }

  function otherPlayer() {
    return state.room?.players?.find((player) => player.id !== state.room.you?.id) || null;
  }

  function badge(club, size = '') {
    if (!club) return '<span class="club-badge waiting">?</span>';
    return `<span class="club-badge ${size}" style="background:${escapeHtml(club.color)}">${escapeHtml(club.short)}</span>`;
  }

  function initials(name) {
    const pieces = String(name || 'М').trim().split(/\s+/).slice(0, 2);
    return pieces.map((piece) => [...piece][0] || '').join('').toUpperCase();
  }

  function avatar(name, extraClass = '') {
    return `<span class="manager-avatar ${extraClass}" aria-hidden="true">${escapeHtml(initials(name))}</span>`;
  }

  function inviteUrl() {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('room', state.room.code);
    return url.toString();
  }

  function renderTopbar() {
    const room = state.room;
    return `
      <header class="topbar">
        <a class="brand" href="/" aria-label="Лига на двоих — главная">
          <span class="brand-mark">SC</span>
          <span class="brand-copy"><strong>ЛИГА НА ДВОИХ</strong><span>Soccer Champs · fan concept</span></span>
        </a>
        <div class="topbar-actions">
          <span class="topbar-note"><i class="live-dot"></i><span>${room ? 'ОНЛАЙН-ЛИГА' : 'МУЛЬТИПЛЕЕРНЫЙ РЕЖИМ'}</span></span>
          ${room ? `<button class="topbar-room" type="button" data-action="copy-room-code" aria-label="Скопировать код комнаты">${escapeHtml(room.code)}</button>` : ''}
        </div>
      </header>`;
  }

  function renderLanding() {
    return `
      <div class="app-shell">
        ${renderTopbar()}
        <main class="landing">
          <section class="hero">
            <div class="hero-copy">
              <p class="eyebrow">НОВЫЙ РЕЖИМ · ДВА МЕНЕДЖЕРА</p>
              <h1>Своя команда.<br>Одна общая <em>лига.</em></h1>
              <p class="hero-description">Зови друга, выбирайте разные клубы и проходите один сезон вместе. Каждый решает за свою команду — таблица, календарь и результаты общие.</p>
              <div class="hero-actions">
                <button class="button button-lime" type="button" data-action="create-room">Создать комнату <span aria-hidden="true">↗</span></button>
                <button class="button button-outline" type="button" data-action="join-room">Войти по коду</button>
              </div>
              <div class="hero-meta" aria-label="Формат лиги">
                <span><strong>02</strong> менеджера</span><span><strong>08</strong> клубов</span><span><strong>14</strong> туров</span>
              </div>
            </div>
            <div class="hero-art" aria-hidden="true">
              <div class="pitch-outline"><span class="pitch-line"></span></div>
              <div class="ball-orbit"><div class="ball"></div></div>
              <div class="art-label">ОДНА ЛИГА · ДВА ВЗГЛЯДА</div>
              <div class="art-score"><span>ГЛАВНОЕ ДЕРБИ</span><strong>ТЫ <b>vs</b> ДРУГ</strong></div>
            </div>
          </section>
          <section class="landing-info">
            <div class="section-heading">
              <span class="section-kicker">КАК ЭТО РАБОТАЕТ</span>
              <h2>Общая лига.<br><em>Своя тактика.</em></h2>
            </div>
            <div class="steps">
              <article class="step"><span class="step-number">01 / КОМНАТА</span><h3>Создай лигу</h3><p>Получи код и отправь его другу — он подключится с телефона.</p></article>
              <article class="step"><span class="step-number">02 / КЛУБ</span><h3>Выберите команды</h3><p>Каждый менеджер ведёт свой клуб. Один клуб на двоих не выбрать.</p></article>
              <article class="step"><span class="step-number">03 / СЕЗОН</span><h3>Сыграйте сезон</h3><p>Меняйте тактику перед туром, следите за матчами и таблицей.</p></article>
            </div>
          </section>
          <footer class="landing-footer"><span>Мобильный фан-концепт режима для Soccer Champs.</span><strong>ДРУЖЕСКИЙ СЕЗОН · 8 КЛУБОВ · 14 ТУРОВ</strong></footer>
        </main>
      </div>`;
  }

  function renderManagerRow(player, index) {
    if (!player) {
      return `<div class="manager-row"><span class="manager-avatar waiting">···</span><div class="manager-details"><strong>Ждём второго менеджера</strong><span>Отправь ему ссылку на комнату</span></div><span class="manager-state">СВОБОДНО</span></div>`;
    }
    const club = teamById(player.teamId);
    const isMe = player.id === currentPlayer()?.id;
    const line = club ? `${club.name} · ${club.city}` : 'Выбирает клуб';
    const status = club ? (isMe ? 'ТВОЙ КЛУБ' : 'ВЫБРАН') : 'ВЫБОР КЛУБА';
    return `<div class="manager-row">
      ${avatar(player.name)}
      <div class="manager-details"><strong>${escapeHtml(player.name)}${isMe ? ' <span class="you-label">(ты)</span>' : ''}</strong><span>${escapeHtml(line)}</span></div>
      <span class="manager-state ${club ? 'ready' : ''}">${status}</span>
    </div>`;
  }

  function renderLobby() {
    const room = state.room;
    const players = room.players;
    const me = currentPlayer();
    const selectedId = me?.teamId;
    const allChosen = players.length === 2 && players.every((player) => player.teamId);
    const readyToStart = allChosen && players[0].teamId !== players[1].teamId;
    const remainingPlayers = [players[0] || null, players[1] || null];
    const invite = inviteUrl();
    const clubCards = room.clubs.map((club) => {
      const owner = players.find((player) => player.teamId === club.id);
      const isMine = owner?.id === me?.id;
      const claimed = Boolean(owner && !isMine);
      return `<button class="club-select ${isMine ? 'selected' : ''} ${claimed ? 'claimed' : ''}" type="button" data-action="choose-team" data-team-id="${escapeHtml(club.id)}" ${claimed || state.pending ? 'disabled' : ''} aria-pressed="${isMine}">
        ${badge(club)}
        <span class="club-card-title">${escapeHtml(club.name)}</span>
        <span class="club-city">${claimed ? `У ${escapeHtml(owner.name)}` : escapeHtml(club.city)}</span>
        ${isMine ? '<span class="club-current-marker" aria-label="Выбран">✓</span>' : ''}
      </button>`;
    }).join('');
    const hintText = players.length < 2
      ? 'Сначала пригласи второго менеджера.'
      : allChosen
        ? 'Два клуба выбраны — можно запускать сезон.'
        : 'Выберите по одному клубу каждый.';

    return `
      <div class="app-shell">
        ${renderTopbar()}
        <main class="lobby-page">
          <section class="lobby-hero">
            <div class="lobby-title"><p class="eyebrow">КОМНАТА СОЗДАНА · ${players.length}/2 МЕНЕДЖЕРА</p><h1>Собираем лигу,<br>менеджер.</h1><p>Отправь код другу. Когда оба выберут разные клубы, можно начинать сезон.</p></div>
            <div class="room-code-box"><div class="room-code-info"><span>КОД ПРИГЛАШЕНИЯ</span><div class="room-code-line"><strong>${escapeHtml(room.code)}</strong><button class="copy-button" type="button" data-action="copy-room-code" aria-label="Скопировать код"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg></button></div><small class="room-code-note">Нажми, чтобы скопировать код</small></div><button class="copy-button share-link-icon" type="button" data-action="share-room" aria-label="Поделиться приглашением"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.2"/></svg></button></div>
          </section>
          <div class="lobby-layout">
            <section class="panel manager-panel">
              <div class="panel-heading"><div><h2>Менеджеры</h2><p>Два человека — один общий чемпионат.</p></div><span class="step-tag">ШАГ 1 / 2</span></div>
              <div class="manager-list">${remainingPlayers.map((player, index) => renderManagerRow(player, index)).join('')}</div>
              <div class="invite-card"><span>ПРИГЛАШЕНИЕ ДЛЯ ДРУГА</span><div class="invite-link-row"><span class="invite-link">${escapeHtml(invite)}</span><button class="share-button" type="button" data-action="share-room">Поделиться</button></div></div>
            </section>
            <section class="panel select-panel">
              <div class="panel-heading"><div><h2>Выбери свой клуб</h2><p>У каждого своя команда из общей восьмёрки.</p></div><span class="step-tag">ШАГ 2 / 2</span></div>
              <div class="club-grid">${clubCards}</div>
              <div class="selection-footer"><span class="selection-hint ${readyToStart ? 'complete' : ''}"><i class="hint-dot"></i>${escapeHtml(hintText)}</span><button class="button button-lime" type="button" data-action="start-season" ${!readyToStart || state.pending ? 'disabled' : ''}>Начать сезон <span aria-hidden="true">↗</span></button></div>
            </section>
          </div>
          <p class="lobby-tip"><span class="tip-mark">✳</span><span><strong>Формат:</strong> одна лига для двоих. Перед каждым туром вы выбираете тактику, а результаты всех матчей обновляются вместе.</span></p>
        </main>
      </div>`;
  }

  function teamRank(room, teamId) {
    return room.table.findIndex((row) => row.teamId === teamId) + 1;
  }

  function rankLabel(index) {
    return `${index}-м месте`;
  }

  function standingsTable(room, limit = null) {
    const rows = limit ? room.table.slice(0, limit) : room.table;
    const me = currentPlayer();
    return `<div class="table-wrap"><table class="standings-table"><thead><tr><th>#</th><th>Клуб</th><th>И</th>${limit ? '' : '<th>В</th><th>Н</th><th>П</th>'}<th>Мячи</th><th>Очки</th></tr></thead><tbody>${rows.map((row, index) => {
      const club = teamById(row.teamId);
      const goalDifference = row.goalsFor - row.goalsAgainst;
      const goals = row.played ? `${row.goalsFor}:${row.goalsAgainst}` : '—';
      return `<tr class="${row.teamId === me?.teamId ? 'mine' : ''}"><td>${index + 1}</td><td><span class="table-club">${badge(club)}<span>${escapeHtml(club?.name || 'Клуб')}</span></span></td><td>${row.played}</td>${limit ? '' : `<td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td>`}<td title="Разница мячей ${goalDifference > 0 ? '+' : ''}${goalDifference}">${goals}</td><td class="points-cell">${row.points}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }

  function statusForRound(room) {
    if (room.phase === 'complete') return 'СЕЗОН ЗАВЕРШЁН';
    if (room.roundStatus === 'results') return 'ТУР СЫГРАН';
    return 'ПЕРЕД ТУРОМ';
  }

  function renderMatchCard(room) {
    const me = currentPlayer();
    const myClub = teamById(me?.teamId);
    const fixtures = room.rounds[room.currentRound - 1] || [];
    const fixture = fixtures.find((match) => match.homeTeamId === me?.teamId || match.awayTeamId === me?.teamId);
    const isHome = fixture?.homeTeamId === me?.teamId;
    const opponent = fixture ? teamById(isHome ? fixture.awayTeamId : fixture.homeTeamId) : null;
    const myGoals = fixture ? (isHome ? fixture.homeGoals : fixture.awayGoals) : null;
    const otherGoals = fixture ? (isHome ? fixture.awayGoals : fixture.homeGoals) : null;
    const isPlayed = fixture && fixture.homeGoals !== null;
    const title = room.phase === 'complete' ? 'Финальный матч' : `Матч ${room.roundStatus === 'results' ? 'тура' : 'следующего тура'}`;
    const score = isPlayed ? `<div class="match-score">${myGoals} : ${otherGoals}</div>` : '<div class="match-separator">VS</div>';
    const statusClass = isPlayed ? 'status-pill done' : 'status-pill';
    const statusLabel = isPlayed ? 'СЫГРАНО' : room.roundStatus === 'results' ? 'РЕЗУЛЬТАТ ГОТОВ' : 'СКОРО';
    return `<section class="panel match-card">
      <div class="card-heading"><div><p class="card-kicker">ТУР ${String(room.currentRound).padStart(2, '0')} / ${room.totalRounds}</p><h2>${title}</h2></div><span class="${statusClass}">${statusLabel}</span></div>
      <div class="match-teams">
        <div class="match-team">${badge(myClub, 'small')}<div><strong>${escapeHtml(myClub?.name || 'Твой клуб')}</strong><span>${isHome ? 'Хозяева' : 'Гости'} · ты</span></div></div>
        ${score}
        <div class="match-team away">${badge(opponent, 'small')}<div><strong>${escapeHtml(opponent?.name || 'Соперник')}</strong><span>${isHome ? 'Гости' : 'Хозяева'} · ${escapeHtml(opponent?.city || 'Лига')}</span></div></div>
      </div>
      <div class="match-details"><span>${escapeHtml(room.leagueName)} · ${String(room.currentRound).padStart(2, '0')} тур</span><span class="ready-state"><i class="${me?.ready ? 'on' : ''}"></i>${me?.ready ? 'ТЫ ГОТОВ' : 'ТАКТИКА РЕШАЕТ'}</span></div>
    </section>`;
  }

  function renderReadyManagers(room) {
    return `<div class="ready-managers">${room.players.map((player) => `<div class="ready-manager">${avatar(player.name)}<span>${escapeHtml(player.name)} ${player.ready ? '<strong>· ГОТОВ</strong>' : '· ОЖИДАЕТ'}</span></div>`).join('')}</div>`;
  }

  function renderTacticsPanel(room) {
    const me = currentPlayer();
    const canChange = room.roundStatus === 'tactics' && !me?.ready && !state.pending;
    const title = room.roundStatus === 'tactics' ? 'План на этот тур' : 'Тактика менеджеров';
    const options = room.tactics.map((tactic) => {
      const copy = TACTIC_COPY[tactic.id] || { icon: '•', note: '' };
      const selected = me?.tactic === tactic.id;
      return `<button class="tactic-option ${selected ? 'selected' : ''}" type="button" data-action="set-tactic" data-tactic="${escapeHtml(tactic.id)}" ${!canChange ? 'disabled' : ''} aria-pressed="${selected}"><span class="tactic-icon">${copy.icon}</span><span><strong>${escapeHtml(tactic.label)}</strong><small>${escapeHtml(copy.note)}</small></span></button>`;
    }).join('');
    let action = '';
    if (room.roundStatus === 'tactics') {
      const waitingFor = otherPlayer();
      action = `<button class="button button-lime ready-button" type="button" data-action="ready" ${me?.ready || state.pending ? 'disabled' : ''}>${me?.ready ? 'Готовность подтверждена ✓' : 'Подтвердить тактику'}${me?.ready ? '' : '<span aria-hidden="true">↗</span>'}</button><p class="waiting-copy">${me?.ready ? `Ждём ответ менеджера ${escapeHtml(waitingFor?.name || 'соперника')} — после этого сыграется тур.` : 'Когда оба менеджера будут готовы, тур сыграется автоматически.'}</p>`;
    } else {
      action = `<p class="waiting-copy">Тактики зафиксированы на ${String(room.currentRound).padStart(2, '0')} тур.</p>`;
    }
    return `<section class="panel tactics-card"><div class="card-heading"><div><h2>${title}</h2><p>${room.roundStatus === 'tactics' ? 'Подстрой план под соперника.' : 'Выбранные планы этого тура.'}</p></div><span class="card-kicker">${room.roundStatus === 'tactics' ? 'ТВОЙ ВЫБОР' : 'ЗАФИКСИРОВАНО'}</span></div><div class="tactic-grid">${options}</div>${action}${renderReadyManagers(room)}</section>`;
  }

  function renderRoundResultBanner(room) {
    const me = currentPlayer();
    const bothMoved = room.players.every((player) => player.advanced);
    if (room.phase === 'complete') {
      const position = teamRank(room, me?.teamId);
      return `<section class="results-banner complete-banner"><div><strong>Сезон завершён — ты на ${rankLabel(position)}!</strong><p>Все 14 туров сыграны. Финальная таблица уже готова.</p></div><button class="button" type="button" data-action="tab" data-tab="table">Итоги сезона ↗</button></section>`;
    }
    if (room.roundStatus !== 'results') return '';
    const other = otherPlayer();
    const text = me?.advanced
      ? `Ты подтвердил переход. Ждём ${escapeHtml(other?.name || 'второго менеджера')}, чтобы открыть следующий тур.`
      : bothMoved
        ? 'Оба менеджера готовы продолжить.'
        : 'Посмотри результаты тура и подтверди переход — после этого откроется следующий матчдэй.';
    return `<section class="results-banner"><div><strong>Тур ${String(room.currentRound).padStart(2, '0')} сыгран</strong><p>${text}</p></div><button class="button button-dark" type="button" data-action="advance" ${me?.advanced || state.pending ? 'disabled' : ''}>${me?.advanced ? 'Подтверждено ✓' : room.currentRound === room.totalRounds ? 'Завершить сезон' : 'Продолжить'}${me?.advanced ? '' : ' ↗'}</button></section>`;
  }

  function renderOverview(room) {
    const me = currentPlayer();
    const club = teamById(me?.teamId);
    const place = teamRank(room, me?.teamId);
    const row = room.table.find((entry) => entry.teamId === me?.teamId);
    const goalDifference = (row?.goalsFor || 0) - (row?.goalsAgainst || 0);
    const seasonDone = room.phase === 'complete';
    const title = seasonDone ? 'Победитель определён.' : 'Сезонная гонка.';
    return `<main class="league-page">
      <div class="season-topline"><div class="season-heading"><p class="eyebrow">${escapeHtml(room.leagueName)} · ОБЩАЯ КАРЬЕРА</p><h1>${seasonDone ? 'Итоговая ' : 'Сезонная '}<em>${seasonDone ? 'таблица.' : 'гонка.'}</em></h1></div><span class="round-label"><span>${seasonDone ? 'ФИНИШ' : 'ТУР'}</span><strong>${String(room.currentRound).padStart(2, '0')} / ${room.totalRounds}</strong></span></div>
      <section class="club-hero">
        <div class="club-hero-top"><span>ТВОЙ КЛУБ · ${escapeHtml(club?.city || '')}</span><span class="season-live"><i class="live-dot"></i>${seasonDone ? 'СЕЗОН ЗАВЕРШЁН' : 'СЕЗОН ИДЁТ'}</span></div>
        <div class="club-hero-body">${badge(club, 'large')}<div class="club-hero-name"><h2>${escapeHtml(club?.name || 'Твой клуб')}</h2><p>Менеджер ${escapeHtml(me?.name || '')} · ${escapeHtml(room.code)}</p></div><div class="rank-box"><strong>${place || '—'}</strong><span>место</span></div></div>
        <div class="club-stats"><div class="club-stat"><strong>${row?.points || 0}</strong><span>Очки</span></div><div class="club-stat"><strong>${row?.played || 0}</strong><span>Сыграно</span></div><div class="club-stat"><strong>${row?.wins || 0}–${row?.draws || 0}–${row?.losses || 0}</strong><span>В · Н · П</span></div><div class="club-stat"><strong>${goalDifference > 0 ? '+' : ''}${goalDifference}</strong><span>Разница</span></div></div>
      </section>
      <div class="overview-grid">
        <div class="stack">${renderMatchCard(room)}${renderRoundResultBanner(room)}<section class="panel quick-table"><div class="card-heading"><div><p class="card-kicker">ОБЩАЯ ТАБЛИЦА</p><h2>Топ лиги</h2></div><button class="link-button" type="button" data-action="tab" data-tab="table">Вся таблица ↗</button></div>${standingsTable(room, 4)}</section></div>
        ${renderTacticsPanel(room)}
      </div>
    </main>`;
  }

  function roundStatusLabel(room, roundNumber) {
    if (roundNumber < room.currentRound || room.phase === 'complete') return 'ИГРАЮТ';
    if (roundNumber === room.currentRound && room.roundStatus === 'results') return 'ИТОГ';
    if (roundNumber === room.currentRound) return 'СЕЙЧАС';
    return 'ВПЕРЕДИ';
  }

  function renderFixtures(room) {
    const selected = Math.max(1, Math.min(room.totalRounds, state.selectedRound || room.currentRound || 1));
    const roundMatches = room.rounds[selected - 1] || [];
    const fixtures = roundMatches.map((match) => {
      const home = teamById(match.homeTeamId);
      const away = teamById(match.awayTeamId);
      const mine = [currentPlayer()?.teamId].includes(match.homeTeamId) || [currentPlayer()?.teamId].includes(match.awayTeamId);
      const played = match.homeGoals !== null;
      const result = played ? `${match.homeGoals} : ${match.awayGoals}` : '— : —';
      return `<div class="fixture-row ${mine ? 'mine' : ''}"><div class="fixture-side">${badge(home)}<div><strong>${escapeHtml(home?.name || '')}</strong><small>${escapeHtml(home?.city || '')}</small></div></div><span class="fixture-result ${played ? 'played' : ''}">${result}</span><div class="fixture-side away">${badge(away)}<div><strong>${escapeHtml(away?.name || '')}</strong><small>${escapeHtml(away?.city || '')}</small></div></div></div>`;
    }).join('');
    const chips = Array.from({ length: room.totalRounds }, (_, index) => {
      const number = index + 1;
      return `<button class="round-chip ${number === selected ? 'current' : ''}" type="button" data-action="select-round" data-round="${number}" aria-pressed="${number === selected}"><span>${roundStatusLabel(room, number)}</span><strong>${String(number).padStart(2, '0')}</strong></button>`;
    }).join('');
    const allPlayed = roundMatches.every((match) => match.homeGoals !== null);
    const note = allPlayed ? `Все четыре матча ${selected}-го тура сыграны. В таблицу начислены очки.` : selected === room.currentRound ? 'Матчи тура появятся после того, как оба менеджера подтвердят свою тактику.' : 'Календарь общего сезона. Результаты откроются по мере прохождения туров.';
    return `<main class="league-page"><section class="tab-page"><div class="tab-heading"><div><p class="eyebrow">${escapeHtml(room.leagueName)} · КАЛЕНДАРЬ</p><h1>Каждый тур — <span>общий.</span></h1></div><p>Выбирай матчдэй, смотри результаты соперников и следи за своей игрой.</p></div><div class="round-scroller" aria-label="Выбор тура">${chips}</div><section class="panel fixtures-panel"><div class="card-heading"><div><p class="card-kicker">КАЛЕНДАРЬ · ${String(selected).padStart(2, '0')} / ${room.totalRounds}</p><h2>Тур ${String(selected).padStart(2, '0')}</h2></div><span class="status-pill ${allPlayed ? 'done' : ''}">${allPlayed ? 'СЫГРАН' : selected === room.currentRound ? statusForRound(room) : roundStatusLabel(room, selected)}</span></div>${fixtures}<p class="round-state-note">${escapeHtml(note)}</p></section></section></main>`;
  }

  function renderTablePage(room) {
    const myPosition = teamRank(room, currentPlayer()?.teamId);
    const played = room.table.reduce((sum, row) => sum + row.played, 0) / 2;
    return `<main class="league-page"><section class="tab-page"><div class="tab-heading"><div><p class="eyebrow">${escapeHtml(room.leagueName)} · ${room.phase === 'complete' ? 'ФИНАЛЬНЫЕ ИТОГИ' : 'ТУР ' + String(room.currentRound).padStart(2, '0')}</p><h1>Таблица <span>линии.</span></h1></div><p>Каждый результат матча влияет на общий чемпионат. Победа — 3 очка, ничья — 1.</p></div><div class="room-detail-grid" style="margin-bottom:16px"><section class="panel room-details-card"><p class="card-kicker">ТВОЯ ПОЗИЦИЯ</p><div class="room-code-large"><div><span>${escapeHtml(teamById(currentPlayer()?.teamId)?.name || 'Клуб')}</span><strong>${myPosition} МЕСТО · ${room.table.find((row) => row.teamId === currentPlayer()?.teamId)?.points || 0} ОЧКОВ</strong></div>${badge(teamById(currentPlayer()?.teamId), 'large')}</div><p class="room-detail-text">${room.phase === 'complete' ? 'Сезон сыгран. Итоговый порядок зафиксирован.' : `${played} из ${room.totalRounds * 4} матчей уже внесены в таблицу.`}</p></section><section class="panel room-details-card"><p class="card-kicker">ФОРМАТ СЕЗОНА</p><div class="room-code-large"><div><span>Лига для двоих</span><strong>8 КЛУБОВ · 14 ТУРОВ</strong></div><span class="step-tag">${room.phase === 'complete' ? 'ЗАВЕРШЁН' : 'ИДЁТ'}</span></div><p class="room-detail-text">Каждый клуб играет с каждым дома и в гостях. Помимо матчей менеджеров симулируются все остальные встречи тура.</p></section></div><section class="panel table-page-card"><div class="table-intro"><div><strong>Положение команд</strong><span> · ${escapeHtml(room.leagueName)}</span></div><span>ОБНОВЛЕНИЕ В РЕАЛЬНОМ ВРЕМЕНИ</span></div>${standingsTable(room)}</section></section></main>`;
  }

  function renderRoomPage(room) {
    const invite = inviteUrl();
    const myTeam = teamById(currentPlayer()?.teamId);
    const managerCards = room.players.map((player) => {
      const club = teamById(player.teamId);
      return `<div class="room-player-card">${avatar(player.name)}${badge(club)}<div class="room-player-copy"><strong>${escapeHtml(player.name)}${player.id === currentPlayer()?.id ? ' · ты' : ''}</strong><span>${club ? `${escapeHtml(club.name)} · ${escapeHtml(club.city)}` : 'Клуб не выбран'}</span></div><span class="room-player-status">${room.phase === 'complete' ? 'ФИНИШ' : player.ready ? 'ГОТОВ' : 'МЕНЕДЖЕР'}</span></div>`;
    }).join('');
    return `<main class="league-page"><section class="tab-page"><div class="tab-heading"><div><p class="eyebrow">СОСТАВ ЛИГИ · ${room.players.length} / 2</p><h1>Твоя <span>комната.</span></h1></div><p>Код комнаты — общий вход для двух менеджеров. Поделись им или пригласительной ссылкой.</p></div><div class="room-detail-grid"><section class="panel room-details-card"><div class="card-heading"><div><p class="card-kicker">КОМНАТА · ${escapeHtml(room.leagueName)}</p><h2>Пригласи второго менеджера</h2></div><span class="status-pill done"><i class="live-dot"></i> СИНХРОННО</span></div><div class="room-code-large"><div><span>КОД ДЛЯ ПОДКЛЮЧЕНИЯ</span><strong>${escapeHtml(room.code)}</strong></div><button class="copy-button" type="button" data-action="copy-room-code" aria-label="Скопировать код"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg></button></div><p class="room-detail-text">${room.phase === 'lobby' ? 'Второй менеджер присоединится по коду или ссылке. Вы сможете начать, когда оба выберете разные клубы.' : `Сезон идёт: ${escapeHtml(myTeam?.name || 'твой клуб')} против ${escapeHtml(teamById(otherPlayer()?.teamId)?.name || 'соперника')} в одной общей таблице.`}</p><div class="invite-link-row" style="margin-top:13px"><span class="invite-link">${escapeHtml(invite)}</span><button class="share-button" type="button" data-action="share-room">Поделиться ссылкой</button></div></section><section class="panel manager-room-card"><div class="card-heading"><div><p class="card-kicker">УЧАСТНИКИ</p><h2>Два менеджера</h2></div><span class="step-tag">${room.players.length} / 2</span></div>${managerCards}</section></div></section></main>`;
  }

  function renderNav() {
    const links = [
      { id: 'overview', label: 'Обзор', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg>' },
      { id: 'fixtures', label: 'Матчи', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4m8-4v4M3 9h18M8 13h3m2 0h3m-8 4h3"/></svg>' },
      { id: 'table', label: 'Таблица', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/><path d="M7 4v4m5 2v4m5 2v4"/></svg>' },
      { id: 'room', label: 'Комната', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0M18.5 4.5a3.5 3.5 0 0 1 0 7m2 2a6 6 0 0 1 2.5 4"/></svg>' },
    ];
    return `<div class="mobile-nav-shell"><nav class="bottom-nav" aria-label="Разделы лиги">${links.map((link) => `<button class="nav-item ${state.activeTab === link.id ? 'active' : ''}" type="button" data-action="tab" data-tab="${link.id}" aria-current="${state.activeTab === link.id ? 'page' : 'false'}"><span class="nav-icon">${link.icon}</span><span>${link.label}</span></button>`).join('')}</nav></div>`;
  }

  function renderLeague() {
    const room = state.room;
    let body;
    switch (state.activeTab) {
      case 'fixtures': body = renderFixtures(room); break;
      case 'table': body = renderTablePage(room); break;
      case 'room': body = renderRoomPage(room); break;
      default: body = renderOverview(room);
    }
    return `<div class="app-shell">${renderTopbar()}${body}${renderNav()}</div>`;
  }

  function render() {
    if (!state.room) {
      app.innerHTML = state.session
        ? '<div class="app-shell">' + renderTopbar() + '<main class="loading-screen"><span><i class="loading-spinner"></i>Подключаемся к комнате…</span></main></div>'
        : renderLanding();
      return;
    }
    app.innerHTML = state.room.phase === 'lobby' ? renderLobby() : renderLeague();
  }

  function saveSession(session) {
    state.session = session;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  }

  function forgetSession() {
    state.session = null;
    state.room = null;
    localStorage.removeItem(STORAGE_KEY);
    stopPolling();
  }

  function startPolling() {
    stopPolling();
    state.pollTimer = window.setInterval(pollRoom, 1800);
  }

  function stopPolling() {
    if (state.pollTimer) window.clearInterval(state.pollTimer);
    state.pollTimer = null;
  }

  async function refreshRoom(shouldRender = true) {
    if (!state.session) return;
    const { room } = await api(`/api/rooms/${encodeURIComponent(state.session.code)}?playerId=${encodeURIComponent(state.session.playerId)}`);
    const previous = state.room;
    state.room = room;
    if (!previous || previous.phase !== room.phase) {
      state.activeTab = room.phase === 'lobby' ? 'room' : 'overview';
    }
    if (previous && previous.roundStatus !== room.roundStatus && room.roundStatus === 'results') {
      showToast('Оба менеджера готовы — тур сыгран.');
    }
    if (previous && previous.currentRound !== room.currentRound && room.phase === 'season') {
      state.activeTab = 'overview';
      state.selectedRound = room.currentRound;
      showToast(`Открыт ${room.currentRound}-й тур.`);
    }
    if (shouldRender) render();
    return room;
  }

  async function pollRoom() {
    if (!state.session || state.polling || state.pending || document.visibilityState === 'hidden') return;
    state.polling = true;
    try {
      await refreshRoom();
    } catch (error) {
      if (error.status === 404 || error.status === 403) {
        forgetSession();
        render();
        showToast('Комната больше недоступна. Создай новую или войди по коду.');
      }
    } finally {
      state.polling = false;
    }
  }

  function openDialog(mode, presetCode = '') {
    const isJoin = mode === 'join';
    const title = document.querySelector('#dialog-title');
    const intro = document.querySelector('#dialog-intro');
    const roomCodeField = document.querySelector('#room-code-field');
    const roomCodeInput = document.querySelector('#room-code-input');
    const submit = document.querySelector('#dialog-submit');
    const error = document.querySelector('#dialog-error');
    document.querySelector('#manager-name').value = '';
    error.textContent = '';
    title.textContent = isJoin ? 'Войти в лигу' : 'Создать комнату';
    intro.textContent = isJoin
      ? 'Введи имя менеджера и шестизначный код приглашения от друга.'
      : 'Сначала назови себя — потом выберешь клуб и пригласишь второго менеджера.';
    roomCodeField.hidden = !isJoin;
    roomCodeInput.value = presetCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    roomCodeInput.required = isJoin;
    submit.innerHTML = isJoin ? 'Подключиться <span aria-hidden="true">↗</span>' : 'Создать комнату <span aria-hidden="true">↗</span>';
    dialog.dataset.mode = mode;
    dialog.showModal();
    window.setTimeout(() => document.querySelector('#manager-name').focus(), 30);
  }

  function showToast(message) {
    toastElement.textContent = message;
    toastElement.classList.add('visible');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => toastElement.classList.remove('visible'), 2700);
  }

  async function copyText(text, successMessage = 'Скопировано') {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const field = document.createElement('textarea');
      field.value = text;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.append(field);
      field.select();
      document.execCommand('copy');
      field.remove();
    }
    showToast(successMessage);
  }

  async function shareRoom() {
    const url = inviteUrl();
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Лига на двоих', text: `Заходи в общую лигу. Код комнаты: ${state.room.code}`, url });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    await copyText(url, 'Ссылка-приглашение скопирована');
  }

  async function mutate(action, body, successMessage = '') {
    if (!state.session || state.pending) return;
    state.pending = true;
    try {
      const previousPhase = state.room?.phase;
      const previousRound = state.room?.currentRound;
      const { room } = await api(`/api/rooms/${encodeURIComponent(state.session.code)}/${action}`, {
        method: 'POST',
        body: { ...body, playerId: state.session.playerId },
      });
      state.room = room;
      if (previousPhase !== room.phase) state.activeTab = room.phase === 'lobby' ? 'room' : 'overview';
      if (previousRound !== room.currentRound && room.phase === 'season') state.selectedRound = room.currentRound;
      render();
      if (successMessage) showToast(successMessage);
    } catch (error) {
      showToast(error.message);
      if (error.status === 404 || error.status === 403) {
        forgetSession();
        render();
      }
    } finally {
      state.pending = false;
      render();
    }
  }

  app.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-action]');
    if (!target || target.disabled) return;
    const action = target.dataset.action;
    if (action === 'create-room') openDialog('create');
    else if (action === 'join-room') openDialog('join', new URLSearchParams(window.location.search).get('room') || '');
    else if (action === 'tab') {
      state.activeTab = target.dataset.tab;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'select-round') {
      state.selectedRound = Number(target.dataset.round);
      render();
    } else if (action === 'choose-team') {
      const club = teamById(target.dataset.teamId);
      await mutate('team', { teamId: target.dataset.teamId }, `${club?.name || 'Клуб'} выбран`);
    } else if (action === 'start-season') {
      await mutate('start', {}, 'Сезон начался — выбирай тактику на первый тур.');
    } else if (action === 'set-tactic') {
      const tactic = state.room.tactics.find((item) => item.id === target.dataset.tactic);
      await mutate('tactics', { tactic: target.dataset.tactic }, `${tactic?.label || 'Тактика'} выбрана`);
    } else if (action === 'ready') {
      await mutate('ready', {}, 'Готовность подтверждена');
    } else if (action === 'advance') {
      await mutate('advance', {}, 'Переход подтверждён');
    } else if (action === 'copy-room-code') {
      await copyText(state.room.code, 'Код комнаты скопирован');
    } else if (action === 'share-room') {
      await shareRoom();
    }
  });

  document.querySelector('[data-action="close-dialog"]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.querySelector('#room-code-input').addEventListener('input', (event) => {
    event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const mode = dialog.dataset.mode;
    const name = document.querySelector('#manager-name').value.trim();
    const code = document.querySelector('#room-code-input').value.trim().toUpperCase();
    const error = document.querySelector('#dialog-error');
    const submit = document.querySelector('#dialog-submit');
    if (!name) {
      error.textContent = 'Введи имя менеджера.';
      return;
    }
    if (mode === 'join' && code.length !== 6) {
      error.textContent = 'Код комнаты состоит из шести символов.';
      return;
    }
    error.textContent = '';
    submit.disabled = true;
    submit.textContent = mode === 'join' ? 'Подключаемся…' : 'Создаём комнату…';
    try {
      const result = mode === 'join'
        ? await api(`/api/rooms/${encodeURIComponent(code)}/join`, { method: 'POST', body: { name } })
        : await api('/api/rooms', { method: 'POST', body: { name } });
      saveSession({ code: result.code, playerId: result.playerId });
      state.room = result.room;
      state.activeTab = 'room';
      state.selectedRound = null;
      dialog.close();
      window.history.replaceState({}, '', window.location.pathname);
      render();
      startPolling();
      showToast(mode === 'join' ? 'Ты в комнате — выбери свой клуб.' : 'Комната готова — пригласи второго менеджера.');
    } catch (requestError) {
      error.textContent = requestError.message;
    } finally {
      submit.disabled = false;
      submit.innerHTML = mode === 'join' ? 'Подключиться <span aria-hidden="true">↗</span>' : 'Создать комнату <span aria-hidden="true">↗</span>';
    }
  });

  async function boot() {
    render();
    const inviteCode = new URLSearchParams(window.location.search).get('room');
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        state.session = JSON.parse(stored);
        await refreshRoom(false);
        startPolling();
      }
    } catch (error) {
      forgetSession();
      showToast(error.message || 'Не удалось подключиться к комнате.');
    }
    render();
    if (!state.session && inviteCode) openDialog('join', inviteCode);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.session) pollRoom();
  });
  window.addEventListener('online', () => { if (state.session) pollRoom(); });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }

  boot();
})();
