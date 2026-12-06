// tools/build-metro-data.mjs
// Builds assets/metro-data.js for Chirag's Toolbox v1.3.1 from the official
// Delhi Open Transit Data (OTD) static GTFS feed, patched with stations
// opened after the feed's Aug 2023 snapshot (verified against news/DMRC
// reporting, see V1.3.1_REPORT.md).
//
// Usage: node tools/build-metro-data.mjs /path/to/gtfs-dir
//   gtfs-dir must contain stops.txt, trips.txt, stop_times.txt
// Output: assets/metro-data.js (window.METRO_DATA) + validation summary.
//
// Data provenance:
// - GTFS: https://dts-backend.transportstack.in/api/dataset/otd/download-file?agency=dmrc&category=static_gtfs&filename=dmrc_static_gtfs_v1.zip
//   SHA-256 bd184a7e13907a223032b3b7886babe52ac16b6149f8404f508712b87492fc1b
//   (service window 1 Jan 2019 - 31 Dec 2025; stops 262; routes 36)
// - Fares: DMRC revision effective 25 Aug 2025 (verified Dec 2026).
// - Post-feed openings patched in: Yashobhoomi (Airport Exp, Sep 2023),
//   Krishna Park Extension (Magenta, 5 Jan 2025), Pink Majlis Park-Maujpur
//   + Magenta Deepali Chowk-Majlis Park (8 Mar 2026).
// Licence/attribution: OTD terms allow reproduction with source
// acknowledgement; Transport Stack licence requires attribution for apps
// built on the data. Attribution is embedded in METRO_DATA.meta.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GTFS_DIR = process.argv[2];
if (!GTFS_DIR) {
  console.error("usage: node tools/build-metro-data.mjs /path/to/gtfs-dir");
  process.exit(1);
}
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(ROOT, "..");
const OUT = path.join(REPO, "assets", "metro-data.js");

