import test from "node:test";
import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { validDate, toKg, fromKg, validateData, dailyAverages, deriveKey, encryptData,
  derivePasswordMaterial, unlockData, unlockDataWithKey, unlockDataWithMaterial, validateEnvelope, chartSvg,
  weightProgressMessage } from "./model.js";
import { JournalServer, usernameIdentity } from "./server.js";
import { runChecks } from "../scripts/test-checks.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const journal = { version: 1, name: "Alex <&>", unit: "kg", entries: [
  { id: "a", date: "2026-11-01", kg: 80 },
  { id: "b", date: "2026-11-01", kg: 82 },
  { id: "c", date: "2026-11-03", kg: 79 },
] };
const checks = [];
const check = (name, action) => checks.push([name, action]);

check("daily means preserve measurements, convert units, and filter inclusive calendar dates", () => {
  assert.deepEqual(dailyAverages(journal.entries, "kg"), [
    { date: "2026-11-01", weight: 81, count: 2 }, { date: "2026-11-03", weight: 79, count: 1 },
  ]);
  assert.deepEqual(dailyAverages(journal.entries, "kg", "2026-11-01", "2026-11-01"),
    [{ date: "2026-11-01", weight: 81, count: 2 }]);
  assert.equal(dailyAverages(journal.entries, "kg", "2026-11-02", "").length, 1);
  assert.equal(dailyAverages(journal.entries, "kg", "", "2026-10-31").length, 0);
  assert.deepEqual(dailyAverages([], "kg"), []);
  assert.equal(fromKg(toKg(180, "lb"), "lb"), 180);
  assert.equal(dailyAverages(journal.entries, "lb")[0].weight, fromKg(81, "lb"));
  assert.throws(() => dailyAverages([], "kg", "2026-11-03", "2026-11-01"), /date range/);
  for (const date of ["2026-02-30", "2026-13-01", "2026-00-01", "2026-2-01", "2025-02-29", "", null]) {
    assert.equal(validDate(date), false);
  }
  assert.equal(validDate("2024-02-29"), true);
  for (const value of [0, -1, Infinity, NaN, 2001]) assert.throws(() => toKg(value, "kg"), /weight/);
  assert.throws(() => toKg(100, "oz"), /weight/);
  assert.deepEqual(validateData(journal), journal);
  for (const invalid of [
    { ...journal, name: " " }, { ...journal, unit: "oz" }, { ...journal, version: 2 },
    { ...journal, entries: [journal.entries[0], journal.entries[0]] },
    { ...journal, entries: [{ id: "bad", date: "2026-02-30", kg: 80 }] },
    { ...journal, entries: [{ id: "bad", date: "2026-11-01", kg: -1 }] },
  ]) assert.throws(() => validateData(invalid));
});

check("new pound measurements must be whole numbers while kilograms may be fractional", () => {
  assert.equal(toKg(1, "lb"), 0.45359237);
  assert.equal(toKg(2000, "lb"), 2000 * 0.45359237);
  for (const value of [0.5, 1.01, 180.5, 1999.99]) {
    assert.throws(() => toKg(value, "lb"), /whole number of pounds/);
  }
  assert.equal(toKg(80.5, "kg"), 80.5);
  assert.deepEqual(validateData({ ...journal, unit: "lb" }), { ...journal, unit: "lb" });
});

