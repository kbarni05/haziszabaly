import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { COVER_STORY_BOARDS } from '../server/content/coverStory.js';
import { DIAL_IN_SPECTRUMS } from '../server/content/dialIn.js';
import { COUNTERFEIT_PROMPTS } from '../server/content/counterfeit.js';
import { ESTIMATION_QUESTIONS, CLOCK_TARGETS_MS, NERVE_LABELS } from '../server/content/underPressure.js';
import { MOST_LIKELY_PROMPTS } from '../server/content/mostLikely.js';
import { DRINKTIONARY_WORDS } from '../server/content/drinktionary.js';
import { IMPOSTOR_PAIRS } from '../server/content/impostor.js';
import { HEADS_UP_DECKS } from '../server/content/headsUp.js';
import { QUIPLASH_PROMPTS, BROKEN_PHONE_IDEAS, FISHBOWL_FALLBACK_SLIPS } from '../server/content/partyExtras.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_SRC = path.join(ROOT, 'public');
const ASSETS_DST = path.join(ROOT, 'android', 'app', 'src', 'main', 'assets');
const PUBLIC_DST = path.join(ASSETS_DST, 'public');

async function copyDir(src, dst) {
  await fs.mkdir(dst, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      await copyDir(s, d);
    } else {
      await fs.copyFile(s, d);
    }
  }
}

async function main() {
  await fs.rm(PUBLIC_DST, { recursive: true, force: true });
  await copyDir(PUBLIC_SRC, PUBLIC_DST);

  const contentPayload = {
    coverStoryBoards: COVER_STORY_BOARDS,
    dialInSpectrums: DIAL_IN_SPECTRUMS,
    counterfeitPrompts: COUNTERFEIT_PROMPTS,
    estimationQuestions: ESTIMATION_QUESTIONS,
    clockTargetsMs: CLOCK_TARGETS_MS,
    nerveLabels: NERVE_LABELS,
    mostLikelyPrompts: MOST_LIKELY_PROMPTS,
    drinktionaryWords: DRINKTIONARY_WORDS,
    impostorPairs: IMPOSTOR_PAIRS,
    headsUpDecks: HEADS_UP_DECKS,
    quiplashPrompts: QUIPLASH_PROMPTS,
    brokenPhoneIdeas: BROKEN_PHONE_IDEAS,
    fishbowlFallbackSlips: FISHBOWL_FALLBACK_SLIPS
  };

  await fs.mkdir(ASSETS_DST, { recursive: true });
  await fs.writeFile(
    path.join(ASSETS_DST, 'content.json'),
    JSON.stringify(contentPayload, null, 2),
    'utf8'
  );

  console.log('[OK] Synced public/ assets and compiled all 11 games content.json into Android assets.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
