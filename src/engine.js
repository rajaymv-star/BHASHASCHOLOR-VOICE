/**
 * src/engine.js
 * In-memory conversational state machine for the Rural Student Scholarship Assistant.
 * Supports English (en-IN), Hindi (hi-IN), and Telugu (te-IN) across stages:
 * START -> ASK_CLASS -> ASK_CATEGORY -> ASK_INCOME -> ASK_STATE ->
 * SHOW_MATCHES -> DOCUMENT_GUIDE -> FORM_FILL -> READBACK_CONFIRM -> CONFIRMED.
 */

const { allScholarships: scholarships } = require('./scholarshipLoader');
const glossary = require('../data/glossary.json');
const {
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
} = require('./parser');

const SUPPORTED_LANGUAGES = ['en-IN', 'hi-IN', 'te-IN', 'ta-IN', 'kn-IN'];

const STAGES = {
  START: 'START',
  ASK_CLASS: 'ASK_CLASS',
  ASK_CATEGORY: 'ASK_CATEGORY',
  ASK_INCOME: 'ASK_INCOME',
  ASK_STATE: 'ASK_STATE',
  SHOW_MATCHES: 'SHOW_MATCHES',
  PICK_SCHOLARSHIP_FOR_DOCS: 'PICK_SCHOLARSHIP_FOR_DOCS',
  PICK_SCHOLARSHIP_FOR_FORM: 'PICK_SCHOLARSHIP_FOR_FORM',
  DOCUMENT_GUIDE: 'DOCUMENT_GUIDE',
  FORM_FILL: 'FORM_FILL',
  READBACK_CONFIRM: 'READBACK_CONFIRM',
  CONFIRMED: 'CONFIRMED'
};

const FORM_FIELDS = [
  {
    key: 'fullName',
    label: {
      'en-IN': 'Full Name',
      'hi-IN': 'पूरा नाम',
      'te-IN': 'పూర్తి పేరు',
      'ta-IN': 'முழுப் பெயர்',
      'kn-IN': 'ಪೂರ್ಣ ಹೆಸರು'
    }
  },
  {
    key: 'dob',
    label: {
      'en-IN': 'Date of Birth',
      'hi-IN': 'जन्म तिथि',
      'te-IN': 'పుట్టిన తేదీ',
      'ta-IN': 'பிறந்த தேதி',
      'kn-IN': 'ಹುಟ್ಟಿದ ದಿನಾಂಕ'
    }
  },
  {
    key: 'institution',
    label: {
      'en-IN': 'School or College Name',
      'hi-IN': 'स्कूल या कॉलेज का नाम',
      'te-IN': 'స్కూల్ లేదా కాలేజీ పేరు',
      'ta-IN': 'பள்ளி அல்லது கல்லூரி பெயர்',
      'kn-IN': 'ಶಾಲೆ ಅಥವಾ ಕಾಲೇಜು ಹೆಸರು'
    }
  },
  {
    key: 'aadhaarLast4',
    label: {
      'en-IN': 'Last 4 digits of Aadhaar',
      'hi-IN': 'आधार के आखिरी 4 अंक',
      'te-IN': 'ఆధార్ చివరి 4 అంకెలు',
      'ta-IN': 'ஆதார் கடைசி 4 இலக்கங்கள்',
      'kn-IN': 'ಆಧಾರ್ ಕೊನೆಯ 4 ಅಂಕೆಗಳು'
    }
  },
  {
    key: 'bankName',
    label: {
      'en-IN': 'Bank Name',
      'hi-IN': 'बैंक का नाम',
      'te-IN': 'బ్యాంక్ పేరు',
      'ta-IN': 'வங்கிப் பெயர்',
      'kn-IN': 'ಬ್ಯಾಂಕ್ ಹೆಸರು'
    }
  },
  {
    key: 'ifsc',
    label: {
      'en-IN': 'IFSC Code',
      'hi-IN': 'IFSC कोड',
      'te-IN': 'IFSC కోడ్',
      'ta-IN': 'IFSC குறியீடு',
      'kn-IN': 'IFSC ಕೋಡ್'
    }
  }
];