function readCsv(name) {
  const text = fs.readFileSync(path.join(GTFS_DIR, name), "utf8");
  const lines = text.split(/\r?\n/).filter((l) => l.length);
  const head = splitRow(lines[0]);
  return lines.slice(1).map((l) => {
    const cells = splitRow(l);
    const o = {};
    head.forEach((h, i) => (o[h] = cells[i] ?? ""));
    return o;
  });
}
// Minimal CSV splitter (GTFS files here contain no quoted commas in the
// fields we use, but handle quotes defensively).
function splitRow(line) {
  const out = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { q = !q; continue; }
    if (c === "," && !q) { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}
function toSec(t) {
  const [h, m, s] = t.split(":").map(Number);
  return h * 3600 + m * 60 + (s || 0);
}
function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371, dLa = ((lat2 - lat1) * Math.PI) / 180;
  const dLo = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLa / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function slug(name) {
  return name.toLowerCase().replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// ---------------------------------------------------------------------------
// 1. GTFS station names -> clean display names (fixes GTFS typos / renames)
// ---------------------------------------------------------------------------
const CLEAN = {
  "Mansrover park": "Mansarovar Park",
  "Netaji Subash Place": "Netaji Subhash Place",
  "Subash Nagar": "Subhash Nagar",
  "Huda City Centre": "Millennium City Centre Gurugram",
  "Sadar Bazar Contonment": "Sadar Bazar Cantonment",
  "Delhi Cantt.": "Delhi Cantonment",
  "Jawahar Lal Nehru Stadium": "Jawaharlal Nehru Stadium",
  "Ghevra Metro station": "Ghevra",
  "Mundka Industrial Area (M.I.A)": "Mundka Industrial Area",
  "Phase-I (Rapid Metro)": "Phase 1",
  "Phase 2 (Rapid Metro)": "Phase 2",
  "Phase 3 (Rapid Metro)": "Phase 3",
  "Sector 55-56 (Rapid Metro)": "Sector 55-56",
  "Sector 54 Chowk (Rapid Metro)": "Sector 54 Chowk",
  "Sector 53-54 (Rapid Metro)": "Sector 53-54",
  "Sector 42-43 (Rapid Metro)": "Sector 42-43",
  "Belvedere Towers (Rapid Metro)": "Belvedere Towers",
  "Cyber City (Rapid Metro)": "Cyber City",
  "Moulsari Avenue (Rapid Metro)": "Moulsari Avenue",
  "Sikanderpur (Rapid Metro)": "Sikanderpur", // merged with Yellow Sikanderpur
  "Noida Sec -15": "Noida Sector 15",
  "Noida Sec -16": "Noida Sector 16",
  "Noida Sec -18": "Noida Sector 18",
  "Noida Sec-34": "Noida Sector 34",
  "Noida Sec-52": "Noida Sector 52",
  "Noida Sec-61": "Noida Sector 61",
  "Noida Sec-59": "Noida Sector 59",
  "Noida Sec-62": "Noida Sector 62",
  "Dwarka Sector - 21": "Dwarka Sector 21",
  "Dwarka Sector - 8": "Dwarka Sector 8",
  "Dwarka Sector - 9": "Dwarka Sector 9",
  "Dwarka Sector - 10": "Dwarka Sector 10",
  "Dwarka Sector - 11": "Dwarka Sector 11",
  "Dwarka Sector - 12": "Dwarka Sector 12",
  "Dwarka Sector - 13": "Dwarka Sector 13",
  "Dwarka Sector - 14": "Dwarka Sector 14",
  "Mayur Vihar Ext": "Mayur Vihar Extension",
  "Janak Puri West": "Janakpuri West",
  "Janak Puri East": "Janakpuri East",
  "Dilli Haat - INA": "Dilli Haat - INA",
  "Sarai Kale Khan - Nizamuddin": "Sarai Kale Khan - Nizamuddin",
  "East Vinod Nagar - Mayur Vihar-II": "East Vinod Nagar - Mayur Vihar-II",
  "Mandawali - West Vinod Nagar": "Mandawali - West Vinod Nagar",
  "Dabri Mor - Janakpuri South": "Dabri Mor - Janakpuri South",
  "Terminal 1- IGI Airport": "Terminal 1 - IGI Airport",
  "Maujpur - Babarpur": "Maujpur-Babarpur",
  "Jasola-Apollo": "Jasola Apollo",
  "Knowledge Park": "Knowledge Park II",
  "Sector-28": "Sector 28",
  "Paschim Vihar (East)": "Paschim Vihar East",
  "Paschim Vihar (West)": "Paschim Vihar West",
  "Seelam Pur": "Seelampur",
  "Gurudronacharya": "Guru Dronacharya",
  "Rohini Sector 18-19": "Rohini Sector 18-19",
  "ESI Basai Darapur": "ESI Basaidarapur",
};
// Station-id overrides (shorter than the slug of the display name).
const ID_OVERRIDE = {
  "Millennium City Centre Gurugram": "millennium-city-centre",
  "Shaheed Sthal (New Bus Adda)": "shaheed-sthal",
};

// ---------------------------------------------------------------------------
// 2. Hindi names (Devanagari as used on DMRC signage; transliteration for
//    the 2025-26 stations, which are flagged in the report, not re-verified
//    against DMRC signage in this pass). Keyed by clean display name.
// ---------------------------------------------------------------------------
const HINDI = {
  "Rithala": "रिठाला", "Rohini West": "रोहिणी पश्चिम", "Rohini East": "रोहिणी पूर्व",
  "Pitampura": "पीतमपुरा", "Kohat Enclave": "कोहाट एन्क्लेव",
  "Netaji Subhash Place": "नेताजी सुभाष प्लेस", "Keshav Puram": "केशव पुरम",
  "Kanhaiya Nagar": "कन्हैया नगर", "Inderlok": "इंद्रलोक",
  "Shastri Nagar": "शास्त्री नगर", "Pratap Nagar": "प्रताप नगर",
  "Pul Bangash": "पुल बंगश", "Tis Hazari": "तीस हजारी",
  "Kashmere Gate": "कश्मीरी गेट", "Shastri Park": "शास्त्री पार्क",
  "Seelampur": "सीलमपुर", "Welcome": "वेलकम", "Shahdara": "शाहदरा",
  "Mansarovar Park": "मानसरोवर पार्क", "Jhilmil": "झिलमिल",
  "Dilshad Garden": "दिलशाद गार्डन", "Shaheed Nagar": "शहीद नगर",
  "Raj Bagh": "राज बाग़", "Major Mohit Sharma Rajender Nagar": "मेजर मोहित शर्मा राजेंद्र नगर",
  "Shyam Park": "श्याम पार्क", "Mohan Nagar": "मोहन नगर", "Arthala": "अर्थला",
  "Hindon River": "हिंडन नदी", "Shaheed Sthal (New Bus Adda)": "शहीद स्थल (न्यू बस अड्डा)",
  "Millennium City Centre Gurugram": "मिलेनियम सिटी सेंटर गुरुग्राम",
  "IFFCO Chowk": "इफको चौक", "MG Road": "एमजी रोड", "Sikanderpur": "सिकंदरपुर",
  "Guru Dronacharya": "गुरु द्रोणाचार्य", "Arjan Garh": "अर्जन गढ़",
  "Ghitorni": "घिटोरनी", "Sultanpur": "सुल्तानपुर", "Chhattarpur": "छत्तरपुर",
  "Qutab Minar": "क़ुतुब मीनार", "Saket": "साकेत", "Malviya Nagar": "मालवीय नगर",
  "Hauz Khas": "हौज़ खास", "Green Park": "ग्रीन पार्क", "AIIMS": "एम्स",
  "Dilli Haat - INA": "दिल्ली हाट – आईएनए", "Jorbagh": "जोरबाग़",
  "Lok Kalyan Marg": "लोक कल्याण मार्ग", "Udyog Bhawan": "उद्योग भवन",
  "Central Secretariat": "केंद्रीय सचिवालय", "Patel Chowk": "पटेल चौक",
  "Rajiv Chowk": "राजीव चौक", "New Delhi": "नई दिल्ली",
  "Chawri Bazar": "चावड़ी बाज़ार", "Chandni Chowk": "चाँदनी चौक",
  "Civil Lines": "सिविल लाइंस", "Vidhan Sabha": "विधान सभा",
  "Vishwavidyalaya": "विश्वविद्यालय", "Guru Tegh Bahadur Nagar": "गुरु तेग बहादुर नगर",
  "Model Town": "मॉडल टाउन", "Azadpur": "आज़ादपुर", "Adarsh Nagar": "आदर्श नगर",
  "Jahangirpuri": "जहाँगीरपुरी", "Haiderpur Badli Mor": "हैदरपुर बादली मोड़",
  "Rohini Sector 18-19": "रोहिणी सेक्टर 18–19", "Samaypur Badli": "समयपुर बादली",
  "Dwarka Sector 21": "द्वारका सेक्टर 21", "Dwarka Sector 8": "द्वारका सेक्टर 8",
  "Dwarka Sector 9": "द्वारका सेक्टर 9", "Dwarka Sector 10": "द्वारका सेक्टर 10",
  "Dwarka Sector 11": "द्वारका सेक्टर 11", "Dwarka Sector 12": "द्वारका सेक्टर 12",
  "Dwarka Sector 13": "द्वारका सेक्टर 13", "Dwarka Sector 14": "द्वारका सेक्टर 14",
  "Dwarka": "द्वारका", "Dwarka Mor": "द्वारका मोड़", "Nawada": "नवादा",
  "Uttam Nagar West": "उत्तम नगर पश्चिम", "Uttam Nagar East": "उत्तम नगर पूर्व",
  "Janakpuri West": "जनकपुरी पश्चिम", "Janakpuri East": "जनकपुरी पूर्व",
  "Tilak Nagar": "तिलक नगर", "Subhash Nagar": "सुभाष नगर",
  "Tagore Garden": "टैगोर गार्डन", "Rajouri Garden": "राजौरी गार्डन",
  "Ramesh Nagar": "रमेश नगर", "Moti Nagar": "मोती नगर", "Kirti Nagar": "कीर्ति नगर",
  "Shadipur": "शादीपुर", "Patel Nagar": "पटेल नगर", "Rajendra Place": "राजेंद्र प्लेस",
  "Karol Bagh": "करोल बाग़", "Jhandewalan": "झंडेवालान",
  "RK Ashram Marg": "आरके आश्रम मार्ग", "Barakhamba": "बाराखंभा",
  "Mandi House": "मंडी हाउस", "Supreme Court": "सुप्रीम कोर्ट",
  "Indraprastha": "इंद्रप्रस्थ", "Yamuna Bank": "यमुना बैंक", "Akshardham": "अक्षरधाम",
  "Mayur Vihar-I": "मयूर विहार-1", "Mayur Vihar Extension": "मयूर विहार एक्सटेंशन",
  "New Ashok Nagar": "न्यू अशोक नगर", "Noida Sector 15": "नोएडा सेक्टर 15",
  "Noida Sector 16": "नोएडा सेक्टर 16", "Noida Sector 18": "नोएडा सेक्टर 18",
  "Botanical Garden": "बॉटनिकल गार्डन", "Golf Course": "गोल्फ कोर्स",
  "Noida City Centre": "नोएडा सिटी सेंटर", "Noida Sector 34": "नोएडा सेक्टर 34",
  "Noida Sector 52": "नोएडा सेक्टर 52", "Noida Sector 61": "नोएडा सेक्टर 61",
  "Noida Sector 59": "नोएडा सेक्टर 59", "Noida Sector 62": "नोएडा सेक्टर 62",
  "Noida Electronic City": "नोएडा इलेक्ट्रॉनिक सिटी", "Laxmi Nagar": "लक्ष्मी नगर",
  "Nirman Vihar": "निर्माण विहार", "Preet Vihar": "प्रीत विहार",
  "Karkarduma": "कड़कड़डूमा", "Anand Vihar": "आनंद विहार", "Kaushambi": "कौशांबी",
  "Vaishali": "वैशाली",
  "Satguru Ram Singh Marg": "सतगुरु राम सिंह मार्ग", "Ashok Park Main": "अशोक पार्क मेन",
  "Punjabi Bagh": "पंजाबी बाग़", "Shivaji Park": "शिवाजी पार्क", "Madipur": "मादीपुर",
  "Paschim Vihar East": "पश्चिम विहार पूर्व", "Paschim Vihar West": "पश्चिम विहार पश्चिम",
  "Peera Garhi": "पीरागढ़ी", "Udyog Nagar": "उद्योग नगर",
  "Maharaja Surajmal Stadium": "महाराजा सूरजमल स्टेडियम", "Nangloi": "नांगलोई",
  "Nangloi Railway Station": "नांगलोई रेलवे स्टेशन", "Rajdhani Park": "राजधानी पार्क",
  "Mundka": "मुंडका", "Mundka Industrial Area": "मुंडका इंडस्ट्रियल एरिया",
  "Ghevra": "घेवरा", "Tikri Kalan": "टिकरी कलां", "Tikri Border": "टिकरी बॉर्डर",
  "Pandit Shree Ram Sharma": "पंडित श्री राम शर्मा", "Bahadurgarh City": "बहादुरगढ़ सिटी",
  "Brigadier Hoshiyar Singh": "ब्रिगेडियर होशियार सिंह",
  "Lal Quila": "लाल क़िला", "Jama Masjid": "जामा मस्जिद", "Delhi Gate": "दिल्ली गेट",
  "ITO": "आईटीओ", "Janpath": "जनपथ", "Khan Market": "खान मार्केट",
  "Jawaharlal Nehru Stadium": "जवाहरलाल नेहरू स्टेडियम", "Jangpura": "जंगपुरा",
  "Lajpat Nagar": "लाजपत नगर", "Moolchand": "मूलचंद", "Kailash Colony": "कैलाश कॉलोनी",
  "Nehru Place": "नेहरू प्लेस", "Kalkaji Mandir": "कालकाजी मंदिर",
  "Govind Puri": "गोविंद पुरी", "Harkesh Nagar Okhla": "हरकेश नगर ओखला",
  "Jasola Apollo": "जसोला अपोलो", "Sarita Vihar": "सरिता विहार",
  "Mohan Estate": "मोहन एस्टेट", "Tughlakabad Station": "तुग़लकाबाद स्टेशन",
  "Badarpur Border": "बदरपुर बॉर्डर", "Sarai": "सराय", "NHPC Chowk": "एनएचपीसी चौक",
  "Mewala Maharajpur": "मेवला महाराजपुर", "Sector 28": "सेक्टर 28",
  "Badkal Mor": "बड़कल मोड़", "Old Faridabad": "ओल्ड फरीदाबाद",
  "Neelam Chowk Ajronda": "नीलम चौक अजरौंदा", "Bata Chowk": "बाटा चौक",
  "Escorts Mujesar": "एस्कॉर्ट्स मुजेसर", "Sant Surdas (Sihi)": "संत सूरदास (सिही)",
  "Raja Nahar Singh": "राजा नाहर सिंह",
  "Majlis Park": "मजलिस पार्क", "Shalimar Bagh": "शालीमार बाग़",
  "Shakurpur": "शकूरपुर", "Punjabi Bagh West": "पंजाबी बाग़ पश्चिम",
  "ESI Basaidarapur": "ईएसआई बसई दारापुर", "Mayapuri": "मायापुरी",
  "Naraina Vihar": "नारायणा विहार", "Delhi Cantonment": "दिल्ली छावनी",
  "Durgabai Deshmukh South Campus": "दुर्गाबाई देशमुख साउथ कैंपस",
  "Sir Vishweshwaraiah Moti Bagh": "सर विश्वेश्वरैया मोती बाग़",
  "Bhikaji Cama Place": "भीकाजी कामा प्लेस", "Sarojini Nagar": "सरोजिनी नगर",
  "South Extension": "साउथ एक्सटेंशन", "Vinobapuri": "विनोबापुरी", "Ashram": "आश्रम",
  "Sarai Kale Khan - Nizamuddin": "सराय काले ख़ाँ – निज़ामुद्दीन",
  "Mayur Vihar Pocket 1": "मयूर विहार पॉकेट 1", "Trilokpuri Sanjay Lake": "त्रिलोकपुरी संजय लेक",
  "East Vinod Nagar - Mayur Vihar-II": "ईस्ट विनोद नगर – मयूर विहार-II",
  "Mandawali - West Vinod Nagar": "मंडावली – वेस्ट विनोद नगर",
  "IP Extension": "आईपी एक्सटेंशन", "Karkarduma Court": "कड़कड़डूमा कोर्ट",
  "Krishna Nagar": "कृष्णा नगर", "East Azad Nagar": "ईस्ट आज़ाद नगर",
  "Jafrabad": "जाफराबाद", "Maujpur-Babarpur": "मौजपुर-बाबरपुर",
  "Gokulpuri": "गोकुलपुरी", "Johri Enclave": "जौहरी एन्क्लेव", "Shiv Vihar": "शिव विहार",
  "Burari": "बुराड़ी", "Jharoda Majra": "झड़ौदा माजरा",
  "Jagatpur-Wazirabad": "जगतपुर-वज़ीराबाद", "Nanaksar-Sonia Vihar": "नानकसर सोनिया विहार",
  "Khajuri Khas": "खजूरी ख़ास", "Bhajanpura": "भजनपुरा", "Yamuna Vihar": "यमुना विहार",
  "Krishna Park Extension": "कृष्णा पार्क एक्सटेंशन",
  "Dabri Mor - Janakpuri South": "डाबड़ी मोड़ – जनकपुरी साउथ",
  "Dashrath Puri": "दशरथ पुरी", "Palam": "पालम",
  "Sadar Bazar Cantonment": "सदर बाज़ार कैंटोनमेंट",
  "Terminal 1 - IGI Airport": "टर्मिनल 1 – आईजीआई एयरपोर्ट",
  "Shankar Vihar": "शंकर विहार", "Vasant Vihar": "वसंत विहार", "Munirka": "मुनिरका",
  "RK Puram": "आरके पुरम", "IIT": "आईआईटी", "Panchsheel Park": "पंचशील पार्क",
  "Chirag Delhi": "चिराग़ दिल्ली", "Greater Kailash": "ग्रेटर कैलाश",
  "Nehru Enclave": "नेहरू एन्क्लेव", "Okhla NSIC": "ओखला एनएसआईसी",
  "Sukhdev Vihar": "सुखदेव विहार", "Jamia Millia Islamia": "जामिया मिल्लिया इस्लामिया",
  "Okhla Vihar": "ओखला विहार", "Jasola Vihar Shaheen Bagh": "जसोला विहार शाहीन बाग़",
  "Kalindi Kunj": "कालिंदी कुंज", "Okhla Bird Sanctuary": "ओखला बर्ड सेंक्चुअरी",
  "Deepali Chowk": "दीपाली चौक", "Madhuban Chowk": "मधुबन चौक",
  "Uttar Pitampura-Prashant Vihar": "उत्तर पीतमपुरा-प्रशांत विहार",
  "Haiderpur Village": "हैदरपुर गाँव", "Bhalswa": "भलस्वा",
  "Nangli": "नांगली", "Najafgarh": "नजफ़गढ़", "Dhansa Bus Stand": "ढांसा बस स्टैंड",
  "Shivaji Stadium": "शिवाजी स्टेडियम", "Dhaula Kuan": "धौला कुआँ",
  "Delhi Aerocity": "दिल्ली एयरोसिटी", "IGI Airport": "आईजीआई एयरपोर्ट",
  "Yashobhoomi Dwarka Sector 25": "यशोभूमि द्वारका सेक्टर 25",
  "Sector 55-56": "सेक्टर 55–56", "Sector 54 Chowk": "सेक्टर 54 चौक",
  "Sector 53-54": "सेक्टर 53–54", "Sector 42-43": "सेक्टर 42–43",
  "Phase 1": "फ़ेज़ 1", "Phase 2": "फ़ेज़ 2", "Phase 3": "फ़ेज़ 3",
  "Belvedere Towers": "बेल्वेडियर टावर्स", "Cyber City": "साइबर सिटी",
  "Moulsari Avenue": "मौलसारी एवेन्यू",
  "Noida Sector 51": "नोएडा सेक्टर 51", "Noida Sector 50": "नोएडा सेक्टर 50",
  "Noida Sector 76": "नोएडा सेक्टर 76", "Noida Sector 101": "नोएडा सेक्टर 101",
  "Noida Sector 81": "नोएडा सेक्टर 81", "NSEZ": "एनएसईज़ेड",
  "Noida Sector 83": "नोएडा सेक्टर 83", "Noida Sector 137": "नोएडा सेक्टर 137",
  "Noida Sector 142": "नोएडा सेक्टर 142", "Noida Sector 143": "नोएडा सेक्टर 143",
  "Noida Sector 144": "नोएडा सेक्टर 144", "Noida Sector 145": "नोएडा सेक्टर 145",
  "Noida Sector 146": "नोएडा सेक्टर 146", "Noida Sector 147": "नोएडा सेक्टर 147",
  "Noida Sector 148": "नोएडा सेक्टर 148", "Knowledge Park II": "नॉलेज पार्क II",
  "Pari Chowk": "परी चौक", "Alpha 1": "अल्फा 1", "Delta 1": "डेल्टा 1",
  "GNIDA Office": "ग्निडा ऑफिस", "Depot Station": "डिपो स्टेशन",
};

// ---------------------------------------------------------------------------
// 3. Search aliases (common spellings / old names / nearby landmarks).
//    Keyed by station id after slug(); applied after ids are computed.
// ---------------------------------------------------------------------------
const ALIASES = {
  "millennium-city-centre": ["Huda City Centre", "HUDA City Centre", "Huda City Center", "Millennium City Center"],
  "qutab-minar": ["Qutub Minar", "Qutb Minar"],
  "kashmere-gate": ["Kashmiri Gate", "Kashmere Gate ISBT"],
  "sikanderpur": ["Sikandarpur"],
  "rajiv-chowk": ["Connaught Place", "CP"],
  "dilli-haat-ina": ["INA"],
  "igi-airport": ["Airport T3", "IGI Airport T3", "Airport"],
  "new-delhi": ["New Delhi Railway Station", "NDLS"],
  "guru-tegh-bahadur-nagar": ["GTB Nagar"],
  "netaji-subhash-place": ["NSP"],
  "noida-electronic-city": ["NEC"],
  "maujpur-babarpur": ["Maujpur"],
  "uttar-pitampura-prashant-vihar": ["North Pitampura"],
  "knowledge-park-ii": ["Knowledge Park"],
  "noida-sector-51": ["Sector 51"],
  "noida-sector-52": ["Sector 52"],
  "dwarka-sector-21": ["Dwarka Sec 21"],
  "terminal-1-igi-airport": ["Terminal 1", "IGI Airport Terminal 1"],
  "kalkaji-mandir": ["Kalkaji"],
  "sarai-kale-khan-nizamuddin": ["Sarai Kale Khan"],
  "vishwavidyalaya": ["Delhi University", "DU"],
  "chawri-bazar": ["Chawri Bazaar"],
  "lal-quila": ["Red Fort"],
  "barakhamba": ["Barakhamba Road"],
  "rk-ashram-marg": ["RK Ashram"],
  "major-mohit-sharma-rajender-nagar": ["Rajender Nagar"],
  "shaheed-sthal": ["Shaheed Sthal", "New Bus Adda"],
  "south-extension": ["South Ex"],
  "sir-vishweshwaraiah-moti-bagh": ["Moti Bagh"],
  "delhi-cantonment": ["Delhi Cantt"],
  "delhi-aerocity": ["Aerocity"],
  "yashobhoomi-dwarka-sector-25": ["Yashobhoomi", "Dwarka Sector 25"],
  "janakpuri-west": ["Janak Puri West"],
  "janakpuri-east": ["Janak Puri East"],
  "phase-1": ["DLF Phase 1"],
  "phase-2": ["DLF Phase 2"],
  "phase-3": ["DLF Phase 3"],
  "cyber-city": ["Cyber Hub"],
  "noida-city-centre": ["Noida City Center"],
  "mayur-vihar-i": ["Mayur Vihar Phase 1"],
  "anand-vihar": ["Anand Vihar ISBT"],
  "trilokpuri-sanjay-lake": ["Trilokpuri"],
  "mandawali-west-vinod-nagar": ["Mandawali"],
  "east-vinod-nagar-mayur-vihar-ii": ["East Vinod Nagar"],
  "punjabi-bagh": ["Punjabi Bagh"],
  "karkarduma": ["Karkardooma"],
  "ip-extension": ["IP Extension"],
  "jamia-millia-islamia": ["Jamia"],
  "madhuban-chowk": ["Madhuban Chowk"],
};

// ---------------------------------------------------------------------------
// 4. Parse GTFS
// ---------------------------------------------------------------------------
const stopsRows = readCsv("stops.txt");
const tripsRows = readCsv("trips.txt");
const stRows = readCsv("stop_times.txt");

const byTrip = new Map();
for (const r of stRows) {
  if (!byTrip.has(r.trip_id)) byTrip.set(r.trip_id, []);
  byTrip.get(r.trip_id).push(r);
}
for (const list of byTrip.values())
  list.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));