check("weight progress gives the strongest matching encouragement using the selected unit", () => {
  const entries = [];
  const add = (date, kg) => entries.push({ id: String(entries.length), date, kg });
  add("2026-09-30", 80);
  add("2026-10-10", 79);
  add("2026-10-20", 78);
  add("2026-10-27", 77);
  add("2026-11-03", 76);
  add("2026-11-10", 75);

  assert.equal(weightProgressMessage(entries, "kg", "2026-11-10"), "Wow! You're on a roll! Keep up the good work!");
  assert.equal(weightProgressMessage(entries.slice(2), "kg", "2026-11-10"),
    "You lost weight two weeks in a row! Well done!");
  assert.equal(weightProgressMessage([
    { id: "a", date: "2026-11-03", kg: 80 },
    { id: "b", date: "2026-11-10", kg: 78 },
  ], "kg", "2026-11-10"), "You lost 2 kilograms this week. Well done.");
  assert.equal(weightProgressMessage([
    { id: "a", date: "2026-11-03", kg: 80 },
    { id: "b", date: "2026-11-10", kg: 79 },
  ], "kg", "2026-11-10"), null);
  assert.equal(weightProgressMessage([
    { id: "a", date: "2026-11-03", kg: toKg(180, "lb") },
    { id: "b", date: "2026-11-10", kg: toKg(178, "lb") },
  ], "lb", "2026-11-10"), "You lost 2 pounds this week. Well done.");
  assert.throws(() => weightProgressMessage(entries, "kg", "2026-02-30"), /valid date/);
});

