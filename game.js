const { randomBytes, randomUUID } = require('node:crypto');

const CLUBS = [
  { id: 'vector', name: 'Вектор', city: 'Казань', short: 'ВЕК', color: '#5b79f6', strength: 78 },
  { id: 'sever', name: 'Север', city: 'Архангельск', short: 'СЕВ', color: '#4aa9c6', strength: 73 },
  { id: 'atlas', name: 'Атлас', city: 'Москва', short: 'АТЛ', color: '#edb84f', strength: 76 },
  { id: 'vulkan', name: 'Вулкан', city: 'Тула', short: 'ВУЛ', color: '#ec7654', strength: 71 },
  { id: 'orbita', name: 'Орбита', city: 'Самара', short: 'ОРБ', color: '#9b74df', strength: 69 },
  { id: 'mayak', name: 'Маяк', city: 'Сочи', short: 'МЯК', color: '#55ad7c', strength: 68 },
  { id: 'granit', name: 'Гранит', city: 'Пермь', short: 'ГРН', color: '#76828d', strength: 66 },
  { id: 'puls', name: 'Пульс', city: 'Калининград', short: 'ПУЛ', color: '#e77da9', strength: 65 },
];

const TACTICS = {
  balanced: { label: 'Баланс', attack: 0, defense: 0 },
  press: { label: 'Высокий пресс', attack: 0.52, defense: -0.24 },
  counter: { label: 'Контратаки', attack: 0.18, defense: 0.4 },
  lowBlock: { label: 'Низкий блок', attack: -0.3, defense: 0.56 },
};

const LEAGUE_NAME = 'Лига чемпионов';
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function createRoomCode() {
  const bytes = randomBytes(6);
  return Array.from(bytes, (byte) => ROOM_ALPHABET[byte % ROOM_ALPHABET.length]).join('');
}

function makeSchedule(clubs = CLUBS) {
  if (clubs.length < 2 || clubs.length % 2 !== 0) {
    throw new Error('Для календаря нужно чётное количество клубов.');
  }

  let rotation = clubs.map((club) => club.id);
  const firstLeg = [];

  for (let roundIndex = 0; roundIndex < rotation.length - 1; roundIndex += 1) {
    const fixtures = [];
    for (let matchIndex = 0; matchIndex < rotation.length / 2; matchIndex += 1) {
      let homeTeamId = rotation[matchIndex];
      let awayTeamId = rotation[rotation.length - 1 - matchIndex];
      if ((roundIndex + matchIndex) % 2 === 1) {
        [homeTeamId, awayTeamId] = [awayTeamId, homeTeamId];
      }
      fixtures.push({
        id: `${roundIndex + 1}-${matchIndex + 1}`,
        homeTeamId,
        awayTeamId,
        homeGoals: null,
        awayGoals: null,
      });
    }
    firstLeg.push(fixtures);
    rotation = [rotation[0], rotation[rotation.length - 1], ...rotation.slice(1, -1)];
  }

  const secondLeg = firstLeg.map((fixtures, roundIndex) => fixtures.map((fixture, matchIndex) => ({
    id: `${roundIndex + firstLeg.length + 1}-${matchIndex + 1}`,
    homeTeamId: fixture.awayTeamId,
    awayTeamId: fixture.homeTeamId,
    homeGoals: null,
    awayGoals: null,
  })));

  return [...firstLeg, ...secondLeg];
}

