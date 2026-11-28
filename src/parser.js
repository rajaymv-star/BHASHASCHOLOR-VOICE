/**
 * src/parser.js
 * Parses messy, colloquial, spoken Indian student inputs across English,
 * transliterated Hindi, and transliterated Telugu into structured values.
 */

const glossary = require('../data/glossary.json');

const NUMBER_WORDS = {
  zero: 0,
  one: 1, ek: 1, oka: 1, okati: 1,
  two: 2, do: 2, rendu: 2,
  three: 3, teen: 3, moodu: 3,
  four: 4, char: 4, naalugu: 4,
  five: 5, paanch: 5, panch: 5, aidu: 5,
  six: 6, chhe: 6, aaru: 6,
  seven: 7, saat: 7, edu: 7,
  eight: 8, aath: 8, enimidi: 8,
  nine: 9, nau: 9, tommidi: 9,
  ten: 10, das: 10, padi: 10,
  eleven: 11, gyarah: 11,
  twelve: 12, barah: 12,
  fifteen: 15, pandrah: 15,
  twenty: 20, bees: 20, iravai: 20,
  twentyfive: 25, pachis: 25,
  thirty: 30, tees: 30, muppai: 30,
  forty: 40, chalis: 40, nalabhai: 40,
  fifty: 50, pachas: 50, yaabhai: 50,
  sixty: 60, saath: 60, aravai: 60,
  seventy: 70, sattar: 70, debbai: 70,
  eighty: 80, assi: 80, enabhai: 80,
  ninety: 90, nabbe: 90, tombhai: 90,
  hundred: 100, sau: 100, vanda: 100
};

const SPOKEN_COMPOUNDS = [
  [/\b(?:one\s+and\s+(?:a\s+)?half|dedh|oka\s*tinnara|1\.5)\b/gi, '1.5'],
  [/\b(?:two\s+and\s+(?:a\s+)?half|dhai|adhai|rendu\s*nnara|2\.5)\b/gi, '2.5'],
  [/\b(?:half\s+a?\s*lakh|aadha\s+lakh|ara\s+laksha)\b/gi, '50000']
];

const STATE_PATTERNS = [
  { canonical: 'Andhra Pradesh', patterns: [/\bandhra\s*pradesh\b/i, /\bandhra\b/i, /\bap\b/i, /\bseem?andhra\b/i, /ఆంధ్రప్రదేశ్|ఆంధ్ర|आंध्र\s*प्रदेश|ஆந்திரப்?\s*பிரதேசம்|ஆந்திரா|ಆಂಧ್ರಪ್ರದೇಶ|ಆಂಧ್ರ/i] },
  { canonical: 'Telangana', patterns: [/\btelangana\b/i, /\bts\b/i, /\btg\b/i, /\bhyderabad\b/i, /తెలంగాణ|तेलंगाना|தெலங்கானா|தெலுங்கானா|ತೆಲಂಗಾಣ/i] },
  { canonical: 'Uttar Pradesh', patterns: [/\buttar\s*pradesh\b/i, /\bup\b/i, /उत्तर\s*प्रदेश|यूपी|உத்தரப்?\s*பிரதேசம்|ಉತ್ತರ\s*ಪ್ರದೇಶ/i] },
  { canonical: 'Tamil Nadu', patterns: [/\btamil\s*nadu\b/i, /\btamilnadu\b/i, /\btn\b/i, /\bchennai\b/i, /तमिलनाडु|తమిళనాడు|தமிழ்நாடு|தமிழ்\s*நாடு|ತಮಿಳುನಾಡು/i] },
  { canonical: 'Maharashtra', patterns: [/\bmaharashtra\b/i, /\bmaha\b/i, /\bmh\b/i, /\bpune\b/i, /\bmumbai\b/i, /महाराष्ट्र|మహారాష్ట్ర|மகாராஷ்டிரா|ಮಹಾರಾಷ್ಟ್ರ/i] },
  { canonical: 'Karnataka', patterns: [/\bkarnataka\b/i, /\bka\b/i, /\bbengaluru\b/i, /\bbangalore\b/i, /कर्नाटक|కర్ణాటక|கர்நாடகா|கர்நாடக|ಕರ್ನಾಟಕ/i] },
  { canonical: 'Bihar', patterns: [/\bbihar\b/i, /\bbr\b/i, /\bpatna\b/i, /बिहार|பீகார்|ಬಿಹಾರ/i] },
  { canonical: 'West Bengal', patterns: [/\bwest\s*bengal\b/i, /\bbengal\b/i, /\bwb\b/i, /\bkolkata\b/i] },
  { canonical: 'Rajasthan', patterns: [/\brajasthan\b/i, /\brj\b/i, /\bjaipur\b/i] },
  { canonical: 'Madhya Pradesh', patterns: [/\bmadhya\s*pradesh\b/i, /\bmp\b/i, /\bbhopal\b/i] },
  { canonical: 'Gujarat', patterns: [/\bgujarat\b/i, /\bgj\b/i, /\bahmedabad\b/i] },
  { canonical: 'Odisha', patterns: [/\bodisha\b/i, /\borissa\b/i, /\bod\b/i] },
  { canonical: 'Kerala', patterns: [/\bkerala\b/i, /\bkl\b/i] },
  { canonical: 'Jharkhand', patterns: [/\bjharkhand\b/i, /\bjh\b/i] },
  { canonical: 'Chhattisgarh', patterns: [/\bchhattisgarh\b/i, /\bcg\b/i] },
  { canonical: 'Assam', patterns: [/\bassam\b/i, /\bas\b/i] },
  { canonical: 'Punjab', patterns: [/\bpunjab\b/i, /\bpb\b/i] },
  { canonical: 'Haryana', patterns: [/\bharyana\b/i, /\bhr\b/i] },
  { canonical: 'Uttarakhand', patterns: [/\buttarakhand\b/i, /\buk\b/i] },
  { canonical: 'Himachal Pradesh', patterns: [/\bhimachal\s*pradesh\b/i, /\bhimachal\b/i, /\bhp\b/i] },
  { canonical: 'Delhi', patterns: [/\bnew\s*delhi\b/i, /\bdelhi\b/i, /\bdl\b/i] },
  { canonical: 'Jammu and Kashmir', patterns: [/\bjammu\b/i, /\bkashmir\b/i, /\bjk\b/i] },
  { canonical: 'Goa', patterns: [/\bgoa\b/i] },
  { canonical: 'Tripura', patterns: [/\btripura\b/i] },
  { canonical: 'Meghalaya', patterns: [/\bmeghalaya\b/i] },
  { canonical: 'Manipur', patterns: [/\bmanipur\b/i] },
  { canonical: 'Nagaland', patterns: [/\bnagaland\b/i] },
  { canonical: 'Mizoram', patterns: [/\bmizoram\b/i] },
  { canonical: 'Arunachal Pradesh', patterns: [/\barunachal\b/i] },
  { canonical: 'Sikkim', patterns: [/\bsikkim\b/i] }
];

