// An invented project to look at and to test with: 25 people, five months, messages with replies and mentions, and
// changes. The people, their texts and the things they change are all invented.
//
// Usage: (platform) BASE=http://localhost:<port> tests/run example.js
//
// It writes into the test database of the app at BASE (its MongoDB: MONGO_URL, or the port + 1). It refuses if the app
// or the database is not on this computer, or if the database has projects or people of anybody else: start the app on
// a port and a database of their own (README.md, "Try it"). Run again on its own database, it only says how to log in.
//
// The accounts, the project and the invitations are made with the platform's own methods. The messages and the changes
// are written in the platform's own format (discussions and simpleChats, projectVersions), because they need dates in
// the past. So the platform's real list of actions and the real analysis service make the network.
// OpenNetworkAnalysis has no items that people change, so the changes are to things of a kind that exists only here
// (KIND): they are in the project's history, and nowhere else.
//
// The scripts of this folder use fill() too, with names of their own.
const crypto = require('crypto');
const H = require('omp/helpers.js');

const KIND = 'exampleThing';
const DAY = 24 * 3600 * 1000;
const DAYS = 150;
const PEOPLE = ['anna', 'ben', 'carla', 'dario', 'elif', 'farid', 'greta', 'hugo', 'ines', 'jonas', 'kavita', 'leo', 'mira', 'noor', 'otto', 'paula',
  'quentin', 'rosa', 'samir', 'tessa', 'umberto', 'vera', 'wanda', 'xavi', 'yara'];
const range = (from, to) => PEOPLE.slice(PEOPLE.indexOf(from), PEOPLE.indexOf(to) + 1);
// Three groups with some people in two of them; a pair on its own (a separate part of the network); wanda, xavi and
// yara were invited and did nothing. samir only writes, tessa only changes things.
const GROUPS = [
  { room: 'title', people: range('anna', 'hugo'), conversations: 9, things: ['Tool shelf', 'Opening hours', 'Workbench', 'Lights'] },
  { room: 'description', people: ['anna', 'elif', ...range('ines', 'otto')], conversations: 8, things: ['Repair guide', 'List of materials', 'First course', 'Poster'] },
  { room: 'release', people: ['ben', 'mira', ...range('paula', 'samir')], conversations: 6, things: ['Budget', 'Letter to the city', 'Insurance'] },
  { room: 'project', people: range('anna', 'samir'), conversations: 6, things: ['Shared calendar'] },
  { room: 'license', people: ['umberto', 'vera'], conversations: 2, things: ['Bicycle stand'] }
];
const TEXTS = ['I can bring the drill on Saturday.', 'Who has the key this week?', 'I think we should ask the neighbours first.', 'Yes, that works for me.', 'I made a first list, please add what is missing.',
  'The old lamp is repaired.', 'Can we move this to next month?', 'I agree, and I can help.', 'We need two more people for the course.', 'I wrote to them, no answer yet.', 'Thank you, this is much clearer now.', 'The table is too low for the children.'];

// Always the same numbers, so always the same story
const random = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const newId = () => { const letters = '23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz'; return Array.from(crypto.randomBytes(17), byte => letters[byte % letters.length]).join(''); };

// The story: messages [{ room, who, at, body }] and changes [{ thing, who, at, first }]; at is in days from the start.
// names: the usernames of PEOPLE, in the same order
function story(names) {
  const next = random(20261228), pick = list => list[Math.floor(next() * list.length)];
  const username = who => names[PEOPLE.indexOf(who)];
  const messages = [], changes = [];
  GROUPS.forEach(group => {
    // The first of a group write and change more than the last, as it happens
    const some = () => group.people[Math.floor(Math.pow(next(), 1.4) * group.people.length)];
    const writer = () => { const who = some(); return who === 'tessa' ? group.people[0] : who; };
    for (let c = 0; c < group.conversations; c++) {
      let at = 3 + (c + next() * 0.8) * (DAYS - 10) / group.conversations, last = null;
      const length = group.people.length === 2 ? 4 : 5 + Math.floor(next() * 7);
      for (let i = 0; i < length; i++) {
        let who = writer(); if (who === last) who = pick(group.people);
        const mentioned = next() < 0.6 ? pick(group.people) : null;
        messages.push({ room: group.room, who, at, body: (mentioned && mentioned !== who ? '@' + username(mentioned) + ' ' : '') + pick(TEXTS) });
        last = who; at += 0.02 + next() * 0.6;
      }
    }
    const makers = (group.room === 'release' ? [...group.people, 'tessa'] : group.people).filter(who => who !== 'samir');
    group.things.forEach(thing => {
      const own = makers.length === 2 ? makers : makers.filter(() => next() < 0.45).concat(makers[0]), size = 3 + Math.floor(next() * 5);
      let at = 5 + next() * 60;
      for (let i = 0; i < size; i++) { changes.push({ thing, who: i < 2 && makers.length === 2 ? makers[i] : pick(own), at, first: i === 0 }); at += 1 + next() * 14; }
    });
  });
  if (!changes.some(change => change.who === 'tessa')) changes.push({ thing: 'Budget', who: 'tessa', at: DAYS - 12, first: false });
  const byDate = (a, b) => a.at - b.at;
  return { messages: messages.sort(byDate), changes: changes.sort(byDate) };
}

