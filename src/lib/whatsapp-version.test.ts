import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
} from "@whiskeysockets/baileys";

test("versão viva do WhatsApp Web é mais nova ou igual à do Baileys repo", async () => {
  const live = await fetchLatestWaWebVersion();
  const repo = await fetchLatestBaileysVersion();
  assert.equal(live.version.length, 3);
  assert.equal(repo.version.length, 3);
  const liveRev = live.version[2] ?? 0;
  const repoRev = repo.version[2] ?? 0;
  // Produção quebrava com 405 quando usava só a do repo (mais velha).
  assert.ok(
    liveRev >= repoRev,
    `sw.js ${live.version.join(".")} deveria ser >= repo ${repo.version.join(".")}`,
  );
});