const CLASS_PATTERNS = [
  { canonical: '1st', patterns: [/\b1st\b/i, /\bclass\s*1\b/i, /\bfirst\s*class\b/i] },
  { canonical: '2nd', patterns: [/\b2nd\b/i, /\bclass\s*2\b/i, /\bsecond\s*class\b/i] },
  { canonical: '3rd', patterns: [/\b3rd\b/i, /\bclass\s*3\b/i, /\bthird\s*class\b/i] },
  { canonical: '4th', patterns: [/\b4th\b/i, /\bclass\s*4\b/i, /\bfourth\s*class\b/i] },
  { canonical: '5th', patterns: [/\b5th\b/i, /\bclass\s*5\b/i, /\bfifth\s*class\b/i] },
  { canonical: '6th', patterns: [/\b6th\b/i, /\bclass\s*6\b/i, /\bsixth\s*class\b/i] },
  { canonical: '7th', patterns: [/\b7th\b/i, /\bclass\s*7\b/i, /\bseventh\s*class\b/i] },
  { canonical: '8th', patterns: [/\b8th\b/i, /\bclass\s*8\b/i, /\beighth\s*class\b/i] },
  { canonical: '9th', patterns: [/\b9th\b/i, /\bclass\s*9\b/i, /\bninth\b/i, /\b9\s*class\b/i, /\bnavvi\b/i, /\b9va\b/i, /9वीं|नौवीं|9వ|9வது|9ஆம்|9ನೇ|ಒಂಬತ್ತನೇ/i] },
  { canonical: '10th', patterns: [/\b10th\b/i, /\bclass\s*10\b/i, /\btenth\b/i, /\b10\s*class\b/i, /\bmatric\b/i, /\bsslc\b/i, /\bssc\b/i, /\bdasvi\b/i, /\b10vi\b/i, /\b10va\b/i, /10वीं|दसवीं|10వ|10வது|10ஆம்|பத்தாம்|10ನೇ|ಹತ್ತನೇ/i] },
  { canonical: '11th', patterns: [/\b11th\b/i, /\bclass\s*11\b/i, /\beleventh\b/i, /\binter\s*1st\b/i, /\bfirst\s*year\s*inter\b/i, /\bplus\s*one\b/i, /\b\+1\b/i, /\bgyarahvi\b/i, /\b11vi\b/i, /\b1st\s*puc\b/i, /11वीं|ग्यारहवीं|11వ|11வது|11ஆம்|11ನೇ|ಪ್ರಥಮ\s*ಪಿಯುಸಿ/i] },
  { canonical: '12th', patterns: [/\b12th\b/i, /\bclass\s*12\b/i, /\btwelfth\b/i, /\binter(?:mediate)?\b/i, /\bplus\s*two\b/i, /\b\+2\b/i, /\bhsc\b/i, /\bpuc\b/i, /\bbarahvi\b/i, /\b12vi\b/i, /\b12va\b/i, /12वीं|बारहवीं|12వ|ఇంటర్|12வது|12ஆம்|பன்னிரண்டாம்|பிளஸ்\s*டூ|இன்டர்|12ನೇ|ಹನ್ನೆರಡನೇ|ಪಿಯುಸಿ/i] },
  { canonical: 'diploma', patterns: [/\bdiploma\b/i, /\bpolytechnic\b/i, /\biti\b/i, /डिप्लोमा|पॉलिटेक्निक|డిప్లొమా|పాలిటెక్నిక్|டிப்ளமோ|பாலிடெக்னிக்|ಡಿಪ್ಲೊಮಾ|ಪಾಲಿಟೆಕ್ನಿಕ್/i] },
  { canonical: 'btech', patterns: [/\bb\.?\s*tech\b/i, /\bb\.?\s*e\.?\b/i, /\bengineering\b/i, /\bengg\b/i, /बीटेक|इंजीनियरिंग|బీటెక్|பி\.?டெக்|பொறியியல்|ಬಿ\.?ಟೆಕ್|ಎಂಜಿನಿಯರಿಂಗ್/i] },
  { canonical: 'pg', patterns: [/\bpg\b/i, /\bpost\s*grad(?:uate|uation)?\b/i, /\bm\.?\s*tech\b/i, /\bm\.?\s*sc\b/i, /\bm\.?\s*a\b/i, /\bm\.?\s*com\b/i, /\bmca\b/i, /\bmba\b/i, /\bmasters\b/i, /पीजी|பிஜி|முதுகலை|ಪಿಜಿ|ಸ್ನಾತಕೋತ್ತರ/i] },
  { canonical: 'degree', patterns: [/\bdegree\b/i, /\bgraduation\b/i, /\bgraduate\b/i, /\bb\.?\s*sc\b/i, /\bb\.?\s*a\b/i, /\bb\.?\s*com\b/i, /\bbca\b/i, /\bbba\b/i, /\bug\b/i, /\bcollege\b/i, /डिग्री|గ్రాడ్యుయేషన్|డిగ్రీ|பட்டப்படிப்பு|டிகிரி|கல்லூரி|ಪದವಿ|ಡಿಗ್ರಿ|ಕಾಲೇಜು/i] }
];