// A minimal client of Meteor's protocol: call(method, ...params), close()
const ddp = () => new Promise((resolve, reject) => {
  const ws = new WebSocket(H.base.replace(/^http/, 'ws') + '/websocket'), pending = new Map(); let next = 1;
  ws.onerror = e => reject(new Error('no app at ' + H.base + (e.message ? ': ' + e.message : '')));
  ws.onmessage = event => {
    const m = JSON.parse(event.data);
    if (m.msg === 'ping') ws.send(JSON.stringify({ msg: 'pong', id: m.id }));
    else if (m.msg === 'connected') resolve({
      call: (method, ...params) => new Promise((done, failed) => { const id = String(next++); pending.set(id, { method, done, failed }); ws.send(JSON.stringify({ msg: 'method', id, method, params })); }),
      close: () => ws.close()
    });
    else if (m.msg === 'result' && pending.has(m.id)) { const { method, done, failed } = pending.get(m.id); pending.delete(m.id); if (m.error) failed(new Error(method + ': ' + (m.error.reason || m.error.error))); else done(m.result); }
  };
  ws.onopen = () => ws.send(JSON.stringify({ msg: 'connect', version: '1', support: ['1'] }));
});
const digest = { digest: crypto.createHash('sha256').update(H.password).digest('hex'), algorithm: 'sha-256' };
const capital = name => name.charAt(0).toUpperCase() + name.slice(1);
async function signUp(username, first) {
  const c = await ddp();
  await c.call('ATCreateUserServer', { username, email: username + '@example.com', password: digest, profile: { firstName: capital(first), lastName: 'Example' } });
  c.id = (await c.call('login', { user: { username }, password: digest })).id;
  return c;
}