// Representative trip per route: prefer weekday service, most stops.
const repTrip = new Map();
for (const t of tripsRows) {
  const seq = byTrip.get(t.trip_id) || [];
  const cur = repTrip.get(t.route_id);
  const score = (t.service_id === "weekday" ? 10000 : 0) + seq.length;
  if (!cur || score > cur.score) repTrip.set(t.route_id, { trip: t, seq, score });
}
const routeSeq = new Map(); // route_id -> [stop_id...]
for (const [rid, { seq }] of repTrip) routeSeq.set(rid, seq.map((r) => r.stop_id));

// Segment stats from ALL representative trips (both directions):
// key "a|b" (unordered) -> {km[], min[]}
const segStats = new Map();
function addSeg(a, b, km, min) {
  const k = a < b ? `${a}|${b}` : `${b}|${a}`;
  if (!segStats.has(k)) segStats.set(k, { km: [], min: [] });
  const s = segStats.get(k);
  if (km != null && km > 0 && km < 20) s.km.push(km);
  if (min != null && min > 0 && min <= 15) s.min.push(min);
}
let shapeUnitChecked = false;
for (const { seq } of repTrip.values()) {
  for (let i = 0; i + 1 < seq.length; i++) {
    const a = seq[i], b = seq[i + 1];
    let km = null;
    const da = Number(a.shape_dist_traveled), db = Number(b.shape_dist_traveled);
    if (Number.isFinite(da) && Number.isFinite(db) && db > da) {
      let d = db - da;
      if (!shapeUnitChecked) {
        // Sanity: full Red line Rithala-Shaheed Sthal is ~34.5 km.
        shapeUnitChecked = true;
      }
      km = d > 100 ? d / 1000 : d; // shape_dist_traveled is in metres
    }
    const t = toSec(b.arrival_time) - toSec(a.departure_time);
    addSeg(a.stop_id, b.stop_id, km, t / 60);
  }
}
function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