const CATEGORY_PATTERNS = [
  { canonical: 'SC', patterns: [/\bsc\b/i, /\bscheduled\s*caste\b/i, /\bdalit\b/i, /\bharijan\b/i, /\bmala\b/i, /\bmadiga\b/i, /अनुसूचित\s*जाति|एससी|ఎస్సీ|ఎస్\.సి|எஸ்சி|பட்டியலின|ಎಸ್ಸಿ|ಪರಿಶಿಷ್ಟ\s*ಜಾತಿ/i] },
  { canonical: 'ST', patterns: [/\bst\b/i, /\bscheduled\s*tribe\b/i, /\btribal\b/i, /\badivasi\b/i, /\bgirijan\b/i, /अनुसूचित\s*जनजाति|एसटी|ఎస్టీ|ఎస్\.టి|எஸ்டி|பழங்குடியினர்|ಎಸ್ಟಿ|ಪರಿಶಿಷ್ಟ\s*ಪಂಗಡ/i] },
  { canonical: 'OBC', patterns: [/\bobc\b/i, /\bother\s*backward\b/i, /\bnon[\s-]*creamy\b/i, /ओबीसी|अन्य\s*पिछड़ा|ఓబీసీ|ఓబిసి|ஓபிசி|பிற்படுத்தப்பட்ட|ಒಬಿಸಿ|ಹಿಂದುಳಿದ/i] },
  { canonical: 'BC', patterns: [/\bbc(?:-[a-e])?\b/i, /\bbackward\s*class\b/i, /\bebc\b/i, /\bmbc\b/i, /बीसी|బీసీ|பிசி|எம்பிசி|ಬಿಸಿ/i] },
  { canonical: 'EWS', patterns: [/\bews\b/i, /\beconomically\s*weaker\b/i, /ईडब्ल्यूएस|ఈడబ్ల్యూఎస్|இடபிள்யூஎஸ்|ಇಡಬ್ಲ್ಯೂಎಸ್/i] },
  { canonical: 'Minority', patterns: [/\bminority\b/i, /\bmuslim\b/i, /\bchristian\b/i, /\bsikh\b/i, /\bbuddhist\b/i, /\bjain\b/i, /\bparsi\b/i, /अल्पसंख्यक|मुस्लिम|మైనారిటీ|ముస్లిం|சிறுபான்மை|முஸ்லிம்|ಅಲ್ಪಸಂಖ್ಯಾತ|ಮುಸ್ಲಿಂ/i] },
  { canonical: 'General', patterns: [/\bgeneral\b/i, /\bgen\b/i, /\boc\b/i, /\bopen\s*category\b/i, /\bunreserved\b/i, /जनरल|सामान्य|జనరల్|ఓసీ|பொது|ஓசி|ಸಾಮಾನ್ಯ|ಜನರಲ್/i] }
];

/**
 * Normalize whitespace and lowercase text for matching.
 */
function normalizeText(text) {
  if (!text || typeof text !== 'string') return '';
  return text.trim().replace(/\s+/g, ' ');
}

const UNICODE_NUMBER_WORDS = [
  [/डेढ़|ఒకటిన్నర|ஒன்றரை|ಒಂದೂವರೆ/g, '1.5'],
  [/ढाई|రెండున్నర|இரண்டரை|ಎರಡೂವರೆ/g, '2.5'],
  [/एक|ఒకటి|ఒక|ஒன்று|ஒரு|ಒಂದು/g, '1'],
  [/दो|రెండు|இரண்டு|ಎರಡು/g, '2'],
  [/तीन|మూడు|மூன்று|ಮೂರು/g, '3'],
  [/चार|నాలుగు|நான்கு|ನಾಲ್ಕು/g, '4'],
  [/पांच|पाँच|ఐదు|ஐந்து|ಐದು/g, '5'],
  [/पचास|యాభై|ஐம்பது|ಐವತ್ತು/g, '50'],
  [/साठ|అరవై|அறுபது|ಅರವತ್ತು/g, '60'],
  [/सत्तर|డెబ్బై|எழுபது|ಎಪ್ಪತ್ತು/g, '70'],
  [/अस्सी|ఎనభై|எண்பது|ಎಂಬತ್ತು/g, '80'],
  [/नब्बे|తొంభై|தொண்ணூறு|ತೊಂಬತ್ತು/g, '90']
];

/**
 * Replace spoken number words in a phrase with digits for numeric extraction.
 */