// Makes the project in the database db; suffix: added to every username. Returns { pid, names, ids }
async function fill(db, { suffix = '', title = 'The open workshop', empty = false } = {}) {
  const names = PEOPLE.map(name => name + suffix), people = [];
  for (let i = 0; i < names.length; i += 5) people.push(...await Promise.all(names.slice(i, i + 5).map((name, j) => signUp(name, PEOPLE[i + j]))));
  const ids = people.map(c => c.id), owner = people[0], start = Date.now() - DAYS * DAY, date = at => new Date(start + at * DAY);
  const person = who => ({ id: ids[PEOPLE.indexOf(who)], username: names[PEOPLE.indexOf(who)] });
  const pid = await owner.call('createProject');
  await owner.call('updateProjectFields', pid, { title: { from: 'Title...', to: title }, description: { from: 'Description...', to: 'A workshop for the neighbourhood, where people repair and build things together. An invented example.' } });
  await owner.call('updateInvitedUsersToProject', pid, names.slice(1));
  if (!empty) {
    const { messages, changes } = story(names);
    await db.collection('projects').updateOne({ _id: pid }, { $set: { createdAt: date(0) } });
    await db.collection('projectVersions').updateMany({ projectId: pid }, { $set: { updatedAt: date(0) } });
    await db.collection('projectInvitations').updateMany({ projectId: pid }, { $set: { date: date(0.1) } });
    // The messages: the chat's documents, and the discussions with their comments
    const comments = {}, chats = [];
    messages.forEach(message => {
      const who = person(message.who), id = newId(), room = pid + '-' + message.room;
      chats.push({ _id: id, message: message.body, roomId: room, username: who.username, name: capital(message.who) + ' Example', sent: true, receivedBy: [], receivedAll: false, viewedBy: [], viewedAll: false, userId: who.id, avatar: null, custom: null, date: date(message.at) });
      (comments[message.room] = comments[message.room] || []).push({ commentId: id, body: message.body, createdBy: who.username, createdByID: who.id, createdAt: date(message.at) });
    });
    const discussions = Object.entries(comments).map(([attachedTo, list]) => ({
      _id: newId(), roomId: pid + '-' + attachedTo, projectId: pid, attachedTo, attachedToDescription: attachedTo === 'project' ? 'Whole project' : capital(attachedTo), comments: list, numberOfComments: list.length,
      icon: attachedTo === 'project' ? 'fa fa-comments' : 'fa fa-book', createdBy: list[0].createdBy, createdByID: list[0].createdByID, createdAt: list[0].createdAt, lastUpdatedAt: list[list.length - 1].createdAt
    }));
    await db.collection('simpleChats').insertMany(chats);
    await db.collection('discussions').insertMany(discussions);
    await db.collection('commentstats').insertMany(messages.map(message => ({ _id: newId(), projectId: pid, value: 1, date: date(message.at) })));
    // The changes: versions of the project
    const things = {}, before = await db.collection('projectVersions').countDocuments({ projectId: pid });
    await db.collection('projectVersions').insertMany(changes.map((change, i) => {
      const who = person(change.who), added = !things[change.thing], itemId = things[change.thing] = things[change.thing] || newId();
      return Object.assign({ _id: newId(), projectId: pid, number: before + i + 1, id: newId(), edits: 1, updatedAt: date(change.at), updatedAtBy: who.username, updatedAtByID: who.id, kind: KIND, itemId },
        added ? { op: 'add', item: { id: itemId, title: change.thing, text: '' } } : { op: 'update', fields: { text: { from: 'Text ' + i, to: 'Text ' + (i + 1) } } });
    }));
    await db.collection('editstats').insertMany(changes.map(change => ({ _id: newId(), projectId: pid, value: 1, date: date(change.at) })));
    const users = [...new Set(['anna', ...changes.map(change => change.who)])].map(person);
    await db.collection('projects').updateOne({ _id: pid }, { $set: { users, versionsCount: before + changes.length, discussions: discussions.map(d => ({ attachedTo: d.attachedTo, discussion: d._id })) } });
    // One more real change, by the owner: the platform counts everything again for the Overview
    await owner.call('updateProjectFields', pid, { release: { from: '0.1', to: '0.2' } });
    // Changes of the last minute are not in the list of actions: a little earlier, so that the network is the same from
    // the start
    await db.collection('projectVersions').updateOne({ projectId: pid, number: before + changes.length + 1 }, { $set: { updatedAt: new Date(Date.now() - 5 * 60 * 1000) } });
  }
  people.forEach(c => c.close());
  return { pid, names, ids };
}

const MARK = 'onaExample';
const isLocal = url => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
async function main() {
  if (!isLocal(H.base) || !isLocal(H.mongoUrl)) throw new Error('refused: the app and its database must be on this computer');
  const client = await H.mongodb().MongoClient.connect(H.mongoUrl, { serverSelectionTimeoutMS: 5000 });
  try {
    const db = client.db();
    let made = await db.collection(MARK).findOne();
    if (!made) {
      const projects = await db.collection('projects').countDocuments(), others = await db.collection('users').countDocuments({ username: { $ne: H.adminUser } });
      if (projects || others) throw new Error('refused: this database is not empty (' + projects + ' projects, ' + others + ' people). Use a test database of its own');
      // The first who registers is the admin
      if (!await db.collection('users').findOne({ username: H.adminUser })) (await signUp(H.adminUser, H.adminUser)).close();
      const { pid } = await fill(db);
      made = { _id: 'example', pid }; await db.collection(MARK).insertOne(made);
      console.log('Made the project "The open workshop": ' + PEOPLE.length + ' invented people, ' + DAYS + ' days.');
    } else console.log('The example is already there.');
    console.log('Address:  ' + H.base + '/projects/' + made.pid + '\nLog in:   anna (the owner) or ' + H.adminUser + ' (admin)\nPassword: ' + H.password);
  } finally { await client.close(); }
}

module.exports = { PEOPLE, fill, story };
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
