/**
 * public/app.js
 * Voice-first frontend controller with:
 * 1. Startup 5-language selection screen (en-IN, hi-IN, te-IN, ta-IN, kn-IN) + mic permission priming
 * 2. Full UI i18n + WhatsApp Family Sharing (wa.me click-to-chat, zero API keys)
 * 3. Chunked dual-layer zero-key TTS (<= 155-char chunks for both SpeechSynthesis and /api/tts)
 *    with GC-safe global utterance retention, safety timeouts, and speechSessionId cancellation
 * 4. Fresh SpeechRecognition instance per turn, barge-in support, and hands-free autoListen mode
 */

(() => {
  const UI_STRINGS = window.UI_STRINGS || {};
  window._activeUtterances = window._activeUtterances || [];

  const state = {
    sessionId: 'gsa-' + Math.random().toString(36).slice(2, 10),
    language: 'en-IN',
    hasStartedSession: false,
    ttsEnabled: true,
    autoListen: true,
    aiEnabled: false,
    serverOffline: false,
    isListening: false,
    isSpeaking: false,
    isSending: false,
    currentStage: 'START',
    activeSourceFilter: 'all',
    lastResponseData: null,
    lastSpeechText: '',
    recognition: null,
    speechSupported: Boolean(window.SpeechRecognition || window.webkitSpeechRecognition),
    voices: [],
    activeAudio: null,
    speechSessionId: 0,
    autoListenTimer: null,
    suppressIdleStatusOverwrite: false
  };

  const els = {
    languageWelcomeScreen: document.getElementById('languageWelcomeScreen'),
    mainAssistantScreen: document.getElementById('mainAssistantScreen'),
    languageTiles: document.querySelectorAll('.language-tile'),
    langPreviewBtns: document.querySelectorAll('.lang-preview-btn'),
    welcomeStatusText: document.getElementById('welcomeStatusText'),
    changeLanguageBtn: document.getElementById('changeLanguageBtn'),
    modeStatusPill: document.getElementById('modeStatusPill'),
    modeStatusText: document.getElementById('modeStatusText'),
    ttsToggleBtn: document.getElementById('ttsToggleBtn'),
    autoListenBtn: document.getElementById('autoListenBtn'),
    stepItems: document.querySelectorAll('.step-item'),
    profileStrip: document.getElementById('profileStrip'),
    transcriptList: document.getElementById('transcriptList'),
    dynamicCardContainer: document.getElementById('dynamicCardContainer'),
    conversationStage: document.getElementById('conversationStage'),
    glossaryStrip: document.getElementById('glossaryStrip'),
    glossaryChipsContainer: document.getElementById('glossaryChipsContainer'),
    speakingWave: document.getElementById('speakingWave'),
    voiceStatusLabel: document.getElementById('voiceStatusLabel'),
    interimTranscript: document.getElementById('interimTranscript'),
    micBtn: document.getElementById('micBtn'),
    micBtnLabel: document.getElementById('micBtnLabel'),
    helpTermBtn: document.getElementById('helpTermBtn'),
    repeatBtn: document.getElementById('repeatBtn'),
    restartBtn: document.getElementById('restartBtn'),
    fallbackToggleBtn: document.getElementById('fallbackToggleBtn'),
    fallbackChevron: document.getElementById('fallbackChevron'),
    fallbackPanel: document.getElementById('fallbackPanel'),
    quickReplyChips: document.getElementById('quickReplyChips'),
    textReplyForm: document.getElementById('textReplyForm'),
    textReplyInput: document.getElementById('textReplyInput'),
    whatsappShareModal: document.getElementById('whatsappShareModal'),
    waModalCloseBtn: document.getElementById('waModalCloseBtn'),
    waPhoneInput: document.getElementById('waPhoneInput'),
    waPhoneError: document.getElementById('waPhoneError'),
    waModalPreview: document.getElementById('waModalPreview'),
    waCopyBtn: document.getElementById('waCopyBtn'),
    waCopyToast: document.getElementById('waCopyToast'),
    waOpenLink: document.getElementById('waOpenLink')
  };

  const STAGE_TO_STEP = {
    START: 1,
    ASK_CLASS: 1,
    ASK_CATEGORY: 1,
    ASK_INCOME: 1,
    ASK_STATE: 1,
    SHOW_MATCHES: 2,
    PICK_SCHOLARSHIP_FOR_DOCS: 3,
    DOCUMENT_GUIDE: 3,
    PICK_SCHOLARSHIP_FOR_FORM: 4,
    FORM_FILL: 4,
    READBACK_CONFIRM: 5,
    CONFIRMED: 5
  };

  const FIELD_ORDER = ['fullName', 'dob', 'institution', 'aadhaarLast4', 'bankName', 'ifsc'];

  const YES_BY_LANG = {
    'en-IN': 'Yes',
    'hi-IN': 'हाँ',
    'te-IN': 'అవును',
    'ta-IN': 'ஆம்',
    'kn-IN': 'ಹೌದು'
  };

  const CHANGE_BY_LANG = {
    'en-IN': 'Change',
    'hi-IN': 'बदलना है',
    'te-IN': 'మార్చు',
    'ta-IN': 'மாற்று',
    'kn-IN': 'ಬದಲಾಯಿಸಿ'
  };

  const WHATSAPP_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.15 1.6 5.96L0 24l6.3-1.65a11.86 11.86 0 0 0 5.76 1.47h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.45-8.44ZM12.07 21.8a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.52-5.27c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.99c0 5.46-4.44 9.9-9.89 9.9Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.39-1.47-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.08-.8.37-.27.3-1.05 1.02-1.05 2.5s1.07 2.9 1.22 3.1c.15.2 2.11 3.22 5.11 4.52.71.31 1.27.49 1.71.63.72.23 1.37.2 1.88.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35Z"/></svg>`;

  const ASSISTANT_AVATAR_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`;

  function t(key) {
    const dict = UI_STRINGS[state.language] || UI_STRINGS['en-IN'];
    return dict[key] !== undefined ? dict[key] : (UI_STRINGS['en-IN'][key] || '');
  }

  let waCopyToastTimer = null;

  function setStatusLabelAnimated(el, text) {
    if (!el || el.textContent === text) return;
    el.textContent = text;
    el.classList.remove('status-text-fade');
    void el.offsetWidth;
    el.classList.add('status-text-fade');
  }

  function openFallbackDrawer() {
    els.fallbackPanel.classList.add('is-open');
    els.fallbackPanel.setAttribute('aria-hidden', 'false');
    els.fallbackToggleBtn.setAttribute('aria-expanded', 'true');
    els.fallbackChevron.textContent = '▾';
  }

  function closeFallbackDrawer() {
    els.fallbackPanel.classList.remove('is-open');
    els.fallbackPanel.setAttribute('aria-hidden', 'true');
    els.fallbackToggleBtn.setAttribute('aria-expanded', 'false');
    els.fallbackChevron.textContent = '▸';
  }

  /**
   * Validate and normalize optional Indian mobile number for wa.me links.
   * Handles spaces, hyphens, +91, leading 91, or leading 0 cleanly.
   */
  function parseIndianWhatsAppPhone(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return { valid: true, digits: '' };
    const compact = trimmed.replace(/[\s\-().]/g, '');
    let num = compact;
    if (num.startsWith('+91')) {
      num = num.slice(3);
    } else if (num.startsWith('91') && num.length === 12) {
      num = num.slice(2);
    } else if (num.startsWith('0') && num.length === 11) {
      num = num.slice(1);
    }
    if (!/^[6-9]\d{9}$/.test(num)) {
      return { valid: false, digits: '' };
    }
    return { valid: true, digits: '91' + num };
  }

  function buildWhatsAppUrl(message, rawPhone = '') {
    const parsed = parseIndianWhatsAppPhone(rawPhone);
    const base = parsed.valid && parsed.digits ? `https://wa.me/${parsed.digits}` : 'https://wa.me/';
    return `${base}?text=${encodeURIComponent(message)}`;
  }

  function updateWhatsAppModalLink() {
    if (!els.waModalPreview || !els.waOpenLink) return true;
    const message = els.waModalPreview.value || '';
    const rawPhone = els.waPhoneInput ? els.waPhoneInput.value : '';
    const parsed = parseIndianWhatsAppPhone(rawPhone);
    if (!parsed.valid) {
      if (els.waPhoneError) {
        els.waPhoneError.textContent = t('waPhoneInvalid');
        els.waPhoneError.classList.remove('hidden');
      }
      els.waOpenLink.href = '#';
      return false;
    }
    if (els.waPhoneError) {
      els.waPhoneError.textContent = '';
      els.waPhoneError.classList.add('hidden');
    }
    els.waOpenLink.href = buildWhatsAppUrl(message, rawPhone);
    return true;
  }

  function openWhatsAppModal(message) {
    if (!els.whatsappShareModal) return;
    clearAutoListenTimer();
    abortRecognition();
    els.waModalPreview.value = message;
    if (els.waPhoneInput) els.waPhoneInput.value = '';
    if (els.waPhoneError) {
      els.waPhoneError.textContent = '';
      els.waPhoneError.classList.add('hidden');
    }
    updateWhatsAppModalLink();
    if (els.waCopyToast) {
      els.waCopyToast.classList.remove('is-visible');
    }
    els.whatsappShareModal.classList.remove('hidden');
    requestAnimationFrame(() => {
      els.whatsappShareModal.classList.add('is-open');
    });
  }

  function closeWhatsAppModal() {
    if (!els.whatsappShareModal || els.whatsappShareModal.classList.contains('hidden')) return;
    els.whatsappShareModal.classList.remove('is-open');
    setTimeout(() => {
      if (!els.whatsappShareModal.classList.contains('is-open')) {
        els.whatsappShareModal.classList.add('hidden');
      }
    }, 200);
  }

  function showCopyToast() {
    if (!els.waCopyToast) return;
    if (waCopyToastTimer) clearTimeout(waCopyToastTimer);
    els.waCopyToast.classList.add('is-visible');
    waCopyToastTimer = setTimeout(() => {
      els.waCopyToast.classList.remove('is-visible');
      waCopyToastTimer = null;
    }, 1800);
  }

  function createWhatsAppButton(label, message) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'whatsapp-share-btn';
    btn.innerHTML = `${WHATSAPP_SVG}<span>${escapeHtml(label)}</span>`;
    btn.addEventListener('click', () => openWhatsAppModal(message));
    return btn;
  }

  function getSourceLabel(sourceType, dict) {
    return sourceType === 'private' ? dict.sourcePrivateBadge : dict.sourceGovtBadge;
  }

  function renderSourceMetaHtml(scheme, dict) {
    const isPrivate = scheme && scheme.sourceType === 'private';
    const badgeClass = isPrivate ? 'source-badge-private' : 'source-badge-govt';
    const icon = isPrivate ? '🏦' : '🏛️';
    const label = getSourceLabel(scheme ? scheme.sourceType : 'government', dict);
    const providerHtml =
      scheme && scheme.provider
        ? `<span class="provider-pill">${escapeHtml(dict.providerLabel)}: ${escapeHtml(scheme.provider)}</span>`
        : '';
    return `<span class="source-type-badge ${badgeClass}">${icon} ${escapeHtml(label)}</span>${providerHtml}`;
  }

  function formatMatchedSchemesWhatsApp(data) {
    const dict = UI_STRINGS[state.language] || UI_STRINGS['en-IN'];
    const p = data.profile || {};
    const profileLine = `${p.studentClass || ''} • ${p.category || ''} • ₹${Number(p.income || 0).toLocaleString('en-IN')} • ${p.state || ''}`;
    const list = (data.matches || [])
      .map((m) => {
        const typeLabel = getSourceLabel(m.sourceType, dict);
        const providerLine = m.provider ? ` | ${dict.providerLabel}: ${m.provider}` : '';
        return `${m.optionNumber}. *${m.name}* (${typeLabel}${providerLine})\n   ${dict.benefitLabel}: ${m.benefit}`;
      })
      .join('\n\n');
    return `🎓 *${dict.appTitle}*\n*${dict.waMatchesIntro}* (${profileLine})\n\n${list}\n\n🛡️ ${dict.waFooter}`;
  }

  function formatDocumentsWhatsApp(data) {
    const dict = UI_STRINGS[state.language] || UI_STRINGS['en-IN'];
    const s = data.selectedScheme;
    const typeLabel = getSourceLabel(s.sourceType, dict);
    const providerPart = s.provider ? ` • ${dict.providerLabel}: ${s.provider}` : '';
    const docs = (s.documents || [])
      .map((d, idx) => `${idx + 1}. *${d.name}*\n   ${d.plainExplanation}\n   📍 ${dict.whereToGetLabel}: ${d.whereToGet}`)
      .join('\n\n');
    return `📋 *${dict.waDocsIntro}*\n*${s.name}* (${typeLabel}${providerPart})\n\n${docs}\n\n🛡️ ${dict.waFooter}`;
  }

  function formatSummaryWhatsApp(data) {
    const dict = UI_STRINGS[state.language] || UI_STRINGS['en-IN'];
    const fieldLabels = dict.fieldLabels || UI_STRINGS['en-IN'].fieldLabels;
    const sum = data.finalSummary;
    const typeLabel = getSourceLabel(sum.scheme.sourceType, dict);
    const providerPart = sum.scheme.provider ? ` • ${dict.providerLabel}: ${sum.scheme.provider}` : '';
    const fields = FIELD_ORDER.map((k) => {
      const rawVal = sum.applicantDetails[k] || '';
      const displayVal = k === 'aadhaarLast4' && rawVal ? `XXXX-XXXX-${rawVal.slice(-4)}` : rawVal;
      return `• ${fieldLabels[k]}: *${displayVal}*`;
    }).join('\n');
    const docs = (sum.documentChecklist || [])
      .map((d, idx) => `${idx + 1}. ${d.name} (${d.whereToGet})`)
      .join('\n');
    return `✅ *${dict.waSummaryIntro}*\n${dict.refLabel}: *${sum.referenceId}*\n🎓 *${sum.scheme.name}* (${typeLabel}${providerPart})\n\n${fields}\n\n📋 *${dict.finalChecklistTitle}:*\n${docs}\n\n🛡️ ${sum.antiFraudWarning}`;
  }

  function applyTranslations(lang) {
    const dict = UI_STRINGS[lang] || UI_STRINGS['en-IN'];
    document.documentElement.lang = dict.htmlLang || 'en';
    document.title = dict.pageTitle;

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key && dict[key] !== undefined) {
        el.textContent = dict[key];
      }
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key && dict[key] !== undefined) {
        el.setAttribute('placeholder', dict[key]);
      }
    });

    els.ttsToggleBtn.textContent = state.ttsEnabled ? dict.voiceOn : dict.voiceMuted;
    if (els.autoListenBtn) {
      els.autoListenBtn.textContent = state.autoListen ? dict.autoListenOn : dict.autoListenOff;
      els.autoListenBtn.setAttribute('aria-pressed', String(state.autoListen));
    }

    const statusLabel = state.serverOffline
      ? dict.modeOffline
      : state.aiEnabled
        ? dict.modeHybrid
        : dict.modeLocal;
    els.modeStatusText.textContent = statusLabel;
    if (els.welcomeStatusText) {
      els.welcomeStatusText.textContent = statusLabel;
    }

    if (state.isListening) {
      els.micBtnLabel.textContent = dict.listening;
      els.voiceStatusLabel.textContent = dict.listening;
    } else if (state.isSpeaking) {
      els.micBtnLabel.textContent = dict.speaking;
      els.voiceStatusLabel.textContent = dict.speaking;
    } else {
      els.micBtnLabel.textContent = dict.tapSpeak;
      els.voiceStatusLabel.textContent = state.speechSupported ? dict.readyVoice : dict.micUnsupported;
    }

    document.querySelectorAll('.bubble-row.assistant .bubble-sender').forEach((el) => {
      el.textContent = dict.senderAssistant;
    });
    document.querySelectorAll('.bubble-row.student .bubble-sender').forEach((el) => {
      el.textContent = dict.senderStudent;
    });

    els.stepItems.forEach((btn) => {
      const labelEl = btn.querySelector('.step-label');
      const labelText = labelEl ? labelEl.textContent : '';
      const hint = `${dict.stepJumpHint || 'Jump to'} ${labelText}`.trim();
      btn.setAttribute('title', hint);
      btn.setAttribute('aria-label', hint);
    });

    renderGlossaryChips();

    if (state.lastResponseData) {
      renderProfileStrip(state.lastResponseData.profile);
      renderQuickChips(state.lastResponseData);
      renderDynamicCard(state.lastResponseData);
    } else {
      renderQuickChips({ stage: state.currentStage });
    }
  }

  function renderGlossaryChips() {
    const dict = UI_STRINGS[state.language] || UI_STRINGS['en-IN'];
    els.glossaryChipsContainer.innerHTML = '';
    (dict.glossaryChips || []).forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'glossary-chip';
      btn.textContent = item.label;
      btn.addEventListener('click', () => sendMessage(item.query));
      els.glossaryChipsContainer.appendChild(btn);
    });
  }

  async function fetchServerStatus() {
    try {
      const res = await fetch('/api/status');
      const data = await res.json();
      state.aiEnabled = Boolean(data.aiEnabled);
      state.serverOffline = false;
      const label = state.aiEnabled ? t('modeHybrid') : t('modeLocal');
      els.modeStatusText.textContent = label;
      if (els.welcomeStatusText) els.welcomeStatusText.textContent = label;
    } catch (err) {
      state.serverOffline = true;
      els.modeStatusText.textContent = t('modeOffline');
      if (els.welcomeStatusText) els.welcomeStatusText.textContent = t('modeOffline');
    }
  }

  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    const available = window.speechSynthesis.getVoices();
    if (available && available.length > 0) {
      state.voices = available;
    }
  }

  function findExactLocaleVoice(locale) {
    if (!('speechSynthesis' in window)) return null;
    if (state.voices.length === 0) loadVoices();
    const voices = state.voices.length > 0 ? state.voices : window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;

    const exact = voices.find((v) => v.lang && v.lang.toLowerCase() === locale.toLowerCase());
    if (exact) return exact;

    const prefix = locale.split('-')[0].toLowerCase();
    const regionMatch = voices.find(
      (v) => v.lang && v.lang.toLowerCase().startsWith(prefix + '-') && v.lang.toLowerCase().includes('in')
    );
    if (regionMatch) return regionMatch;

    return voices.find((v) => v.lang && (v.lang.toLowerCase() === prefix || v.lang.toLowerCase().startsWith(prefix + '-'))) || null;
  }

  function setSpeakingState(speaking) {
    state.isSpeaking = speaking;
    if (els.speakingWave) {
      els.speakingWave.classList.toggle('hidden', !speaking || state.isListening);
    }
    if (state.isListening) return;
    if (speaking) {
      setStatusLabelAnimated(els.micBtnLabel, t('speaking'));
      setStatusLabelAnimated(els.voiceStatusLabel, t('speaking'));
    } else {
      setStatusLabelAnimated(els.micBtnLabel, t('tapSpeak'));
      if (!state.suppressIdleStatusOverwrite) {
        setStatusLabelAnimated(els.voiceStatusLabel, state.speechSupported ? t('readyVoice') : t('micUnsupported'));
      }
    }
  }

  function clearAutoListenTimer() {
    if (state.autoListenTimer) {
      clearTimeout(state.autoListenTimer);
      state.autoListenTimer = null;
    }
  }

  /**
   * Cancel any active SpeechSynthesis, HTML5 Audio, or pending auto-listen timer,
   * and increment speechSessionId so stale callbacks are ignored.
   */
  function stopSpeaking() {
    state.speechSessionId += 1;
    clearAutoListenTimer();

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    window._activeUtterances = [];

    if (state.activeAudio) {
      try {
        state.activeAudio.onended = null;
        state.activeAudio.onerror = null;
        state.activeAudio.pause();
        state.activeAudio.src = '';
      } catch (err) {
        // Ignore media teardown errors
      }
      state.activeAudio = null;
    }
    setSpeakingState(false);
  }

  /**
   * Abort and nullify any existing SpeechRecognition instance cleanly.
   */
  function abortRecognition() {
    if (state.recognition) {
      try {
        state.recognition.onstart = null;
        state.recognition.onresult = null;
        state.recognition.onerror = null;
        state.recognition.onend = null;
        state.recognition.abort();
      } catch (err) {
        // Ignore abort errors
      }
      state.recognition = null;
    }
    state.isListening = false;
    els.micBtn.classList.remove('listening');
  }

  /**
   * Split text into sentence chunks under 160 chars to prevent Chrome's 15-second
   * speechSynthesis freeze bug and stay well below /api/tts query limits.
   */
  function splitSpeechChunks(text, maxLen = 155) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const sentences = clean.split(/(?<=[.!?।?\n])\s+/);
    const chunks = [];
    let current = '';

    for (const sentence of sentences) {
      if ((current + ' ' + sentence).trim().length <= maxLen) {
        current = (current + ' ' + sentence).trim();
      } else {
        if (current) chunks.push(current);
        if (sentence.length <= maxLen) {
          current = sentence;
        } else {
          const words = sentence.split(/\s+/);
          let part = '';
          for (const word of words) {
            if ((part + ' ' + word).trim().length <= maxLen) {
              part = (part + ' ' + word).trim();
            } else {
              if (part) chunks.push(part);
              part = word.slice(0, maxLen);
            }
          }
          current = part;
        }
      }
    }
    if (current) chunks.push(current);
    return chunks;
  }

  /**
   * Play chunked utterances via native speechSynthesis, retaining utterances in
   * window._activeUtterances so Chrome never GCs them and drops onend.
   */
  async function playChunksViaNativeSynthesis(chunks, lang, voice, sessionId) {
    for (const chunk of chunks) {
      if (sessionId !== state.speechSessionId || !state.ttsEnabled) return false;

      const completedChunk = await new Promise((resolve) => {
        if (sessionId !== state.speechSessionId) return resolve(false);

        const utterance = new SpeechSynthesisUtterance(chunk);
        utterance.lang = lang;
        utterance.voice = voice;
        utterance.rate = 0.95;
        utterance.pitch = 1.0;

        window._activeUtterances.push(utterance);

        let settled = false;
        const guardMs = Math.max(9000, chunk.length * 140);
        const timer = setTimeout(() => finish(false), guardMs);

        function finish(ok) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          utterance.onend = null;
          utterance.onerror = null;
          window._activeUtterances = window._activeUtterances.filter((u) => u !== utterance);
          resolve(ok);
        }

        utterance.onend = () => finish(sessionId === state.speechSessionId);
        utterance.onerror = () => finish(false);

        try {
          window.speechSynthesis.speak(utterance);
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        } catch (err) {
          finish(false);
        }
      });

      if (!completedChunk) return false;
    }
    return sessionId === state.speechSessionId;
  }

  /**
   * Play chunked audio via zero-key /api/tts MP3 proxy with timeout safety guard.
   */
  async function playChunksViaProxy(chunks, lang, sessionId) {
    const langPrefix = (lang || 'en-IN').split('-')[0].toLowerCase();

    for (const chunk of chunks) {
      if (sessionId !== state.speechSessionId || !state.ttsEnabled) return false;
      const url = `/api/tts?lang=${encodeURIComponent(langPrefix)}&text=${encodeURIComponent(chunk)}`;

      const completedChunk = await new Promise((resolve) => {
        if (sessionId !== state.speechSessionId) return resolve(false);

        const audio = new Audio(url);
        state.activeAudio = audio;
        audio.playbackRate = 0.98;

        let settled = false;
        const guardMs = Math.max(11000, chunk.length * 160);
        const timer = setTimeout(() => finish(false), guardMs);

        function finish(ok) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          audio.onended = null;
          audio.onerror = null;
          if (state.activeAudio === audio) {
            state.activeAudio = null;
          }
          resolve(ok);
        }

        audio.onended = () => finish(sessionId === state.speechSessionId);
        audio.onerror = () => finish(false);
        audio.play().catch(() => finish(false));
      });

      if (!completedChunk) return false;
    }
    return sessionId === state.speechSessionId;
  }

  /**
   * Dual-layer chunked speakText(text, lang, options) with guaranteed isSpeaking reset
   * and optional hands-free autoListen activation after natural completion.
   */
  async function speakText(text, lang = state.language, options = {}) {
    const { allowAutoListen = true } = options;
    state.lastSpeechText = text;
    if (!state.ttsEnabled || !text) return;

    stopSpeaking();
    const sessionId = state.speechSessionId;
    const chunks = splitSpeechChunks(text, 155);
    if (chunks.length === 0) return;

    state.suppressIdleStatusOverwrite = false;
    let completedCleanly = false;

    try {
      setSpeakingState(true);
      const nativeVoice = findExactLocaleVoice(lang);
      if (nativeVoice && 'speechSynthesis' in window) {
        completedCleanly = await playChunksViaNativeSynthesis(chunks, lang, nativeVoice, sessionId);
        // If native synthesis errored/timed out (not cancelled), fall back to /api/tts MP3
        if (!completedCleanly && sessionId === state.speechSessionId && state.ttsEnabled) {
          completedCleanly = await playChunksViaProxy(chunks, lang, sessionId);
        }
      } else {
        completedCleanly = await playChunksViaProxy(chunks, lang, sessionId);
        // If /api/tts failed/rate-limited/timed out, gracefully fall back to browser speechSynthesis
        if (
          !completedCleanly &&
          sessionId === state.speechSessionId &&
          state.ttsEnabled &&
          'speechSynthesis' in window &&
          window.speechSynthesis.getVoices().length > 0
        ) {
          completedCleanly = await playChunksViaNativeSynthesis(chunks, lang, null, sessionId);
        }
      }
    } finally {
      if (sessionId === state.speechSessionId) {
        state.activeAudio = null;
        setSpeakingState(false);
      }
    }

    if (
      completedCleanly &&
      allowAutoListen &&
      sessionId === state.speechSessionId &&
      state.autoListen &&
      state.ttsEnabled &&
      state.speechSupported &&
      !state.isListening &&
      !state.isSending &&
      state.currentStage !== 'CONFIRMED' &&
      !els.mainAssistantScreen.classList.contains('hidden') &&
      (!els.whatsappShareModal || els.whatsappShareModal.classList.contains('hidden'))
    ) {
      clearAutoListenTimer();
      state.autoListenTimer = setTimeout(() => {
        state.autoListenTimer = null;
        if (
          sessionId === state.speechSessionId &&
          state.autoListen &&
          !state.isSpeaking &&
          !state.isListening &&
          !state.isSending &&
          (!els.whatsappShareModal || els.whatsappShareModal.classList.contains('hidden')) &&
          document.activeElement !== els.textReplyInput
        ) {
          startListening();
        }
      }, 360);
    }
  }

  /**
   * Start a fresh SpeechRecognition instance for the current language.
   */
  function startListening() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      state.speechSupported = false;
      state.suppressIdleStatusOverwrite = true;
      els.voiceStatusLabel.textContent = t('micUnsupported');
      openFallbackDrawer();
      els.textReplyInput.focus();
      return;
    }

    state.speechSupported = true;

    // Barge-in: stop any active speech immediately before listening
    if (state.isSpeaking) {
      stopSpeaking();
    } else {
      clearAutoListenTimer();
    }

    abortRecognition();
    state.suppressIdleStatusOverwrite = false;

    const rec = new SpeechRec();
    rec.lang = state.language;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    state.recognition = rec;

    rec.onstart = () => {
      if (state.recognition !== rec) return;
      state.isListening = true;
      state.suppressIdleStatusOverwrite = false;
      if (els.speakingWave) els.speakingWave.classList.add('hidden');
      els.micBtn.classList.add('listening');
      setStatusLabelAnimated(els.micBtnLabel, t('listening'));
      setStatusLabelAnimated(els.voiceStatusLabel, t('listening'));
      els.interimTranscript.textContent = '';
    };

    rec.onresult = (event) => {
      if (state.recognition !== rec) return;
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalText += chunk;
        } else {
          interim += chunk;
        }
      }
      if (interim) {
        els.interimTranscript.textContent = `"${interim}"`;
        els.voiceStatusLabel.textContent = t('listening');
      }
      if (finalText.trim()) {
        els.interimTranscript.textContent = '';
        sendMessage(finalText.trim());
      }
    };

    rec.onerror = (event) => {
      if (state.recognition !== rec) return;
      state.isListening = false;
      els.micBtn.classList.remove('listening');
      els.micBtnLabel.textContent = t('tapSpeak');
      els.interimTranscript.textContent = '';
      state.recognition = null;

      if (event.error === 'aborted') {
        return;
      }

      state.suppressIdleStatusOverwrite = true;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        els.voiceStatusLabel.textContent = t('micBlocked');
        openFallbackDrawer();
      } else if (event.error === 'no-speech') {
        els.voiceStatusLabel.textContent = t('micNoSpeech');
      } else {
        els.voiceStatusLabel.textContent = t('micUnsupported');
        openFallbackDrawer();
      }
    };

    rec.onend = () => {
      if (state.recognition !== rec) return;
      state.isListening = false;
      els.micBtn.classList.remove('listening');
      state.recognition = null;
      if (!state.isSpeaking) {
        setStatusLabelAnimated(els.micBtnLabel, t('tapSpeak'));
        if (!state.suppressIdleStatusOverwrite) {
          setStatusLabelAnimated(els.voiceStatusLabel, state.speechSupported ? t('readyVoice') : t('micUnsupported'));
        }
      }
    };

    try {
      rec.start();
    } catch (err) {
      state.isListening = false;
      state.recognition = null;
      els.micBtn.classList.remove('listening');
      els.micBtnLabel.textContent = t('tapSpeak');
      state.suppressIdleStatusOverwrite = true;
      els.voiceStatusLabel.textContent = t('micUnclear');
    }
  }

  /**
   * Manual Mic click handler: supports barge-in while speaking and clean toggle off while listening.
   */
  function toggleMic() {
    if (state.isListening) {
      abortRecognition();
      els.micBtnLabel.textContent = t('tapSpeak');
      els.voiceStatusLabel.textContent = t('readyVoice');
      return;
    }

    if (state.isSpeaking) {
      stopSpeaking();
    }
    startListening();
  }

  function addTranscriptBubble(role, text, isGlossary = false) {
    const row = document.createElement('div');
    row.className = `bubble-row ${role}`;

    const header = document.createElement('div');
    header.className = 'bubble-header';

    if (role === 'assistant') {
      const avatar = document.createElement('span');
      avatar.className = 'assistant-avatar';
      avatar.innerHTML = ASSISTANT_AVATAR_SVG;
      header.appendChild(avatar);
    }

    const sender = document.createElement('div');
    sender.className = 'bubble-sender';
    sender.textContent = role === 'assistant' ? t('senderAssistant') : t('senderStudent');
    header.appendChild(sender);

    const bubble = document.createElement('div');
    bubble.className = 'bubble' + (isGlossary ? ' glossary-bubble' : '');
    bubble.textContent = text;

    row.appendChild(header);
    row.appendChild(bubble);
    els.transcriptList.appendChild(row);
    scrollConversationToBottom();
  }

  function showThinkingBubble() {
    removeThinkingBubble();
    const row = document.createElement('div');
    row.id = 'assistantThinkingRow';
    row.className = 'bubble-row assistant thinking-row';

    const header = document.createElement('div');
    header.className = 'bubble-header';
    const avatar = document.createElement('span');
    avatar.className = 'assistant-avatar';
    avatar.innerHTML = ASSISTANT_AVATAR_SVG;
    header.appendChild(avatar);

    const sender = document.createElement('div');
    sender.className = 'bubble-sender';
    sender.textContent = t('senderAssistant');
    header.appendChild(sender);

    const bubble = document.createElement('div');
    bubble.className = 'bubble thinking-bubble';
    bubble.innerHTML = '<div class="thinking-dots" aria-label="Thinking"><span></span><span></span><span></span></div>';

    row.appendChild(header);
    row.appendChild(bubble);
    els.transcriptList.appendChild(row);
    scrollConversationToBottom();
  }

  function removeThinkingBubble() {
    const existing = document.getElementById('assistantThinkingRow');
    if (existing) existing.remove();
  }

  function scrollConversationToBottom() {
    requestAnimationFrame(() => {
      if (typeof els.conversationStage.scrollTo === 'function') {
        els.conversationStage.scrollTo({ top: els.conversationStage.scrollHeight, behavior: 'smooth' });
      } else {
        els.conversationStage.scrollTop = els.conversationStage.scrollHeight;
      }
    });
  }

  function updateProgressSteps(stage) {
    const activeStep = STAGE_TO_STEP[stage] || 1;
    els.stepItems.forEach((item) => {
      const num = parseInt(item.dataset.step, 10);
      const isCompleted = num < activeStep || (stage === 'CONFIRMED' && num === 5);
      const isActive = num === activeStep && !(stage === 'CONFIRMED' && num === 5);
      item.classList.toggle('active', isActive);
      item.classList.toggle('completed', isCompleted);

      const badge = item.querySelector('.step-num');
      if (badge) {
        badge.textContent = isCompleted ? '✓' : badge.getAttribute('data-default-num');
      }
    });
  }

  function renderProfileStrip(profile) {
    if (!profile) return;
    const tags = [];
    if (profile.studentClass) tags.push(`${t('profileClass')}: ${profile.studentClass}`);
    if (profile.category) tags.push(`${t('profileCategory')}: ${profile.category}`);
    if (typeof profile.income === 'number') tags.push(`${t('profileIncome')}: ₹${profile.income.toLocaleString('en-IN')}`);
    if (profile.state) tags.push(`${t('profileState')}: ${profile.state}`);

    if (tags.length === 0) {
      els.profileStrip.classList.add('hidden');
      els.profileStrip.innerHTML = '';
      return;
    }

    els.profileStrip.classList.remove('hidden');
    els.profileStrip.innerHTML = '';
    tags.forEach((label) => {
      const span = document.createElement('span');
      span.className = 'profile-tag';
      span.textContent = label;
      els.profileStrip.appendChild(span);
    });
  }

  function renderQuickChips(data) {
    const dict = UI_STRINGS[state.language] || UI_STRINGS['en-IN'];
    let chips = (dict.quickChips && dict.quickChips[data.stage]) || dict.quickChips.START;

    if (
      (data.stage === 'SHOW_MATCHES' ||
        data.stage === 'PICK_SCHOLARSHIP_FOR_DOCS' ||
        data.stage === 'PICK_SCHOLARSHIP_FOR_FORM') &&
      Array.isArray(data.matches) &&
      data.matches.length > 0
    ) {
      chips = data.matches.map((m) => String(m.optionNumber));
    }

    els.quickReplyChips.innerHTML = '';
    chips.forEach((chipText) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quick-chip';
      btn.textContent = chipText;
      btn.addEventListener('click', () => sendMessage(chipText));
      els.quickReplyChips.appendChild(btn);
    });
  }

  function renderDynamicCard(data) {
    const dict = UI_STRINGS[state.language] || UI_STRINGS['en-IN'];
    const fieldLabels = dict.fieldLabels || UI_STRINGS['en-IN'].fieldLabels;
    els.dynamicCardContainer.innerHTML = '';

    if (data.stepRecap && data.stepRecap.type === 'ELIGIBILITY_SUMMARY') {
      const p = data.stepRecap.profile || {};
      const card = document.createElement('div');
      card.className = 'stage-card';
      card.innerHTML = `<h2 class="stage-card-title">📝 ${escapeHtml(dict.savedEligibilityTitle)}</h2>`;

      const grid = document.createElement('div');
      grid.className = 'form-grid';
      const items = [
        { label: dict.profileClass, value: p.studentClass, cmd: 'edit class', btnLabel: dict.editClassBtn },
        { label: dict.profileCategory, value: p.category, cmd: 'edit category', btnLabel: dict.editCategoryBtn },
        { label: dict.profileIncome, value: typeof p.income === 'number' ? `₹${p.income.toLocaleString('en-IN')}` : null, cmd: 'edit income', btnLabel: dict.editIncomeBtn },
        { label: dict.profileState, value: p.state, cmd: 'edit state', btnLabel: dict.editStateBtn }
      ];

      items.forEach((item) => {
        const row = document.createElement('div');
        row.className = 'form-field-row' + (item.value ? ' filled' : '');
        const left = document.createElement('span');
        left.className = 'form-field-label';
        left.textContent = item.label;

        const right = document.createElement('span');
        right.className = 'form-field-val';
        right.textContent = item.value || '—';

        const editPill = document.createElement('button');
        editPill.type = 'button';
        editPill.className = 'quick-chip';
        editPill.textContent = item.btnLabel;
        editPill.addEventListener('click', () => sendMessage(item.cmd));

        row.appendChild(left);
        row.appendChild(right);
        row.appendChild(editPill);
        grid.appendChild(row);
      });

      card.appendChild(grid);

      if (data.stepRecap.allFilled) {
        const actions = document.createElement('div');
        actions.className = 'card-action-row';
        const viewBtn = document.createElement('button');
        viewBtn.type = 'button';
        viewBtn.className = 'action-primary-btn';
        viewBtn.textContent = dict.viewMatchesBtn;
        viewBtn.addEventListener('click', () => jumpToStep(2));
        actions.appendChild(viewBtn);
        card.appendChild(actions);
      }

      els.dynamicCardContainer.appendChild(card);
    }

    const isSchemePickerStage =
      data.stage === 'SHOW_MATCHES' ||
      data.stage === 'PICK_SCHOLARSHIP_FOR_DOCS' ||
      data.stage === 'PICK_SCHOLARSHIP_FOR_FORM';

    if (isSchemePickerStage && Array.isArray(data.matches) && data.matches.length > 0) {
      const titleText =
        data.stage === 'PICK_SCHOLARSHIP_FOR_DOCS'
          ? dict.pickDocsTitle
          : data.stage === 'PICK_SCHOLARSHIP_FOR_FORM'
            ? dict.pickFormTitle
            : dict.matchesTitle;
      const card = document.createElement('div');
      card.className = 'stage-card';
      card.innerHTML = `<h2 class="stage-card-title">🎓 ${escapeHtml(titleText)} (${data.matches.length})</h2>`;

      const govtCount = data.matches.filter((m) => (m.sourceType || 'government') === 'government').length;
      const privateCount = data.matches.filter((m) => m.sourceType === 'private').length;

      const filterBar = document.createElement('div');
      filterBar.className = 'source-filter-bar';
      filterBar.setAttribute('role', 'group');
      filterBar.setAttribute('aria-label', 'Filter scholarships by provider type');

      const list = document.createElement('div');
      list.className = 'scheme-list';

      function populateSchemeList(activeFilter) {
        list.innerHTML = '';
        const visibleMatches =
          activeFilter === 'all'
            ? data.matches
            : data.matches.filter((m) => (m.sourceType || 'government') === activeFilter);

        if (visibleMatches.length === 0) {
          const emptyNote = document.createElement('p');
          emptyNote.className = 'filter-empty-note';
          emptyNote.textContent = dict.noFilterMatches;
          list.appendChild(emptyNote);
          return;
        }

        visibleMatches.forEach((scheme, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'scheme-card';
          btn.style.setProperty('--stagger-index', String(Math.min(idx, 8)));
          btn.dataset.sourceType = scheme.sourceType || 'government';
          btn.innerHTML = `
            <div class="scheme-card-head">
              ${renderSourceMetaHtml(scheme, dict)}
              <span class="scheme-num-badge">${escapeHtml(dict.optionLabel)} ${scheme.optionNumber}</span>
            </div>
            <p class="scheme-name">${escapeHtml(scheme.name)}</p>
            <p class="benefit-pill"><strong>${escapeHtml(dict.benefitLabel)}:</strong> ${escapeHtml(scheme.benefit)}</p>
            <span class="scheme-tap-hint">${escapeHtml(dict.tapToSelect)} ${escapeHtml(dict.optionLabel)} ${scheme.optionNumber} →</span>
          `;
          btn.addEventListener('click', () => sendMessage(scheme.name));
          list.appendChild(btn);
        });
      }

      const filterOptions = [
        { key: 'all', label: `${dict.filterAll} (${data.matches.length})` },
        { key: 'government', label: `${dict.filterGovernment} (${govtCount})` },
        { key: 'private', label: `${dict.filterPrivate} (${privateCount})` }
      ];

      filterOptions.forEach((opt) => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'filter-pill' + (state.activeSourceFilter === opt.key ? ' active' : '');
        pill.dataset.filter = opt.key;
        pill.textContent = opt.label;
        pill.addEventListener('click', () => {
          state.activeSourceFilter = opt.key;
          filterBar.querySelectorAll('.filter-pill').forEach((p) => {
            p.classList.toggle('active', p.dataset.filter === opt.key);
          });
          populateSchemeList(opt.key);
        });
        filterBar.appendChild(pill);
      });

      populateSchemeList(state.activeSourceFilter);

      card.appendChild(filterBar);
      card.appendChild(list);
      if (data.stage === 'SHOW_MATCHES') {
        card.appendChild(createWhatsAppButton(dict.shareMatchesWhatsApp, formatMatchedSchemesWhatsApp(data)));
      }
      els.dynamicCardContainer.appendChild(card);
    }

    if (data.stage === 'DOCUMENT_GUIDE' && data.selectedScheme) {
      const card = document.createElement('div');
      card.className = 'stage-card';
      card.innerHTML = `
        <h2 class="stage-card-title">📋 ${escapeHtml(dict.requiredDocsTitle)} — ${escapeHtml(data.selectedScheme.name)}</h2>
        <div class="scheme-meta-strip">${renderSourceMetaHtml(data.selectedScheme, dict)}</div>
      `;

      const list = document.createElement('div');
      list.className = 'doc-list';

      (data.selectedScheme.documents || []).forEach((doc, idx) => {
        const item = document.createElement('div');
        item.className = 'doc-item';
        item.style.setProperty('--stagger-index', String(Math.min(idx, 8)));
        item.innerHTML = `
          <p class="doc-header-badge">📄 ${idx + 1}. ${escapeHtml(doc.name)}</p>
          <p class="doc-explanation">${escapeHtml(doc.plainExplanation)}</p>
          <div class="where-badge">📍 ${escapeHtml(dict.whereToGetLabel)}: ${escapeHtml(doc.whereToGet)}</div>
        `;
        list.appendChild(item);
      });

      const actions = document.createElement('div');
      actions.className = 'card-action-row';

      const yesBtn = document.createElement('button');
      yesBtn.type = 'button';
      yesBtn.className = 'action-primary-btn';
      yesBtn.textContent = dict.startFormBtn;
      yesBtn.addEventListener('click', () => sendMessage(YES_BY_LANG[state.language] || 'Yes'));

      const noBtn = document.createElement('button');
      noBtn.type = 'button';
      noBtn.className = 'action-secondary-btn';
      noBtn.textContent = dict.explainTermBtn;
      noBtn.addEventListener('click', () => {
        els.glossaryStrip.classList.remove('hidden');
      });

      actions.appendChild(yesBtn);
      actions.appendChild(noBtn);

      card.appendChild(list);
      card.appendChild(actions);
      card.appendChild(createWhatsAppButton(dict.shareDocsWhatsApp, formatDocumentsWhatsApp(data)));
      els.dynamicCardContainer.appendChild(card);
    }

    if ((data.stage === 'FORM_FILL' || data.stage === 'READBACK_CONFIRM') && data.formProgress) {
      const card = document.createElement('div');
      card.className = 'stage-card';
      const stepNum = Math.min(data.formProgress.currentFieldIndex + 1, 6);
      const title =
        data.stage === 'READBACK_CONFIRM'
          ? `🔍 ${dict.reviewFormTitle}`
          : `✍️ ${dict.guidedFormTitle} (${stepNum} ${dict.ofLabel} 6)`;
      card.innerHTML = `<h2 class="stage-card-title">${escapeHtml(title)}</h2>`;

      const grid = document.createElement('div');
      grid.className = 'form-grid';

      FIELD_ORDER.forEach((key) => {
        const val = data.formProgress.fields ? data.formProgress.fields[key] : null;
        const isCurrent = data.stage === 'FORM_FILL' && data.formProgress.currentField === key;
        const row = document.createElement('div');
        row.className = 'form-field-row' + (isCurrent ? ' current' : val ? ' filled' : '');
        row.innerHTML = `
          <span class="form-field-label">${escapeHtml(fieldLabels[key] || key)}</span>
          <span class="form-field-val">${val ? escapeHtml(val) : isCurrent ? escapeHtml(dict.listeningField) : '—'}</span>
        `;
        grid.appendChild(row);
      });

      card.appendChild(grid);

      if (data.stage === 'READBACK_CONFIRM') {
        const actions = document.createElement('div');
        actions.className = 'card-action-row';

        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'action-primary-btn';
        confirmBtn.textContent = dict.confirmSubmitBtn;
        confirmBtn.addEventListener('click', () => sendMessage(YES_BY_LANG[state.language] || 'Yes'));

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'action-secondary-btn';
        editBtn.textContent = dict.changeDetailBtn;
        editBtn.addEventListener('click', () => sendMessage(CHANGE_BY_LANG[state.language] || 'Change'));

        actions.appendChild(confirmBtn);
        actions.appendChild(editBtn);
        card.appendChild(actions);
      }

      els.dynamicCardContainer.appendChild(card);
    }

    if (data.stage === 'CONFIRMED' && data.finalSummary) {
      const summary = data.finalSummary;
      const card = document.createElement('div');
      card.className = 'stage-card confirmed-card';

      const detailsHtml = FIELD_ORDER.map(
        (key) => `
        <div class="form-field-row filled">
          <span class="form-field-label">${escapeHtml(fieldLabels[key] || key)}</span>
          <span class="form-field-val">${escapeHtml(summary.applicantDetails[key] || '')}</span>
        </div>
      `
      ).join('');

      const docsHtml = (summary.documentChecklist || [])
        .map(
          (doc, idx) => `
          <div class="doc-item">
            <p class="doc-header-badge">📄 ${idx + 1}. ${escapeHtml(doc.name)}</p>
            <p class="doc-explanation">${escapeHtml(doc.plainExplanation)}</p>
            <div class="where-badge">📍 ${escapeHtml(dict.whereToGetLabel)}: ${escapeHtml(doc.whereToGet)}</div>
          </div>
        `
        )
        .join('');

      card.innerHTML = `
        <div class="receipt-seal-row">
          <span class="draft-ready-seal">${escapeHtml(dict.draftReadySeal)}</span>
          <span class="ref-code-pill">${escapeHtml(dict.refLabel)}: ${escapeHtml(summary.referenceId)}</span>
        </div>
        <h2 class="stage-card-title">🎓 ${escapeHtml(dict.applicationSummaryTitle)} — ${escapeHtml(summary.scheme.name)}</h2>
        <div class="scheme-meta-strip">${renderSourceMetaHtml(summary.scheme, dict)}</div>
        <p class="benefit-pill"><strong>${escapeHtml(dict.benefitLabel)}:</strong> ${escapeHtml(summary.scheme.benefit)}</p>
        <div class="form-grid" style="margin-bottom: 12px;">${detailsHtml}</div>
        <h3 style="margin: 10px 0 8px; font-size: 0.92rem;">📋 ${escapeHtml(dict.finalChecklistTitle)}</h3>
        <div class="doc-list">${docsHtml}</div>
        <div class="where-badge" style="margin-top: 10px; background: #fef3c7; border-color: #f59e0b; color: #78350f;">
          🛡️ ${escapeHtml(summary.antiFraudWarning)}
        </div>
        <button type="button" id="printSummaryBtn" class="print-btn">${escapeHtml(dict.printBtn)}</button>
      `;

      card.appendChild(createWhatsAppButton(dict.shareSummaryWhatsApp, formatSummaryWhatsApp(data)));
      els.dynamicCardContainer.appendChild(card);

      const printBtn = document.getElementById('printSummaryBtn');
      if (printBtn) {
        printBtn.addEventListener('click', () => window.print());
      }
    }

    scrollConversationToBottom();
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Prime mic permission inside the real language-card user gesture, then start assistant.
   */
  async function selectLanguageAndEnter(chosenLang) {
    stopSpeaking();
    abortRecognition();
    state.language = chosenLang;

    const micPrimePromise =
      navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function'
        ? navigator.mediaDevices
            .getUserMedia({ audio: true })
            .then((stream) => stream.getTracks().forEach((track) => track.stop()))
            .catch(() => {})
        : Promise.resolve();

    els.languageWelcomeScreen.classList.add('is-leaving');
    await new Promise((resolve) => setTimeout(resolve, 210));
    els.languageWelcomeScreen.classList.add('hidden');
    els.languageWelcomeScreen.classList.remove('is-leaving');

    els.mainAssistantScreen.classList.remove('hidden');
    els.mainAssistantScreen.classList.add('is-entering');
    setTimeout(() => els.mainAssistantScreen.classList.remove('is-entering'), 300);

    applyTranslations(chosenLang);
    await micPrimePromise;

    if (!state.hasStartedSession) {
      state.hasStartedSession = true;
      state.sessionId = 'gsa-' + Math.random().toString(36).slice(2, 10);
      els.transcriptList.innerHTML = '';
      els.dynamicCardContainer.innerHTML = '';
      state.lastResponseData = null;
      await sendMessage('', { silentUserBubble: true });
    } else {
      await sendMessage('repeat', { silentUserBubble: true });
    }
  }

  function openLanguageSelector() {
    stopSpeaking();
    abortRecognition();
    els.mainAssistantScreen.classList.add('is-leaving');
    setTimeout(() => {
      els.mainAssistantScreen.classList.add('hidden');
      els.mainAssistantScreen.classList.remove('is-leaving');
      els.languageWelcomeScreen.classList.remove('hidden');
      els.languageWelcomeScreen.classList.add('is-entering');
      setTimeout(() => els.languageWelcomeScreen.classList.remove('is-entering'), 300);
    }, 200);
  }

  async function sendMessage(messageText, options = {}) {
    if (state.isSending) return;
    const text = typeof messageText === 'string' ? messageText.trim() : '';

    stopSpeaking();
    abortRecognition();

    if (!options.silentUserBubble && text) {
      addTranscriptBubble('student', text);
    }

    state.isSending = true;
    els.glossaryStrip.classList.add('hidden');
    showThinkingBubble();

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: state.sessionId,
          message: text,
          language: state.language
        })
      });

      const data = await res.json();
      removeThinkingBubble();
      if (!data.ok) {
        addTranscriptBubble('assistant', data.error || t('networkError'));
        return;
      }

      state.currentStage = data.stage;
      state.activeSourceFilter = data.sourceFilter || 'all';
      state.lastResponseData = data;
      updateProgressSteps(data.stage);
      renderProfileStrip(data.profile);
      renderQuickChips(data);

      const isGlossary = Boolean(data.glossaryExplanation);
      addTranscriptBubble('assistant', data.reply, isGlossary);
      renderDynamicCard(data);
      state.isSending = false;

      if (data.triggerWhatsAppShare) {
        const shareText =
          data.stage === 'CONFIRMED' && data.finalSummary
            ? formatSummaryWhatsApp(data)
            : data.stage === 'DOCUMENT_GUIDE' && data.selectedScheme
              ? formatDocumentsWhatsApp(data)
              : Array.isArray(data.matches) && data.matches.length > 0
                ? formatMatchedSchemesWhatsApp(data)
                : `${t('appTitle')}\n\n${data.reply}\n\n🛡️ ${t('waFooter')}`;
        openWhatsAppModal(shareText);
        return;
      }

      if (!options.skipSpeech) {
        speakText(data.speechText || data.reply, state.language, { allowAutoListen: true });
      }
    } catch (err) {
      removeThinkingBubble();
      addTranscriptBubble('assistant', t('networkError'));
    } finally {
      removeThinkingBubble();
      state.isSending = false;
    }
  }

  /**
   * Jump directly to Step 1..5 via POST /api/jump-step without losing saved progress.
   */
  async function jumpToStep(targetStep) {
    if (state.isSending) return;

    stopSpeaking();
    abortRecognition();

    state.isSending = true;
    els.glossaryStrip.classList.add('hidden');
    showThinkingBubble();

    try {
      const res = await fetch('/api/jump-step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: state.sessionId,
          targetStep,
          language: state.language
        })
      });

      const data = await res.json();
      removeThinkingBubble();
      if (!data.ok) {
        addTranscriptBubble('assistant', data.error || t('networkError'));
        return;
      }

      state.currentStage = data.stage;
      state.activeSourceFilter = data.sourceFilter || 'all';
      state.lastResponseData = data;
      updateProgressSteps(data.stage);
      renderProfileStrip(data.profile);
      renderQuickChips(data);

      addTranscriptBubble('assistant', data.reply, false);
      renderDynamicCard(data);
      state.isSending = false;

      speakText(data.speechText || data.reply, state.language, { allowAutoListen: true });
    } catch (err) {
      removeThinkingBubble();
      addTranscriptBubble('assistant', t('networkError'));
    } finally {
      removeThinkingBubble();
      state.isSending = false;
    }
  }

  function bindEvents() {
    els.stepItems.forEach((stepBtn) => {
      stepBtn.addEventListener('click', () => {
        const targetStep = parseInt(stepBtn.dataset.step, 10);
        if (targetStep >= 1 && targetStep <= 5) {
          jumpToStep(targetStep);
        }
      });
    });
    els.languageTiles.forEach((tile) => {
      tile.addEventListener('click', () => {
        const lang = tile.dataset.lang;
        if (lang) selectLanguageAndEnter(lang);
      });
    });

    els.langPreviewBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const previewLang = btn.dataset.previewLang;
        const previewText = btn.dataset.previewText;
        if (previewLang && previewText) {
          speakText(previewText, previewLang, { allowAutoListen: false });
        }
      });
    });

    els.changeLanguageBtn.addEventListener('click', openLanguageSelector);
    els.micBtn.addEventListener('click', toggleMic);

    els.ttsToggleBtn.addEventListener('click', () => {
      state.ttsEnabled = !state.ttsEnabled;
      els.ttsToggleBtn.setAttribute('aria-pressed', String(state.ttsEnabled));
      els.ttsToggleBtn.textContent = state.ttsEnabled ? t('voiceOn') : t('voiceMuted');
      if (!state.ttsEnabled) stopSpeaking();
    });

    if (els.autoListenBtn) {
      els.autoListenBtn.addEventListener('click', () => {
        state.autoListen = !state.autoListen;
        els.autoListenBtn.setAttribute('aria-pressed', String(state.autoListen));
        els.autoListenBtn.textContent = state.autoListen ? t('autoListenOn') : t('autoListenOff');
        if (!state.autoListen) {
          clearAutoListenTimer();
        }
      });
    }

    els.helpTermBtn.addEventListener('click', () => {
      els.glossaryStrip.classList.toggle('hidden');
      scrollConversationToBottom();
    });

    els.repeatBtn.addEventListener('click', () => {
      sendMessage('repeat', { silentUserBubble: true });
    });

    els.restartBtn.addEventListener('click', () => {
      stopSpeaking();
      abortRecognition();
      els.transcriptList.innerHTML = '';
      els.dynamicCardContainer.innerHTML = '';
      state.lastResponseData = null;
      sendMessage('restart', { silentUserBubble: true });
    });

    els.fallbackToggleBtn.addEventListener('click', () => {
      if (els.fallbackPanel.classList.contains('is-open')) {
        closeFallbackDrawer();
      } else {
        openFallbackDrawer();
      }
    });

    if (els.waModalCloseBtn) {
      els.waModalCloseBtn.addEventListener('click', closeWhatsAppModal);
    }

    if (els.whatsappShareModal) {
      els.whatsappShareModal.addEventListener('click', (e) => {
        if (e.target === els.whatsappShareModal) {
          closeWhatsAppModal();
        }
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeWhatsAppModal();
      }
    });

    if (els.waCopyBtn) {
      els.waCopyBtn.addEventListener('click', async () => {
        const text = els.waModalPreview ? els.waModalPreview.value : '';
        if (!text) return;
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(text);
          } else if (els.waModalPreview) {
            els.waModalPreview.select();
            document.execCommand('copy');
          }
          showCopyToast();
        } catch (err) {
          if (els.waModalPreview) {
            els.waModalPreview.select();
            document.execCommand('copy');
            showCopyToast();
          }
        }
      });
    }

    els.textReplyForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = els.textReplyInput.value.trim();
      if (!val) return;
      els.textReplyInput.value = '';
      sendMessage(val);
    });

    if (els.textReplyInput) {
      els.textReplyInput.addEventListener('focus', clearAutoListenTimer);
      els.textReplyInput.addEventListener('input', clearAutoListenTimer);
    }

    if (els.waPhoneInput) {
      els.waPhoneInput.addEventListener('input', updateWhatsAppModalLink);
    }

    if (els.waOpenLink) {
      els.waOpenLink.addEventListener('click', (e) => {
        if (!updateWhatsAppModalLink()) {
          e.preventDefault();
          if (els.waPhoneInput) els.waPhoneInput.focus();
        }
      });
    }
  }

  async function init() {
    bindEvents();
    applyTranslations(state.language);
    await fetchServerStatus();

    if ('speechSynthesis' in window) {
      loadVoices();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
      } else {
        window.speechSynthesis.onvoiceschanged = loadVoices;
      }
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