function replaceNumberWords(input) {
  let text = input.toLowerCase();
  for (const [pattern, replacement] of SPOKEN_COMPOUNDS) {
    text = text.replace(pattern, replacement);
  }
  for (const [pattern, replacement] of UNICODE_NUMBER_WORDS) {
    text = text.replace(pattern, ` ${replacement} `);
  }
  // Handle two-word numbers like "twenty five" -> "25", "eighty five" -> "85"
  text = text
    .replace(/\btwenty[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/gi, (_, u) => String(20 + (NUMBER_WORDS[u] || 0)))
    .replace(/\bthirty[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/gi, (_, u) => String(30 + (NUMBER_WORDS[u] || 0)))
    .replace(/\bforty[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/gi, (_, u) => String(40 + (NUMBER_WORDS[u] || 0)))
    .replace(/\bfifty[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/gi, (_, u) => String(50 + (NUMBER_WORDS[u] || 0)))
    .replace(/\bsixty[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/gi, (_, u) => String(60 + (NUMBER_WORDS[u] || 0)))
    .replace(/\bseventy[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/gi, (_, u) => String(70 + (NUMBER_WORDS[u] || 0)))
    .replace(/\beighty[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/gi, (_, u) => String(80 + (NUMBER_WORDS[u] || 0)))
    .replace(/\bninety[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/gi, (_, u) => String(90 + (NUMBER_WORDS[u] || 0)));

  text = text.replace(/\b[a-z]+\b/g, (word) => {
    if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, word)) {
      return String(NUMBER_WORDS[word]);
    }
    return word;
  });

  // Handle "1 point 5" -> "1.5"
  return text.replace(/(\d+)\s+point\s+(\d+)/gi, '$1.$2');
}

/**
 * Parse annual family income from spoken Indian formats.
 * Supports: "1.5 lakh", "one and a half lakh", "one lakh fifty thousand",
 * "two lac", "80 thousand", "2,00,000", "50k", "90000".
 * Returns integer rupee value or null if no valid income found.
 */
function parseIncome(text) {
  const cleaned = normalizeText(text);
  if (!cleaned) return null;

  // Handle "zero" or "no income"
  if (/\b(?:zero|no\s+income|zero\s+income|nil|nothing)\b/i.test(cleaned) || /(?:शून्य|జీరో|சுழியம்|ಶೂನ್ಯ)/.test(cleaned)) {
    return 0;
  }

  const converted = replaceNumberWords(cleaned)
    .replace(/,/g, '')
    .replace(/₹|rs\.?|rupees?|रुपये|రూపాయలు|ரூபாய்|ರೂಪಾಯಿ/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Match compound "1 lakh 50 thousand" / "1 lakh and 50 thousand"
  const compoundMatch = converted.match(
    /(\d+(?:\.\d+)?)\s*(?:lakhs?|lacs?|laksha|lakshalu|लाख|లక్ష(?:లు)?|லட்சம்|ಲಕ್ಷ)\s*(?:and\s+)?(\d+(?:\.\d+)?)\s*(?:thousands?|k\b|hazaar|hazar|vela|हजार|हज़ार|వేలు|ஆயிரம்|ಸಾವಿರ)/i
  );
  if (compoundMatch) {
    const val = Math.round(parseFloat(compoundMatch[1]) * 100000 + parseFloat(compoundMatch[2]) * 1000);
    if (!Number.isNaN(val) && val >= 0) return val;
  }

  // Match lakh / lac / laksha / L patterns (e.g., "1.5 lakh", "1.5 லட்சம்", "1.5 ಲಕ್ಷ")
  const lakhMatch = converted.match(/(\d+(?:\.\d+)?)\s*(?:lakhs?|lacs?|laksha|lakshalu|लाख|లక్ష(?:లు)?|லட்சம்|ಲಕ್ಷ|l\b)/i);
  if (lakhMatch) {
    const val = Math.round(parseFloat(lakhMatch[1]) * 100000);
    if (!Number.isNaN(val) && val >= 0) return val;
  }

  // Match crore patterns just in case ("1 crore")
  const croreMatch = converted.match(/(\d+(?:\.\d+)?)\s*(?:crores?|cr\b|करोड़|కోట్ల|கோடி|ಕೋಟಿ)/i);
  if (croreMatch) {
    const val = Math.round(parseFloat(croreMatch[1]) * 10000000);
    if (!Number.isNaN(val) && val >= 0) return val;
  }

  // Match thousand / k / hazaar / vela / ஆயிரம் / ಸಾವಿರ patterns
  const thousandMatch = converted.match(/(\d+(?:\.\d+)?)\s*(?:thousands?|k\b|hazaar|hazar|vela|हजार|हज़ार|వేలు|ஆயிரம்|ಸಾವಿರ)/i);
  if (thousandMatch) {
    const val = Math.round(parseFloat(thousandMatch[1]) * 1000);
    if (!Number.isNaN(val) && val >= 0) return val;
  }

  // Fallback: direct numeric value (e.g., "200000" or "85000")
  const directMatch = converted.match(/\b(\d{4,8})\b/);
  if (directMatch) {
    const val = parseInt(directMatch[1], 10);
    if (!Number.isNaN(val)) return val;
  }

  // Very small spoken digits like "80" when user says "under 80" or "1.5" in income context
  const shortDecimal = converted.match(/^\s*(\d+(?:\.\d+)?)\s*$/);
  if (shortDecimal) {
    const num = parseFloat(shortDecimal[1]);
    if (num > 0 && num <= 20) {
      // Ambiguous small number like "2" -> interpret as lakhs only if decimal or <=15?
      // Better to return null unless units given, or treat 1..15 as lakhs if strictly standalone?
      // Wait: safer to return null for bare "2" so engine asks for clarification,
      // except numbers >= 1000 which are direct rupees.
      return null;
    }
    if (num >= 1000) return Math.round(num);
  }

  return null;
}

/**
 * Parse student class / course level into canonical values:
 * "9th", "10th", "11th", "12th", "diploma", "degree", "btech", "pg"
 */
function parseClass(text) {
  const cleaned = normalizeText(text);
  if (!cleaned) return null;

  for (const entry of CLASS_PATTERNS) {
    for (const pattern of entry.patterns) {
      if (pattern.test(cleaned)) {
        return entry.canonical;
      }
    }
  }
  return null;
}

/**
 * Parse student social category into canonical values:
 * "SC", "ST", "OBC", "BC", "EWS", "General", "Minority"
 */
function parseCategory(text) {
  const cleaned = normalizeText(text);
  if (!cleaned) return null;

  for (const entry of CATEGORY_PATTERNS) {
    for (const pattern of entry.patterns) {
      if (pattern.test(cleaned)) {
        return entry.canonical;
      }
    }
  }
  return null;
}

/**
 * Parse Indian state name or common abbreviation into canonical state name.
 */
function parseState(text) {
  const cleaned = normalizeText(text);
  if (!cleaned) return null;

  for (const entry of STATE_PATTERNS) {
    for (const pattern of entry.patterns) {
      if (pattern.test(cleaned)) {
        return entry.canonical;
      }
    }
  }
  return null;
}

/**
 * Find a matching glossary key if the user mentions or asks about a confusing term.
 */
function extractGlossaryTerm(text) {
  const lower = normalizeText(text).toLowerCase();
  if (!lower) return null;

  for (const [key, entry] of Object.entries(glossary)) {
    if (lower.includes(key)) return key;
    if (Array.isArray(entry.aliases)) {
      for (const alias of entry.aliases) {
        if (lower.includes(alias.toLowerCase())) {
          return key;
        }
      }
    }
  }
  return null;
}

/**
 * Detect user intent from spoken/typed text:
 * - HELP: "help", "explain", "what does X mean"
 * - RESTART: "restart", "start over", "reset"
 * - REPEAT: "repeat", "say again", "pardon"
 * - YES: "yes", "haan", "avunu", "confirm", "ok", "ready"
 * - NO: "no", "change", "edit", "nahi", "kaadu"
 * - APPLY: "apply", "scholarship", "eligible"
 */
function detectIntent(text) {
  const cleaned = normalizeText(text);
  const lower = cleaned.toLowerCase();
  if (!lower) return { intent: 'UNKNOWN', term: null };

  const glossaryTerm = extractGlossaryTerm(lower);
  const asksMeaning =
    /\b(?:what\s+(?:does|is)|meaning|explain|matlab|kya\s+hota|kya\s+hai|ante\s+enti|ardham|help\s+me\s+understand)\b/i.test(lower) ||
    /(?:मतलब|क्या\s*होता|क्या\s*है|समझाओ|అంటే\s*(?:ఏంటి|ఏమిటి)|అర్థం|என்றால்\s*என்ன|அர்த்தம்|விளக்கு|ಎಂದರೇನು|ಅರ್ಥ|ವಿವರಿಸಿ)/i.test(lower);

  if (
    asksMeaning ||
    (glossaryTerm &&
      (/\b(?:what|explain|help|tell|mean|kya|enti|doubt)\b/i.test(lower) || /(?:क्या|ఏంటి|ఏమిటి|వివరించు|என்ன|விளக்கு|ಏನು|ವಿವರಿಸಿ)/.test(lower)))
  ) {
    return { intent: 'HELP', term: glossaryTerm };
  }

  if (
    /\b(?:restart|start\s*over|reset|shuru\s*se|malli\s*modalu|new\s*application)\b/i.test(lower) ||
    /(?:शुरू\s*से|మొదటి\s*నుండి|மீண்டும்\s*தொடங்கு|புதிதாக|ಮತ್ತೆ\s*ಪ್ರಾರಂಭಿಸಿ|ಹೊಸದಾಗಿ)/.test(lower)
  ) {
    return { intent: 'RESTART', term: null };
  }

  if (
    /\b(?:repeat|say\s*(?:that\s*)?again|pardon|didn'?t\s*(?:catch|hear)|phir\s*se|dobara|malli\s*cheppu)\b/i.test(lower) ||
    /(?:दोहराएं|फिर\s*से|दोबारा|మళ్ళీ\s*చెప్పు|మళ్లీ|மீண்டும்|திரும்ப|ಮತ್ತೆ|ಮತ್ತೊಮ್ಮೆ)/.test(lower)
  ) {
    return { intent: 'REPEAT', term: null };
  }

  if (/\b(?:help|confused|samajh\s*nahi|ardham\s*kaledu)\b/i.test(lower) || /(?:मदद|సహాయం|உதவி(?!த்தொகை)|ಸಹಾಯ)/.test(lower)) {
    return { intent: 'HELP', term: glossaryTerm };
  }

  // Check YES/NO carefully (NO/CHANGE checked before YES when "no, change it" appears)
  if (
    /\b(?:no|nope|nahi|nahin|naa|kaadu|ledu|change|edit|modify|wrong|incorrect|update|badalna|badlo|marchali|marchu)\b/i.test(lower) ||
    /(?:नहीं|बदलो|बदलना|गलत|सुधार|కాదు|లేదు|మార్చు|మార్చాలి|இல்லை|மாற்று|வேண்டாம்|தவறு|ಇಲ್ಲ|ಬದಲಾಯಿಸಿ|ಬೇಡ|ತಪ್ಪು)/.test(lower)
  ) {
    return { intent: 'NO', term: null };
  }

  if (
    /\b(?:yes|yeah|yep|yup|haan|han|haa|ji|avunu|avnu|ok|okay|sure|confirm|confirmed|ready|correct|right|proceed|continue|sahi|sare|theek|aam|sari|howdu)\b/i.test(lower) ||
    /(?:हाँ|हां|जी|सही|ठीक|पक्का|तैयार|అవును|సరే|నిర్ధారించు|ஆம்|ஆமாம்|சரி|உறுதி|தயார்|ಹೌದು|ಸರಿ|ದೃಢೀಕರಿಸಿ|ಸಿದ್ಧ)/.test(lower)
  ) {
    return { intent: 'YES', term: null };
  }

  if (
    /\b(?:apply|scholarship|scheme|eligible|eligibility|register|form|chahiye|kaavali|vinnappikka|udhavithogai|arji)\b/i.test(lower) ||
    /(?:छात्रवृत्ति|स्कॉलरशिप|आवेदन|స్కాలర్‌షిప్|స్కాలర్షిప్|దరఖాస్తు|కావాలి|உதவித்தொகை|விண்ணப்பிக்க|வழங்கு|ವಿದ್ಯಾರ್ಥಿವೇತನ|ಅರ್ಜಿ)/.test(lower)
  ) {
    return { intent: 'APPLY', term: null };
  }

  // Standalone glossary term without extra words (e.g., user just says "bonafide" or "ifsc")
  if (glossaryTerm && lower.split(' ').length <= 3) {
    return { intent: 'HELP', term: glossaryTerm };
  }

  return { intent: 'UNKNOWN', term: null };
}

/**
 * Parse a 1-based list selection index ("1", "first", "option two", "number 3", "రెండు", "दूसरा").
 */
function parseSelectionNumber(text) {
  const cleaned = normalizeText(text);
  if (!cleaned) return null;
  const converted = replaceNumberWords(cleaned);
  const match = converted.match(/\b(\d{1,2})\b/);
  if (match) return parseInt(match[1], 10);
  if (/\bfirst\b/i.test(cleaned) || /पहला|మొదటి|முதல்|ಮೊದಲ/.test(cleaned)) return 1;
  if (/\bsecond\b/i.test(cleaned) || /दूसरा|రెండవ|రెండు|இரண்டாவது|இரண்டு|ಎರಡನೇ|ಎರಡು/.test(cleaned)) return 2;
  if (/\bthird\b/i.test(cleaned) || /तीसरा|మూడవ|మూడు|மூன்றாவது|ಮೂರನೇ/.test(cleaned)) return 3;
  if (/\bfourth\b/i.test(cleaned) || /चौथा|నాల్గవ|నాలుగు|நான்காவது|ನಾಲ್ಕನೇ/.test(cleaned)) return 4;
  if (/\bfifth\b/i.test(cleaned) || /पांचवा|ఐదవ|ஐந்தாவது|ಐದನೇ/.test(cleaned)) return 5;
  return null;
}

const SCHEME_KEYWORD_HINTS = {
  'nsp-post-matric-sc': ['post matric sc', 'post-matric sc', 'nsp sc', 'sc post matric', 'పోస్ట్ మెట్రిక్ sc', 'पोस्ट मैट्रिक sc'],
  'nsp-post-matric-st': ['post matric st', 'post-matric st', 'nsp st', 'st post matric'],
  'pm-yasasvi-post-matric-obc': ['yasasvi', 'obc', 'post matric obc', 'bc post matric', 'ebc', 'dnt'],
  'nmms': ['nmms', 'means cum merit', 'means-cum-merit', 'merit'],
  'csss-college-university': ['csss', 'central sector', 'college and university', 'top 20 percentile'],
  'aicte-pragati': ['pragati', 'aicte', 'girl student', 'ప్రగతి', 'प्रगति', 'பிரகதி', 'ಪ್ರಗತಿ'],
  'nsp-pre-matric-sc': ['pre matric sc', 'pre-matric sc', 'class 9 10 sc'],
  'nsp-pre-matric-st': ['pre matric st', 'pre-matric st', 'class 9 10 st'],
  'nsp-minority-post-matric': ['minority', 'minorities', 'अल्पसंख्यक', 'మైనారిటీ', 'சிறுபான்மை', 'ಅಲ್ಪಸಂಖ್ಯಾತ'],
  'ap-jvd-post-matric': ['jagananna', 'vidya deevena', 'vidya divena', 'jvd', 'rtf', 'andhra', 'విద్యా దీవెన', 'విద్యాదీవెన', 'ఆంధ్రప్రదేశ్'],
  'tn-post-matric': ['tamil nadu', 'adi dravidar', 'umis', 'mbc', 'தமிழ்நாடு'],
  'ka-ssp-post-matric': ['karnataka', 'ssp', 'vidyasiri', 'ಕರ್ನಾಟಕ', 'ವಿದ್ಯಾಸಿರಿ'],
  'up-post-matric': ['uttar pradesh', 'dashmottar', 'up post matric', 'दशमोत्तर', 'उत्तर प्रदेश'],
  'mahadbt-post-matric': ['mahadbt', 'maharashtra', 'महाराष्ट्र'],
  'hdfc-parivartan-ecss': ['hdfc', 'parivartan', 'ecss', 'hdfc bank', 'एचडीएफसी', 'परिवर्तन', 'హెచ్డిఎఫ్సి', 'పరివర్తన్', 'எச்டிஎப்சி', 'பரிவர்த்தன்', 'ಹೆಚ್ಡಿಎಫ್ಸಿ', 'ಪರಿವರ್ತನ್'],
  'lic-hfl-vidyadhan': ['lic', 'lic hfl', 'vidyadhan', 'housing finance', 'lic housing', 'एलआईसी', 'विद्याधन', 'ఎల్ఐసి', 'విద్యాధన్', 'எல்ஐசி', 'வித்யாதன்', 'ಎಲ್ಐಸಿ', 'ವಿದ್ಯಾಧನ್'],
  'lic-golden-jubilee': ['golden jubilee', 'lic golden', 'lic foundation', 'गोल्डन जुबली', 'గోల్డెన్ జూబ్లీ', 'கோல்டன் ஜூபிலி', 'ಗೋಲ್ಡನ್ ಜುಬಿಲಿ'],
  'federal-bank-hormis': ['federal', 'hormis', 'federal bank', 'फेडरल', 'हॉर्मिस', 'ఫెడరల్', 'హోర్మిస్', 'பெடரல்', 'ஹார்மிஸ்', 'ಫೆಡರಲ್', 'ಹಾರ್ಮಿಸ್'],
  'kotak-kanya-suraksha': ['kotak', 'kanya', 'suraksha', 'कोटक', 'कन्या', 'కోటక్', 'కన్య', 'கோடக்', 'கன்யா', 'ಕೋಟಕ್', 'ಕನ್ಯಾ'],
  'reliance-foundation-ug': ['reliance', 'reliance foundation', 'रिलायंस', 'రిలయన్స్', 'ரிலையன்ஸ்', 'ರಿಲಯನ್ಸ್'],
  'santoor-scholarship': ['santoor', 'wipro', 'संतूर', 'विप्रो', 'సంతూర్', 'విప్రో', 'சந்தூர்', 'விப்ரோ', 'ಸಂತೂರ್', 'ವಿಪ್ರೋ'],
  'amazon-future-engineer': ['amazon', 'future engineer', 'ffe', 'अमेज़न', 'अमेजन', 'అమెజాన్', 'அமேசான்', 'ಅಮೆಜಾನ್']
};

/**
 * Fuzzy scholarship matcher across spoken names, keywords, provider names,
 * localized names, or 1-based list numbers across all 5 languages.
 */
function matchScholarship(text, scholarshipList = []) {
  const cleaned = normalizeText(text);
  if (!cleaned || !Array.isArray(scholarshipList) || scholarshipList.length === 0) return null;

  // 1. Direct numeric / ordinal match
  const num = parseSelectionNumber(cleaned);
  if (num && num >= 1 && num <= scholarshipList.length) {
    return scholarshipList[num - 1];
  }

  const lower = cleaned.toLowerCase();

  // 2. Exact ID or exact full name match (English or localized)
  const exact = scholarshipList.find((m) => {
    if (m.id.toLowerCase() === lower || m.name.toLowerCase() === lower) return true;
    if (m.i18n) {
      return Object.values(m.i18n).some((tr) => tr && tr.name && tr.name.toLowerCase() === lower);
    }
    return false;
  });
  if (exact) return exact;

  // 3. Score by keyword hints + meaningful word overlap across English, provider, and localized names
  const stopWords = new Set(['for', 'and', 'the', 'scheme', 'scholarship', 'post', 'pre', 'matric', 'students', 'student', 'state', 'government', 'central', 'foundation', 'bank', 'program', 'programme']);
  const queryTokens = lower
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  let bestScheme = null;
  let bestScore = 0;

  for (const scheme of scholarshipList) {
    let score = 0;
    const hints = SCHEME_KEYWORD_HINTS[scheme.id] || [];
    for (const hint of hints) {
      if (lower.includes(hint)) {
        score += hint.split(/\s+/).length * 3;
      }
    }

    const localizedNames = scheme.i18n
      ? Object.values(scheme.i18n)
          .map((tr) => `${tr.name || ''} ${tr.provider || ''}`)
          .join(' ')
      : '';
    const haystack = `${scheme.id} ${scheme.name} ${scheme.provider || ''} ${localizedNames}`.toLowerCase();

    for (const token of queryTokens) {
      if (haystack.includes(token)) {
        score += stopWords.has(token) ? 1 : 2.5;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestScheme = scheme;
    }
  }

  return bestScore >= 2 ? bestScheme : null;
}

/**
 * Detect explicit source filter voice commands ("only private", "bank scholarships",
 * "only government", "show all") across all 5 languages without hijacking named bank picks.
 */
function detectSourceFilter(text) {
  const lower = normalizeText(text).toLowerCase();
  if (!lower) return null;

  const hasSpecificBankName = /\b(?:hdfc|parivartan|lic|vidyadhan|jubilee|federal|hormis|kotak|kanya|reliance|santoor|wipro|amazon)\b/i.test(lower);
  if (hasSpecificBankName) return null;

  if (
    /\b(?:only\s*(?:private|bank|csr|corporate)|private\s*(?:only|scholarships?|schemes?)|bank\s*(?:only|scholarships?|schemes?)|corporate\s*(?:only|scholarships?|schemes?)|csr\s*(?:only|scholarships?|schemes?))\b/i.test(lower) ||
    /(?:केवल\s*(?:प्राइवेट|बैंक)|प्राइवेट\s*(?:छात्रवृत्ति|योजना)|बैंक\s*(?:छात्रवृत्ति|योजना)|కేవలం\s*(?:ప్రైవేట్|బ్యాంక్)|ప్రైవేట్\s*స్కాలర్|బ్యాంక్\s*స్కాలర్|தனியார்\s*(?:மட்டும்|உதவித்தொகை)|வங்கி\s*உதவித்தொகை|ಖಾಸಗಿ\s*(?:ಮಾತ್ರ|ವಿದ್ಯಾರ್ಥಿವೇತನ)|ಬ್ಯಾಂಕ್\s*ವಿದ್ಯಾರ್ಥಿವೇತನ)/.test(lower)
  ) {
    return 'private';
  }

  if (
    /\b(?:only\s*(?:government|govt)|(?:government|govt)\s*(?:only|scholarships?|schemes?))\b/i.test(lower) ||
    /(?:केवल\s*सरकारी|सरकारी\s*(?:छात्रवृत्ति|योजना)|కేవలం\s*ప్రభుత్వ|ప్రభుత్వ\s*స్కాలర్|அரசு\s*(?:மட்டும்|உதவித்தொகை|திட்டங்கள்)|ಸರ್ಕಾರಿ\s*(?:ಮಾತ್ರ|ವಿದ್ಯಾರ್ಥಿವೇತನ|ಯೋಜನೆ))/.test(lower)
  ) {
    return 'government';
  }

  if (
    /\b(?:show\s*all(?:\s*(?:scholarships?|schemes?))?|all\s*(?:scholarships?|schemes?)|both\s*(?:govt|government)?\s*(?:and\s*)?(?:private|bank)?)\b/i.test(lower) ||
    /(?:सभी\s*(?:दिखाएं|छात्रवृत्ति|योजनाएं)|अన్నీ\s*చూపించు|అన్ని\s*స్కాలర్|அனைத்தையும்\s*காட்டு|ಎಲ್ಲವನ್ನೂ\s*ತೋರಿಸಿ)/.test(lower)
  ) {
    return 'all';
  }

  return null;
}

/**
 * Detect explicit voice step-jump requests across all 5 languages.
 * Returns targetStep (1..5) or null.
 */
function detectJumpStep(text) {
  const lower = normalizeText(text).toLowerCase();
  if (!lower) return null;

  if (
    /\b(?:go\s*to|jump\s*to|skip\s*to|back\s*to|open|show|check)\s*(?:step\s*1|eligibility)\b/i.test(lower) ||
    /\b(?:step\s*1|edit\s*eligibility)\b/i.test(lower) ||
    /(?:पात्रता\s*(?:पर\s*जाएं|दिखाएं|जांचें)|అర్హత(?:కు\s*వెళ్ళు|\s*చూపించు)|தகுதிக்குச்?\s*செல்|ಅರ್ಹತೆಗೆ\s*ಹೋಗಿ)/.test(lower)
  ) {
    return 1;
  }

  if (
    /\b(?:go\s*to|jump\s*to|skip\s*to|back\s*to|open|show)\s*(?:step\s*2|schemes?|matches|all\s*scholarships)\b/i.test(lower) ||
    /\b(?:step\s*2)\b/i.test(lower) ||
    /(?:योजनाएं\s*(?:दिखाओ|दिखाएं|पर\s*जाएं)|పథకాలు\s*(?:చూపించు|కి\s*వెళ్ళు)|திட்டங்களைக்?\s*காட்டு|ಯೋಜನೆಗಳನ್ನು\s*ತೋರಿಸಿ)/.test(lower)
  ) {
    return 2;
  }

  if (
    /\b(?:go\s*to|jump\s*to|skip\s*to|back\s*to|open|show)\s*(?:step\s*3|documents?|doc\s*list|checklist)\b/i.test(lower) ||
    /\b(?:step\s*3|document\s*list|required\s*documents)\b/i.test(lower) ||
    /(?:कागजात\s*(?:दिखाओ|दिखाएं|सूची)|పత్రాలు\s*(?:చూపించు|జాబితా)|డాక్యుమెంట్లు\s*చూపించు|ஆவணங்கள்\s*காட்டு|ದಾಖಲೆಗಳನ್ನು\s*ತೋರಿಸಿ)/.test(lower)
  ) {
    return 3;
  }

  if (
    /\b(?:go\s*to|jump\s*to|skip\s*to|back\s*to|open|fill)\s*(?:step\s*4|(?:the\s+)?form(?:\s*directly)?)\b/i.test(lower) ||
    /\b(?:step\s*4|fill\s*(?:the\s+)?form(?:\s*directly)?|direct\s*form)\b/i.test(lower) ||
    /(?:सीधे\s*फॉर्म\s*भरें|फॉर्म\s*भरना\s*है|నేరుగా\s*ఫారమ్|ఫారమ్\s*నింపాలి|నేరుగా\s*ఫారమ్\s*నింపండి|நேரடியாகப்?\s*படிவம்|ನೇರವಾಗಿ\s*ಫಾರ್ಮ್)/.test(lower)
  ) {
    return 4;
  }

  if (
    /\b(?:go\s*to|jump\s*to|skip\s*to|back\s*to|open|show)\s*(?:step\s*5|confirm(?:ation)?|summary)\b/i.test(lower) ||
    /\b(?:step\s*5|show\s*summary)\b/i.test(lower) ||
    /(?:सारांश\s*दिखाएं|పుష్టి|నిర్ధారణకు\s*వెళ్ళు|உறுதிப்படுத்தலுக்குச்?\s*செல்|ದೃಢೀಕರಣಕ್ಕೆ\s*ಹೋಗಿ)/.test(lower)
  ) {
    return 5;
  }

  return null;
}

/**
 * Detect voice requests to share current schemes, documents, or summary on WhatsApp.
 */
function detectWhatsAppShareIntent(text) {
  const lower = normalizeText(text).toLowerCase();
  if (!lower) return false;
  return (
    /\b(?:share\s*(?:on|via|to)?\s*whatsapp|whatsapp\s*share|send\s*(?:on|to|via)\s*whatsapp|send\s*(?:to|with)\s*(?:my\s*)?family)\b/i.test(lower) ||
    /(?:व्हाट्सएप|वॉट्सऐप|వాట్సాప్|வாட்ஸ்அப்|ವಾಟ್ಸಾಪ್).*(?:शेयर|भेज|షేర్|పంపు|பகிர்|அனுப்பு|ಹಂಚಿಕೊಳ್ಳಿ|ಕಳುಹಿಸಿ)|(?:शेयर|షేర్|பகிர்|ಹಂಚಿಕೊಳ್ಳಿ).*(?:व्हाट्सएप|వాట్సాప్|வாட்ஸ்அப்|ವಾಟ್ಸಾಪ್)/.test(lower)
  );
}

/**
 * Extract last 4 digits of Aadhaar from spoken input.
 */
function parseAadhaarLast4(text) {
  const digits = normalizeText(text).replace(/\D/g, '');
  if (digits.length === 4) return digits;
  if (digits.length === 12) return digits.slice(-4);
  return null;
}

/**
 * Extract and validate an 11-character Indian IFSC code (e.g. SBIN0001234).
 */
function parseIfsc(text) {
  const compact = normalizeText(text).toUpperCase().replace(/[\s-]+/g, '');
  const match = compact.match(/[A-Z]{4}0[A-Z0-9]{6}/);
  return match ? match[0] : null;
}

module.exports = {
  parseIncome,
  parseClass,
  parseCategory,
  parseState,
  detectIntent,
  extractGlossaryTerm,
  parseSelectionNumber,
  matchScholarship,
  detectSourceFilter,
  detectWhatsAppShareIntent,
  detectJumpStep,
  parseAadhaarLast4,
  parseIfsc
};