const MESSAGES = {
  antiFraud: {
    'en-IN': 'Important safety notice: Government AND genuine Bank/CSR scholarships are 100% free — never pay any agent or cyber café for approval.',
    'hi-IN': 'जरूरी सुरक्षा सूचना: सरकारी और असली बैंक/CSR छात्रवृत्तियाँ 100% मुफ्त हैं — मंजूरी के लिए कभी किसी एजेंट या साइबर कैफे को पैसे न दें।',
    'te-IN': 'ముఖ్యమైన హెచ్చరిక: ప్రభుత్వ మరియు అసలైన బ్యాంక్/CSR స్కాలర్‌షిప్‌లు 100% ఉచితం — అప్రూవల్ కోసం ఏ ఏజెంట్‌కు లేదా సైబర్ కేఫ్‌కు డబ్బులు కట్టకండి.',
    'ta-IN': 'முக்கிய பாதுகாப்பு எச்சரிக்கை: அரசு மற்றும் உண்மையான வங்கி/CSR உதவித்தொகைகள் 100% இலவசம் — ஒப்புதலுக்காக எந்த முகவர் அல்லது சைபர் கஃபேவுக்கும் பணம் கொடுக்காதீர்கள்.',
    'kn-IN': 'ಪ್ರಮುಖ ಸುರಕ್ಷತಾ ಸೂಚನೆ: ಸರ್ಕಾರಿ ಮತ್ತು ನಿಜವಾದ ಬ್ಯಾಂಕ್/CSR ವಿದ್ಯಾರ್ಥಿವೇತನಗಳು 100% ಉಚಿತ — ಅನುಮೋದನೆಗಾಗಿ ಯಾವುದೇ ಏಜೆಂಟ್ ಅಥವಾ ಸೈಬರ್ ಕೆಫೆಗೆ ಹಣ ನೀಡಬೇಡಿ.'
  },
  greeting: {
    'en-IN': 'Namaste! Welcome to the Gramin Scholarship Voice Assistant. Say "I want to apply for a scholarship" whenever you are ready to begin.',
    'hi-IN': 'नमस्ते! ग्रामीण छात्रवृत्ति वॉयस असिस्टेंट में आपका स्वागत है। शुरू करने के लिए बोलें "मुझे छात्रवृत्ति के लिए आवेदन करना है"।',
    'te-IN': 'నమస్తే! గ్రామీణ స్కాలర్‌షిప్ వాయిస్ అసిస్టెంట్‌కు స్వాగతం. ప్రారంభించడానికి "నాకు స్కాలర్‌షిప్ కోసం దరఖాస్తు చేయాలి" అని చెప్పండి.',
    'ta-IN': 'வணக்கம்! கிராமிய உதவித்தொகை குரல் உதவியாளருக்கு வரவேற்கிறோம். தொடங்க "எனக்கு உதவித்தொகைக்கு விண்ணப்பிக்க வேண்டும்" என்று சொல்லுங்கள்.',
    'kn-IN': 'ನಮಸ್ಕಾರ! ಗ್ರಾಮೀಣ ವಿದ್ಯಾರ್ಥಿವೇತನ ಧ್ವನಿ ಸಹಾಯಕಕ್ಕೆ ಸ್ವಾಗತ. ಪ್ರಾರಂಭಿಸಲು "ನನಗೆ ವಿದ್ಯಾರ್ಥಿವೇತನಕ್ಕೆ ಅರ್ಜಿ ಸಲ್ಲಿಸಬೇಕು" ಎಂದು ಹೇಳಿ.'
  },
  askClass: {
    'en-IN': 'Which class or course are you studying in right now? For example, say 10th, Inter, 12th, Diploma, Degree, B.Tech, or PG.',
    'hi-IN': 'आप अभी किस कक्षा या कोर्स में पढ़ रहे हैं? जैसे बोलें: 10वीं, 12वीं, डिप्लोमा, डिग्री, बीटेक या पीजी।',
    'te-IN': 'మీరు ఇప్పుడు ఏ తరగతి లేదా కోర్సు చదువుతున్నారు? ఉదాహరణకు 10వ తరగతి, ఇంటర్, 12వ తరగతి, డిప్లొమా, డిగ్రీ, లేదా బీటెక్ అని చెప్పండి.',
    'ta-IN': 'நீங்கள் இப்போது எந்த வகுப்பு அல்லது படிப்பில் படிக்கிறீர்கள்? உதாரணமாக 10வது, 12வது, டிப்ளமோ, பட்டப்படிப்பு, பி.டெக் அல்லது பிஜி என்று சொல்லுங்கள்.',
    'kn-IN': 'ನೀವು ಈಗ ಯಾವ ತರಗತಿ ಅಥವಾ ಕೋರ್ಸ್ ಓದುತ್ತಿದ್ದೀರಿ? ಉದಾಹರಣೆಗೆ 10ನೇ ತರಗತಿ, ಪಿಯುಸಿ, 12ನೇ ತರಗತಿ, ಡಿಪ್ಲೊಮಾ, ಪದವಿ ಅಥವಾ ಬಿ.ಟೆಕ್ ಎಂದು ಹೇಳಿ.'
  },
  repromptClass: {
    'en-IN': 'I could not catch your class. Please say a class or course like "10th", "Inter", "12th", "Diploma", "Degree", "BTech", or "PG".',
    'hi-IN': 'मुझे आपकी कक्षा समझ नहीं आई। कृपया ऐसे बोलें: 10वीं, 12वीं, डिप्लोमा, डिग्री, बीटेक या पीजी।',
    'te-IN': 'మీ తరగతి సరిగ్గా అర్థం కాలేదు. దయచేసి 10వ తరగతి, ఇంటర్, 12వ తరగతి, డిప్లొమా, డిగ్రీ, లేదా బీటెక్ అని చెప్పండి.',
    'ta-IN': 'உங்கள் வகுப்பு எனக்குப் புரியவில்லை. தயவுசெய்து 10வது, 12வது, டிப்ளமோ, பட்டப்படிப்பு அல்லது பி.டெக் என்று சொல்லுங்கள்.',
    'kn-IN': 'ನಿಮ್ಮ ತರಗತಿ ಸರಿಯಾಗಿ ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು 10ನೇ ತರಗತಿ, 12ನೇ ತರಗತಿ, ಪಿಯುಸಿ, ಡಿಪ್ಲೊಮಾ, ಪದವಿ ಅಥವಾ ಬಿ.ಟೆಕ್ ಎಂದು ಹೇಳಿ.'
  },
  askCategory: {
    'en-IN': 'What is your social category? For example, say SC, ST, OBC, BC, EWS, General, or Minority.',
    'hi-IN': 'आपकी श्रेणी (कैटेगरी) क्या है? जैसे बोलें: SC, ST, OBC, BC, EWS, जनरल या अल्पसंख्यक।',
    'te-IN': 'మీ సామాజిక వర్గం ఏమిటి? ఉదాహరణకు SC, ST, OBC, BC, EWS, జనరల్, లేదా మైనారిటీ అని చెప్పండి.',
    'ta-IN': 'உங்கள் சமூகப் பிரிவு என்ன? உதாரணமாக SC, ST, OBC, BC, EWS, பொது அல்லது சிறுபான்மை என்று சொல்லுங்கள்.',
    'kn-IN': 'ನಿಮ್ಮ ಸಾಮಾಜಿಕ ವರ್ಗ ಯಾವುದು? ಉದಾಹರಣೆಗೆ SC, ST, OBC, BC, EWS, ಸಾಮಾನ್ಯ ಅಥವಾ ಅಲ್ಪಸಂಖ್ಯಾತ ಎಂದು ಹೇಳಿ.'
  },
  repromptCategory: {
    'en-IN': 'Please tell me your category clearly, such as "SC", "ST", "OBC", "BC", "EWS", "General", or "Minority".',
    'hi-IN': 'कृपया अपनी श्रेणी साफ-साफ बताएं, जैसे SC, ST, OBC, BC, EWS, जनरल या अल्पसंख्यक।',
    'te-IN': 'దయచేసి మీ వర్గాన్ని స్పష్టంగా చెప్పండి: SC, ST, OBC, BC, EWS, జనరల్, లేదా మైనారిటీ.',
    'ta-IN': 'உங்கள் பிரிவைத் தெளிவாகச் சொல்லுங்கள்: SC, ST, OBC, BC, EWS, பொது அல்லது சிறுபான்மை.',
    'kn-IN': 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ವರ್ಗವನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ಹೇಳಿ: SC, ST, OBC, BC, EWS, ಸಾಮಾನ್ಯ ಅಥವಾ ಅಲ್ಪಸಂಖ್ಯಾತ.'
  },
  askIncome: {
    'en-IN': 'What is your total annual family income? You can say things like "80 thousand", "1.5 lakh", or "2,00,000".',
    'hi-IN': 'आपके परिवार की कुल सालाना आय कितनी है? आप ऐसे बोल सकते हैं: 80 हजार, 1.5 लाख या 2,00,000।',
    'te-IN': 'మీ కుటుంబ సంవత్సర ఆదాయం ఎంత? మీరు 80 వేలు, 1.5 లక్షలు, లేదా 2,00,000 అని చెప్పవచ్చు.',
    'ta-IN': 'உங்கள் குடும்பத்தின் மொத்த ஆண்டு வருமானம் எவ்வளவு? 80 ஆயிரம், 1.5 லட்சம் அல்லது 2,00,000 என்று சொல்லலாம்.',
    'kn-IN': 'ನಿಮ್ಮ ಕುಟುಂಬದ ಒಟ್ಟು ವಾರ್ಷಿಕ ಆದಾಯ ಎಷ್ಟು? ನೀವು 80 ಸಾವಿರ, 1.5 ಲಕ್ಷ ಅಥವಾ 2,00,000 ಎಂದು ಹೇಳಬಹುದು.'
  },
  repromptIncome: {
    'en-IN': 'I did not understand the income amount. Please say it with thousand or lakh, for example "90 thousand" or "1.5 lakh".',
    'hi-IN': 'मुझे आय की रकम समझ नहीं आई। कृपया हजार या लाख में बताएं, जैसे 90 हजार या 1.5 लाख।',
    'te-IN': 'ఆదాయం సరిగ్గా అర్థం కాలేదు. దయచేసి వేలు లేదా లక్షల్లో చెప్పండి, ఉదాహరణకు 90 వేలు లేదా 1.5 లక్షలు.',
    'ta-IN': 'வருமானத் தொகை புரியவில்லை. தயவுசெய்து 90 ஆயிரம் அல்லது 1.5 லட்சம் என்று சொல்லுங்கள்.',
    'kn-IN': 'ಆದಾಯದ ಮೊತ್ತ ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು 90 ಸಾವಿರ ಅಥವಾ 1.5 ಲಕ್ಷ ಎಂದು ಹೇಳಿ.'
  },
  askState: {
    'en-IN': 'Which state do you live in? For example, say Andhra Pradesh, UP, Maharashtra, Karnataka, or Tamil Nadu.',
    'hi-IN': 'आप किस राज्य में रहते हैं? जैसे बोलें: उत्तर प्रदेश, आंध्र प्रदेश, महाराष्ट्र, कर्नाटक या बिहार।',
    'te-IN': 'మీరు ఏ రాష్ట్రంలో నివసిస్తున్నారు? ఉదాహరణకు ఆంధ్రప్రదేశ్, తెలంగాణ, కర్ణాటక, లేదా తమిళనాడు అని చెప్పండి.',
    'ta-IN': 'நீங்கள் எந்த மாநிலத்தில் வசிக்கிறீர்கள்? உதாரணமாக தமிழ்நாடு, ஆந்திரா, கர்நாடகா அல்லது தெலங்கானா என்று சொல்லுங்கள்.',
    'kn-IN': 'ನೀವು ಯಾವ ರಾಜ್ಯದಲ್ಲಿ ವಾಸಿಸುತ್ತಿದ್ದೀರಿ? ಉದಾಹರಣೆಗೆ ಕರ್ನಾಟಕ, ಆಂಧ್ರಪ್ರದೇಶ, ತಮಿಳುನಾಡು ಅಥವಾ ತೆಲಂಗಾಣ ಎಂದು ಹೇಳಿ.'
  },
  repromptState: {
    'en-IN': 'Could you please repeat your state name, like "Andhra Pradesh", "UP", "Maharashtra", "Tamil Nadu", or "Karnataka"?',
    'hi-IN': 'कृपया अपने राज्य का नाम फिर से बताएं, जैसे उत्तर प्रदेश, आंध्र प्रदेश, महाराष्ट्र, या कर्नाटक।',
    'te-IN': 'దయచేసి మీ రాష్ట్రం పేరు మళ్ళీ చెప్పండి, ఉదాహరణకు ఆంధ్రప్రదేశ్, తెలంగాణ, ఉత్తరప్రదేశ్, లేదా కర్ణాటక.',
    'ta-IN': 'தயவுசெய்து உங்கள் மாநிலத்தின் பெயரை மீண்டும் சொல்லுங்கள்: தமிழ்நாடு, ஆந்திரா, கர்நாடகா அல்லது தெலங்கானா.',
    'kn-IN': 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ರಾಜ್ಯದ ಹೆಸರನ್ನು ಮತ್ತೆ ಹೇಳಿ: ಕರ್ನಾಟಕ, ಆಂಧ್ರಪ್ರದೇಶ, ತಮಿಳುನಾಡು ಅಥವಾ ತೆಲಂಗಾಣ.'
  },
  askReadyForForm: {
    'en-IN': 'Are you ready to fill your scholarship application details now? Say "Yes" to begin.',
    'hi-IN': 'क्या आप अभी छात्रवृत्ति फॉर्म भरने के लिए तैयार हैं? शुरू करने के लिए "हाँ" बोलें।',
    'te-IN': 'మీరు ఇప్పుడు స్కాలర్‌షిప్ ఫారమ్ నింపడానికి సిద్ధంగా ఉన్నారా? ప్రారంభించడానికి "అవును" అని చెప్పండి.',
    'ta-IN': 'இப்போது உங்கள் உதவித்தொகை விண்ணப்ப விவரங்களை நிரப்பத் தயாரா? தொடங்க "ஆம்" என்று சொல்லுங்கள்.',
    'kn-IN': 'ನೀವು ಈಗ ನಿಮ್ಮ ವಿದ್ಯಾರ್ಥಿವೇತನ ಅರ್ಜಿ ವಿವರಗಳನ್ನು ಭರ್ತಿ ಮಾಡಲು ಸಿದ್ಧರಿದ್ದೀರಾ? ಪ್ರಾರಂಭಿಸಲು "ಹೌದು" ಎಂದು ಹೇಳಿ.'
  },
  pickScholarshipForDocs: {
    'en-IN': 'Which scholarship do you need the document list for? Say its name or tap one below.',
    'hi-IN': 'आपको किस छात्रवृत्ति के लिए कागजात की सूची चाहिए? उसका नाम बोलें या नीचे किसी कार्ड को दबाएं।',
    'te-IN': 'మీకు ఏ స్కాలర్‌షిప్ కోసం పత్రాల జాబితా కావాలి? దాని పేరు చెప్పండి లేదా క్రింద ఒకదాన్ని నొక్కండి.',
    'ta-IN': 'எந்த உதவித்தொகைக்கு ஆவணப் பட்டியல் தேவை? அதன் பெயரைச் சொல்லுங்கள் அல்லது கீழே ஒன்றைத் தட்டவும்.',
    'kn-IN': 'ಯಾವ ವಿದ್ಯಾರ್ಥಿವೇತನಕ್ಕೆ ದಾಖಲೆಗಳ ಪಟ್ಟಿ ಬೇಕು? ಅದರ ಹೆಸರನ್ನು ಹೇಳಿ ಅಥವಾ ಕೆಳಗೆ ಒಂದನ್ನು ಒತ್ತಿ.'
  },
  pickScholarshipForForm: {
    'en-IN': 'Sure! Which scholarship are you applying for? Say the scholarship name or tap it below to start filling the form directly.',
    'hi-IN': 'बिल्कुल! आप किस छात्रवृत्ति के लिए आवेदन कर रहे हैं? सीधे फॉर्म भरने के लिए नाम बोलें या नीचे कार्ड दबाएं।',
    'te-IN': 'తప్పకుండా! మీరు ఏ స్కాలర్‌షిప్ కోసం దరఖాస్తు చేస్తున్నారు? నేరుగా ఫారమ్ నింపడానికి పేరు చెప్పండి లేదా క్రింద నొక్కండి.',
    'ta-IN': 'நிச்சயமாக! நீங்கள் எந்த உதவித்தொகைக்கு விண்ணப்பிக்கிறீர்கள்? நேரடியாகப் படிவத்தை நிரப்ப பெயரைச் சொல்லுங்கள் அல்லது கீழே தட்டவும்.',
    'kn-IN': 'ಖಂಡಿತ! ನೀವು ಯಾವ ವಿದ್ಯಾರ್ಥಿವೇತನಕ್ಕೆ ಅರ್ಜಿ ಸಲ್ಲಿಸುತ್ತಿದ್ದೀರಿ? ನೇರವಾಗಿ ಫಾರ್ಮ್ ಭರ್ತಿ ಮಾಡಲು ಹೆಸರನ್ನು ಹೇಳಿ ಅಥವಾ ಕೆಳಗೆ ಒತ್ತಿ.'
  },
  exploreAllSchemes: {
    'en-IN': 'You have not entered eligibility details yet, so here are all available scholarships. Say a scholarship name or tap one below to explore, or tap Step 1 for eligibility matching.',
    'hi-IN': 'आपने अभी पात्रता की जानकारी नहीं भरी है, इसलिए यहाँ सभी उपलब्ध छात्रवृत्तियाँ हैं। देखने के लिए नाम बोलें या नीचे कार्ड दबाएं।',
    'te-IN': 'మీరు ఇంకా అర్హత వివరాలు ఇవ్వలేదు, కాబట్టి ఇక్కడ అన్ని స్కాలర్‌షిప్‌లు ఉన్నాయి. చూడటానికి పేరు చెప్పండి లేదా క్రింద నొక్కండి.',
    'ta-IN': 'நீங்கள் இன்னும் தகுதி விவரங்களை உள்ளிடவில்லை, எனவே அனைத்து உதவித்தொகைகளும் இங்கே உள்ளன. பார்க்க பெயரைச் சொல்லுங்கள் அல்லது கீழே தட்டவும்.',
    'kn-IN': 'ನೀವು ಇನ್ನೂ ಅರ್ಹತಾ ವಿವರಗಳನ್ನು ನಮೂದಿಸಿಲ್ಲ, ಆದ್ದರಿಂದ ಲಭ್ಯವಿರುವ ಎಲ್ಲಾ ವಿದ್ಯಾರ್ಥಿವೇತನಗಳು ಇಲ್ಲಿವೆ. ನೋಡಲು ಹೆಸರು ಹೇಳಿ ಅಥವಾ ಕೆಳಗೆ ಒತ್ತಿ.'
  },
  formPrompts: {
    fullName: {
      'en-IN': 'Question 1 of 6: Please say your Full Name as written on your Aadhaar card.',
      'hi-IN': 'सवाल 1 / 6: कृपया अपना पूरा नाम बताएं जैसा आधार कार्ड पर लिखा है।',
      'te-IN': 'ప్రశ్న 1 / 6: దయచేసి మీ ఆధార్ కార్డులో ఉన్నట్లుగా మీ పూర్తి పేరు చెప్పండి.',
      'ta-IN': 'கேள்வி 1 / 6: உங்கள் ஆதார் அட்டையில் உள்ளபடி உங்கள் முழுப் பெயரைச் சொல்லுங்கள்.',
      'kn-IN': 'ಪ್ರಶ್ನೆ 1 / 6: ನಿಮ್ಮ ಆಧಾರ್ ಕಾರ್ಡ್‌ನಲ್ಲಿರುವಂತೆ ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ಹೇಳಿ.'
    },
    dob: {
      'en-IN': 'Question 2 of 6: What is your Date of Birth? For example, say 15 August 2006 or 15-08-2006.',
      'hi-IN': 'सवाल 2 / 6: आपकी जन्म तिथि (Date of Birth) क्या है? जैसे बोलें 15 अगस्त 2006 या 15-08-2006।',
      'te-IN': 'ప్రశ్న 2 / 6: మీ పుట్టిన తేదీ ఏమిటి? ఉదాహరణకు 15 ఆగస్టు 2006 లేదా 15-08-2006 అని చెప్పండి.',
      'ta-IN': 'கேள்வி 2 / 6: உங்கள் பிறந்த தேதி என்ன? உதாரணமாக 15 ஆகஸ்ட் 2006 அல்லது 15-08-2006 என்று சொல்லுங்கள்.',
      'kn-IN': 'ಪ್ರಶ್ನೆ 2 / 6: ನಿಮ್ಮ ಹುಟ್ಟಿದ ದಿನಾಂಕ ಯಾವುದು? ಉದಾಹರಣೆಗೆ 15 ಆಗಸ್ಟ್ 2006 ಅಥವಾ 15-08-2006 ಎಂದು ಹೇಳಿ.'
    },
    institution: {
      'en-IN': 'Question 3 of 6: What is your School or College Name?',
      'hi-IN': 'सवाल 3 / 6: आपके स्कूल या कॉलेज का पूरा नाम क्या है?',
      'te-IN': 'ప్రశ్న 3 / 6: మీ స్కూల్ లేదా కాలేజీ పేరు ఏమిటి?',
      'ta-IN': 'கேள்வி 3 / 6: உங்கள் பள்ளி அல்லது கல்லூரியின் பெயர் என்ன?',
      'kn-IN': 'ಪ್ರಶ್ನೆ 3 / 6: ನಿಮ್ಮ ಶಾಲೆ ಅಥವಾ ಕಾಲೇಜಿನ ಹೆಸರು ಏನು?'
    },
    aadhaarLast4: {
      'en-IN': 'Question 4 of 6: Please tell me only the last 4 digits of your Aadhaar number.',
      'hi-IN': 'सवाल 4 / 6: कृपया अपने आधार नंबर के केवल आखिरी 4 अंक बताएं।',
      'te-IN': 'ప్రశ్న 4 / 6: దయచేసి మీ ఆధార్ నంబర్‌లోని చివరి 4 అంకెలు మాత్రమే చెప్పండి.',
      'ta-IN': 'கேள்வி 4 / 6: உங்கள் ஆதார் எண்ணின் கடைசி 4 இலக்கங்களை மட்டும் சொல்லுங்கள்.',
      'kn-IN': 'ಪ್ರಶ್ನೆ 4 / 6: ನಿಮ್ಮ ಆಧಾರ್ ಸಂಖ್ಯೆಯ ಕೊನೆಯ 4 ಅಂಕೆಗಳನ್ನು ಮಾತ್ರ ಹೇಳಿ.'
    },
    bankName: {
      'en-IN': 'Question 5 of 6: What is your Bank Name? For example, State Bank of India or Indian Bank.',
      'hi-IN': 'सवाल 5 / 6: आपके बैंक का नाम क्या है? जैसे स्टेट बैंक ऑफ इंडिया या ग्रामीण बैंक।',
      'te-IN': 'ప్రశ్న 5 / 6: మీ బ్యాంక్ పేరు ఏమిటి? ఉదాహరణకు స్టేట్ బ్యాంక్ ఆఫ్ ఇండియా.',
      'ta-IN': 'கேள்வி 5 / 6: உங்கள் வங்கியின் பெயர் என்ன? உதாரணமாக ஸ்டேட் பாங்க் ஆஃப் இந்தியா.',
      'kn-IN': 'ಪ್ರಶ್ನೆ 5 / 6: ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಹೆಸರು ಏನು? ಉದಾಹರಣೆಗೆ ಸ್ಟೇಟ್ ಬ್ಯಾಂಕ್ ಆಫ್ ಇಂಡಿಯಾ.'
    },
    ifsc: {
      'en-IN': 'Question 6 of 6: Please say your 11-character bank IFSC Code, like SBIN0001234.',
      'hi-IN': 'सवाल 6 / 6: कृपया अपने बैंक का 11 अक्षरों वाला IFSC कोड बताएं, जैसे SBIN0001234।',
      'te-IN': 'ప్రశ్న 6 / 6: దయచేసి మీ 11 అక్షరాల బ్యాంక్ IFSC కోడ్ చెప్పండి, ఉదాహరణకు SBIN0001234.',
      'ta-IN': 'கேள்வி 6 / 6: உங்கள் 11 எழுத்து வங்கி IFSC குறியீட்டைச் சொல்லுங்கள், உதாரணமாக SBIN0001234.',
      'kn-IN': 'ಪ್ರಶ್ನೆ 6 / 6: ದಯವಿಟ್ಟು ನಿಮ್ಮ 11 ಅಕ್ಷರಗಳ ಬ್ಯಾಂಕ್ IFSC ಕೋಡ್ ಹೇಳಿ, ಉದಾಹರಣೆಗೆ SBIN0001234.'
    }
  }
};