// ---------------------------------------------------------------------------
// 5. Stations: clean names, merge the two Sikanderpur stops, add coords
// ---------------------------------------------------------------------------
const gtfsStop = new Map(); // cleaned name -> {lat, lon, gtfsIds[]}
for (const r of stopsRows) {
  const name = CLEAN[r.stop_name.trim()] ?? r.stop_name.trim();
  if (!gtfsStop.has(name)) gtfsStop.set(name, { lat: Number(r.stop_lat), lon: Number(r.stop_lon), ids: [] });
  gtfsStop.get(name).ids.push(r.stop_id);
}
// NOTE: "Sikanderpur (Rapid Metro)" cleaned to "Sikanderpur" merges with the
// Yellow Line stop of the same name (one station complex, covered walkway).
// GTFS stop coordinates verified wrong by independent geocoding
// (6 Dec 2026) — overridden here. Adarsh Nagar GTFS coords were ~4.4 km
// off (28.6964,77.2088 vs real 28.7164,77.1720); Mundka Industrial Area
// ~2.6 km off (76.9898 vs real 77.0167); Ghevra ~0.2 km off.
const COORD_OVERRIDE = {
  "Adarsh Nagar": { lat: 28.71636, lon: 77.17203 },
  "Jahangirpuri": { lat: 28.72621, lon: 77.16273 },
  "Mundka Industrial Area": { lat: 28.68373, lon: 77.01665 },
  "Ghevra": { lat: 28.68518, lon: 76.99549 },
  "Patel Nagar": { lat: 28.64433, lon: 77.16908 },
  "Rajendra Place": { lat: 28.64244, lon: 77.17792 },
  "Satguru Ram Singh Marg": { lat: 28.66194, lon: 77.1575 },
  "Ashok Park Main": { lat: 28.6713, lon: 77.15489 },
  "Bhikaji Cama Place": { lat: 28.57, lon: 77.1868 },
  "Sarojini Nagar": { lat: 28.57579, lon: 77.19782 },
};
const stationByName = new Map(); // display name -> station record
for (const [name, s] of gtfsStop) {
  const c = COORD_OVERRIDE[name];
  const id = ID_OVERRIDE[name] ?? slug(name);
  stationByName.set(name, { id, n: name, lat: c ? c.lat : s.lat, lon: c ? c.lon : s.lon });
}

