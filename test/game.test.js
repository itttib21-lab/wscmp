const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CLUBS,
  makeSchedule,
  createRoom,
  chooseTeam,
  joinRoom,
  startSeason,
  setTactic,
  submitReady,
  markAdvanced,
} = require('../game');

function twoManagerRoom() {
  const room = createRoom('Manager One');
  const host = room.players[0];
  const guest = joinRoom(room, 'Manager Two');
  chooseTeam(room, host.id, 'vector');
  chooseTeam(room, guest.id, 'sever');
  return { room, host, guest };
}

test('builds a balanced 14-round home-and-away schedule', () => {
  const schedule = makeSchedule();
  assert.equal(schedule.length, 14);
  assert.ok(schedule.every((round) => round.length === CLUBS.length / 2));

  const pairMeetings = new Map();
  for (const round of schedule) {
    const seen = new Set();
    for (const match of round) {
      assert.notEqual(match.homeTeamId, match.awayTeamId);
      assert.equal(seen.has(match.homeTeamId), false, 'a club can only play once per round');
      assert.equal(seen.has(match.awayTeamId), false, 'a club can only play once per round');
      seen.add(match.homeTeamId);
      seen.add(match.awayTeamId);
      const teams = [match.homeTeamId, match.awayTeamId].sort();
      const key = teams.join(':');
      pairMeetings.set(key, [...(pairMeetings.get(key) || []), `${match.homeTeamId}>${match.awayTeamId}`]);
    }
    assert.equal(seen.size, CLUBS.length);
  }

  assert.equal(pairMeetings.size, (CLUBS.length * (CLUBS.length - 1)) / 2);
  for (const meetings of pairMeetings.values()) {
    assert.equal(meetings.length, 2);
    assert.equal(meetings[0], meetings[1].split('>').reverse().join('>'));
  }
});

test('requires two distinct club choices before starting', () => {
  const room = createRoom('Manager One');
  const host = room.players[0];
  const guest = joinRoom(room, 'Manager Two');
  chooseTeam(room, host.id, 'vector');
  assert.throws(() => chooseTeam(room, guest.id, 'vector'), /уже выбрал/);
  chooseTeam(room, guest.id, 'sever');
  assert.equal(startSeason(room).phase, 'season');
  assert.equal(room.currentRound, 1);
  assert.throws(() => joinRoom(room, 'Late Manager'), /Сезон уже начался/);
});

test('simulates a round only after both managers are ready, then advances together', () => {
  const { room, host, guest } = twoManagerRoom();
  startSeason(room);
  setTactic(room, host.id, 'press');
  setTactic(room, guest.id, 'counter');

  submitReady(room, host.id, () => 0.5);
  assert.equal(room.roundStatus, 'tactics');
  assert.equal(room.schedule[0].every((match) => match.homeGoals === null), true);

  submitReady(room, guest.id, () => 0.5);
  assert.equal(room.roundStatus, 'results');
  assert.equal(room.schedule[0].every((match) => match.homeGoals !== null && match.awayGoals !== null), true);
  assert.equal(Object.values(room.table).reduce((sum, row) => sum + row.played, 0), CLUBS.length);

  markAdvanced(room, host.id);
  assert.equal(room.currentRound, 1);
  markAdvanced(room, guest.id);
  assert.equal(room.currentRound, 2);
  assert.equal(room.roundStatus, 'tactics');
  assert.equal(room.players.every((player) => !player.ready && !player.advanced), true);
});

test('cleans manager names and enforces the two-player room limit', () => {
  const room = createRoom('<Captain>');
  assert.equal(room.players[0].name, 'Captain');
  joinRoom(room, 'Second');
  assert.throws(() => joinRoom(room, 'Third'), /заполнена/);
});
