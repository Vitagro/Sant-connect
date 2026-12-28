// Labels shared by the account interface and standalone pages.
const SITE_LOCALES = {
  fr: ['🇫🇷', 'Français'], ar: ['🇲🇦', 'العربية'], darija: ['🇲🇦', 'الدارجة المغربية'],
  en: ['🇬🇧', 'English'], es: ['🇪🇸', 'Español'], pt: ['🇵🇹', 'Português'],
  it: ['🇮🇹', 'Italiano'], de: ['🇩🇪', 'Deutsch']
};
const SITE_LOCALE_KEY = 'santeconnect-ui-language';
const SITE_INTERFACE_LABELS = {
  auth_je_suis: ["I am a","Soy","Sou","Sono","Ich bin"],
  role_assurance: ["Insurer","Aseguradora","Seguradora","Assicurazione","Versicherung"],
  auth_nom: ["Last name","Apellidos","Apelido","Cognome","Nachname"],
  auth_prenom: ["First name","Nombre","Nome","Nome","Vorname"],
  auth_telephone: ["Phone","Teléfono","Telefone","Telefono","Telefon"],
  auth_etablissement: ["Institution or practice","Centro o consulta","Instituição ou consultório","Struttura o studio","Einrichtung oder Praxis"],
  auth_ville: ["City","Ciudad","Cidade","Città","Stadt"],
  password_reset_help: ["Use the one-time code saved in Account security.","Usa el código de un solo uso guardado en Seguridad de la cuenta.","Use o código de utilização única guardado em Segurança da conta.","Usa il codice monouso salvato in Sicurezza dell’account.","Verwenden Sie den Einmalcode aus der Kontosicherheit."],
  account_security_title: ["Account security","Seguridad de la cuenta","Segurança da conta","Sicurezza dell’account","Kontosicherheit"],
  password_current: ["Current password","Contraseña actual","Palavra-passe atual","Password attuale","Aktuelles Passwort"],
  recovery_code_create: ["Generate a code","Generar un código","Gerar um código","Genera un codice","Code generieren"],
  recovery_code_copy: ["Copy code","Copiar código","Copiar código","Copia il codice","Code kopieren"],
  password_change: ["Change password","Cambiar contraseña","Alterar a palavra-passe","Cambia password","Passwort ändern"],
  role_medecin_sub: ["Prescriptions and lab orders","Recetas y solicitudes de análisis","Receitas e pedidos de análises","Prescrizioni e richieste di esami","Rezepte und Laboraufträge"],
  role_patient_sub: ["Follow-up and notifications","Seguimiento y avisos","Acompanhamento e notificações","Monitoraggio e notifiche","Verlauf und Benachrichtigungen"],
  role_labo_sub: ["Manage lab requests","Gestiona solicitudes de análisis","Gerir pedidos de análises","Gestisci le richieste di esami","Laboraufträge verwalten"],
  role_pharmacie_sub: ["Stock and prescriptions","Existencias y recetas","Stocks e receitas","Scorte e prescrizioni","Bestand und Rezepte"],
  role_assurance_sub: ["Coverage verification","Verificación de cobertura","Verificação da cobertura","Verifica della copertura","Versicherungsschutz prüfen"],
  role_assistant_sub: ["Practice team","Equipo de la consulta","Equipa do consultório","Team dello studio","Praxisteam"],
  role_infirmier_sub: ["Care team","Equipo asistencial","Equipa de cuidados","Équipe assistenziale","Pflegeteam"],
  role_superadmin: ["Super administrator","Administrador principal","Administrador principal","Amministratore principale","Hauptadministrator"],
  role_superadmin_sub: ["Permissions and users","Permisos y usuarios","Permissões e utilizadores","Permessi e utenti","Berechtigungen und Benutzer"],
  spec_generaliste: ["General practice","Medicina general","Medicina geral","Medicina generale","Allgemeinmedizin"],
  spec_dentiste: ["Dentistry","Odontología","Medicina dentária","Odontoiatria","Zahnmedizin"],
  spec_cardio: ["Cardiology","Cardiología","Cardiologia","Cardiologia","Kardiologie"],
  spec_ophtalmo: ["Ophthalmology","Oftalmología","Oftalmologia","Oculistica","Augenheilkunde"],
  spec_pedia: ["Pediatrics","Pediatría","Pediatria","Pediatria","Kinderheilkunde"],
  spec_gyneco: ["Obstetrics and gynecology","Ginecología y obstetricia","Ginecologia e obstetrícia","Ginecologia e ostetricia","Gynäkologie und Geburtshilfe"],
  spec_kine: ["Physiotherapy","Fisioterapia","Fisioterapia","Fisioterapia","Physiotherapie"],
  spec_radio: ["Radiology","Radiología","Radiologia","Radiologia","Radiologie"],
  spec_psychia: ["Psychiatry","Psiquiatría","Psiquiatria","Psichiatria","Psychiatrie"],
  spec_orl: ["Ear, nose and throat","Otorrinolaringología","Otorrinolaringologia","Otorinolaringoiatria","Hals-Nasen-Ohren-Heilkunde"],
  spec_dermato: ["Dermatology","Dermatología","Dermatologia","Dermatologia","Dermatologie"],
  spec_ortho: ["Orthopedics","Traumatología y ortopedia","Ortopedia","Ortopedia","Orthopädie"],
  spec_neuro: ["Neurology","Neurología","Neurologia","Neurologia","Neurologie"],
  spec_endocrino: ["Endocrinology","Endocrinología","Endocrinologia","Endocrinologia","Endokrinologie"],
  spec_onco: ["Oncology","Oncología","Oncologia","Oncologia","Onkologie"],
  pat_dob: ["Date of birth","Fecha de nacimiento","Data de nascimento","Data di nascita","Geburtsdatum"],
  pat_allergies: ["Known allergies","Alergias conocidas","Alergias conhecidas","Allergie note","Bekannte Allergien"],
  pat_antecedents: ["Medical history","Antecedentes médicos","Antecedentes clínicos","Anamnesi","Krankengeschichte"],
  analyse_title: ["Lab requests","Solicitudes de análisis","Pedidos de análises","Richieste di esami","Laboraufträge"],
  drugs_title: ["Medication prescription","Prescripción de medicamentos","Prescrição de medicamentos","Prescrizione di farmaci","Arzneimittelverordnung"],
  tab_login: ['Sign in','Iniciar sesión','Iniciar sessão','Accedi','Anmelden'],
  tab_register: ['Register','Registrarse','Registar','Registrati','Registrieren'],
  nav_logout: ['Sign out','Cerrar sesión','Terminar sessão','Esci','Abmelden'],
  choose_role: ['Choose your role','Elige tu perfil','Escolha o seu perfil','Scegli il tuo profilo','Rolle auswählen'],
  choose_role_sub: ['Access your personalized space','Accede a tu espacio personal','Aceda à sua área pessoal','Accedi alla tua area personale','Zum persönlichen Bereich'],
  app_tagline: ['Connected healthcare','Salud conectada','Saúde conectada','Sanità connessa','Vernetzte Gesundheitsversorgung'],
  auth_login_btn: ['Sign in','Iniciar sesión','Iniciar sessão','Accedi','Anmelden'],
  auth_create_account: ['Create an account','Crear una cuenta','Criar conta','Crea un account','Konto erstellen'],
  auth_username: ['Username','Nombre de usuario','Nome de utilizador','Nome utente','Benutzername'],
  auth_password: ['Password','Contraseña','Palavra-passe','Password','Passwort'],
  auth_email_optional: ['Email (optional)','Correo electrónico (opcional)','E-mail (opcional)','Email (facoltativa)','E-Mail (optional)'],
  password_show: ['Show','Mostrar','Mostrar','Mostra','Anzeigen'],
  password_hide: ['Hide','Ocultar','Ocultar','Nascondi','Ausblenden'],
  password_forgot: ['Forgot password?','¿Olvidaste tu contraseña?','Esqueceu-se da palavra-passe?','Password dimenticata?','Passwort vergessen?'],
  password_reset_title: ['Reset password','Restablecer la contraseña','Repor a palavra-passe','Reimposta la password','Passwort zurücksetzen'],
  recovery_code_label: ['Recovery code','Código de recuperación','Código de recuperação','Codice di recupero','Wiederherstellungscode'],
  password_new: ['New password','Nueva contraseña','Nova palavra-passe','Nuova password','Neues Passwort'],
  password_confirm: ['Confirm new password','Confirma la nueva contraseña','Confirme a nova palavra-passe','Conferma la nuova password','Neues Passwort bestätigen'],
  password_reset_btn: ['Reset password','Restablecer contraseña','Repor palavra-passe','Reimposta password','Passwort zurücksetzen'],
  password_back_login: ['Back to sign in','Volver al inicio de sesión','Voltar ao início de sessão','Torna all’accesso','Zurück zur Anmeldung'],
  guest_continue: ['Continue without an account','Continuar sin cuenta','Continuar sem conta','Continua senza account','Ohne Konto fortfahren'],
  guest_title: ['Welcome to SantéConnect','Bienvenido a SantéConnect','Bem-vindo ao SantéConnect','Benvenuto in SantéConnect','Willkommen bei SantéConnect'],
  guest_mode: ['Guest access','Acceso de invitado','Acesso de visitante','Accesso ospite','Gastzugang'],
  guest_intro: ['SantéConnect connects patients, healthcare professionals, pharmacies and laboratories.','SantéConnect conecta a pacientes, profesionales sanitarios, farmacias y laboratorios.','O SantéConnect liga doentes, profissionais de saúde, farmácias e laboratórios.','SantéConnect mette in contatto pazienti, professionisti sanitari, farmacie e laboratori.','SantéConnect verbindet Patienten, Gesundheitsfachkräfte, Apotheken und Labore.'],
  guest_service_patient: ['Track prescriptions and appointments.','Consulta recetas y citas.','Acompanhe receitas e consultas.','Segui prescrizioni e appuntamenti.','Rezepte und Termine verfolgen.'],
  guest_service_pro: ['Coordinate prescriptions and laboratory tests.','Coordina recetas y análisis de laboratorio.','Coordene receitas e análises laboratoriais.','Coordina prescrizioni ed esami di laboratorio.','Rezepte und Laboruntersuchungen koordinieren.'],
  guest_limit: ['An account is required to access health records and services.','Necesitas una cuenta para acceder a los historiales y servicios de salud.','É necessária uma conta para aceder aos processos e serviços de saúde.','Per accedere alle cartelle e ai servizi sanitari è necessario un account.','Für den Zugriff auf Gesundheitsakten und -dienste ist ein Konto erforderlich.'],
  role_medecin: ['Doctor','Médico','Médico','Medico','Arzt'],
  role_patient: ['Patient','Paciente','Doente','Paziente','Patient'],
  role_pharmacie: ['Pharmacy','Farmacia','Farmácia','Farmacia','Apotheke'],
  role_labo: ['Laboratory','Laboratorio','Laboratório','Laboratorio','Labor'],
  role_infirmier: ['Nurse','Enfermería','Enfermeiro','Infermiere','Pflegefachkraft'],
  role_assistant: ['Medical assistant','Asistente médico','Assistente médico','Assistente medico','Medizinische Assistenz'],
  role_rh: ['Human resources','Recursos humanos','Recursos humanos','Risorse umane','Personalabteilung'],
  spec_title: ['Select your specialty','Selecciona tu especialidad','Selecione a sua especialidade','Seleziona la tua specialità','Fachgebiet auswählen'],
  insurance_title: ['Insurance coverage','Cobertura del seguro','Cobertura do seguro','Copertura assicurativa','Versicherungsschutz'],
  pat_info_title: ['Patient information','Datos del paciente','Dados do doente','Dati del paziente','Patientendaten'],
  med_info_title: ['Doctor information','Datos del médico','Dados do médico','Dati del medico','Arztdaten'],
  evidence_link: ['Medical research','Investigación médica','Investigação médica','Ricerca medica','Medizinische Recherche']
};
const PAGE_LABELS = {
  centre: ['Health centre','Centro de salud','Centro de saúde','Centro sanitario','Gesundheitszentrum','المركز الصحي'],
  'canevas-assurance': ['Insurance claim form','Formulario de reembolso','Formulário de reembolso','Modulo di rimborso','Erstattungsformular','نموذج ملف التأمين'],
  conditions: ['Terms of use','Condiciones de uso','Condições de utilização','Condizioni d’uso','Nutzungsbedingungen','شروط الاستخدام'],
  confidentialite: ['Privacy and data rights','Privacidad y derechos','Privacidade e direitos','Privacy e diritti','Datenschutz und Rechte','الخصوصية والحقوق'],
  'conseils-sante': ['Health information','Información de salud','Informações de saúde','Informazioni sulla salute','Gesundheitsinformationen','معلومات صحية'],
  'demo-video': ['Demo video','Vídeo de demostración','Vídeo de demonstração','Video dimostrativo','Demovideo','فيديو توضيحي'],
  demo: ['Guided demo','Demostración guiada','Demonstração guiada','Dimostrazione guidata','Geführte Demo','عرض توضيحي'],
  fonctionnement: ['How it works and who can access records','Funcionamiento y acceso a los historiales','Funcionamento e acesso aos processos','Funzionamento e accesso alle cartelle','Funktionsweise und Aktenzugriff','طريقة العمل والوصول إلى الملفات'],
  installer: ['Install SantéConnect','Instalar SantéConnect','Instalar o SantéConnect','Installa SantéConnect','SantéConnect installieren','تثبيت سانتي كونيكت'],
  'lecture-document': ['Document review','Revisión de documentos','Análise de documentos','Revisione dei documenti','Dokumentenprüfung','قراءة الوثائق'],
  offres: ['Plans and pilots','Planes y pilotos','Planos e projetos-piloto','Piani e progetti pilota','Angebote und Pilotprojekte','العروض والمشاريع التجريبية'],
  'recherche-medicale': [...SITE_INTERFACE_LABELS.evidence_link,'البحث الطبي'],
  'videos-roles': ['Role-based videos','Vídeos por perfil','Vídeos por perfil','Video per profilo','Videos nach Rolle','فيديوهات حسب الدور']
};
const SITE_LANGUAGE_ORDER = ['en','es','pt','it','de','ar'];

function savedSiteLanguage() {
  try { return localStorage.getItem(SITE_LOCALE_KEY); } catch { return null; }
}

function saveSiteLanguage(language) {
  try { localStorage.setItem(SITE_LOCALE_KEY, language); } catch {}
}

async function detectSiteLanguage(useCountry = true) {
  const browser = (navigator.language || '').toLowerCase().split('-')[0];
  let country;
  if (useCountry) {
    try {
      const response = await fetch('/api/public-trust/language', { cache: 'no-store', signal: AbortSignal.timeout(2000) });
      if (response.ok) ({ language: country } = await response.json());
    } catch {}
  }
  return [country, browser === 'ary' ? 'darija' : browser, 'fr'].find(code => Object.hasOwn(SITE_LOCALES, code));
}

function languageSelect(onChange) {
  const select = document.createElement('select');
  select.className = 'site-language-select';
  select.setAttribute('aria-label', 'Language / Langue');
  for (const [code, [flag, name]] of Object.entries(SITE_LOCALES)) {
    const option = new Option(flag + ' ' + name, code);
    option.lang = code === 'darija' ? 'ary' : code;
    select.add(option);
  }
  select.addEventListener('change', () => onChange(select.value));
  return select;
}