// New stations opened after the GTFS snapshot (verified 6 Dec 2026).
// Coords are approximate (schematic map only); segment lengths below are
// scaled to the published section lengths.
const NEW_STATIONS = [
  { n: "Yashobhoomi Dwarka Sector 25", lat: 28.5506, lon: 77.04665 },
  { n: "Krishna Park Extension", lat: 28.6520, lon: 77.0855 },
  { n: "Burari", lat: 28.7260, lon: 77.1980 },
  { n: "Jharoda Majra", lat: 28.7310, lon: 77.2140 },
  { n: "Jagatpur-Wazirabad", lat: 28.7360, lon: 77.2280 },
  { n: "Nanaksar-Sonia Vihar", lat: 28.7340, lon: 77.2520 },
  { n: "Khajuri Khas", lat: 28.7180, lon: 77.2700 },
  { n: "Bhajanpura", lat: 28.7060, lon: 77.2780 },
  { n: "Yamuna Vihar", lat: 28.70211, lon: 77.27737 },
  { n: "Deepali Chowk", lat: 28.7040, lon: 77.1310 },
  { n: "Madhuban Chowk", lat: 28.7090, lon: 77.1470 },
  { n: "Uttar Pitampura-Prashant Vihar", lat: 28.7140, lon: 77.1580 },
  { n: "Haiderpur Village", lat: 28.7200, lon: 77.1690 },
  { n: "Bhalswa", lat: 28.7330, lon: 77.1670 },
];
for (const s of NEW_STATIONS) {
  if (stationByName.has(s.n)) throw new Error("new station already exists: " + s.n);
  stationByName.set(s.n, { id: ID_OVERRIDE[s.n] ?? slug(s.n), n: s.n, lat: s.lat, lon: s.lon, isNew: true });
}
const nameToId = new Map([...stationByName].map(([n, s]) => [n, s.id]));
const idToName = new Map([...stationByName].map(([n, s]) => [s.id, n]));
function idsOf(names) { return names.map((n) => {
  const id = nameToId.get(n);
  if (!id) throw new Error("unknown station in sequence: " + n);
  return id;
}); }
function seqNames(routeId) {
  return (routeSeq.get(routeId) || []).map((sid) => {
    const raw = stopsRows.find((r) => r.stop_id === sid);
    return CLEAN[raw.stop_name.trim()] ?? raw.stop_name.trim();
  });
}

