"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), FW = require("../js/core.js");
const trip = (over = {}) => FW.normalizeTrip({ id: "t", title: "Tokyo", startDate: "2027-02-10", currency: "JPY", collaborators: ["Alya", "Raka", "Maya"], days: [
  { id: "d1", stops: [{ id: "a", name: "Senso-ji", time: "09:00", durationMin: 60 }, { id: "b", name: "Tsukiji Outer Market", time: "11:00", durationMin: 60 }, { id: "c", name: "teamLab Planets", time: "14:00", durationMin: 60 }] },
  { id: "d2", stops: [{ id: "e", name: "Meiji Jingu", time: "09:00" }] }], ...over });
const at = (h, m = 0, d = 10) => new Date(2027, 1, d, h, m);
const read = (line, t = trip(), now = at(11, 30)) => { const r = FW.parseLogLine(line, t, FW.dayRecord(t, 0, now)); return r; };
const cost = (line, t) => { const r = read(line, t); return r.kind === "expense" ? [r.title, r.amount, r.currency, r.paidBy, r.category] : r.kind; };

test("a line with money becomes an expense", () => {
  assert.deepEqual(cost("ramen 1200"), ["Ramen", 1200, "JPY", "Alya", "Food & Drink"]);
  assert.deepEqual(cost("ramen 1,200 Raka"), ["Ramen", 1200, "JPY", "Raka", "Food & Drink"]);
  assert.deepEqual(cost("taxi to hotel ¥2.400 paid by maya")?.slice(1, 4), [2400, "JPY", "Maya"]);
  assert.deepEqual(cost("Raka paid 800 for beer"), ["Beer", 800, "JPY", "Raka", "Food & Drink"].map((v, i) => v));
  assert.deepEqual(cost("spent 500 on souvenirs"), ["Souvenirs", 500, "JPY", "Alya", "Shopping"]);
  assert.deepEqual(cost("museum $12.50"), ["Museum", 12.5, "USD", "Alya", "Activity"]);
  assert.deepEqual(cost("coffee 4 euro"), ["Coffee", 4, "EUR", "Alya", "Food & Drink"]);
});
test("Indonesian amounts are understood", () => {
  const t = trip({ currency: "IDR" });
  assert.deepEqual(cost("nasi goreng 25rb", t), ["Nasi goreng", 25000, "IDR", "Alya", "Food & Drink"]);
  assert.deepEqual(cost("hotel 1,5jt", t), ["Hotel", 1500000, "IDR", "Alya", "Stay"]);
  assert.deepEqual(cost("parkir Rp 5.000", t), ["Parkir", 5000, "IDR", "Alya", "Transit"]);
});
test("a bare dollar sign means the local dollar", () => assert.deepEqual(cost("laksa $6", trip({ currency: "SGD" })).slice(1, 3), [6, "SGD"]));
test("ordinary numbers stay notes", () => {
  for (const s of ["Meet at platform 12", "Room 1204", "We walked 5 km in the rain", "Temple built in 645", "1200 steps to the top", "here we go again", "left my hat on the train", "Sunset was unreal", "Raka is asleep by the window"]) assert.equal(read(s).kind, "note", s);
});
test("times can be typed before or after", () => {
  assert.deepEqual([read("14:30 ramen 1200").minutes, read("saw a fox at 9:15").minutes, read("saw a fox at 9:15").text], [870, 555, "saw a fox"]);
  assert.equal(read("2am karaoke").minutes, 1560);
  assert.equal(read("ramen 1200").minutes, null);
});
test("arrived and left find the right stop", () => {
  assert.equal(read("arrived").row.stop.id, "b");
  assert.equal(read("arrived at tsukiji").row.stop.id, "b");
  assert.equal(read("sampai di senso").row.stop.id, "a");
  assert.equal(read("arrived somewhere strange").kind, "note");
  const t = trip(); t.days[0].stops[0].arrived = "2027-02-10T09:10";
  const r = read("left 10:20", t, at(10, 30));
  assert.deepEqual([r.kind, r.row.stop.id, r.minutes], ["leave", "a", 620]);
});
test("running late moves the expected times, not the plan", () => {
  const t = trip(); Object.assign(t.days[0].stops[0], { arrived: "2027-02-10T09:40" });
  const r = FW.dayRecord(t, 0, at(11, 30));
  assert.equal(r.current.stop.id, "a"); assert.equal(r.next.stop.id, "b");
  assert.ok(r.behind >= 30, String(r.behind)); assert.equal(FW.formatTime(r.next.start), "11:00");
  assert.equal(r.rows[2].est, 840);
  assert.deepEqual(FW.catchUpTimes(r).map(x => x.id), ["b"]);
});
test("someone who stops logging is not shown as hours late", () => {
  const t = trip(); t.days[0].stops[0].arrived = "2027-02-10T09:00";
  const r = FW.dayRecord(t, 0, at(20));
  assert.equal(r.behind, 0); assert.equal(r.rows[1].est, null);
});
test("skipped stops are marked, and nothing is late without a log", () => {
  const t = trip(); assert.equal(FW.dayRecord(t, 0, at(13)).behind, 0);
  t.days[0].stops[1].arrived = "2027-02-10T11:00";
  assert.deepEqual(FW.dayRecord(t, 0, at(11, 5)).rows.map(r => r.skipped), [true, false, false]);
});
test("after midnight still belongs to the evening before", () => {
  const t = trip({ log: [{ id: "n", at: "2027-02-11T01:30", text: "Karaoke" }], expenses: [{ id: "x", title: "Taxi", amount: 900, date: "2027-02-10", time: "01:45" }] });
  assert.equal(FW.logDayIndex(t, at(1, 30, 11)), 0); assert.equal(FW.logDayIndex(t, at(5, 0, 11)), 1); assert.equal(FW.logDayIndex(t, at(12, 0, 12)), -1); assert.equal(FW.logDayIndex(t, at(2, 0, 12)), 1);
  assert.deepEqual(FW.dayRecord(t, 0, at(2, 0, 11)).timeline.slice(-2).map(x => x.kind), ["note", "expense"]);
  assert.equal(FW.dayRecord(t, 1, at(2, 0, 11)).timeline.filter(x => x.kind !== "stop").length, 0);
});
test("the log survives sync from two devices and never leaves in a shared copy", () => {
  const base = [trip()], a = [trip({ log: [{ id: "n1", at: "2027-02-10T09:00", text: "A" }] })], b = [trip({ log: [{ id: "n2", at: "2027-02-10T10:00", text: "B" }] })];
  a[0].days[0].stops[0].arrived = "2027-02-10T09:05"; b[0].days[0].stops[0].notes = "Go early";
  const m = FW.mergeTrips(base, a, b)[0];
  assert.deepEqual(m.log.map(x => x.id).sort(), ["n1", "n2"]);
  assert.deepEqual([m.days[0].stops[0].arrived, m.days[0].stops[0].notes], ["2027-02-10T09:05", "Go early"]);
  const s = JSON.stringify(FW.shareableTrip(m)); assert.ok(!/"log"|arrived/.test(s));
});
test("damaged log data is dropped", () => {
  const t = trip({ log: [{ id: "x", at: "yesterday" }, null, { at: "2027-02-10T10:00:33Z", text: 5 }] });
  assert.equal(t.log.length, 1); assert.equal(t.log[0].at, "2027-02-10T10:00");
});
test("the trip total counts everything up to that day, and costs without a date", () => {
  const t = trip({ expenses: [{ id: "h", title: "Hotel", amount: 5000 }, { id: "1", title: "Bus", amount: 300, date: "2027-02-10" }, { id: "2", title: "Tea", amount: 200, date: "2027-02-11" }] });
  assert.deepEqual([0, 1].map(i => { const r = FW.dayRecord(t, i, at(12)); return [r.spent, r.soFar]; }), [[300, 5300], [200, 5500]]);
});