// In-memory session store keyed by sessionId
const sessions = new Map();

function normalizeLanguage(lang) {
  return SUPPORTED_LANGUAGES.includes(lang) ? lang : 'en-IN';
}

function createFreshSession(sessionId, language = 'en-IN') {
  return {
    sessionId,
    language: normalizeLanguage(language),
    stage: STAGES.START,
    profile: {
      studentClass: null,
      category: null,
      income: null,
      state: null
    },
    matches: [],
    allEligibleMatches: [],
    sourceFilter: 'all',
    selectedScheme: null,
    formStepIndex: 0,
    editingFieldKey: null,
    awaitingFieldChoice: false,
    formData: {
      fullName: null,
      dob: null,
      institution: null,
      aadhaarLast4: null,
      bankName: null,
      ifsc: null
    },
    lastPrompt: MESSAGES.greeting[normalizeLanguage(language)],
    createdAt: new Date().toISOString()
  };
}

function getOrCreateSession(sessionId, language) {
  const id = sessionId && String(sessionId).trim() ? String(sessionId).trim() : 'default-session';
  if (!sessions.has(id)) {
    sessions.set(id, createFreshSession(id, language));
  } else if (language) {
    sessions.get(id).language = normalizeLanguage(language);
  }
  return sessions.get(id);
}

/**
 * Format rupee numbers nicely for spoken clarity (e.g., 150000 -> "₹1,50,000").
 */
function formatRupees(amount) {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '₹0';
  return '₹' + amount.toLocaleString('en-IN');
}

/**
 * Localize a scholarship scheme and its document checklist for the active language.
 */
function localizeScheme(scheme, lang) {
  if (!scheme) return null;
  const tr = lang !== 'en-IN' && scheme.i18n && scheme.i18n[lang] ? scheme.i18n[lang] : null;
  const localizedDocs = (scheme.documents || []).map((doc) => {
    const dtr = lang !== 'en-IN' && doc.i18n && doc.i18n[lang] ? doc.i18n[lang] : null;
    return {
      name: dtr ? dtr.name : doc.name,
      plainExplanation: dtr ? dtr.plainExplanation : doc.plainExplanation,
      whereToGet: dtr ? dtr.whereToGet : doc.whereToGet
    };
  });

  return {
    id: scheme.id,
    sourceType: scheme.sourceType || 'government',
    provider: (tr && tr.provider) || scheme.provider || '',
    name: tr ? tr.name : scheme.name,
    level: tr ? tr.level : scheme.level,
    benefit: tr ? tr.benefit : scheme.benefit,
    maxIncome: scheme.maxIncome,
    documents: localizedDocs
  };
}

/**
 * Filter all scholarships (government + private CSR) based on student profile.
 * State-specific government schemes rank first, then Central govt, then Bank/Private CSR.
 */
function findMatchingScholarships(profile) {
  const exact = scholarships.filter((scheme) => {
    const stateMatch = scheme.states.includes('ALL') || scheme.states.includes(profile.state);
    const classMatch = scheme.classes.includes(profile.studentClass);
    const categoryMatch = scheme.categories.includes(profile.category);
    const incomeMatch = profile.income <= scheme.maxIncome;
    return stateMatch && classMatch && categoryMatch && incomeMatch;
  });

  function rankWeight(s) {
    if ((s.sourceType || 'government') === 'government') {
      return !s.states.includes('ALL') ? 0 : 1;
    }
    return 2;
  }

  return exact.sort((a, b) => rankWeight(a) - rankWeight(b));
}

/**
 * Build glossary explanation + re-prompt current question without losing progress.
 */
function buildGlossaryReply(session, termKey) {
  const lang = session.language;
  const entry = termKey && glossary[termKey] ? glossary[termKey] : null;

  if (entry) {
    const localizedTerm = (entry.i18nTerm && entry.i18nTerm[lang]) || entry.term;
    const explanation = entry[lang] || entry['en-IN'];
    const prefix = {
      'en-IN': `Here is what ${localizedTerm} means: ${explanation}`,
      'hi-IN': `${localizedTerm} का मतलब यह है: ${explanation}`,
      'te-IN': `${localizedTerm} అంటే ఇది: ${explanation}`,
      'ta-IN': `${localizedTerm} என்றால் என்னவென்றால்: ${explanation}`,
      'kn-IN': `${localizedTerm} ಎಂದರೆ ಇದರ ಅರ್ಥ ಹೀಗಿದೆ: ${explanation}`
    }[lang];
    return {
      glossaryTerm: localizedTerm,
      glossaryText: explanation,
      reply: `${prefix}\n\n${getCurrentStagePrompt(session)}`
    };
  }

  const availableTerms = Object.values(glossary)
    .map((g) => (g.i18nTerm && g.i18nTerm[lang]) || g.term)
    .join(', ');
  const fallback = {
    'en-IN': `I can explain words like ${availableTerms}. Just ask "What does bonafide mean?" anytime.`,
    'hi-IN': `मैं ${availableTerms} जैसे शब्दों का मतलब समझा सकता हूँ। आप कभी भी पूछ सकते हैं "बोनाफाइड का मतलब क्या है?"`,
    'te-IN': `నేను ${availableTerms} వంటి పదాల అర్థం చెప్పగలను. ఎప్పుడైనా "బోనఫైడ్ అంటే ఏమిటి?" అని అడగండి.`,
    'ta-IN': `${availableTerms} போன்ற வார்த்தைகளின் அர்த்தத்தை நான் விளக்க முடியும். எப்போது வேண்டுமானாலும் "போனஃபைட் என்றால் என்ன?" என்று கேளுங்கள்.`,
    'kn-IN': `${availableTerms} ನಂತಹ ಪದಗಳ ಅರ್ಥವನ್ನು ನಾನು ವಿವರಿಸಬಲ್ಲೆ. ಯಾವಾಗ ಬೇಕಾದರೂ "ಬೋನಫೈಡ್ ಎಂದರೇನು?" ಎಂದು ಕೇಳಿ.`
  }[lang];

  return {
    glossaryTerm: null,
    glossaryText: fallback,
    reply: `${fallback}\n\n${getCurrentStagePrompt(session)}`
  };
}

/**
 * Format the list of matching schemes for spoken output.
 */
function formatMatchesPrompt(session) {
  const lang = session.language;
  const govtCount = session.matches.filter((s) => (s.sourceType || 'government') === 'government').length;
  const privateCount = session.matches.filter((s) => s.sourceType === 'private').length;
  const listText = session.matches
    .map((s, idx) => {
      const ls = localizeScheme(s, lang);
      const tag = ls.provider ? ` [${ls.provider}]` : '';
      return `${idx + 1}. ${ls.name}${tag} — ${ls.benefit}`;
    })
    .join('\n');

  if (lang === 'hi-IN') {
    const summaryLine =
      govtCount > 0 && privateCount > 0
        ? `मुझे आपके लिए ${govtCount} सरकारी छात्रवृत्तियाँ और ${privateCount} बैंक/प्राइवेट छात्रवृत्तियाँ मिली हैं`
        : `आपकी जानकारी के आधार पर ${session.matches.length} छात्रवृत्तियाँ मिली हैं`;
    return `${summaryLine}:\n${listText}\n\nकृपया नंबर (जैसे "1"), योजना का नाम बोलकर चुनें, या फ़िल्टर करने के लिए "केवल प्राइवेट" / "केवल सरकारी" बोलें।`;
  }
  if (lang === 'te-IN') {
    const summaryLine =
      govtCount > 0 && privateCount > 0
        ? `మీకు ${govtCount} ప్రభుత్వ స్కాలర్‌షిప్‌లు మరియు ${privateCount} బ్యాంక్/ప్రైవేట్ స్కాలర్‌షిప్‌లు సరిపోయాయి`
        : `మీ వివరాల ఆధారంగా ${session.matches.length} స్కాలర్‌షిప్‌లు సరిపోయాయి`;
    return `${summaryLine}:\n${listText}\n\nదయచేసి నంబర్ ("1"), స్కాలర్‌షిప్ పేరు చెప్పండి, లేదా "ప్రైవేట్ మాత్రమే" / "ప్రభుత్వ మాత్రమే" అని చెప్పి ఫిల్టర్ చేయండి.`;
  }
  if (lang === 'ta-IN') {
    const summaryLine =
      govtCount > 0 && privateCount > 0
        ? `உங்களுக்கு ${govtCount} அரசு உதவித்தொகைகள் மற்றும் ${privateCount} வங்கி/தனியார் உதவித்தொகைகள் பொருந்தியுள்ளன`
        : `உங்கள் தகவலின் அடிப்படையில் ${session.matches.length} உதவித்தொகைகள் பொருந்தியுள்ளன`;
    return `${summaryLine}:\n${listText}\n\nஎண் ("1"), திட்டத்தின் பெயரைச் சொல்லுங்கள், அல்லது "தனியார் மட்டும்" / "அரசு மட்டும்" என்று சொல்லி வடிகட்டலாம்.`;
  }
  if (lang === 'kn-IN') {
    const summaryLine =
      govtCount > 0 && privateCount > 0
        ? `ನಿಮಗಾಗಿ ${govtCount} ಸರ್ಕಾರಿ ವಿದ್ಯಾರ್ಥಿವೇತನಗಳು ಮತ್ತು ${privateCount} ಬ್ಯಾಂಕ್/ಖಾಸಗಿ ವಿದ್ಯಾರ್ಥಿವೇತನಗಳು ಸಿಕ್ಕಿವೆ`
        : `ನಿಮ್ಮ ವಿವರಗಳ ಆಧಾರದ ಮೇಲೆ ${session.matches.length} ವಿದ್ಯಾರ್ಥಿವೇತನಗಳು ಹೊಂದಿಕೆಯಾಗಿವೆ`;
    return `${summaryLine}:\n${listText}\n\nಸಂಖ್ಯೆ ("1"), ಯೋಜನೆಯ ಹೆಸರು ಹೇಳಿ, ಅಥವಾ "ಖಾಸಗಿ ಮಾತ್ರ" / "ಸರ್ಕಾರಿ ಮಾತ್ರ" ಎಂದು ಫಿಲ್ಟರ್ ಮಾಡಿ.`;
  }

  const summaryLine =
    govtCount > 0 && privateCount > 0
      ? `Great news! Based on your details (${session.profile.studentClass}, ${session.profile.category}, ${formatRupees(session.profile.income)}, ${session.profile.state}), I found ${govtCount} Government scholarships and ${privateCount} Bank/Private scholarships you qualify for`
      : `Great news! Based on your details (${session.profile.studentClass}, ${session.profile.category}, ${formatRupees(session.profile.income)}, ${session.profile.state}), I found ${session.matches.length} matching scholarships`;
  return `${summaryLine}:\n${listText}\n\nWhich one would you like to apply for? Say the number (like "1"), the scheme name, or say "only private" / "only government" to filter.`;
}

/**
 * Format required documents and where to get each one in plain language.
 */
function formatDocumentGuidePrompt(session, scheme) {
  const lang = session.language;
  const ls = localizeScheme(scheme, lang);
  const whereLabel = {
    'en-IN': 'Where to get it',
    'hi-IN': 'कहाँ मिलेगा',
    'te-IN': 'ఎక్కడ పొందాలి',
    'ta-IN': 'எங்கே பெறுவது',
    'kn-IN': 'ಎಲ್ಲಿ ಪಡೆಯಬೇಕು'
  }[lang];

  const docsText = ls.documents
    .map((doc, idx) => `${idx + 1}. ${doc.name}: ${doc.plainExplanation} ${whereLabel}: ${doc.whereToGet}`)
    .join('\n');

  const readyQuestion = MESSAGES.askReadyForForm[lang];
  if (lang === 'hi-IN') {
    return `आपने "${ls.name}" चुना है।\nज़रूरी कागजात और वे कहाँ मिलेंगे:\n${docsText}\n\n${readyQuestion}`;
  }
  if (lang === 'te-IN') {
    return `మీరు "${ls.name}" ఎంచుకున్నారు.\nకావాల్సిన పత్రాలు మరియు ఎక్కడ పొందాలో ఇక్కడ ఉంది:\n${docsText}\n\n${readyQuestion}`;
  }
  if (lang === 'ta-IN') {
    return `நீங்கள் "${ls.name}" தேர்ந்தெடுத்துள்ளீர்கள்.\nதேவையான ஆவணங்கள் மற்றும் எங்கே பெறுவது:\n${docsText}\n\n${readyQuestion}`;
  }
  if (lang === 'kn-IN') {
    return `ನೀವು "${ls.name}" ಆಯ್ಕೆ ಮಾಡಿದ್ದೀರಿ.\nಅಗತ್ಯವಿರುವ ದಾಖಲೆಗಳು ಮತ್ತು ಎಲ್ಲಿ ಪಡೆಯಬೇಕು:\n${docsText}\n\n${readyQuestion}`;
  }
  return `You selected "${ls.name}".\nHere are the documents you need and where to get each one:\n${docsText}\n\n${readyQuestion}`;
}