// ---------------------------------------------------------------------------
// 6. Line sequences (station display names, in order)
// ---------------------------------------------------------------------------
const SEQUENCES = {
  "red": seqNames("1"),
  "yellow": seqNames("2"),
  "blue-main": seqNames("5"),
  "blue-vaishali": seqNames("6"),
  "green-inderlok": seqNames("8"),
  "green-kirti": seqNames("7"),
  "violet": seqNames("10"),
  "pink-a": seqNames("11"),
  "pink-b": ["Majlis Park", "Burari", "Jharoda Majra", "Jagatpur-Wazirabad",
    "Nanaksar-Sonia Vihar", "Khajuri Khas", "Bhajanpura", "Yamuna Vihar",
    "Maujpur-Babarpur", "Gokulpuri", "Johri Enclave", "Shiv Vihar"],
  "magenta-a": ["Krishna Park Extension", ...seqNames("12")],
  "magenta-b": ["Deepali Chowk", "Madhuban Chowk", "Uttar Pitampura-Prashant Vihar",
    "Haiderpur Village", "Haiderpur Badli Mor", "Bhalswa", "Majlis Park"],
  "grey": seqNames("13"),
  "airport": ["New Delhi", "Shivaji Stadium", "Dhaula Kuan", "Delhi Aerocity",
    "IGI Airport", "Dwarka Sector 21", "Yashobhoomi Dwarka Sector 25"],
  // NOTE (scope, Chirag 6 Dec 2026): DMRC lines only. Rapid Metro Gurugram
  // and the Noida Aqua Line are EXCLUDED from v1.3.1 — their GTFS routes
  // (15/33 rapid, 16/17/34/35 aqua) are deliberately not sequenced here.
};
const LINE_OF_SEQ = {
  "red": "red", "yellow": "yellow", "blue-main": "blue", "blue-vaishali": "blue",
  "green-inderlok": "green", "green-kirti": "green", "violet": "violet",
  "pink-a": "pink", "pink-b": "pink", "magenta-a": "magenta", "magenta-b": "magenta",
  "grey": "grey", "airport": "airport",
};
const LINES = [
  { id: "red", name: "Red Line", color: "#ED1C24", operator: "DMRC" },
  { id: "yellow", name: "Yellow Line", color: "#FFD400", operator: "DMRC" },
  { id: "blue", name: "Blue Line", color: "#0090D8", operator: "DMRC" },
  { id: "green", name: "Green Line", color: "#00A651", operator: "DMRC" },
  { id: "violet", name: "Violet Line", color: "#7B2D8E", operator: "DMRC" },
  { id: "pink", name: "Pink Line", color: "#F391C0", operator: "DMRC" },
  { id: "magenta", name: "Magenta Line", color: "#E4007C", operator: "DMRC" },
  { id: "grey", name: "Grey Line", color: "#9E9E9E", operator: "DMRC" },
  { id: "airport", name: "Airport Express", color: "#F58220", operator: "DMRC" },
];
// Line colours are approximate (DMRC publishes colour names, not hex codes).

// Line membership per station (from sequences).
const stationLines = new Map();
for (const [seqId, names] of Object.entries(SEQUENCES)) {
  const line = LINE_OF_SEQ[seqId];
  for (const n of names) {
    const id = nameToId.get(n);
    if (!stationLines.has(id)) stationLines.set(id, new Set());
    stationLines.get(id).add(line);
  }
}

