'use strict';
/**
 * Starting lists. Sections and services can be changed later in Settings.
 * Services follow the Provincial Office external services in the DAR Citizen's Charter handbook (2024, 1st edition).
 * The section assigned to each service is a starting guess for the office to confirm.
 */
const SECTIONS = [
  ['P', 'Public Assistance'],
  ['T', 'Land Tenure Improvement Division'],
  ['L', 'Legal Division'],
  ['B', 'Program Beneficiaries Development Division'],
  ['S', 'Support to Operations Division']
];
// [section, English, Filipino, can be filed as a trackable request]
const SERVICES = [
  ['P', 'Questions or complaints', 'Tanong o reklamo', 1],
  ['T', 'EP/CLOA records and information', 'Rekord at impormasyon ng EP/CLOA', 1],
  ['L', 'DAR Clearance', 'DAR Clearance para sa lupa', 1],
  ['L', 'Legal assistance and representation', 'Tulong at representasyong legal', 1],
  ['L', 'Dialogue or mediation', 'Dayalogo o pamamagitan', 1],
  ['L', 'Certification of case status (pending or no pending case)', 'Sertipikasyon kung may nakabinbing kaso o wala', 1],
  ['L', 'Certification on motion for reconsideration or appeal', 'Sertipikasyon sa motion for reconsideration o apela', 1],
  ['L', 'Entry of judgment', 'Entry of judgment', 1],
  ['L', 'Certified copies of case documents or transcripts', 'Sertipikadong kopya ng dokumento ng kaso o transcript', 1],
  ['S', 'Certified true copy of orders and documents', 'Sertipikadong kopya ng order at dokumento', 1],
  ['S', 'Certified true copy of DAR issuances', 'Sertipikadong kopya ng mga issuance ng DAR', 1],
  ['P', 'Data and information request', 'Paghingi ng datos at impormasyon', 1],
  ['B', 'Credit and livelihood assistance for ARBs', 'Pautang at tulong-pangkabuhayan para sa ARB', 1],
  ['B', 'Training for ARB organizations', 'Pagsasanay para sa samahan ng ARB', 1],
  ['S', 'Payment of claims or vouchers', 'Bayad sa claim o voucher', 1],
  ['S', 'Certification of remittances', 'Sertipikasyon ng remittance', 1],
  ['S', 'Job application', 'Aplikasyon sa trabaho', 0],
  ['S', 'Official receipt for bidding documents', 'Resibo para sa bidding documents', 0],
  ['P', 'Other concern or visit', 'Iba pang sadya', 0]
];
const CLIENT_TYPES = [
  ['arb', 'Farmer or ARB', 'Magsasaka o ARB'],
  ['landowner', 'Landowner or heir', 'May-ari ng lupa o tagapagmana'],
  ['arbo', 'ARB organization or cooperative', 'Samahan ng ARB o kooperatiba'],
  ['government', 'Government office', 'Taga-ibang ahensya ng gobyerno'],
  ['business', 'Business', 'Negosyo'],
  ['student', 'Student or researcher', 'Estudyante o mananaliksik'],
  ['other', 'Other', 'Iba pa']
];
const PRIORITIES = [['senior', 'Senior citizen', 'Senior citizen'], ['pwd', 'Person with disability (PWD)', 'May kapansanan (PWD)'], ['pregnant', 'Pregnant or with an infant', 'Buntis o may dalang sanggol']];
const MUNICIPALITIES = ['Agoncillo', 'Alitagtag', 'Balayan', 'Balete', 'Batangas City', 'Bauan', 'Calaca City', 'Calatagan', 'Cuenca', 'Ibaan', 'Laurel', 'Lemery', 'Lian', 'Lipa City', 'Lobo', 'Mabini', 'Malvar', 'Mataasnakahoy', 'Nasugbu', 'Padre Garcia', 'Rosario', 'San Jose', 'San Juan', 'San Luis', 'San Nicolas', 'San Pascual', 'Santa Teresita', 'Santo Tomas City', 'Taal', 'Talisay', 'Tanauan City', 'Taysan', 'Tingloy', 'Tuy', 'Outside Batangas'];
const REQUEST_STATUSES = [
  ['received', 'Received', 'Natanggap'],
  ['processing', 'Being processed', 'Pinoproseso'],
  ['needs', 'Needs documents from client', 'May kulang na dokumento'],
  ['ready', 'Ready for release', 'Puwede nang kunin'],
  ['released', 'Released', 'Naibigay na'],
  ['declined', 'Declined', 'Hindi naaprubahan'],
  ['cancelled', 'Cancelled', 'Kinansela']
];
const CLOSED = ['released', 'declined', 'cancelled'];
module.exports = { SECTIONS, SERVICES, CLIENT_TYPES, PRIORITIES, MUNICIPALITIES, REQUEST_STATUSES, CLOSED };
