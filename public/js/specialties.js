const specialtyCatalog = [
  ['generaliste', 'Médecine générale', 'General practice', 'الطب العام'],
  ['allergologie', 'Allergologie', 'Allergy medicine', 'طب الحساسية'],
  ['anesthesie', 'Anesthésie-réanimation', 'Anaesthesiology and intensive care', 'التخدير والإنعاش'],
  ['cardio', 'Cardiologie', 'Cardiology', 'طب القلب'],
  ['chir_cardiaque', 'Chirurgie cardiovasculaire', 'Cardiovascular surgery', 'جراحة القلب والأوعية الدموية'],
  ['chir_generale', 'Chirurgie générale', 'General surgery', 'الجراحة العامة'],
  ['chir_maxillofaciale', 'Chirurgie maxillo-faciale', 'Maxillofacial surgery', 'جراحة الوجه والفكين'],
  ['chir_pediatrique', 'Chirurgie pédiatrique', 'Paediatric surgery', 'جراحة الأطفال'],
  ['chir_plastique', 'Chirurgie plastique et reconstructrice', 'Plastic and reconstructive surgery', 'الجراحة التجميلية والترميمية'],
  ['chir_thoracique', 'Chirurgie thoracique', 'Thoracic surgery', 'جراحة الصدر'],
  ['chir_vasculaire', 'Chirurgie vasculaire', 'Vascular surgery', 'جراحة الأوعية الدموية'],
  ['chir_viscerale', 'Chirurgie viscérale et digestive', 'Digestive surgery', 'جراحة الجهاز الهضمي'],
  ['dermato', 'Dermatologie', 'Dermatology', 'طب الجلد'],
  ['endocrino', 'Endocrinologie et diabétologie', 'Endocrinology and diabetes', 'طب الغدد الصماء والسكري'],
  ['gastro', 'Gastro-entérologie', 'Gastroenterology', 'طب الجهاز الهضمي'],
  ['geriatrie', 'Gériatrie', 'Geriatrics', 'طب الشيخوخة'],
  ['gyneco', 'Gynécologie-obstétrique', 'Obstetrics and gynaecology', 'طب النساء والتوليد'],
  ['hematologie', 'Hématologie clinique', 'Clinical haematology', 'طب أمراض الدم'],
  ['infectiologie', 'Infectiologie', 'Infectious diseases', 'الأمراض المعدية'],
  ['med_interne', 'Médecine interne', 'Internal medicine', 'الطب الباطني'],
  ['med_nucleaire', 'Médecine nucléaire', 'Nuclear medicine', 'الطب النووي'],
  ['med_physique', 'Médecine physique et de réadaptation', 'Physical and rehabilitation medicine', 'الطب الفيزيائي وإعادة التأهيل'],
  ['med_sport', 'Médecine du sport', 'Sports medicine', 'الطب الرياضي'],
  ['med_travail', 'Médecine du travail', 'Occupational medicine', 'طب الشغل'],
  ['med_urgence', 'Médecine d’urgence', 'Emergency medicine', 'طب الطوارئ'],
  ['nephrologie', 'Néphrologie', 'Nephrology', 'طب الكلى'],
  ['neurochirurgie', 'Neurochirurgie', 'Neurosurgery', 'جراحة الأعصاب'],
  ['neuro', 'Neurologie', 'Neurology', 'طب الأعصاب'],
  ['onco', 'Oncologie médicale', 'Medical oncology', 'طب الأورام'],
  ['ophtalmo', 'Ophtalmologie', 'Ophthalmology', 'طب العيون'],
  ['orl', 'Oto-rhino-laryngologie (ORL)', 'Ear, nose and throat (ENT)', 'طب الأنف والأذن والحنجرة'],
  ['ortho', 'Orthopédie et traumatologie', 'Orthopaedics and trauma', 'جراحة العظام والرضوض'],
  ['pedia', 'Pédiatrie', 'Paediatrics', 'طب الأطفال'],
  ['pneumologie', 'Pneumologie', 'Respiratory medicine', 'طب الأمراض الصدرية'],
  ['psychia', 'Psychiatrie', 'Psychiatry', 'الطب النفسي'],
  ['pedopsychiatrie', 'Pédopsychiatrie', 'Child and adolescent psychiatry', 'الطب النفسي للأطفال والمراهقين'],
  ['radio', 'Radiologie et imagerie médicale', 'Radiology and medical imaging', 'الأشعة والتصوير الطبي'],
  ['radiotherapie', 'Radiothérapie', 'Radiation oncology', 'العلاج الإشعاعي'],
  ['rhumatologie', 'Rhumatologie', 'Rheumatology', 'طب الروماتيزم'],
  ['urologie', 'Urologie', 'Urology', 'طب المسالك البولية'],
  ['dentiste', 'Dentisterie', 'Dentistry', 'طب الأسنان'],
  ['orthodontie', 'Orthodontie', 'Orthodontics', 'تقويم الأسنان'],
  ['parodontologie', 'Parodontologie', 'Periodontology', 'طب دواعم الأسنان'],
  ['stomatologie', 'Stomatologie', 'Stomatology', 'طب الفم'],
  ['autre', 'Autre', 'Other', 'أخرى'],
];