/**
 * Format complete readback of all 6 collected fields for READBACK_CONFIRM.
 */
function formatReadbackPrompt(session) {
  const lang = session.language;
  const d = session.formData;
  const ls = localizeScheme(session.selectedScheme, lang);
  const summaryLines = FORM_FIELDS.map((field, idx) => `${idx + 1}. ${field.label[lang]}: ${d[field.key]}`).join('\n');

  if (lang === 'hi-IN') {
    return `कृपया ${ls.name} के लिए अपनी सभी भरी हुई जानकारी ध्यान से सुनें:\n${summaryLines}\n\nक्या यह सब सही है? पक्का करने के लिए "हाँ" बोलें, या कुछ बदलने के लिए "बदलना है" बोलें।`;
  }
  if (lang === 'te-IN') {
    return `${ls.name} కోసం మీరు నింపిన వివరాలన్నీ ఒకసారి జాగ్రత్తగా వినండి:\n${summaryLines}\n\nఇవన్నీ సరైనవేనా? నిర్ధారించడానికి "అవును" అని చెప్పండి, లేదా మార్చాలంటే "మార్చు" అని చెప్పండి.`;
  }
  if (lang === 'ta-IN') {
    return `${ls.name} திட்டத்திற்காக நீங்கள் நிரப்பிய விவரங்களைக் கவனமாகக் கேளுங்கள்:\n${summaryLines}\n\nஇவை அனைத்தும் சரியானதா? உறுதிப்படுத்த "ஆம்" என்று சொல்லுங்கள், அல்லது மாற்ற "மாற்று" என்று சொல்லுங்கள்.`;
  }
  if (lang === 'kn-IN') {
    return `${ls.name} ಗಾಗಿ ನೀವು ಭರ್ತಿ ಮಾಡಿದ ವಿವರಗಳನ್ನು ಎಚ್ಚರಿಕೆಯಿಂದ ಕೇಳಿ:\n${summaryLines}\n\nಇವೆಲ್ಲವೂ ಸರಿಯಾಗಿವೆಯೇ? ದೃಢೀಕರಿಸಲು "ಹೌದು" ಎಂದು ಹೇಳಿ, ಅಥವಾ ಬದಲಾಯಿಸಲು "ಬದಲಾಯಿಸಿ" ಎಂದು ಹೇಳಿ.`;
  }
  return `Please listen carefully and verify all your filled details for ${ls.name}:\n${summaryLines}\n\nSay "Yes" to confirm and submit, or say "Change" (for example, "Change IFSC" or "Change name") to edit any detail.`;
}

/**
 * Match a user-spoken field target during READBACK_CONFIRM edits.
 */
function detectEditFieldKey(text) {
  const lower = text.toLowerCase();
  if (/\b(?:6|ifsc|code)\b/i.test(lower) || /आईएफएससी|ఐఎఫ్ఎస్|ஐஎஃப்எஸ்சி|ஐஎப்எஸ்சி|ಐಎಫ್‌ಎಸ್‌ಸಿ|ಐಎಫ್ಎಸ್ಸಿ/.test(lower)) return 'ifsc';
  if (/\b(?:5|bank(?:\s*name)?)\b/i.test(lower) || /बैंक|బ్యాంక్|வங்கி|ಬ್ಯಾಂಕ್/.test(lower)) return 'bankName';
  if (/\b(?:4|aadhaar|aadhar|digits)\b/i.test(lower) || /आधार|ఆధార్|ஆதார்|ಆಧಾರ್/.test(lower)) return 'aadhaarLast4';
  if (/\b(?:3|school(?:\s*name)?|college(?:\s*name)?|institution)\b/i.test(lower) || /स्कूल|कॉलेज|స్కూల్|కాలేజీ|பள்ளி|கல்லூரி|ಶಾಲೆ|ಕಾಲೇಜು/.test(lower)) return 'institution';
  if (/\b(?:2|dob|birth|date)\b/i.test(lower) || /जन्म|పుట్టిన|பிறந்த|ಹುಟ್ಟಿದ/.test(lower)) return 'dob';
  if (/\b(?:1|full\s*name|name)\b/i.test(lower) || /नाम|పేరు|பெயர்|ಹೆಸರು/.test(lower)) return 'fullName';
  return null;
}

/**
 * Validate and store a single FORM_FILL field input.
 * Returns { valid: boolean, value?: string, errorPrompt?: string }.
 */
function validateAndExtractField(fieldKey, rawText, lang) {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return { valid: false, errorPrompt: MESSAGES.formPrompts[fieldKey][lang] };
  }

  if (fieldKey === 'aadhaarLast4') {
    const last4 = parseAadhaarLast4(trimmed);
    if (!last4) {
      return {
        valid: false,
        errorPrompt: {
          'en-IN': 'Please tell me exactly 4 digits for the end of your Aadhaar number, for example "4821".',
          'hi-IN': 'कृपया अपने आधार नंबर के केवल आखिरी 4 अंक बताएं, जैसे "4821"।',
          'te-IN': 'దయచేసి మీ ఆధార్ చివరి 4 అంకెలు మాత్రమే చెప్పండి, ఉదాహరణకు "4821".',
          'ta-IN': 'உங்கள் ஆதார் எண்ணின் கடைசி 4 இலக்கங்களை மட்டும் சொல்லுங்கள், உதாரணமாக "4821".',
          'kn-IN': 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಆಧಾರ್ ಸಂಖ್ಯೆಯ ಕೊನೆಯ 4 ಅಂಕೆಗಳನ್ನು ಮಾತ್ರ ಹೇಳಿ, ಉದಾಹರಣೆಗೆ "4821".'
        }[lang]
      };
    }
    return { valid: true, value: last4 };
  }

  if (fieldKey === 'ifsc') {
    const ifsc = parseIfsc(trimmed);
    if (!ifsc) {
      return {
        valid: false,
        errorPrompt: {
          'en-IN': 'That does not look like a valid 11-character IFSC code. It has 4 letters, a zero, and 6 characters, like SBIN0001234. Please try again.',
          'hi-IN': 'यह सही 11 अक्षरों वाला IFSC कोड नहीं लग रहा। उदाहरण के लिए SBIN0001234 जैसा कोड बताएं।',
          'te-IN': 'ఇది సరైన 11 అక్షరాల IFSC కోడ్ లాగా లేదు. ఉదాహరణకు SBIN0001234 లాగా మళ్ళీ చెప్పండి.',
          'ta-IN': 'இது சரியான 11 எழுத்து IFSC குறியீடாகத் தெரியவில்லை. SBIN0001234 போல மீண்டும் சொல்லுங்கள்.',
          'kn-IN': 'ಇದು ಸರಿಯಾದ 11 ಅಕ್ಷರಗಳ IFSC ಕೋಡ್‌ನಂತೆ ಕಾಣುತ್ತಿಲ್ಲ. SBIN0001234 ನಂತೆ ಮತ್ತೆ ಹೇಳಿ.'
        }[lang]
      };
    }
    return { valid: true, value: ifsc };
  }

  if (fieldKey === 'dob') {
    if (trimmed.length < 4 || !/\d/.test(trimmed)) {
      return {
        valid: false,
        errorPrompt: {
          'en-IN': 'Please include the day, month, and year for your Date of Birth, such as "15 August 2006" or "15-08-2006".',
          'hi-IN': 'कृपया जन्म तिथि में दिन, महीना और साल बताएं, जैसे "15 अगस्त 2006" या "15-08-2006"।',
          'te-IN': 'దయచేసి పుట్టిన తేదీలో రోజు, నెల, సంవత్సరం చెప్పండి, ఉదాహరణకు "15 ఆగస్టు 2006" లేదా "15-08-2006".',
          'ta-IN': 'பிறந்த தேதியில் நாள், மாதம் மற்றும் வருடத்தைச் சொல்லுங்கள், உதாரணமாக "15 ஆகஸ்ட் 2006" அல்லது "15-08-2006".',
          'kn-IN': 'ಹುಟ್ಟಿದ ದಿನಾಂಕದಲ್ಲಿ ದಿನ, ತಿಂಗಳು ಮತ್ತು ವರ್ಷವನ್ನು ಹೇಳಿ, ಉದಾಹರಣೆಗೆ "15 ಆಗಸ್ಟ್ 2006" ಅಥವಾ "15-08-2006".'
        }[lang]
      };
    }
    return { valid: true, value: trimmed };
  }

  // fullName, institution, bankName
  if (trimmed.length < 2) {
    return { valid: false, errorPrompt: MESSAGES.formPrompts[fieldKey][lang] };
  }
  return { valid: true, value: trimmed };
}

/**
 * Regenerate the current stage's prompt in the session's active language
 * (used for REPEAT and seamless mid-conversation language switching).
 */
function getCurrentStagePrompt(session) {
  const lang = session.language;
  switch (session.stage) {
    case STAGES.START:
      return `${MESSAGES.greeting[lang]}\n\n${MESSAGES.antiFraud[lang]}`;
    case STAGES.ASK_CLASS:
      return MESSAGES.askClass[lang];
    case STAGES.ASK_CATEGORY:
      return MESSAGES.askCategory[lang];
    case STAGES.ASK_INCOME:
      return MESSAGES.askIncome[lang];
    case STAGES.ASK_STATE:
      return MESSAGES.askState[lang];
    case STAGES.SHOW_MATCHES:
      return formatMatchesPrompt(session);
    case STAGES.PICK_SCHOLARSHIP_FOR_DOCS:
      return MESSAGES.pickScholarshipForDocs[lang];
    case STAGES.PICK_SCHOLARSHIP_FOR_FORM:
      return MESSAGES.pickScholarshipForForm[lang];
    case STAGES.DOCUMENT_GUIDE:
      return session.selectedScheme ? formatDocumentGuidePrompt(session, session.selectedScheme) : MESSAGES.askReadyForForm[lang];
    case STAGES.FORM_FILL: {
      const key = session.editingFieldKey || (FORM_FIELDS[session.formStepIndex] && FORM_FIELDS[session.formStepIndex].key) || 'fullName';
      return MESSAGES.formPrompts[key][lang];
    }
    case STAGES.READBACK_CONFIRM:
      if (session.awaitingFieldChoice) {
        return {
          'en-IN': 'Please say which detail you want to change: 1. Full Name, 2. Date of Birth, 3. School/College, 4. Aadhaar Last 4, 5. Bank Name, or 6. IFSC Code.',
          'hi-IN': 'कृपया बताएं कौन सी जानकारी बदलनी है: 1. पूरा नाम, 2. जन्म तिथि, 3. स्कूल/कॉलेज, 4. आधार के आखिरी 4 अंक, 5. बैंक नाम, या 6. IFSC कोड।',
          'te-IN': 'దయచేసి ఏ వివరాలు మార్చాలో చెప్పండి: 1. పూర్తి పేరు, 2. పుట్టిన తేదీ, 3. స్కూల్/కాలేజీ, 4. ఆధార్ చివరి 4, 5. బ్యాంక్ పేరు, లేదా 6. IFSC కోడ్.',
          'ta-IN': 'எந்த விவரத்தை மாற்ற வேண்டும் என்று சொல்லுங்கள்: 1. முழுப் பெயர், 2. பிறந்த தேதி, 3. பள்ளி/கல்லூரி, 4. ஆதார் கடைசி 4, 5. வங்கிப் பெயர், அல்லது 6. IFSC குறியீடு.',
          'kn-IN': 'ಯಾವ ವಿವರವನ್ನು ಬದಲಾಯಿಸಬೇಕು ಎಂದು ಹೇಳಿ: 1. ಪೂರ್ಣ ಹೆಸರು, 2. ಹುಟ್ಟಿದ ದಿನಾಂಕ, 3. ಶಾಲೆ/ಕಾಲೇಜು, 4. ಆಧಾರ್ ಕೊನೆಯ 4, 5. ಬ್ಯಾಂಕ್ ಹೆಸರು, ಅಥವಾ 6. IFSC ಕೋಡ್.'
        }[lang];
      }
      return formatReadbackPrompt(session);
    case STAGES.CONFIRMED:
      return {
        'en-IN': `Your scholarship summary is already confirmed. ${MESSAGES.antiFraud[lang]} Say "restart" if you want to check another scholarship.`,
        'hi-IN': `आपका आवेदन पहले ही पक्का हो चुका है। ${MESSAGES.antiFraud[lang]} नई जांच के लिए "restart" बोलें।`,
        'te-IN': `మీ దరఖాస్తు ఇప్పటికే నిర్ధారించబడింది. ${MESSAGES.antiFraud[lang]} మరొక స్కాలర్‌షిప్ చూడాలంటే "restart" అని చెప్పండి.`,
        'ta-IN': `உங்கள் உதவித்தொகை விண்ணப்பம் ஏற்கனவே உறுதி செய்யப்பட்டது. ${MESSAGES.antiFraud[lang]} மீண்டும் தொடங்க "மீண்டும் தொடங்கு" என்று சொல்லுங்கள்.`,
        'kn-IN': `ನಿಮ್ಮ ವಿದ್ಯಾರ್ಥಿವೇತನ ಅರ್ಜಿ ಈಗಾಗಲೇ ದೃಢೀಕರಿಸಲ್ಪಟ್ಟಿದೆ. ${MESSAGES.antiFraud[lang]} ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಲು "ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಿ" ಎಂದು ಹೇಳಿ.`
      }[lang];
    default:
      return MESSAGES.greeting[lang];
  }
}