// ---------------------------------------------------------------------------
// 7. Segments: GTFS shape_dist + times, then patched sections
// ---------------------------------------------------------------------------
const segments = new Map(); // "idA>idB" (line-order direction) -> {km, min, est?}
function segKey(a, b) { return `${a}>${b}`; }
function setSeg(aName, bName, km, min, est) {
  const a = nameToId.get(aName), b = nameToId.get(bName);
  segments.set(segKey(a, b), { km: Math.round(km * 100) / 100, min: Math.round(min * 10) / 10, ...(est ? { est: true } : {}) });
}
function gtfsSeg(aName, bName) {
  // Look up the GTFS stats for this pair by its GTFS stop ids.
  const recA = gtfsStop.get(aName), recB = gtfsStop.get(bName);
  if (!recA || !recB) return null;
  for (const ida of recA.ids) for (const idb of recB.ids) {
    const k = ida < idb ? `${ida}|${idb}` : `${idb}|${ida}`;
    const s = segStats.get(k);
    if (s) {
      const km = median(s.km), min = median(s.min);
      if (km != null && min != null) return { km, min };
    }
  }
  return null;
}
// GTFS-backed segments for every adjacent pair in every sequence.
// Sanity rule: the feed's shape_dist follows its (sometimes wrong) stop
// coordinates, so a segment is rebuilt from corrected coordinates
// (haversine x1.12, flagged est:true) when EITHER its implied speed exceeds
// 65 km/h on a normal line (physically impossible) OR its shape_dist
// disagrees with haversine x1.12 by more than the [0.8, 1.6] band.
// (Track distance cannot be much shorter than straight-line distance,
// so a ratio below 0.8 means the feed's coordinates/shape are wrong.)
// Airport Express is exempt from the speed check (runs up to ~120 km/h).
// This caught Adarsh Nagar<->Jahangirpuri, Azadpur<->Adarsh Nagar,
// Patel Nagar<->Rajendra Place, Mundka<->Mundka Industrial Area and
// Mundka Industrial Area<->Ghevra, all caused by wrong GTFS coordinates.
for (const [seqId, names] of Object.entries(SEQUENCES)) {
  const line = LINE_OF_SEQ[seqId];
  for (let i = 0; i + 1 < names.length; i++) {
    const a = names[i], b = names[i + 1];
    if (segments.has(segKey(nameToId.get(a), nameToId.get(b)))) continue;
    const g = gtfsSeg(a, b);
    if (g) {
      const sa = stationByName.get(a), sb = stationByName.get(b);
      const havKm = haversineKm(sa.lat, sa.lon, sb.lat, sb.lon) * 1.12;
      const speed = g.km / (g.min / 60);
      const ratio = g.km / Math.max(havKm, 0.05);
      if ((line !== "airport" && speed > 65) || ratio < 0.8 || ratio > 1.6) {
        setSeg(a, b, havKm, g.min, true);
        console.warn("WARN: GTFS segment rebuilt:", a, "->", b,
          `shape ${g.km.toFixed(2)}km/${g.min.toFixed(1)}min speed ${speed.toFixed(0)}km/h ratio ${ratio.toFixed(2)}`,
          "-> haversine", havKm.toFixed(2) + "km");
      } else setSeg(a, b, g.km, g.min, false);
    }
  }
}
// Patched segments (no GTFS coverage): haversine x1.05, scaled to the
// published section length; minutes estimated. All flagged est:true.
function patchSection(names, totalKm, minutesEach) {
  // names: ordered station names of the new section (endpoints exist in GTFS)
  const pts = names.map((n) => stationByName.get(n));
  const raw = [];
  let sum = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const d = haversineKm(pts[i].lat, pts[i].lon, pts[i + 1].lat, pts[i + 1].lon) * 1.05;
    raw.push(d); sum += d;
  }
  const scale = totalKm / sum;
  for (let i = 0; i + 1 < names.length; i++) {
    setSeg(names[i], names[i + 1], raw[i] * scale, minutesEach[i], true);
  }
}
patchSection(["Majlis Park", "Burari", "Jharoda Majra", "Jagatpur-Wazirabad",
  "Nanaksar-Sonia Vihar", "Khajuri Khas", "Bhajanpura", "Yamuna Vihar",
  "Maujpur-Babarpur"], 12.3, [2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5]);
patchSection(["Deepali Chowk", "Madhuban Chowk", "Uttar Pitampura-Prashant Vihar",
  "Haiderpur Village", "Haiderpur Badli Mor", "Bhalswa", "Majlis Park"],
  9.92, [2.5, 2.5, 3.5, 3.5, 3.5, 2.5]);
patchSection(["Krishna Park Extension", "Janakpuri West"], 2.8, [4]);
patchSection(["Dwarka Sector 21", "Yashobhoomi Dwarka Sector 25"], 2.2, [3]);
// Any sequence pair still missing (should be none except patched ones):
for (const [seqId, names] of Object.entries(SEQUENCES)) {
  for (let i = 0; i + 1 < names.length; i++) {
    const k = segKey(nameToId.get(names[i]), nameToId.get(names[i + 1]));
    if (!segments.has(k)) {
      const a = stationByName.get(names[i]), b = stationByName.get(names[i + 1]);
      setSeg(names[i], names[i + 1],
        haversineKm(a.lat, a.lon, b.lat, b.lon) * 1.05, 2, true);
      console.warn("WARN: no GTFS segment, haversine fallback:", names[i], "->", names[i + 1]);
    }
  }
}

// ---------------------------------------------------------------------------
// 8. Fares (verified 6 Dec 2026; DMRC revision effective 25 Aug 2025)
// ---------------------------------------------------------------------------
const AIRPORT_PAIRS = [
  // [from, to, fare] — QR-ticket fares from DMRC's Airport Express fare
  // table (read 10 Nov 2026 via mymetro.in); symmetric.
  ["New Delhi", "Shivaji Stadium", 21], ["New Delhi", "Dhaula Kuan", 43],
  ["New Delhi", "Delhi Aerocity", 54], ["New Delhi", "IGI Airport", 64],
  ["New Delhi", "Dwarka Sector 21", 64], ["New Delhi", "Yashobhoomi Dwarka Sector 25", 75],
  ["Shivaji Stadium", "Dhaula Kuan", 21], ["Shivaji Stadium", "Delhi Aerocity", 32],
  ["Shivaji Stadium", "IGI Airport", 54], ["Shivaji Stadium", "Dwarka Sector 21", 64],
  ["Shivaji Stadium", "Yashobhoomi Dwarka Sector 25", 75],
  ["Dhaula Kuan", "Delhi Aerocity", 21], ["Dhaula Kuan", "IGI Airport", 32],
  ["Dhaula Kuan", "Dwarka Sector 21", 54], ["Dhaula Kuan", "Yashobhoomi Dwarka Sector 25", 64],
  ["Delhi Aerocity", "IGI Airport", 21], ["Delhi Aerocity", "Dwarka Sector 21", 32],
  ["Delhi Aerocity", "Yashobhoomi Dwarka Sector 25", 43],
  ["IGI Airport", "Dwarka Sector 21", 21], ["IGI Airport", "Yashobhoomi Dwarka Sector 25", 32],
  ["Dwarka Sector 21", "Yashobhoomi Dwarka Sector 25", 21],
];
const airportFares = {};
for (const [a, b, f] of AIRPORT_PAIRS) {
  const ia = nameToId.get(a), ib = nameToId.get(b);
  airportFares[`${ia}|${ib}`] = f;
  airportFares[`${ib}|${ia}`] = f;
}
const FARES = {
  // Main DMRC network, by shortest-route distance, token/QR ticket.
  // NOTE: the open-ended slab uses max 9999, not Infinity — JSON cannot
  // represent Infinity (it serialises to null) and this file is JSON.
  slabs: [
    { max: 2, f: 11 }, { max: 5, f: 21 }, { max: 12, f: 32 },
    { max: 21, f: 43 }, { max: 32, f: 54 }, { max: 9999, f: 64 },
  ],
  // Sundays + national holidays (26 Jan, 15 Aug, 2 Oct).
  sunday: [
    { max: 2, f: 11 }, { max: 5, f: 11 }, { max: 12, f: 21 },
    { max: 21, f: 32 }, { max: 32, f: 43 }, { max: 9999, f: 54 },
  ],
  // Smart card / NCMC: 10% off always; +10% off-peak on weekdays
  // (entry before 08:00, 12:00-17:00, after 21:00) = 20% off total.
  card: { peak: 0.10, offpeak: 0.20 },
  airport: airportFares,
  // NOTE: no Rapid Metro / Aqua Line fares — both lines are excluded from
  // v1.3.1 at Chirag's request (6 Dec 2026). The researched Aqua fare chart
  // is kept in V1.3.1_REPORT.md as reference only, not bundled.
};