const specialtyAliases = {
  'medecin generaliste':'generaliste', cardiologue:'cardio', pediatre:'pedia',
  'gynecologue obstetricien':'gyneco', dermatologue:'dermato', ophtalmologue:'ophtalmo',
  orthopediste:'ortho', neurologue:'neuro', endocrinologue:'endocrino', pneumologue:'pneumologie',
  'gastro enterologue':'gastro', nephrologue:'nephrologie', urgentiste:'med_urgence',
  infectiologue:'infectiologie', oncologue:'onco', dentiste:'dentiste', stomatologiste:'stomatologie',
  psychiatre:'psychia', radiologue:'radio', 'chirurgien general':'chir_generale', 'chirurgien dentiste':'dentiste',
  cardiologie:'cardio', 'orthopedie':'ortho', 'gynecologie':'gyneco', endocrinologie:'endocrino',
  oncologie:'onco', radiologie:'radio', orl:'orl', hematologie:'hematologie',
};

function normalizeSpecialty(value) {
  return String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/^(dr|pr|dt)\.\s*[—–-]?\s*/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function specialtyCode(value) {
  if (typeof value !== 'string' || !value) return null;
  const exact = specialtyCatalog.find(([id]) => id === value);
  if (exact) return exact[0];
  const normalized = normalizeSpecialty(value);
  if (Object.hasOwn(specialtyAliases, normalized)) return specialtyAliases[normalized];
  return specialtyCatalog.find(entry => entry.slice(1).some(label => normalizeSpecialty(label) === normalized))?.[0] || null;
}

function customSpecialty(value) {
  if (typeof value !== 'string') return '';
  const label = value.normalize('NFC').trim().replace(/ +/g, ' ');
  if (label.length < 2 || label.length > 80 || !/^[\p{L}\p{M} .’'()\-–/]+$/u.test(label)) return '';
  if (!/\p{L}/u.test(label) || specialtyCode(label) === 'autre') return '';
  return label;
}

function specialtyFields(specialty, other) {
  if (!specialtyCatalog.some(([code]) => code === specialty)) return null;
  const titre = specialty === 'autre' ? customSpecialty(other) : specialtyLabel(specialty);
  return titre ? { specialty, titre } : null;
}

function profileSpecialty(profile) {
  const saved = specialtyCode(profile?.specialty);
  const legacy = specialtyCode(profile?.titre);
  return saved === 'generaliste' && legacy ? legacy : saved || legacy;
}

function directorySpecialty(profile) {
  const specialty = profileSpecialty(profile);
  return specialty === 'autre' ? { specialty, other: customSpecialty(profile.titre) } : { specialty };
}

function specialtyLabel(code, lang = 'fr') {
  const entry = specialtyCatalog.find(([id]) => id === code);
  if (entry && ['es', 'pt', 'it', 'de'].includes(lang) && typeof LANG !== 'undefined') {
    return LANG[lang]?.['spec_' + entry[0]] || entry[1];
  }
  const column = lang === 'en' ? 2 : ['ar','darija'].includes(lang) ? 3 : 1;
  return entry?.[column] || '';
}

if (typeof module !== 'undefined') module.exports = { specialtyCatalog, specialtyCode, specialtyLabel, profileSpecialty, specialtyFields, directorySpecialty };
function renderSpecialtyOptions(select, firstOption) {
  if (!select) return;
  const previous = select.value;
  const options = specialtyCatalog.filter(([code]) => code !== 'autre').map(([code]) => new Option(specialtyLabel(code, currentLang), code))
    .sort((a, b) => a.text.localeCompare(b.text, currentLang === 'darija' ? 'ar' : currentLang));
  if (select.id !== 'composer-specialty') options.push(new Option(specialtyLabel('autre', currentLang), 'autre'));
  if (firstOption !== undefined) options.unshift(new Option(firstOption, ''));
  select.replaceChildren(...options);
  if (options.some(option => option.value === previous)) select.value = previous;
}