function createRoom(managerName) {
  const name = cleanManagerName(managerName);
  const host = {
    id: randomUUID(),
    name,
    teamId: null,
    tactic: 'balanced',
    ready: false,
    advanced: false,
  };
  const table = Object.fromEntries(CLUBS.map((club) => [club.id, {
    teamId: club.id,
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
  }]));

  return {
    code: createRoomCode(),
    leagueName: LEAGUE_NAME,
    phase: 'lobby',
    roundStatus: 'waiting',
    currentRound: 0,
    totalRounds: CLUBS.length * 2 - 2,
    players: [host],
    schedule: makeSchedule(),
    table,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function cleanManagerName(value) {
  const name = String(value || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 20);
  return name || 'Менеджер';
}

function findPlayer(room, playerId) {
  const player = room.players.find((candidate) => candidate.id === playerId);
  if (!player) throw new Error('Сессия менеджера не найдена. Откройте комнату по новой ссылке.');
  return player;
}

function chooseTeam(room, playerId, teamId) {
  if (room.phase !== 'lobby') throw new Error('Состав лиги уже зафиксирован.');
  const player = findPlayer(room, playerId);
  if (!CLUBS.some((club) => club.id === teamId)) throw new Error('Неизвестный клуб.');
  const claimedByOther = room.players.some((candidate) => candidate.id !== playerId && candidate.teamId === teamId);
  if (claimedByOther) throw new Error('Этот клуб уже выбрал другой менеджер. Выберите другой.');
  player.teamId = teamId;
  room.updatedAt = Date.now();
  return room;
}

function joinRoom(room, managerName) {
  if (room.phase !== 'lobby') throw new Error('Сезон уже начался — присоединиться нельзя.');
  if (room.players.length >= 2) throw new Error('Комната уже заполнена.');
  const player = {
    id: randomUUID(),
    name: cleanManagerName(managerName),
    teamId: null,
    tactic: 'balanced',
    ready: false,
    advanced: false,
  };
  room.players.push(player);
  room.updatedAt = Date.now();
  return player;
}

function startSeason(room) {
  if (room.phase !== 'lobby') throw new Error('Сезон уже запущен.');
  if (room.players.length !== 2) throw new Error('Нужны два менеджера, чтобы начать сезон.');
  if (room.players.some((player) => !player.teamId)) throw new Error('Оба менеджера должны выбрать клуб.');
  if (room.players[0].teamId === room.players[1].teamId) throw new Error('Менеджеры должны выбрать разные клубы.');
  room.phase = 'season';
  room.roundStatus = 'tactics';
  room.currentRound = 1;
  room.updatedAt = Date.now();
  return room;
}

function setTactic(room, playerId, tactic) {
  if (room.phase !== 'season' || room.roundStatus !== 'tactics') {
    throw new Error('Тактику можно менять только перед туром.');
  }
  if (!TACTICS[tactic]) throw new Error('Неизвестная тактика.');
  const player = findPlayer(room, playerId);
  if (player.ready) throw new Error('Вы уже подтвердили готовность к этому туру.');
  player.tactic = tactic;
  room.updatedAt = Date.now();
  return room;
}

function submitReady(room, playerId, random = Math.random) {
  if (room.phase !== 'season' || room.roundStatus !== 'tactics') {
    throw new Error('Сейчас нельзя подтвердить готовность.');
  }
  const player = findPlayer(room, playerId);
  player.ready = true;
  room.updatedAt = Date.now();
  if (room.players.length === 2 && room.players.every((candidate) => candidate.ready)) {
    resolveCurrentRound(room, random);
  }
  return room;
}

function resolveCurrentRound(room, random = Math.random) {
  const fixtures = room.schedule[room.currentRound - 1];
  for (const fixture of fixtures) {
    const homeClub = CLUBS.find((club) => club.id === fixture.homeTeamId);
    const awayClub = CLUBS.find((club) => club.id === fixture.awayTeamId);
    const homeManager = room.players.find((player) => player.teamId === fixture.homeTeamId);
    const awayManager = room.players.find((player) => player.teamId === fixture.awayTeamId);
    const homeTactic = TACTICS[homeManager?.tactic || 'balanced'];
    const awayTactic = TACTICS[awayManager?.tactic || 'balanced'];
    const ratingGap = (homeClub.strength - awayClub.strength) / 19;
    const homeExpected = clamp(1.28 + ratingGap + 0.24 + homeTactic.attack - awayTactic.defense * 0.52, 0.25, 3.3);
    const awayExpected = clamp(1.08 - ratingGap + awayTactic.attack - homeTactic.defense * 0.52, 0.25, 3.3);
    fixture.homeGoals = poisson(homeExpected, random);
    fixture.awayGoals = poisson(awayExpected, random);
    updateTable(room.table[fixture.homeTeamId], room.table[fixture.awayTeamId], fixture.homeGoals, fixture.awayGoals);
  }
  room.roundStatus = 'results';
  room.updatedAt = Date.now();
}

function updateTable(home, away, homeGoals, awayGoals) {
  home.played += 1;
  away.played += 1;
  home.goalsFor += homeGoals;
  home.goalsAgainst += awayGoals;
  away.goalsFor += awayGoals;
  away.goalsAgainst += homeGoals;
  if (homeGoals > awayGoals) {
    home.wins += 1;
    home.points += 3;
    away.losses += 1;
  } else if (homeGoals < awayGoals) {
    away.wins += 1;
    away.points += 3;
    home.losses += 1;
  } else {
    home.draws += 1;
    away.draws += 1;
    home.points += 1;
    away.points += 1;
  }
}

function markAdvanced(room, playerId) {
  if (room.phase !== 'season' || room.roundStatus !== 'results') {
    throw new Error('Сначала нужно завершить текущий тур.');
  }
  const player = findPlayer(room, playerId);
  player.advanced = true;
  room.updatedAt = Date.now();
  if (room.players.every((candidate) => candidate.advanced)) {
    if (room.currentRound >= room.totalRounds) {
      room.phase = 'complete';
    } else {
      room.currentRound += 1;
      room.roundStatus = 'tactics';
      for (const candidate of room.players) {
        candidate.ready = false;
        candidate.advanced = false;
        candidate.tactic = 'balanced';
      }
    }
    room.updatedAt = Date.now();
  }
  return room;
}

function poisson(lambda, random = Math.random) {
  const limit = Math.exp(-lambda);
  let product = 1;
  let count = 0;
  do {
    count += 1;
    product *= random();
  } while (product > limit && count < 12);
  return count - 1;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function getStandings(room) {
  return Object.values(room.table).sort((left, right) => {
    const goalDiff = (right.goalsFor - right.goalsAgainst) - (left.goalsFor - left.goalsAgainst);
    return right.points - left.points || goalDiff || right.goalsFor - left.goalsFor;
  });
}

function publicRoom(room, playerId) {
  const you = room.players.find((player) => player.id === playerId);
  return {
    code: room.code,
    leagueName: room.leagueName,
    phase: room.phase,
    roundStatus: room.roundStatus,
    currentRound: room.currentRound,
    totalRounds: room.totalRounds,
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      teamId: player.teamId,
      tactic: player.tactic,
      ready: player.ready,
      advanced: player.advanced,
    })),
    you: you ? { id: you.id, name: you.name, teamId: you.teamId, tactic: you.tactic, ready: you.ready, advanced: you.advanced } : null,
    clubs: CLUBS.map(({ id, name, city, short, color, strength }) => ({ id, name, city, short, color, strength })),
    tactics: Object.entries(TACTICS).map(([id, tactic]) => ({ id, label: tactic.label })),
    table: getStandings(room),
    rounds: room.schedule,
  };
}

module.exports = {
  CLUBS,
  TACTICS,
  LEAGUE_NAME,
  createRoom,
  chooseTeam,
  joinRoom,
  startSeason,
  setTactic,
  submitReady,
  markAdvanced,
  makeSchedule,
  getStandings,
  publicRoom,
  cleanManagerName,
};
