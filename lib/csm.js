'use strict';
/**
 * Client Satisfaction Measurement (CSM), following the ARTA form: CC1-CC3, SQD0-SQD8, 5-point agreement scale + N/A.
 * Answers are stored as 5 = Strongly agree ... 1 = Strongly disagree, 0 = N/A.
 * Score of one dimension = (Strongly agree + Agree) / (all answers - N/A). Overall = the same over SQD1 to SQD8.
 */
const { db } = require('./db');

const CC = [
  { key: 'cc1', en: "Which of these describes you and the Citizen's Charter (CC)?", tl: "Alin dito ang totoo sa iyo tungkol sa Citizen's Charter (CC)?", options: [
    [1, "I know what a CC is and I saw this office's CC.", 'Alam ko ang CC at nakita ko ang CC ng opisinang ito.'],
    [2, "I know what a CC is but I did not see this office's CC.", 'Alam ko ang CC pero hindi ko nakita ang CC ng opisinang ito.'],
    [3, "I learned of the CC only when I saw this office's CC.", 'Nalaman ko lang ang CC nang makita ko ang CC ng opisinang ito.'],
    [4, 'I do not know what a CC is and I did not see one here.', 'Hindi ko alam ang CC at wala akong nakita rito.']] },
  { key: 'cc2', en: "Was this office's CC easy to see?", tl: 'Madali bang makita ang CC ng opisinang ito?', options: [
    [1, 'Easy to see', 'Madaling makita'], [2, 'Somewhat easy to see', 'Medyo madaling makita'], [3, 'Difficult to see', 'Mahirap makita'], [4, 'Not visible at all', 'Hindi makita'], [5, 'N/A', 'N/A']] },
  { key: 'cc3', en: 'How much did the CC help you in your transaction?', tl: 'Gaano nakatulong ang CC sa iyong transaksyon?', options: [
    [1, 'Helped very much', 'Malaking tulong'], [2, 'Somewhat helped', 'Medyo nakatulong'], [3, 'Did not help', 'Hindi nakatulong'], [4, 'N/A', 'N/A']] }
];
const SQD = [
  ['sqd0', 'Overall satisfaction', 'I am satisfied with the service that I availed.', 'Nasiyahan ako sa serbisyong natanggap ko.'],
  ['sqd1', 'Responsiveness', 'I spent a reasonable amount of time for my transaction.', 'Makatwiran ang oras na ginugol ko sa transaksyon.'],
  ['sqd2', 'Reliability', "The office followed the transaction's requirements and steps.", 'Sinunod ng opisina ang mga kailangan at hakbang ng transaksyon.'],
  ['sqd3', 'Access and facilities', 'The steps I needed to do, including payment, were easy and simple.', 'Madali at simple ang mga hakbang, pati ang pagbabayad.'],
  ['sqd4', 'Communication', 'I easily found information about my transaction.', 'Madali akong nakakuha ng impormasyon tungkol sa transaksyon ko.'],
  ['sqd5', 'Costs', 'I paid a reasonable amount of fees. Choose N/A if it was free.', 'Makatwiran ang binayaran ko. Piliin ang N/A kung libre.'],
  ['sqd6', 'Integrity', 'The office was fair to everyone, or "walang palakasan".', 'Patas ang opisina sa lahat, "walang palakasan".'],
  ['sqd7', 'Assurance', 'The staff treated me courteously and helped me when I asked.', 'Magalang ang mga kawani at tumulong nang ako ay nagtanong.'],
  ['sqd8', 'Outcome', 'I got what I needed, or the reason for denial was explained well.', 'Nakuha ko ang kailangan ko, o naipaliwanag nang maayos kung bakit hindi.']
];
const SCALE = [[5, 'Strongly agree', 'Lubos na sumasang-ayon'], [4, 'Agree', 'Sumasang-ayon'], [3, 'Neither agree nor disagree', 'Walang kinikilingan'], [2, 'Disagree', 'Hindi sumasang-ayon'], [1, 'Strongly disagree', 'Lubos na hindi sumasang-ayon'], [0, 'N/A', 'N/A']];
const CSM_CLIENT = [['citizen', 'Citizen', 'Mamamayan'], ['business', 'Business', 'Negosyo'], ['government', 'Government (employee or another agency)', 'Gobyerno (empleyado o ibang ahensya)']];
const REGIONS = ['Region IV-A (CALABARZON)', 'NCR', 'CAR', 'Region I', 'Region II', 'Region III', 'MIMAROPA', 'Region V', 'Region VI', 'Region VII', 'Region VIII', 'Region IX', 'Region X', 'Region XI', 'Region XII', 'Region XIII (Caraga)', 'NIR', 'BARMM'];

const rating = (pct) => (pct == null ? '' : pct >= 95 ? 'Outstanding' : pct >= 90 ? 'Very Satisfactory' : pct >= 80 ? 'Satisfactory' : pct >= 60 ? 'Fair' : 'Poor');
const pctOf = (c) => { const valid = c[1] + c[2] + c[3] + c[4] + c[5]; return valid ? ((c[4] + c[5]) / valid) * 100 : null; };
const blank = () => ({ 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });

function summary(from, to) {
  const rows = db.prepare(`SELECT f.*, s.name_en AS service FROM feedback f JOIN services s ON s.id = f.service_id WHERE f.day BETWEEN ? AND ? ORDER BY f.id DESC`).all(from, to);
  const dims = SQD.map(([key, name, en]) => ({ key, name, en, counts: blank() }));
  const overall = blank(), services = new Map(), clients = { citizen: 0, business: 0, government: 0 }, sex = { Male: 0, Female: 0, '': 0 };
  const cc = CC.map((q) => ({ key: q.key, en: q.en, options: q.options.map(([v, en]) => ({ v, en, n: 0 })) }));
  for (const r of rows) {
    clients[r.client_type] = (clients[r.client_type] || 0) + 1;
    sex[r.sex] = (sex[r.sex] || 0) + 1;
    cc.forEach((q) => { const o = q.options.find((x) => x.v === r[q.key]); if (o) o.n++; });
    if (!services.has(r.service)) services.set(r.service, { service: r.service, n: 0, counts: blank() });
    const sv = services.get(r.service); sv.n++;
    dims.forEach((d, i) => { d.counts[r[d.key]]++; if (i > 0) { overall[r[d.key]]++; sv.counts[r[d.key]]++; } });
  }
  dims.forEach((d) => { d.pct = pctOf(d.counts); d.rating = rating(d.pct); });
  const pct = pctOf(overall);
  return {
    from, to, responses: rows.length, overall: pct, rating: rating(pct), dims, cc, clients, sex,
    services: [...services.values()].map((s) => ({ service: s.service, n: s.n, pct: pctOf(s.counts), rating: rating(pctOf(s.counts)) })).sort((a, b) => b.n - a.n),
    comments: rows.filter((r) => r.suggestion).slice(0, 200).map((r) => ({ day: r.day, service: r.service, text: r.suggestion, email: r.email }))
  };
}
module.exports = { CC, SQD, SCALE, CSM_CLIENT, REGIONS, summary, rating };