check("encrypted JSON round-trips and server storage handles authentication and conflicts", async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey("correct-password", salt);
  const passwordMaterial = await derivePasswordMaterial("correct-password");
  const envelope = await encryptData(journal, key, salt);
  assert.equal(envelope.iterations, 600000);
  assert.equal(envelope.format, "weight-tracker-encrypted");
  assert.equal(JSON.stringify(envelope).includes(journal.name), false);
  const restored = await unlockData(JSON.parse(JSON.stringify(envelope)), "correct-password");
  assert.deepEqual(restored.data, journal);
  assert.deepEqual((await unlockDataWithKey(envelope, key)).data, journal);
  const independentSalt = crypto.getRandomValues(new Uint8Array(16));
  const independentKey = await deriveKey("correct-password", independentSalt);
  const independentEnvelope = await encryptData(journal, independentKey, independentSalt);
  assert.deepEqual((await unlockDataWithMaterial(independentEnvelope, passwordMaterial)).data, journal);
  assert.notEqual((await encryptData(journal, key, salt)).iv, envelope.iv);
  await assert.rejects(unlockData(envelope, "wrong-password"), /Unable to unlock/);
  await assert.rejects(unlockDataWithKey(envelope, await deriveKey("wrong-password", salt)), /Unable to unlock/);
  const tampered = { ...envelope, ciphertext: (envelope.ciphertext[0] === "A" ? "B" : "A") + envelope.ciphertext.slice(1) };
  await assert.rejects(unlockData(tampered, "correct-password"), /Unable to unlock/);
  assert.throws(() => validateEnvelope({ ...envelope, iterations: 1 }), /valid encrypted/);
  assert.throws(() => validateEnvelope({ ...envelope, iv: "" }), /incomplete/);
  assert.throws(() => validateEnvelope({ ...envelope, version: 2 }), /valid encrypted/);

  const calls = [];
  let row = null;
  assert.equal(await usernameIdentity("José Smith"), "wt-4a6f73c3a920536d697468@weight-tracker.invalid");
  assert.notEqual(await usernameIdentity(" Alex "), await usernameIdentity("Alex"));
  assert.notEqual(await usernameIdentity("ALEX"), await usernameIdentity("Alex"));
  assert.notEqual(await usernameIdentity("José"), await usernameIdentity("Jose"));
  const maxEncodedName = await usernameIdentity("é".repeat(57));
  assert.equal(maxEncodedName.length, 254);
  assert.match(maxEncodedName, /^wt-(?:c3a9){57}@weight-tracker\.invalid$/);
  assert.match(await usernameIdentity("é".repeat(58)), /^wt-h-[0-9a-f]{64}@weight-tracker\.invalid$/);
  const longName = "é".repeat(80);
  assert.equal(await usernameIdentity(longName),
    `wt-h-${createHash("sha256").update(longName).digest("hex")}@weight-tracker.invalid`);
  assert.notEqual(await usernameIdentity(longName), await usernameIdentity("é".repeat(79)));
  for (const invalid of ["", "   ", "x".repeat(81)]) {
    await assert.rejects(usernameIdentity(invalid), /Name/);
  }
  await assert.rejects(new JournalServer({ url: "", key: "" }, async () => {
    throw new Error("Unconfigured server should not be called");
  }).signIn("alex", "password"), /not configured/);
  await assert.rejects(new JournalServer({ url: "https://example.test", key: "public" },
    async () => Response.json({ id: "inactive" })).signUp("alex", "password"), /confirmation disabled/);
  const mockFetch = async (url, options) => {
    calls.push({ url, options });
    const body = options.body && JSON.parse(options.body);
    if (url.includes("/auth/v1/signup") || url.includes("grant_type=password") || url.includes("grant_type=refresh_token")) {
      return Response.json({ access_token: "access", refresh_token: "refresh", expires_in: 3600, user: { id: "user-1" } });
    }
    if (url.includes("/auth/v1/logout")) return new Response(null, { status: 204 });
    if (url.includes("/rpc/")) {
      if ((row?.revision ?? null) !== body.expected_revision) {
        return Response.json({ message: "The journal changed elsewhere." }, { status: 400 });
      }
      row = { envelope: body.journal, revision: (row?.revision || 0) + 1 };
      return Response.json(row.revision);
    }
    return Response.json(row ? [row] : []);
  };
  const server = new JournalServer({ url: "https://example.test", key: "public" }, mockFetch);
  await assert.rejects(server.load(), /sign in/);
  await server.signUp("Alex_1", "account-password");
  const signup = JSON.parse(calls.at(-1).options.body);
  assert.equal(signup.email, "wt-416c65785f31@weight-tracker.invalid");
  assert.match(signup.data.username, /^wt-[0-9a-f-]{36}$/);
  assert.equal(signup.data.name, "Weight Tracker user");
  await server.signOut();
  await server.signIn("Alex_1", "account-password");
  assert.equal(JSON.parse(calls.at(-1).options.body).email, "wt-416c65785f31@weight-tracker.invalid");
  assert.equal(await server.load(), null);
  assert.equal(await server.save(envelope, null), 1);
  assert.deepEqual(await server.load(), { envelope, revision: 1 });
  assert.equal(await server.save(envelope, 1), 2);
  await assert.rejects(server.save(envelope, 1), /changed elsewhere/);
  server.session.expiresAt = 0;
  assert.equal((await server.load()).revision, 2);
  assert.ok(calls.some(call => call.url.includes("grant_type=refresh_token")));
  assert.equal(calls.find(call => call.url.includes("/rpc/")).options.headers.Authorization, "Bearer access");
  await server.signOut();
  await assert.rejects(server.load(), /sign in/);
});

check("SVG exports escape names, plot elapsed dates and daily means, and handle empty or single days", () => {
  const days = dailyAverages(journal.entries, "kg");
  const svg = chartSvg(days, "kg", journal.name);
  assert.match(svg, /Alex &lt;&amp;&gt;/);
  assert.match(svg, /2026-11-01: 81.00 kg \(2 entries\)/);
  assert.equal((svg.match(/<circle /g) || []).length, 2);
  assert.doesNotMatch(svg, /NaN|Infinity/);
  const spaced = chartSvg([{ date: "2026-11-01", weight: 80, count: 1 },
    { date: "2026-11-02", weight: 79, count: 1 }, { date: "2026-11-11", weight: 78, count: 1 }], "kg", "Alex");
  assert.match(spaced, /<circle cx="163\.5"/);
  assert.doesNotMatch(chartSvg(days.slice(0, 1), "kg", "Alex"), /NaN|Infinity/);
  assert.match(chartSvg([], "kg", "Alex"), /No entries in this date range/);
});

test("journal aggregation, weight progress, and chart exports", () => runChecks([checks[0], checks[1], checks[2], checks[4]]));
test("encrypted backup and server authentication", () => runChecks([checks[3]]));