function buildFinalSummary(session) {
  const lang = session.language;
  const ls = localizeScheme(session.selectedScheme, lang);
  return {
    referenceId: session.referenceId,
    submittedAt: session.submittedAt,
    scheme: {
      id: ls.id,
      sourceType: ls.sourceType,
      provider: ls.provider,
      name: ls.name,
      level: ls.level,
      benefit: ls.benefit
    },
    eligibilityProfile: { ...session.profile },
    applicantDetails: { ...session.formData },
    documentChecklist: ls.documents,
    antiFraudWarning: MESSAGES.antiFraud[lang]
  };
}

/**
 * Build standardized response object for API consumers and UI.
 */
function buildResponse(session, replyText, extras = {}) {
  const lang = session.language;
  const currentFieldObj = FORM_FIELDS[session.formStepIndex] || null;
  const localizedMatches = session.matches.map((m, idx) => {
    const lm = localizeScheme(m, lang);
    return {
      optionNumber: idx + 1,
      id: lm.id,
      sourceType: lm.sourceType,
      provider: lm.provider,
      name: lm.name,
      level: lm.level,
      benefit: lm.benefit,
      maxIncome: lm.maxIncome
    };
  });

  const localizedSelected = session.selectedScheme ? localizeScheme(session.selectedScheme, lang) : null;

  const response = {
    sessionId: session.sessionId,
    language: lang,
    stage: session.stage,
    sourceFilter: session.sourceFilter || 'all',
    reply: replyText,
    speechText: replyText.replace(/\n+/g, '. '),
    antiFraudWarning:
      session.stage === STAGES.START || session.stage === STAGES.CONFIRMED || extras.includeWarning
        ? MESSAGES.antiFraud[lang]
        : null,
    profile: { ...session.profile },
    matches: localizedMatches,
    selectedScheme: localizedSelected,
    formProgress: {
      currentFieldIndex: session.formStepIndex,
      totalFields: FORM_FIELDS.length,
      currentField: session.editingFieldKey || (currentFieldObj ? currentFieldObj.key : null),
      fields: { ...session.formData }
    },
    glossaryExplanation: extras.glossaryExplanation || null,
    stepRecap: extras.stepRecap || null,
    triggerWhatsAppShare: Boolean(extras.triggerWhatsAppShare),
    finalSummary: extras.finalSummary || (session.stage === STAGES.CONFIRMED && session.referenceId ? buildFinalSummary(session) : null)
  };
  return response;
}

/**
 * Check if all 4 eligibility profile fields are populated.
 */
function hasCompleteProfile(profile) {
  return Boolean(
    profile &&
      profile.studentClass &&
      profile.category &&
      typeof profile.income === 'number' &&
      profile.state
  );
}

/**
 * Format saved eligibility profile summary in the active language.
 */
function formatEligibilityRecap(profile, lang) {
  const parts = [];
  if (profile.studentClass) parts.push({ 'en-IN': `Class: ${profile.studentClass}`, 'hi-IN': `कक्षा: ${profile.studentClass}`, 'te-IN': `తరగతి: ${profile.studentClass}`, 'ta-IN': `வகுப்பு: ${profile.studentClass}`, 'kn-IN': `ತರಗತಿ: ${profile.studentClass}` }[lang]);
  if (profile.category) parts.push({ 'en-IN': `Category: ${profile.category}`, 'hi-IN': `श्रेणी: ${profile.category}`, 'te-IN': `వర్గం: ${profile.category}`, 'ta-IN': `பிரிவு: ${profile.category}`, 'kn-IN': `ವರ್ಗ: ${profile.category}` }[lang]);
  if (typeof profile.income === 'number') parts.push({ 'en-IN': `Income: ${formatRupees(profile.income)}`, 'hi-IN': `आय: ${formatRupees(profile.income)}`, 'te-IN': `ఆదాయం: ${formatRupees(profile.income)}`, 'ta-IN': `வருமானம்: ${formatRupees(profile.income)}`, 'kn-IN': `ಆದಾಯ: ${formatRupees(profile.income)}` }[lang]);
  if (profile.state) parts.push({ 'en-IN': `State: ${profile.state}`, 'hi-IN': `राज्य: ${profile.state}`, 'te-IN': `రాష్ట్రం: ${profile.state}`, 'ta-IN': `மாநிலம்: ${profile.state}`, 'kn-IN': `ರಾಜ್ಯ: ${profile.state}` }[lang]);
  return parts.join(', ');
}

/**
 * Jump directly to Step 1..5 without wiping saved profile, selectedScheme, or formData.
 */
function jumpToStep(sessionId, targetStep, language = 'en-IN') {
  const session = getOrCreateSession(sessionId, language);
  const lang = session.language;
  const step = Number(targetStep);

  session.editingFieldKey = null;
  session.awaitingFieldChoice = false;

  if (step === 1) {
    const p = session.profile;
    const anyFilled = Boolean(p.studentClass || p.category || typeof p.income === 'number' || p.state);
    const allFilled = hasCompleteProfile(p);

    if (allFilled) {
      session.eligibilityReviewMode = true;
      session.stage = STAGES.ASK_CLASS;
      const savedLine = formatEligibilityRecap(p, lang);
      const reply = {
        'en-IN': `Here are your saved eligibility details: ${savedLine}. Tell me any detail you want to update (like class, category, income, or state), or tap Schemes to see matches.`,
        'hi-IN': `आपकी सहेजी गई पात्रता जानकारी: ${savedLine}। कोई जानकारी बदलने के लिए बोलें (जैसे कक्षा, श्रेणी, आय या राज्य), या योजनाएं देखें।`,
        'te-IN': `మీ సేవ్ చేసిన అర్హత వివరాలు: ${savedLine}. ఏదైనా వివరాలు మార్చాలంటే చెప్పండి (తరగతి, వర్గం, ఆదాయం, రాష్ట్రం), లేదా పథకాలు చూడండి.`,
        'ta-IN': `உங்கள் சேமிக்கப்பட்ட தகுதி விவரங்கள்: ${savedLine}. மாற்ற வேண்டிய விவரத்தைச் சொல்லுங்கள் அல்லது திட்டங்களைப் பார்க்கவும்.`,
        'kn-IN': `ನಿಮ್ಮ ಉಳಿಸಿದ ಅರ್ಹತಾ ವಿವರಗಳು: ${savedLine}. ಬದಲಾಯಿಸಬೇಕಾದ ವಿವರವನ್ನು ಹೇಳಿ ಅಥವಾ ಯೋಜನೆಗಳನ್ನು ನೋಡಿ.`
      }[lang];
      session.lastPrompt = reply;
      return buildResponse(session, reply, {
        stepRecap: { type: 'ELIGIBILITY_SUMMARY', profile: { ...p }, allFilled: true }
      });
    }

    session.eligibilityReviewMode = false;
    let nextStage = STAGES.ASK_CLASS;
    let nextPrompt = MESSAGES.askClass[lang];
    if (p.studentClass && !p.category) {
      nextStage = STAGES.ASK_CATEGORY;
      nextPrompt = MESSAGES.askCategory[lang];
    } else if (p.studentClass && p.category && typeof p.income !== 'number') {
      nextStage = STAGES.ASK_INCOME;
      nextPrompt = MESSAGES.askIncome[lang];
    } else if (p.studentClass && p.category && typeof p.income === 'number' && !p.state) {
      nextStage = STAGES.ASK_STATE;
      nextPrompt = MESSAGES.askState[lang];
    }

    session.stage = nextStage;
    const reply = anyFilled
      ? `${{
          'en-IN': `Saved so far: ${formatEligibilityRecap(p, lang)}.`,
          'hi-IN': `अब तक सहेजा गया: ${formatEligibilityRecap(p, lang)}।`,
          'te-IN': `ఇప్పటివరకు సేవ్ చేసినవి: ${formatEligibilityRecap(p, lang)}.`,
          'ta-IN': `இதுவரை சேமித்தது: ${formatEligibilityRecap(p, lang)}.`,
          'kn-IN': `ಇದುವರೆಗೆ ಉಳಿಸಿದ ವಿವರಗಳು: ${formatEligibilityRecap(p, lang)}.`
        }[lang]}\n\n${nextPrompt}`
      : nextPrompt;
    session.lastPrompt = reply;
    return buildResponse(session, reply, {
      stepRecap: anyFilled ? { type: 'ELIGIBILITY_SUMMARY', profile: { ...p }, allFilled: false } : null
    });
  }

  if (step === 2) {
    session.eligibilityReviewMode = false;
    session.sourceFilter = 'all';
    if (hasCompleteProfile(session.profile)) {
      let matches = findMatchingScholarships(session.profile);
      if (matches.length === 0) {
        matches = scholarships.filter(
          (s) => (s.states.includes('ALL') || s.states.includes(session.profile.state)) && s.classes.includes(session.profile.studentClass)
        );
      }
      session.allEligibleMatches = matches.length > 0 ? matches : scholarships;
      session.matches = session.allEligibleMatches;
      session.stage = STAGES.SHOW_MATCHES;
      const prompt = formatMatchesPrompt(session);
      session.lastPrompt = prompt;
      return buildResponse(session, prompt);
    }

    session.allEligibleMatches = scholarships;
    session.matches = scholarships;
    session.stage = STAGES.SHOW_MATCHES;
    const listText = scholarships
      .map((s, idx) => `${idx + 1}. ${localizeScheme(s, lang).name}`)
      .join('\n');
    const prompt = `${MESSAGES.exploreAllSchemes[lang]}\n${listText}`;
    session.lastPrompt = prompt;
    return buildResponse(session, prompt);
  }

  if (step === 3) {
    session.eligibilityReviewMode = false;
    if (session.selectedScheme) {
      session.stage = STAGES.DOCUMENT_GUIDE;
      const docGuide = formatDocumentGuidePrompt(session, session.selectedScheme);
      session.lastPrompt = docGuide;
      return buildResponse(session, docGuide);
    }

    session.sourceFilter = 'all';
    session.allEligibleMatches = scholarships;
    session.matches = scholarships;
    session.stage = STAGES.PICK_SCHOLARSHIP_FOR_DOCS;
    const prompt = MESSAGES.pickScholarshipForDocs[lang];
    session.lastPrompt = prompt;
    return buildResponse(session, prompt);
  }

  if (step === 4) {
    session.eligibilityReviewMode = false;
    const filledCount = FORM_FIELDS.filter((f) => Boolean(session.formData[f.key])).length;
    const nextUnfilledIdx = FORM_FIELDS.findIndex((f) => !session.formData[f.key]);

    if (session.selectedScheme) {
      session.stage = STAGES.FORM_FILL;
      const schemeName = localizeScheme(session.selectedScheme, lang).name;

      if (nextUnfilledIdx === -1) {
        session.formStepIndex = 0;
        const allDoneMsg = {
          'en-IN': `All 6 form details for ${schemeName} are already saved! Tell me any field to edit (like "Change IFSC"), or tap Confirm to submit.`,
          'hi-IN': `${schemeName} के लिए सभी 6 फॉर्म विवरण पहले से सहेजे गए हैं! बदलने के लिए फील्ड का नाम बोलें या पुष्टि पर जाएं।`,
          'te-IN': `${schemeName} కోసం 6 ఫారమ్ వివరాలు ఇప్పటికే సేవ్ చేయబడ్డాయి! మార్చాలంటే ఫీల్డ్ పేరు చెప్పండి లేదా నిర్ధారణకు వెళ్ళండి.`,
          'ta-IN': `${schemeName} திட்டத்தின் 6 படிவ விவரங்களும் ஏற்கனவே சேமிக்கப்பட்டுள்ளன! மாற்ற வேண்டியதைச் சொல்லுங்கள் அல்லது உறுதிப்படுத்தவும்.`,
          'kn-IN': `${schemeName} ಗಾಗಿ ಎಲ್ಲಾ 6 ಫಾರ್ಮ್ ವಿವರಗಳು ಈಗಾಗಲೇ ಉಳಿಸಲ್ಪಟ್ಟಿವೆ! ಬದಲಾಯಿಸಲು ಫೀಲ್ಡ್ ಹೆಸರು ಹೇಳಿ ಅಥವಾ ದೃಢೀಕರಿಸಿ.`
        }[lang];
        session.lastPrompt = allDoneMsg;
        return buildResponse(session, allDoneMsg, {
          stepRecap: { type: 'FORM_PROGRESS', filledCount, total: FORM_FIELDS.length }
        });
      }

      session.formStepIndex = nextUnfilledIdx;
      const fieldPrompt = MESSAGES.formPrompts[FORM_FIELDS[nextUnfilledIdx].key][lang];
      const reply =
        filledCount > 0
          ? `${{
              'en-IN': `Resuming your form for ${schemeName} (${filledCount} of ${FORM_FIELDS.length} saved).`,
              'hi-IN': `${schemeName} का फॉर्म आगे बढ़ा रहे हैं (${filledCount}/${FORM_FIELDS.length} सहेजे गए)।`,
              'te-IN': `${schemeName} ఫారమ్ కొనసాగిస్తున్నాము (${filledCount}/${FORM_FIELDS.length} సేవ్ అయ్యాయి).`,
              'ta-IN': `${schemeName} படிவத்தைத் தொடர்கிறோம் (${filledCount}/${FORM_FIELDS.length} சேமிக்கப்பட்டது).`,
              'kn-IN': `${schemeName} ಫಾರ್ಮ್ ಮುಂದುವರಿಸಲಾಗುತ್ತಿದೆ (${filledCount}/${FORM_FIELDS.length} ಉಳಿಸಲಾಗಿದೆ).`
            }[lang]}\n\n${fieldPrompt}`
          : fieldPrompt;
      session.lastPrompt = reply;
      return buildResponse(session, reply, {
        stepRecap: filledCount > 0 ? { type: 'FORM_PROGRESS', filledCount, total: FORM_FIELDS.length } : null
      });
    }

    session.sourceFilter = 'all';
    session.allEligibleMatches = scholarships;
    session.matches = scholarships;
    session.stage = STAGES.PICK_SCHOLARSHIP_FOR_FORM;
    const prompt = MESSAGES.pickScholarshipForForm[lang];
    session.lastPrompt = prompt;
    return buildResponse(session, prompt);
  }

  if (step === 5) {
    session.eligibilityReviewMode = false;
    const missingFields = FORM_FIELDS.filter((f) => !session.formData[f.key]);

    if (session.selectedScheme && missingFields.length === 0) {
      if (session.stage === STAGES.CONFIRMED && session.referenceId) {
        const confirmPrompt = getCurrentStagePrompt(session);
        return buildResponse(session, confirmPrompt, { includeWarning: true });
      }
      session.stage = STAGES.READBACK_CONFIRM;
      const readback = formatReadbackPrompt(session);
      session.lastPrompt = readback;
      return buildResponse(session, readback);
    }

    const missingLabels = missingFields.map((f) => f.label[lang]).join(', ');
    if (!session.selectedScheme) {
      session.sourceFilter = 'all';
      session.allEligibleMatches = scholarships;
      session.matches = scholarships;
      session.stage = STAGES.PICK_SCHOLARSHIP_FOR_FORM;
      const msg = {
        'en-IN': `Before we can confirm, we still need a scholarship selection and your form details (${missingLabels}). Which scholarship are you applying for? Say its name or tap one below.`,
        'hi-IN': `पुष्टि करने से पहले, कृपया एक छात्रवृत्ति चुनें और फॉर्म की जानकारी (${missingLabels}) भरें। आप किस छात्रवृत्ति के लिए आवेदन कर रहे हैं?`,
        'te-IN': `నిర్ధారించే ముందు, మీరు స్కాలర్‌షిప్ ఎంచుకొని ఫారమ్ వివరాలు (${missingLabels}) నింపాలి. మీరు ఏ స్కాలర్‌షిప్ కోసం దరఖాస్తు చేస్తున్నారు?`,
        'ta-IN': `உறுதிப்படுத்தும் முன், ஒரு உதவித்தொகையைத் தேர்ந்தெடுத்து படிவ விவரங்களை (${missingLabels}) நிரப்ப வேண்டும். எந்த உதவித்தொகைக்கு விண்ணப்பிக்கிறீர்கள்?`,
        'kn-IN': `ದೃಢೀಕರಿಸುವ ಮೊದಲು, ವಿದ್ಯಾರ್ಥಿವೇತನವನ್ನು ಆಯ್ಕೆಮಾಡಿ ಮತ್ತು ಫಾರ್ಮ್ ವಿವರಗಳನ್ನು (${missingLabels}) ಭರ್ತಿ ಮಾಡಿ. ನೀವು ಯಾವ ವಿದ್ಯಾರ್ಥಿವೇತನಕ್ಕೆ ಅರ್ಜಿ ಸಲ್ಲಿಸುತ್ತಿದ್ದೀರಿ?`
      }[lang];
      session.lastPrompt = msg;
      return buildResponse(session, msg);
    }

    const nextIdx = FORM_FIELDS.findIndex((f) => !session.formData[f.key]);
    session.stage = STAGES.FORM_FILL;
    session.formStepIndex = nextIdx >= 0 ? nextIdx : 0;
    const schemeName = localizeScheme(session.selectedScheme, lang).name;
    const nextPrompt = MESSAGES.formPrompts[FORM_FIELDS[session.formStepIndex].key][lang];
    const msg = {
      'en-IN': `Before confirming for ${schemeName}, we still need: ${missingLabels}.\n\n${nextPrompt}`,
      'hi-IN': `${schemeName} की पुष्टि से पहले, ये जानकारी अभी बाकी है: ${missingLabels}।\n\n${nextPrompt}`,
      'te-IN': `${schemeName} నిర్ధారించే ముందు ఇంకా ఇవి అవసరం: ${missingLabels}.\n\n${nextPrompt}`,
      'ta-IN': `${schemeName} உறுதிப்படுத்தும் முன் இவை தேவை: ${missingLabels}.\n\n${nextPrompt}`,
      'kn-IN': `${schemeName} ದೃಢೀಕರಿಸುವ ಮೊದಲು ಇವು ಅಗತ್ಯವಿದೆ: ${missingLabels}.\n\n${nextPrompt}`
    }[lang];
    session.lastPrompt = msg;
    return buildResponse(session, msg);
  }

  return buildResponse(session, getCurrentStagePrompt(session));
}

