/**
 * server.js
 * Express backend for the Voice-First Government Scholarship Assistant.
 * Runs completely end-to-end with zero required API keys or .env file.
 */

const path = require('path');
const express = require('express');
require('dotenv').config();

const { processMessage, jumpToStep, SUPPORTED_LANGUAGES } = require('./src/engine');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

const ALLOWED_TTS_LANGS = new Set(['en', 'hi', 'te', 'ta', 'kn']);

app.use(express.json({ limit: '64kb' }));

// Serve static frontend assets from /public
app.use(express.static(path.join(__dirname, 'public')));

/**
 * GET /api/status
 * Reports server readiness and whether optional external AI keys are configured.
 */
app.get('/api/status', (req, res) => {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim());

  const aiEnabled = hasGemini || hasOpenAI;
  const mode = aiEnabled ? 'Hybrid Voice Mode (AI key active)' : 'Local Voice Mode (AI key not set)';

  res.json({
    ok: true,
    aiEnabled,
    mode,
    geminiConfigured: hasGemini,
    openaiConfigured: hasOpenAI,
    supportedLanguages: SUPPORTED_LANGUAGES
  });
});

/**
 * GET /api/tts?lang=te&text=...
 * Zero-key audio proxy using Node 20 built-in fetch() so Telugu, Hindi, and English
 * always speak in their authentic language even if the browser lacks local OS voices.
 */
app.get('/api/tts', async (req, res) => {
  const rawLang = String(req.query.lang || 'en').toLowerCase().split('-')[0];
  const langCode = ALLOWED_TTS_LANGS.has(rawLang) ? rawLang : 'en';
  const rawText = String(req.query.text || '').trim();

  if (!rawText) {
    return res.status(400).json({ ok: false, error: 'Missing text query parameter.' });
  }

  // Keep chunks under Google Translate TTS query length limit (~200 chars)
  const chunk = rawText.slice(0, 200);
  const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(langCode)}&q=${encodeURIComponent(chunk)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const upstream = await fetch(ttsUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        Referer: 'https://translate.google.com/'
      }
    });

    if (!upstream.ok) {
      return res.status(502).json({ ok: false, error: `Upstream TTS returned ${upstream.status}` });
    }

    const arrayBuffer = await upstream.arrayBuffer();
    const audioBuffer = Buffer.from(arrayBuffer);
    if (audioBuffer.length === 0) {
      return res.status(502).json({ ok: false, error: 'Upstream TTS returned empty audio.' });
    }

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(audioBuffer);
  } catch (err) {
    const status = err && err.name === 'AbortError' ? 504 : 502;
    console.error('TTS proxy error:', err.message);
    return res.status(status).json({ ok: false, error: 'TTS audio fetch failed.' });
  } finally {
    clearTimeout(timeout);
  }
});

/**
 * POST /api/chat
 * Accepts { sessionId, message, language } and returns structured assistant output.
 */
app.post('/api/chat', (req, res) => {
  const { sessionId, message, language } = req.body || {};

  if (message !== undefined && typeof message !== 'string') {
    return res.status(400).json({
      ok: false,
      error: 'Field "message" must be a string.'
    });
  }

  const safeSessionId = typeof sessionId === 'string' && sessionId.trim() ? sessionId.trim().slice(0, 120) : 'anonymous-session';
  const safeMessage = typeof message === 'string' ? message.slice(0, 2000) : '';
  const safeLanguage = typeof language === 'string' ? language : 'en-IN';

  const result = processMessage({
    sessionId: safeSessionId,
    message: safeMessage,
    language: safeLanguage
  });

  return res.json({
    ok: true,
    ...result
  });
});

/**
 * POST /api/jump-step
 * Non-destructively jumps to step 1..5 while preserving profile, selectedScheme, and formData.
 */
app.post('/api/jump-step', (req, res) => {
  const { sessionId, targetStep, language } = req.body || {};
  const stepNum = Number(targetStep);

  if (!Number.isInteger(stepNum) || stepNum < 1 || stepNum > 5) {
    return res.status(400).json({
      ok: false,
      error: 'Field "targetStep" must be an integer from 1 to 5.'
    });
  }

  const safeSessionId = typeof sessionId === 'string' && sessionId.trim() ? sessionId.trim().slice(0, 120) : 'anonymous-session';
  const safeLanguage = typeof language === 'string' ? language : 'en-IN';

  const result = jumpToStep(
    safeSessionId,
    stepNum,
    safeLanguage
  );

  return res.json({
    ok: true,
    ...result
  });
});

// Fallback JSON & malformed body error handler
app.use((err, req, res, next) => {
  if (err && (err.type === 'entity.parse.failed' || err.status === 400)) {
    return res.status(400).json({
      ok: false,
      error: 'Invalid JSON request body.'
    });
  }
  console.error('Server error:', err);
  return res.status(500).json({
    ok: false,
    error: 'Internal server error'
  });
});

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`Scholarship Voice Assistant server listening on http://${HOST}:${PORT}`);
  });
}

module.exports = app;