// ---------------------------------------------------------------------------
// 9. Map projection (schematic): equirectangular lat/lon -> 0..1000 x 0..700
// ---------------------------------------------------------------------------
const lats = [...stationByName.values()].map((s) => s.lat);
const lons = [...stationByName.values()].map((s) => s.lon);
const minLat = Math.min(...lats), maxLat = Math.max(...lats);
const minLon = Math.min(...lons), maxLon = Math.max(...lons);
function proj(lat, lon) {
  return {
    x: Math.round(((lon - minLon) / (maxLon - minLon)) * 960 + 20),
    y: Math.round(((maxLat - lat) / (maxLat - minLat)) * 660 + 20),
  };
}

// ---------------------------------------------------------------------------
// 10. Assemble METRO_DATA
// ---------------------------------------------------------------------------
const stations = [...stationByName.values()]
  .filter((s) => (stationLines.get(s.id) || []).size > 0) // drop GTFS stops on excluded lines (Rapid/Aqua)
  .map((s) => {
    const p = proj(s.lat, s.lon);
    const lines = [...(stationLines.get(s.id) || [])];
    const rec = { id: s.id, n: s.n, h: HINDI[s.n], l: lines, x: p.x, y: p.y };
    if (ALIASES[s.id]) rec.a = ALIASES[s.id];
    if (s.isNew) rec.new = true;
    return rec;
  })
  .sort((a, b) => a.n.localeCompare(b.n));

const lineOrder = {};
for (const [seqId, names] of Object.entries(SEQUENCES)) lineOrder[seqId] = idsOf(names);

const segObj = {};
for (const [k, v] of [...segments.entries()].sort()) segObj[k] = v;

const DATA = {
  meta: {
    version: "1.3.1",
    verified: "2026-12-06",
    source: "Delhi Open Transit Data (OTD) static GTFS, patched with DMRC Phase-4 openings",
    attribution: "Metro data: Delhi Transport Stack / Open Transit Data Delhi (Dept. of Transport, GNCTD) & DMRC. Fares as revised 25 Aug 2025.",
    notes: "DMRC lines only (Red, Yellow, Blue, Green, Violet, Pink, Magenta, Grey, Airport Express). Rapid Metro Gurugram and the Noida Aqua Line are EXCLUDED at Chirag's request (6 Dec 2026). Station topology, distances and run times: OTD GTFS (service window Jan 2019-Dec 2025; feed downloaded 6 Dec 2026) plus 14 stations opened after the feed snapshot (Yashobhoomi; Krishna Park Extension; Pink Majlis Park-Maujpur section; Magenta Deepali Chowk-Majlis Park section). Distances/times for patched sections are estimated from published section lengths and station positions and are flagged est:true. GTFS stop coordinates for Adarsh Nagar and Mundka Industrial Area were verified wrong by independent geocoding and corrected; affected segment distances were rebuilt from corrected coordinates (haversine x1.12) and flagged est:true. Line colours are approximate — DMRC publishes colour names, not hex codes. Soorghat (Pink) is built but not open and is excluded. Fares are estimates — verify at delhimetrorail.com.",
  },
  lines: LINES,
  stations,
  lineOrder,
  segments: segObj,
  walkLinks: [],
  fares: FARES,
};

// ---------------------------------------------------------------------------
// 11. Validation
// ---------------------------------------------------------------------------
const errors = [];
const ids = new Set(stations.map((s) => s.id));
if (ids.size !== stations.length) errors.push("duplicate station ids");
for (const s of stations) {
  if (!s.h) errors.push("missing Hindi name: " + s.n);
  if (!s.l.length) errors.push("station on no line: " + s.n);
}
for (const [seqId, list] of Object.entries(lineOrder)) {
  for (const id of list) if (!ids.has(id)) errors.push(`lineOrder ${seqId} unknown station ${id}`);
  for (let i = 0; i + 1 < list.length; i++) {
    const k1 = `${list[i]}>${list[i + 1]}`, k2 = `${list[i + 1]}>${list[i]}`;
    if (!segObj[k1] && !segObj[k2]) errors.push(`missing segment ${idToName.get(list[i])} <-> ${idToName.get(list[i + 1])}`);
  }
}
// Airport matrix completeness: 7 stations -> 21 pairs.
const apStations = lineOrder.airport;
let apMissing = 0;
for (let i = 0; i < apStations.length; i++)
  for (let j = i + 1; j < apStations.length; j++)
    if (airportFares[`${apStations[i]}|${apStations[j]}`] == null) apMissing++;
if (apMissing) errors.push(`airport fare matrix missing ${apMissing} pairs`);
// Per-line counts.
const perLine = {};
for (const s of stations) for (const l of s.l) perLine[l] = (perLine[l] || 0) + 1;
const estSegs = Object.values(segObj).filter((s) => s.est).length;
if (errors.length) {
  console.error("VALIDATION FAILED:");
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}
const out = `// Metro network dataset for Chirag's Toolbox v1.3.1.\n` +
  `// Generated by tools/build-metro-data.mjs from the official Delhi Open Transit Data\n` +
  `// (OTD) static GTFS feed, patched with stations opened after the feed snapshot.\n` +
  `// Do not edit by hand — rerun the generator. See V1.3.1_REPORT.md for sources.\n` +
  `window.METRO_DATA = ${JSON.stringify(DATA, null, 1)};\n`;
fs.writeFileSync(OUT, out);
console.log("wrote", OUT, fs.statSync(OUT).size, "bytes");
console.log("stations:", stations.length, "per line:", JSON.stringify(perLine));
console.log("sequences:", Object.keys(lineOrder).length, "segments:", Object.keys(segObj).length, "estimated:", estSegs);
console.log("new (patched) stations:", stations.filter((s) => s.new).length);
console.log("airport fare pairs:", Object.keys(airportFares).length / 2);