/**
 * Process one conversational turn for a given sessionId, message, and language.
 */
function processMessage({ sessionId, message = '', language = 'en-IN' }) {
  const session = getOrCreateSession(sessionId, language);
  const lang = session.language;
  const rawMessage = typeof message === 'string' ? message.trim() : '';
  const intentResult = detectIntent(rawMessage);

  // 1. Global RESTART command resets session cleanly
  if (intentResult.intent === 'RESTART') {
    const fresh = createFreshSession(session.sessionId, lang);
    sessions.set(session.sessionId, fresh);
    const intro = `${MESSAGES.greeting[lang]}\n\n${MESSAGES.antiFraud[lang]}`;
    fresh.lastPrompt = intro;
    return buildResponse(fresh, intro, { includeWarning: true });
  }

  // 2. Global REPEAT command repeats the current question in the active language
  if (intentResult.intent === 'REPEAT') {
    const promptInLang = getCurrentStagePrompt(session);
    session.lastPrompt = promptInLang;
    return buildResponse(session, promptInLang);
  }

  // 3. Global HELP / Glossary explanation at ANY stage without losing progress
  // Note: during scheme picker stages, standalone "Post Matric" selects a scheme unless user asks a meaning question.
  const isPickerStage =
    session.stage === STAGES.SHOW_MATCHES ||
    session.stage === STAGES.PICK_SCHOLARSHIP_FOR_DOCS ||
    session.stage === STAGES.PICK_SCHOLARSHIP_FOR_FORM;
  const hasExplicitHelpAsk =
    /\b(?:what|mean|meaning|explain|help|kya|matlab|enti|ardham|samajh|doubt)\b/i.test(rawMessage) ||
    /(?:क्या|मतलब|अर्थ|समझाओ|मदद|ఏంటి|ఏమిటి|అంటే|అర్థం|వివరించు|సహాయం|என்ன|என்றால்|அர்த்தம்|விளக்கு|ಏನು|ಎಂದರೇನು|ಅರ್ಥ|ವಿವರಿಸಿ|ಸಹಾಯ)/.test(rawMessage);
  if (intentResult.intent === 'HELP' && (!isPickerStage || hasExplicitHelpAsk || !matchScholarship(rawMessage, session.matches.length ? session.matches : scholarships))) {
    const glossaryReply = buildGlossaryReply(session, intentResult.term);
    return buildResponse(session, glossaryReply.reply, {
      glossaryExplanation: {
        term: glossaryReply.glossaryTerm,
        explanation: glossaryReply.glossaryText
      }
    });
  }

  // 4. Global WhatsApp share voice trigger without disturbing form progress
  if (detectWhatsAppShareIntent(rawMessage)) {
    const sharePrompt = {
      'en-IN': 'Opening WhatsApp share preview for you!',
      'hi-IN': 'आपके लिए WhatsApp शेयर प्रीव्यू खोल रहा हूँ!',
      'te-IN': 'మీ కోసం WhatsApp షేర్ ప్రివ్యూ తెరుస్తున్నాము!',
      'ta-IN': 'உங்களுக்காக WhatsApp பகிர்வு முன்னோட்டத்தைத் திறக்கிறேன்!',
      'kn-IN': 'ನಿಮಗಾಗಿ WhatsApp ಹಂಚಿಕೆ ಪೂರ್ವವೀಕ್ಷಣೆಯನ್ನು ತೆರೆಯುತ್ತಿದ್ದೇನೆ!'
    }[lang];
    const reply = `${sharePrompt}\n\n${getCurrentStagePrompt(session)}`;
    return buildResponse(session, reply, { triggerWhatsAppShare: true });
  }

  // 5. Voice step-jump commands (e.g., "go to form", "show documents", "check eligibility")
  const voiceJumpTarget = detectJumpStep(rawMessage);
  if (voiceJumpTarget) {
    return jumpToStep(session.sessionId, voiceJumpTarget, lang);
  }

  // 4. Stage-by-stage state machine
  switch (session.stage) {
    case STAGES.START: {
      const isInitialPing = !rawMessage || /^(?:__init__|init|start|hi|hello|namaste|vanakkam)$/i.test(rawMessage);
      if (isInitialPing) {
        const startText = `${MESSAGES.greeting[lang]}\n\n${MESSAGES.antiFraud[lang]}`;
        session.lastPrompt = startText;
        return buildResponse(session, startText, { includeWarning: true });
      }

      // Check if user wants to apply (or already started giving class info)
      const maybeClass = parseClass(rawMessage);
      if (intentResult.intent === 'APPLY' || intentResult.intent === 'YES' || maybeClass) {
        if (maybeClass) {
          session.profile.studentClass = maybeClass;
          session.stage = STAGES.ASK_CATEGORY;
          const nextPrompt = MESSAGES.askCategory[lang];
          session.lastPrompt = nextPrompt;
          const ack = {
            'en-IN': `Got it — ${maybeClass}.`,
            'hi-IN': `समझ गया — ${maybeClass}।`,
            'te-IN': `అర్థమైంది — ${maybeClass}.`,
            'ta-IN': `புரிந்தது — ${maybeClass}.`,
            'kn-IN': `ಅರ್ಥವಾಯಿತು — ${maybeClass}.`
          }[lang];
          const reply = `${MESSAGES.antiFraud[lang]}\n\n${ack} ${nextPrompt}`;
          return buildResponse(session, reply, { includeWarning: true });
        }
        session.stage = STAGES.ASK_CLASS;
        const nextPrompt = MESSAGES.askClass[lang];
        session.lastPrompt = nextPrompt;
        const reply = `${MESSAGES.antiFraud[lang]}\n\n${nextPrompt}`;
        return buildResponse(session, reply, { includeWarning: true });
      }

      const startPrompt = `${MESSAGES.antiFraud[lang]}\n\n${MESSAGES.greeting[lang]}`;
      session.lastPrompt = startPrompt;
      return buildResponse(session, startPrompt, { includeWarning: true });
    }

    case STAGES.ASK_CLASS: {
      if (session.eligibilityReviewMode) {
        const lower = rawMessage.toLowerCase();
        if (/\b(?:edit|change)\s*(?:class)\b/i.test(lower)) {
          session.eligibilityReviewMode = false;
          session.lastPrompt = MESSAGES.askClass[lang];
          return buildResponse(session, MESSAGES.askClass[lang]);
        }
        if (/\b(?:edit|change)\s*(?:category)\b/i.test(lower)) {
          session.eligibilityReviewMode = false;
          session.stage = STAGES.ASK_CATEGORY;
          session.lastPrompt = MESSAGES.askCategory[lang];
          return buildResponse(session, MESSAGES.askCategory[lang]);
        }
        if (/\b(?:edit|change)\s*(?:income)\b/i.test(lower)) {
          session.eligibilityReviewMode = false;
          session.stage = STAGES.ASK_INCOME;
          session.lastPrompt = MESSAGES.askIncome[lang];
          return buildResponse(session, MESSAGES.askIncome[lang]);
        }
        if (/\b(?:edit|change)\s*(?:state)\b/i.test(lower)) {
          session.eligibilityReviewMode = false;
          session.stage = STAGES.ASK_STATE;
          session.lastPrompt = MESSAGES.askState[lang];
          return buildResponse(session, MESSAGES.askState[lang]);
        }
        if (intentResult.intent === 'YES') {
          return jumpToStep(session.sessionId, 2, lang);
        }
        const maybeClass = parseClass(rawMessage);
        const maybeCategory = parseCategory(rawMessage);
        const maybeIncome = parseIncome(rawMessage);
        const maybeState = parseState(rawMessage);
        if (maybeClass) session.profile.studentClass = maybeClass;
        if (maybeCategory) session.profile.category = maybeCategory;
        if (maybeIncome !== null) session.profile.income = maybeIncome;
        if (maybeState) session.profile.state = maybeState;
        if (maybeClass || maybeCategory || maybeIncome !== null || maybeState) {
          return jumpToStep(session.sessionId, 1, lang);
        }
      }

      const parsedClass = parseClass(rawMessage);
      if (!parsedClass) {
        const reprompt = MESSAGES.repromptClass[lang];
        session.lastPrompt = reprompt;
        return buildResponse(session, reprompt);
      }
      session.profile.studentClass = parsedClass;
      session.stage = STAGES.ASK_CATEGORY;
      const nextPrompt = MESSAGES.askCategory[lang];
      session.lastPrompt = nextPrompt;
      return buildResponse(session, nextPrompt);
    }

    case STAGES.ASK_CATEGORY: {
      const parsedCategory = parseCategory(rawMessage);
      if (!parsedCategory) {
        const reprompt = MESSAGES.repromptCategory[lang];
        session.lastPrompt = reprompt;
        return buildResponse(session, reprompt);
      }
      session.profile.category = parsedCategory;
      session.stage = STAGES.ASK_INCOME;
      const nextPrompt = MESSAGES.askIncome[lang];
      session.lastPrompt = nextPrompt;
      return buildResponse(session, nextPrompt);
    }

    case STAGES.ASK_INCOME: {
      const parsedIncome = parseIncome(rawMessage);
      if (parsedIncome === null) {
        const reprompt = MESSAGES.repromptIncome[lang];
        session.lastPrompt = reprompt;
        return buildResponse(session, reprompt);
      }
      session.profile.income = parsedIncome;
      session.stage = STAGES.ASK_STATE;
      const nextPrompt = MESSAGES.askState[lang];
      session.lastPrompt = nextPrompt;
      return buildResponse(session, nextPrompt);
    }

    case STAGES.ASK_STATE: {
      const parsedState = parseState(rawMessage);
      if (!parsedState) {
        const reprompt = MESSAGES.repromptState[lang];
        session.lastPrompt = reprompt;
        return buildResponse(session, reprompt);
      }
      session.profile.state = parsedState;
      session.sourceFilter = 'all';
      session.matches = findMatchingScholarships(session.profile);
      session.allEligibleMatches = session.matches;

      if (session.matches.length === 0) {
        // Fallback: show closest scholarships matching state/class if exact income/category yielded 0
        const nearMatches = scholarships.filter(
          (s) => (s.states.includes('ALL') || s.states.includes(parsedState)) && s.classes.includes(session.profile.studentClass)
        );
        if (nearMatches.length > 0) {
          session.allEligibleMatches = nearMatches;
          session.matches = nearMatches;
          session.stage = STAGES.SHOW_MATCHES;
          const note = {
            'en-IN': `No exact scheme matched all four criteria (for example due to category or income limit), so here are the closest schemes for ${session.profile.studentClass} in ${parsedState}:\n`,
            'hi-IN': `सभी शर्तों से मेल खाने वाली सटीक योजना नहीं मिली, इसलिए ${parsedState} में ${session.profile.studentClass} के लिए सबसे नजदीकी योजनाएं यहाँ हैं:\n`,
            'te-IN': `మీ అన్ని వివరాలకు ఖచ్చితంగా సరిపోయే పథకం దొరకలేదు, కాబట్టి ${parsedState} లో ${session.profile.studentClass} కోసం దగ్గరగా ఉన్న స్కాలర్‌షిప్‌లు ఇక్కడ ఉన్నాయి:\n`,
            'ta-IN': `அனைத்து நிபந்தனைகளுக்கும் சரியாகப் பொருந்தும் திட்டம் இல்லை, எனவே ${parsedState} மாநிலத்தில் ${session.profile.studentClass} வகுப்பிற்கான அருகிலுள்ள திட்டங்கள் இங்கே:\n`,
            'kn-IN': `ಎಲ್ಲಾ ನಿಯಮಗಳಿಗೆ ನಿಖರವಾಗಿ ಹೊಂದಿಕೆಯಾಗುವ ಯೋಜನೆ ಸಿಗಲಿಲ್ಲ, ಆದ್ದರಿಂದ ${parsedState} ನಲ್ಲಿ ${session.profile.studentClass} ಗಾಗಿ ಹತ್ತಿರದ ಯೋಜನೆಗಳು ಇಲ್ಲಿವೆ:\n`
          }[lang];
          const prompt = note + formatMatchesPrompt(session);
          session.lastPrompt = prompt;
          return buildResponse(session, prompt);
        }

        const noMatchMsg = {
          'en-IN': `I could not find a matching scheme for ${session.profile.studentClass}, ${session.profile.category}, income ${formatRupees(session.profile.income)} in ${parsedState}. Say "restart" to check with different details.`,
          'hi-IN': `आपकी जानकारी (${session.profile.studentClass}, ${session.profile.category}, ${formatRupees(session.profile.income)}, ${parsedState}) के लिए कोई योजना नहीं मिली। फिर से जांचने के लिए "restart" बोलें।`,
          'te-IN': `మీ వివరాలకు (${session.profile.studentClass}, ${session.profile.category}, ${formatRupees(session.profile.income)}, ${parsedState}) సరిపోయే స్కాలర్‌షిప్ దొరకలేదు. మళ్ళీ ప్రయత్నించడానికి "restart" అని చెప్పండి.`,
          'ta-IN': `உங்கள் விவரங்களுக்கு (${session.profile.studentClass}, ${session.profile.category}, ${formatRupees(session.profile.income)}, ${parsedState}) பொருந்தும் திட்டம் இல்லை. மீண்டும் முயற்சிக்க "மீண்டும் தொடங்கு" என்று சொல்லுங்கள்.`,
          'kn-IN': `ನಿಮ್ಮ ವಿವರಗಳಿಗೆ (${session.profile.studentClass}, ${session.profile.category}, ${formatRupees(session.profile.income)}, ${parsedState}) ಹೊಂದಿಕೆಯಾಗುವ ಯೋಜನೆ ಸಿಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಲು "ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಿ" ಎಂದು ಹೇಳಿ.`
        }[lang];
        session.lastPrompt = noMatchMsg;
        return buildResponse(session, noMatchMsg);
      }

      session.stage = STAGES.SHOW_MATCHES;
      const matchesPrompt = formatMatchesPrompt(session);
      session.lastPrompt = matchesPrompt;
      return buildResponse(session, matchesPrompt);
    }

    case STAGES.SHOW_MATCHES:
    case STAGES.PICK_SCHOLARSHIP_FOR_DOCS:
    case STAGES.PICK_SCHOLARSHIP_FOR_FORM: {
      const basePool = session.allEligibleMatches.length ? session.allEligibleMatches : scholarships;
      const requestedFilter = detectSourceFilter(rawMessage);
      if (requestedFilter) {
        const filtered =
          requestedFilter === 'all'
            ? basePool
            : basePool.filter((s) => (s.sourceType || 'government') === requestedFilter);
        if (filtered.length === 0) {
          const emptyMsg = {
            'en-IN': `No ${requestedFilter === 'private' ? 'Bank/Private' : 'Government'} scholarships matched in this list. Showing all ${basePool.length} scholarships instead.`,
            'hi-IN': `इस सूची में कोई ${requestedFilter === 'private' ? 'बैंक/प्राइवेट' : 'सरकारी'} छात्रवृत्ति नहीं है। सभी ${basePool.length} योजनाएं दिखा रहा हूँ।`,
            'te-IN': `ఈ జాబితాలో ${requestedFilter === 'private' ? 'బ్యాంక్/ప్రైవేట్' : 'ప్రభుత్వ'} స్కాలర్‌షిప్‌లు లేవు. మొత్తం ${basePool.length} చూపిస్తున్నాము.`,
            'ta-IN': `இந்தப் பட்டியலில் ${requestedFilter === 'private' ? 'வங்கி/தனியார்' : 'அரசு'} உதவித்தொகைகள் இல்லை. அனைத்து ${basePool.length} திட்டங்களும் காட்டப்படுகின்றன.`,
            'kn-IN': `ಈ ಪಟ್ಟಿಯಲ್ಲಿ ${requestedFilter === 'private' ? 'ಬ್ಯಾಂಕ್/ಖಾಸಗಿ' : 'ಸರ್ಕಾರಿ'} ವಿದ್ಯಾರ್ಥಿವೇತನಗಳು ಇಲ್ಲ. ಎಲ್ಲಾ ${basePool.length} ಯೋಜನೆಗಳನ್ನು ತೋರಿಸಲಾಗುತ್ತಿದೆ.`
          }[lang];
          session.sourceFilter = 'all';
          session.matches = basePool;
          session.lastPrompt = emptyMsg;
          return buildResponse(session, emptyMsg);
        }
        session.sourceFilter = requestedFilter;
        session.matches = filtered;
        const prompt =
          session.stage === STAGES.SHOW_MATCHES
            ? formatMatchesPrompt(session)
            : session.stage === STAGES.PICK_SCHOLARSHIP_FOR_DOCS
              ? MESSAGES.pickScholarshipForDocs[lang]
              : MESSAGES.pickScholarshipForForm[lang];
        session.lastPrompt = prompt;
        return buildResponse(session, prompt);
      }

      const activeList = session.matches.length ? session.matches : basePool;
      const chosen = matchScholarship(rawMessage, activeList);

      if (!chosen) {
        const retryMsg =
          session.stage === STAGES.PICK_SCHOLARSHIP_FOR_DOCS
            ? MESSAGES.pickScholarshipForDocs[lang]
            : session.stage === STAGES.PICK_SCHOLARSHIP_FOR_FORM
              ? MESSAGES.pickScholarshipForForm[lang]
              : {
                  'en-IN': `Please pick a scholarship by saying a number from 1 to ${activeList.length}, or say part of the scholarship name (like "HDFC" or "NMMS").`,
                  'hi-IN': `कृपया 1 से ${activeList.length} के बीच नंबर बोलें या योजना का नाम बताएं (जैसे "HDFC" या "NMMS")।`,
                  'te-IN': `దయచేసి 1 నుండి ${activeList.length} వరకు నంబర్ చెప్పండి లేదా స్కాలర్‌షిప్ పేరు చెప్పండి (ఉదా: "HDFC" లేదా "NMMS").`,
                  'ta-IN': `தயவுசெய்து 1 முதல் ${activeList.length} வரையிலான எண்ணை அல்லது திட்டத்தின் பெயரைச் சொல்லுங்கள் (எ.கா: "HDFC" அல்லது "NMMS").`,
                  'kn-IN': `ದಯವಿಟ್ಟು 1 ರಿಂದ ${activeList.length} ರವರೆಗಿನ ಸಂಖ್ಯೆ ಅಥವಾ ಯೋಜನೆಯ ಹೆಸರನ್ನು ಹೇಳಿ (ಉದಾ: "HDFC" ಅಥವಾ "NMMS").`
                }[lang];
        session.lastPrompt = retryMsg;
        return buildResponse(session, retryMsg);
      }

      session.selectedScheme = chosen;
      if (session.stage === STAGES.PICK_SCHOLARSHIP_FOR_FORM) {
        session.stage = STAGES.FORM_FILL;
        const nextIdx = FORM_FIELDS.findIndex((f) => !session.formData[f.key]);
        session.formStepIndex = nextIdx >= 0 ? nextIdx : 0;
        const fieldPrompt = MESSAGES.formPrompts[FORM_FIELDS[session.formStepIndex].key][lang];
        const schemeName = localizeScheme(chosen, lang).name;
        const ack = {
          'en-IN': `Great! Starting the form for ${schemeName}.`,
          'hi-IN': `बढ़िया! ${schemeName} के लिए फॉर्म शुरू कर रहे हैं।`,
          'te-IN': `బాగుంది! ${schemeName} కోసం ఫారమ్ ప్రారంభిస్తున్నాము.`,
          'ta-IN': `நல்லது! ${schemeName} திட்டத்திற்கான படிவத்தைத் தொடங்குகிறோம்.`,
          'kn-IN': `ಉತ್ತಮ! ${schemeName} ಗಾಗಿ ಫಾರ್ಮ್ ಪ್ರಾರಂಭಿಸಲಾಗುತ್ತಿದೆ.`
        }[lang];
        const reply = `${ack}\n\n${fieldPrompt}`;
        session.lastPrompt = reply;
        return buildResponse(session, reply);
      }

      session.stage = STAGES.DOCUMENT_GUIDE;
      const docGuide = formatDocumentGuidePrompt(session, chosen);
      session.lastPrompt = docGuide;
      return buildResponse(session, docGuide);
    }

    case STAGES.DOCUMENT_GUIDE: {
      if (intentResult.intent === 'YES' || intentResult.intent === 'APPLY') {
        session.stage = STAGES.FORM_FILL;
        const nextIdx = FORM_FIELDS.findIndex((f) => !session.formData[f.key]);
        session.formStepIndex = nextIdx >= 0 ? nextIdx : 0;
        const firstQuestion = MESSAGES.formPrompts[FORM_FIELDS[session.formStepIndex].key][lang];
        session.lastPrompt = firstQuestion;
        return buildResponse(session, firstQuestion);
      }

      if (intentResult.intent === 'NO') {
        const waitMsg = {
          'en-IN': 'No problem! Please gather these documents from your school, Village Secretariat, or bank first. When you are ready, say "Yes" to start filling the form, or say "restart" to check another scheme.',
          'hi-IN': 'कोई बात नहीं! पहले अपने स्कूल, ग्राम सचिवालय या बैंक से ये कागजात इकट्ठा कर लें। जब आप तैयार हों तो फॉर्म भरने के लिए "हाँ" बोलें।',
          'te-IN': 'పర్వాలేదు! ముందుగా మీ స్కూల్, గ్రామ సచివాలయం లేదా బ్యాంకు నుండి ఈ పత్రాలను సిద్ధం చేసుకోండి. మీరు సిద్ధమైనప్పుడు ఫారమ్ నింపడానికి "అవును" అని చెప్పండి.',
          'ta-IN': 'பரவாயில்லை! முதலில் உங்கள் பள்ளி, இ-சேவை மையம் அல்லது வங்கியிலிருந்து இந்த ஆவணங்களைத் தயார் செய்யுங்கள். தயாரானதும் "ஆம்" என்று சொல்லுங்கள்.',
          'kn-IN': 'ಪರವಾಗಿಲ್ಲ! ಮೊದಲು ನಿಮ್ಮ ಶಾಲೆ, ನಾಡಕಚೇರಿ ಅಥವಾ ಬ್ಯಾಂಕಿನಿಂದ ಈ ದಾಖಲೆಗಳನ್ನು ಸಿದ್ಧಪಡಿಸಿಕೊಳ್ಳಿ. ಸಿದ್ಧವಾದಾಗ "ಹೌದು" ಎಂದು ಹೇಳಿ.'
        }[lang];
        session.lastPrompt = waitMsg;
        return buildResponse(session, waitMsg);
      }

      // Check if user asked about one of the document terms directly without saying "what does X mean"
      const term = extractGlossaryTerm(rawMessage);
      if (term) {
        const glossaryReply = buildGlossaryReply(session, term);
        return buildResponse(session, glossaryReply.reply, {
          glossaryExplanation: {
            term: glossaryReply.glossaryTerm,
            explanation: glossaryReply.glossaryText
          }
        });
      }

      session.lastPrompt = MESSAGES.askReadyForForm[lang];
      return buildResponse(session, MESSAGES.askReadyForForm[lang]);
    }

    case STAGES.FORM_FILL: {
      const activeKey = session.editingFieldKey || FORM_FIELDS[session.formStepIndex].key;
      const directEditField = detectEditFieldKey(rawMessage);
      if (
        !session.editingFieldKey &&
        FORM_FIELDS.every((f) => Boolean(session.formData[f.key])) &&
        directEditField
      ) {
        session.editingFieldKey = directEditField;
        const fieldPrompt = MESSAGES.formPrompts[directEditField][lang];
        session.lastPrompt = fieldPrompt;
        return buildResponse(session, fieldPrompt);
      }

      const check = validateAndExtractField(activeKey, rawMessage, lang);

      if (!check.valid) {
        session.lastPrompt = check.errorPrompt;
        return buildResponse(session, check.errorPrompt);
      }

      session.formData[activeKey] = check.value;

      // If we came here from READBACK_CONFIRM to edit a single field, return to READBACK_CONFIRM
      if (session.editingFieldKey) {
        session.editingFieldKey = null;
        if (FORM_FIELDS.every((f) => Boolean(session.formData[f.key]))) {
          session.stage = STAGES.READBACK_CONFIRM;
          const readback = formatReadbackPrompt(session);
          session.lastPrompt = readback;
          return buildResponse(session, readback);
        }
      }

      // Move to next unfilled form field or READBACK_CONFIRM
      const nextUnfilledIdx = FORM_FIELDS.findIndex((f) => !session.formData[f.key]);
      if (nextUnfilledIdx >= 0) {
        session.formStepIndex = nextUnfilledIdx;
        const nextFieldKey = FORM_FIELDS[nextUnfilledIdx].key;
        const nextPrompt = MESSAGES.formPrompts[nextFieldKey][lang];
        session.lastPrompt = nextPrompt;
        return buildResponse(session, nextPrompt);
      }

      session.stage = STAGES.READBACK_CONFIRM;
      const readback = formatReadbackPrompt(session);
      session.lastPrompt = readback;
      return buildResponse(session, readback);
    }

    case STAGES.READBACK_CONFIRM: {
      if (session.awaitingFieldChoice) {
        const chosenKey = detectEditFieldKey(rawMessage);
        if (!chosenKey) {
          const askWhich = {
            'en-IN': 'Please say which detail you want to change: 1. Full Name, 2. Date of Birth, 3. School/College, 4. Aadhaar Last 4, 5. Bank Name, or 6. IFSC Code.',
            'hi-IN': 'कृपया बताएं कौन सी जानकारी बदलनी है: 1. पूरा नाम, 2. जन्म तिथि, 3. स्कूल/कॉलेज, 4. आधार के आखिरी 4 अंक, 5. बैंक नाम, या 6. IFSC कोड।',
            'te-IN': 'దయచేసి ఏ వివరాలు మార్చాలో చెప్పండి: 1. పూర్తి పేరు, 2. పుట్టిన తేదీ, 3. స్కూల్/కాలేజీ, 4. ఆధార్ చివరి 4, 5. బ్యాంక్ పేరు, లేదా 6. IFSC కోడ్.',
            'ta-IN': 'எந்த விவரத்தை மாற்ற வேண்டும் என்று சொல்லுங்கள்: 1. முழுப் பெயர், 2. பிறந்த தேதி, 3. பள்ளி/கல்லூரி, 4. ஆதார் கடைசி 4, 5. வங்கிப் பெயர், அல்லது 6. IFSC குறியீடு.',
            'kn-IN': 'ಯಾವ ವಿವರವನ್ನು ಬದಲಾಯಿಸಬೇಕು ಎಂದು ಹೇಳಿ: 1. ಪೂರ್ಣ ಹೆಸರು, 2. ಹುಟ್ಟಿದ ದಿನಾಂಕ, 3. ಶಾಲೆ/ಕಾಲೇಜು, 4. ಆಧಾರ್ ಕೊನೆಯ 4, 5. ಬ್ಯಾಂಕ್ ಹೆಸರು, ಅಥವಾ 6. IFSC ಕೋಡ್.'
          }[lang];
          session.lastPrompt = askWhich;
          return buildResponse(session, askWhich);
        }
        session.awaitingFieldChoice = false;
        session.editingFieldKey = chosenKey;
        session.stage = STAGES.FORM_FILL;
        const fieldPrompt = MESSAGES.formPrompts[chosenKey][lang];
        session.lastPrompt = fieldPrompt;
        return buildResponse(session, fieldPrompt);
      }

      if (intentResult.intent === 'YES') {
        session.stage = STAGES.CONFIRMED;
        session.referenceId = `GSA-${Date.now().toString(36).toUpperCase().slice(-6)}`;
        session.submittedAt = new Date().toISOString();
        const finalSummary = buildFinalSummary(session);
        const schemeName = finalSummary.scheme.name;

        const confirmText = {
          'en-IN': `Your application summary for ${schemeName} is confirmed! Reference ID: ${session.referenceId}.\n\n${MESSAGES.antiFraud[lang]}\n\nPlease carry your document checklist to your school/college or apply directly on the official government or bank/foundation scholarship portal.`,
          'hi-IN': `${schemeName} के लिए आपका आवेदन विवरण पक्का हो गया है! रेफरेंस आईडी: ${session.referenceId}।\n\n${MESSAGES.antiFraud[lang]}\n\nकृपया अपने जरूरी कागजात स्कूल/कॉलेज या आधिकारिक सरकारी/बैंक पोर्टल पर जमा करें।`,
          'te-IN': `${schemeName} కోసం మీ దరఖాస్తు వివరాలు నిర్ధారించబడ్డాయి! రిఫరెన్స్ ఐడి: ${session.referenceId}.\n\n${MESSAGES.antiFraud[lang]}\n\nదయచేసి మీ డాక్యుమెంట్ చెక్‌లిస్ట్‌తో స్కూల్/కాలేజీ లేదా అధికారిక ప్రభుత్వ/బ్యాంక్ పోర్టల్‌లో దరఖాస్తు చేసుకోండి.`,
          'ta-IN': `${schemeName} திட்டத்திற்கான உங்கள் விண்ணப்பச் சுருக்கம் உறுதி செய்யப்பட்டது! குறிப்பு எண்: ${session.referenceId}.\n\n${MESSAGES.antiFraud[lang]}\n\nஉங்கள் ஆவணப் பட்டியலுடன் பள்ளி/கல்லூரி அல்லது அதிகாரப்பூர்வ அரசு/வங்கி போர்ட்டலில் விண்ணப்பிக்கவும்.`,
          'kn-IN': `${schemeName} ಗಾಗಿ ನಿಮ್ಮ ಅರ್ಜಿ ಸಾರಾಂಶ ದೃಢೀಕರಿಸಲ್ಪಟ್ಟಿದೆ! ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ: ${session.referenceId}.\n\n${MESSAGES.antiFraud[lang]}\n\nನಿಮ್ಮ ದಾಖಲೆಗಳ ಪಟ್ಟಿಯೊಂದಿಗೆ ಶಾಲೆ/ಕಾಲೇಜು ಅಥವಾ ಅಧಿಕೃತ ಸರ್ಕಾರಿ/ಬ್ಯಾಂಕ್ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಸಲ್ಲಿಸಿ.`
        }[lang];

        session.lastPrompt = confirmText;
        return buildResponse(session, confirmText, { includeWarning: true, finalSummary });
      }

      // Check if user wants to change/edit
      const directField = detectEditFieldKey(rawMessage);
      if (intentResult.intent === 'NO' || directField) {
        if (directField) {
          session.editingFieldKey = directField;
          session.stage = STAGES.FORM_FILL;
          const fieldPrompt = MESSAGES.formPrompts[directField][lang];
          session.lastPrompt = fieldPrompt;
          return buildResponse(session, fieldPrompt);
        }

        session.awaitingFieldChoice = true;
        const askField = {
          'en-IN': 'Sure, which detail would you like to change? Say 1 for Full Name, 2 for Date of Birth, 3 for School/College, 4 for Aadhaar Last 4, 5 for Bank Name, or 6 for IFSC Code.',
          'hi-IN': 'ठीक है, आप कौन सी जानकारी बदलना चाहते हैं? बोलें: 1 नाम, 2 जन्म तिथि, 3 स्कूल/कॉलेज, 4 आधार अंक, 5 बैंक नाम, या 6 IFSC कोड।',
          'te-IN': 'సరే, మీరు ఏ వివరాలు మార్చాలనుకుంటున్నారు? 1 పేరు, 2 పుట్టిన తేదీ, 3 స్కూల్/కాలేజీ, 4 ఆధార్ అంకెలు, 5 బ్యాంక్ పేరు, లేదా 6 IFSC కోడ్ అని చెప్పండి.',
          'ta-IN': 'சரி, எந்த விவரத்தை மாற்ற விரும்புகிறீர்கள்? 1 பெயர், 2 பிறந்த தேதி, 3 பள்ளி/கல்லூரி, 4 ஆதார் எண், 5 வங்கிப் பெயர், அல்லது 6 IFSC குறியீடு என்று சொல்லுங்கள்.',
          'kn-IN': 'ಸರಿ, ನೀವು ಯಾವ ವಿವರವನ್ನು ಬದಲಾಯಿಸಲು ಬಯಸುತ್ತೀರಿ? 1 ಹೆಸರು, 2 ಹುಟ್ಟಿದ ದಿನಾಂಕ, 3 ಶಾಲೆ/ಕಾಲೇಜು, 4 ಆಧಾರ್ ಅಂಕೆಗಳು, 5 ಬ್ಯಾಂಕ್ ಹೆಸರು, ಅಥವಾ 6 IFSC ಕೋಡ್ ಎಂದು ಹೇಳಿ.'
        }[lang];
        session.lastPrompt = askField;
        return buildResponse(session, askField);
      }

      const clarifyConfirm = {
        'en-IN': 'Please say "Yes" to confirm your application details, or say "Change" followed by the field you want to edit.',
        'hi-IN': 'कृपया जानकारी पक्की करने के लिए "हाँ" बोलें, या कुछ बदलने के लिए "बदलना है" बोलें।',
        'te-IN': 'వివరాలను నిర్ధారించడానికి "అవును" అని చెప్పండి, లేదా మార్చడానికి "మార్చు" అని చెప్పండి.',
        'ta-IN': 'உறுதிப்படுத்த "ஆம்" என்று சொல்லுங்கள், அல்லது மாற்ற "மாற்று" என்று சொல்லுங்கள்.',
        'kn-IN': 'ದೃಢೀಕರಿಸಲು "ಹೌದು" ಎಂದು ಹೇಳಿ, ಅಥವಾ ಬದಲಾಯಿಸಲು "ಬದಲಾಯಿಸಿ" ಎಂದು ಹೇಳಿ.'
      }[lang];
      session.lastPrompt = clarifyConfirm;
      return buildResponse(session, clarifyConfirm);
    }

    case STAGES.CONFIRMED: {
      const doneMsg = {
        'en-IN': `Your scholarship summary is already confirmed. ${MESSAGES.antiFraud[lang]} Say "restart" if you want to check another scholarship.`,
        'hi-IN': `आपका आवेदन पहले ही पक्का हो चुका है। ${MESSAGES.antiFraud[lang]} नई जांच के लिए "restart" बोलें।`,
        'te-IN': `మీ దరఖాస్తు ఇప్పటికే నిర్ధారించబడింది. ${MESSAGES.antiFraud[lang]} మరొక స్కాలర్‌షిప్ చూడాలంటే "restart" అని చెప్పండి.`,
        'ta-IN': `உங்கள் உதவித்தொகை சுருக்கம் ஏற்கனவே உறுதி செய்யப்பட்டது. ${MESSAGES.antiFraud[lang]} மீண்டும் தொடங்க "மீண்டும் தொடங்கு" என்று சொல்லுங்கள்.`,
        'kn-IN': `ನಿಮ್ಮ ವಿದ್ಯಾರ್ಥಿವೇತನ ಸಾರಾಂಶ ಈಗಾಗಲೇ ದೃಢೀಕರಿಸಲ್ಪಟ್ಟಿದೆ. ${MESSAGES.antiFraud[lang]} ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಲು "ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಿ" ಎಂದು ಹೇಳಿ.`
      }[lang];
      return buildResponse(session, doneMsg, { includeWarning: true });
    }

    default: {
      session.stage = STAGES.START;
      return buildResponse(session, MESSAGES.greeting[lang], { includeWarning: true });
    }
  }
}

module.exports = {
  STAGES,
  FORM_FIELDS,
  SUPPORTED_LANGUAGES,
  processMessage,
  jumpToStep
};
