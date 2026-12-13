'use strict';

const ICONS = {
  'shiur-player': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4m4-7v10m4-13v16m4-13v10m4-7v4"/></svg>',
  ktav: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l11-11a2.1 2.1 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
  'otzar-seforim': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 5.5c3.7-1.3 6.8-.7 9 1.8v12c-2.2-2.5-5.3-3.1-9-1.8v-12Z"/><path d="M20.5 5.5c-3.7-1.3-6.8-.7-9 1.8v12c2.2-2.5 5.3-3.1 9-1.8v-12Z"/><path d="M12.5 7.3v12"/></svg>',
};

const STRINGS = {
  en: {
    brandSubtitle: 'Your Torah workspace',
    refreshApps: 'Refresh applications',
    appearanceLabel: 'Switch appearance',
    actionFailed: 'The request could not be completed. Please try again.',
    tagline: 'A quieter place to learn, write and listen.',
    workspace: 'WORKSPACE',
    home: 'Home',
    applications: 'Applications',
    suite: 'SUITE',
    updates: 'Updates',
    license: 'License',
    settings: 'Settings',
    offline: 'Designed to work offline',
    welcomeEyebrow: 'WELCOME TO YOUR WORKSPACE',
    homeTitle: 'Everything in its place.',
    homeIntro: 'One home for your learning, writing and listening.',
    ready: 'Applications ready',
    connectedToComputer: 'Connected to this computer',
    bannerKicker: 'YOUR LEARNING DESK',
    bannerTitle: 'Three tools. One workspace.',
    bannerText: 'Open the tool you need and pick up where your work belongs. Your files stay on your computer.',
    yourApps: 'Your applications',
    chooseStart: 'Choose where you want to begin.',
    manage: 'Manage applications',
    workStaysYours: 'Your work stays yours.',
    workStaysYoursText: 'Documents, seforim and recordings remain in their existing folders. The Suite does not move or copy them.',
    yourTools: 'YOUR TOOLS',
    appsIntro: 'Connect the applications already installed on this computer.',
    alreadyInstalled: 'Already installed?',
    alreadyInstalledText: 'Choose “Locate” and select the installed application (.exe), not its setup file. You only need to do this once.',
    keepCurrent: 'KEEP THINGS CURRENT',
    updatesIntro: 'A clear place to manage updates across the Suite.',
    updatesCardTitle: 'Updates stay with each application for now.',
    updatesTextOne: 'Each app already has its own update mechanism. Keeping those channels in place protects the working update process while the combined Suite installer is being developed.',
    updatesTextTwo: 'When the Suite update manager is ready, it will show eligible bug fixes in one place. It will not silently install feature upgrades.',
    updatesFoot: 'For now, open an application and use its own “Check for updates” command, if available.',
    yourPurchase: 'YOUR PURCHASE',
    licenseIntro: "The Suite's licensing and activation details.",
    licenseCardTitle: 'Suite activation is not enabled yet.',
    licenseTextOne: 'The planned model is a perpetual license for one computer, with dealer and end-user activation. The combined installer and offline activation process are being designed together.',
    licenseTextTwo: 'Your existing applications and their current licensing or update behavior are not changed by this launcher.',
    licenseFoot: 'No device identifier is collected and no activation request is sent by this prototype.',
    preferences: 'PREFERENCES',
    settingsIntro: 'Make the Suite feel comfortable on your computer.',
    appearance: 'Appearance',
    appearanceText: 'Choose the look of Suite Home.',
    light: 'Light',
    dark: 'Dark',
    appConnections: 'Application connections',
    appConnectionsText: 'Forget saved locations and connect the apps again.',
    resetLocations: 'Reset locations',
    localSettings: 'Local settings file',
    localOnly: 'Local only',
    offlineFirst: 'OFFLINE-FIRST',
    connected: 'Connected',
    notConnected: 'Not connected',
    openApplication: 'Open application',
    open: 'Open',
    version: 'Version',
    unavailable: 'Unavailable',
    locate: 'Locate app',
    changeLocation: 'Change location',
    openDocument: 'Open document',
    openPdf: 'Open PDF',
    noPath: 'No application location saved or detected yet.',
    opening: 'Opening',
    connectedToast: 'is connected.',
    allConnected: 'All applications connected',
    noneConnected: 'Connect your installed applications',
    someConnected: 'applications connected',
    resetConfirm: 'Forget the saved locations for all three applications? You can connect them again at any time. Your documents, recordings and app settings will not be touched.',
    resetDone: 'Application locations were reset. Your files were not changed.',
    switchLanguage: 'Switch to Hebrew',
    appDescriptions: {
      'shiur-player': 'Your shiurim, recordings, collections and listening progress.',
      ktav: 'A Hebrew-first workspace for Torah writing and editing.',
      'otzar-seforim': 'Read seforim, work with PDFs and use offline Hebrew OCR.',
    },
  },
  he: {
    refreshApps: 'רענון יישומים',
    appearanceLabel: 'החלפת מראה',
    actionFailed: 'לא ניתן להשלים את הבקשה. נא לנסות שוב.',
    brandSubtitle: 'סביבת העבודה התורנית שלך',
    tagline: 'מקום אחד ללימוד, לכתיבה ולהאזנה.',
    workspace: 'סביבת עבודה',
    home: 'בית',
    applications: 'יישומים',
    suite: 'החבילה',
    updates: 'עדכונים',
    license: 'רישיון',
    settings: 'הגדרות',
    offline: 'פועל גם ללא חיבור לאינטרנט',
    welcomeEyebrow: 'ברוכים הבאים לסביבת העבודה',
    homeTitle: 'הכול במקום אחד.',
    homeIntro: 'מקום אחד ללימוד, לכתיבה ולהאזנה.',
    ready: 'יישומים מוכנים',
    connectedToComputer: 'מחוברים למחשב זה',
    bannerKicker: 'שולחן הלימוד שלך',
    bannerTitle: 'שלושה כלים. סביבת עבודה אחת.',
    bannerText: 'פתח את הכלי הדרוש לך והמשך בעבודה. הקבצים נשארים במחשב שלך.',
    yourApps: 'היישומים שלך',
    chooseStart: 'בחר מאיפה להתחיל.',
    manage: 'ניהול יישומים',
    workStaysYours: 'העבודה שלך נשארת שלך.',
    workStaysYoursText: 'המסמכים, הספרים וההקלטות נשארים בתיקיות הקיימות. החבילה אינה מעבירה או מעתיקה אותם.',
    yourTools: 'הכלים שלך',
    appsIntro: 'חבר את היישומים שכבר מותקנים במחשב זה.',
    alreadyInstalled: 'כבר מותקן?',
    alreadyInstalledText: 'בחר ״איתור״ ובחר את קובץ היישום המותקן (.exe), ולא את קובץ ההתקנה. צריך לעשות זאת פעם אחת בלבד.',
    keepCurrent: 'עדכונים',
    updatesIntro: 'מקום מסודר לניהול עדכוני החבילה.',
    updatesCardTitle: 'בשלב זה כל יישום ממשיך להתעדכן בנפרד.',
    updatesTextOne: 'לכל יישום כבר קיים מנגנון עדכון משלו. אנחנו משאירים אותו כפי שהוא כדי לשמור על תהליך העדכון הקיים בזמן פיתוח תוכנת ההתקנה המאוחדת.',
    updatesTextTwo: 'כאשר מנהל העדכונים של החבילה יהיה מוכן, הוא יציג במקום אחד תיקוני תקלות מתאימים. הוא לא יתקין בשקט שדרוגי תכונות.',
    updatesFoot: 'בינתיים יש לפתוח כל יישום ולהשתמש בפקודה ״בדיקת עדכונים״ שלו, אם קיימת.',
    yourPurchase: 'הרכישה שלך',
    licenseIntro: 'פרטי הרישיון וההפעלה של החבילה.',
    licenseCardTitle: 'הפעלת החבילה עדיין אינה זמינה.',
    licenseTextOne: 'המודל המתוכנן הוא רישיון קבוע למחשב אחד, עם הפעלה באמצעות המשווק והמשתמש. תוכנת ההתקנה המאוחדת ותהליך ההפעלה ללא חיבור לאינטרנט מתוכננים יחד.',
    licenseTextTwo: 'תוכנת ההפעלה אינה משנה את הרישיונות או את אופן העדכון הקיימים של היישומים.',
    licenseFoot: 'אב־טיפוס זה אינו אוסף מזהה מכשיר ואינו שולח בקשת הפעלה.',
    preferences: 'העדפות',
    settingsIntro: 'התאם את סביבת העבודה לנוחותך.',
    appearance: 'מראה',
    appearanceText: 'בחר את מראה מסך הבית.',
    light: 'בהיר',
    dark: 'כהה',
    appConnections: 'חיבורי יישומים',
    appConnectionsText: 'שכח את מיקומי היישומים השמורים וחבר אותם מחדש.',
    resetLocations: 'איפוס מיקומים',
    localSettings: 'קובץ הגדרות מקומי',
    localOnly: 'מקומי בלבד',
    offlineFirst: 'פועל ללא רשת',
    connected: 'מחובר',
    notConnected: 'לא מחובר',
    openApplication: 'פתיחת היישום',
    open: 'פתיחה',
    version: 'גרסה',
    unavailable: 'לא זמין',
    locate: 'איתור יישום',
    changeLocation: 'שינוי מיקום',
    openDocument: 'פתיחת מסמך',
    openPdf: 'פתיחת PDF',
    noPath: 'עדיין לא נשמר או זוהה מיקום של היישום.',
    opening: 'פותח את',
    connectedToast: 'חובר בהצלחה.',
    allConnected: 'כל היישומים מחוברים',
    noneConnected: 'חבר את היישומים המותקנים',
    someConnected: 'יישומים מחוברים',
    resetConfirm: 'לאפס את המיקומים השמורים של שלושת היישומים? אפשר לחבר אותם מחדש בכל עת. המסמכים, ההקלטות וההגדרות לא ייפגעו.',
    resetDone: 'מיקומי היישומים אופסו. הקבצים שלך לא שונו.',
    switchLanguage: 'Switch to English',
    appDescriptions: {
      'shiur-player': 'השיעורים, ההקלטות, האוספים ומיקומי ההאזנה שלך.',
      ktav: 'מעבד תמלילים לכתיבה ועריכה תורנית בעברית ובארמית.',
      'otzar-seforim': 'קריאת ספרים, עבודה עם קובצי PDF וזיהוי טקסט עברי ללא רשת.',
    },
  },
};

let currentState = null;
let toastTimer = null;

function language() {
  return currentState?.language === 'he' ? 'he' : 'en';
}

function t(key) {
  const pack = STRINGS[language()];
  return pack[key] ?? STRINGS.en[key] ?? key;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function applyLanguage(languageCode) {
  const lang = languageCode === 'he' ? 'he' : 'en';
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i18n]').forEach((element) => {
    const key = element.dataset.i18n;
    const value = STRINGS[lang][key];
    if (value) element.textContent = value;
  });
  const languageButton = document.getElementById('language-toggle');
  if (languageButton) {
    languageButton.textContent = lang === 'he' ? 'EN' : 'עב';
    languageButton.title = STRINGS[lang].switchLanguage;
    languageButton.setAttribute('aria-label', STRINGS[lang].switchLanguage);
  }
  const themeButton = document.getElementById('theme-toggle');
  if (themeButton) { themeButton.title = STRINGS[lang].appearanceLabel; themeButton.setAttribute('aria-label',STRINGS[lang].appearanceLabel); }
  document.title = lang === 'he' ? 'Sefer Suite — סביבת לימוד' : 'Sefer Suite';
}

function appNames(app) {
  return language() === 'he'
    ? { primary: app.hebrew || app.name, secondary: app.name }
    : { primary: app.name, secondary: app.hebrew };
}

function appCard(app) {
  const installed = Boolean(app.installed);
  const names = appNames(app);
  const secondaryDir = language() === 'he' ? 'ltr' : 'rtl';
  const stateLabel = installed ? t('connected') : t('notConnected');
  return `
    <article class="app-card">
      <div class="app-card-top">
        <div class="app-icon icon-${escapeHtml(app.id)}">${ICONS[app.id] || ''}</div>
        <span class="app-state ${installed ? 'connected' : ''}">${stateLabel}</span>
      </div>
      <div class="app-name-row"><h3>${escapeHtml(names.primary)}</h3><span class="app-hebrew" dir="${secondaryDir}">${escapeHtml(names.secondary)}</span></div>
      <p class="app-description">${escapeHtml(STRINGS[language()].appDescriptions[app.id] || app.description)}</p>
      <div class="app-actions">
        <button class="primary-button" type="button" data-launch="${escapeHtml(app.id)}" ${installed ? '' : 'disabled'}>${installed ? t('openApplication') : t('notConnected')}</button>
        ${installed && app.id === 'ktav' ? '<button class="link-button" type="button" data-open-file="ktav">' + t('openDocument') + '</button>' : ''}
        ${installed && app.id === 'otzar-seforim' ? '<button class="link-button" type="button" data-open-file="otzar-seforim">' + t('openPdf') + '</button>' : ''}
        ${!installed ? '<button class="link-button" type="button" data-locate="' + escapeHtml(app.id) + '">' + t('locate') + '</button>' : ''}
        ${installed && app.id === 'shiur-player' ? '<button class="link-button" type="button" data-locate="shiur-player">' + t('changeLocation') + '</button>' : ''}
      </div>
    </article>
  `;
}

function appRow(app) {
  const installed = Boolean(app.installed);
  const names = appNames(app);
  const secondaryDir = language() === 'he' ? 'ltr' : 'rtl';
  return `
    <article class="app-row">
      <div class="app-icon icon-${escapeHtml(app.id)}">${ICONS[app.id] || ''}</div>
      <div class="app-row-main">
        <div class="app-row-heading"><h3>${escapeHtml(names.primary)}</h3><span class="app-hebrew" dir="${secondaryDir}">${escapeHtml(names.secondary)}</span></div>
        <p>${escapeHtml(STRINGS[language()].appDescriptions[app.id] || app.description)}</p>
        ${installed
          ? '<span class="app-row-path" title="' + escapeHtml(app.executablePath) + '">' + escapeHtml(app.executablePath) + '</span>'
          : '<span class="app-row-path">' + escapeHtml(t('noPath')) + '</span>'}
      </div>
      <span class="app-state ${installed ? 'connected' : ''}">${installed ? t('connected') : t('notConnected')}</span>
      <div class="app-row-actions">
        <button class="primary-button" type="button" data-launch="${escapeHtml(app.id)}" ${installed ? '' : 'disabled'}>${installed ? t('open') : t('unavailable')}</button>
        ${installed && app.id === 'ktav' ? '<button class="secondary-button" type="button" data-open-file="ktav">' + t('openDocument') + '</button>' : ''}
        ${installed && app.id === 'otzar-seforim' ? '<button class="secondary-button" type="button" data-open-file="otzar-seforim">' + t('openPdf') + '</button>' : ''}
        <button class="secondary-button" type="button" data-locate="${escapeHtml(app.id)}">${installed ? t('changeLocation') : t('locate')}</button>
      </div>
    </article>
  `;
}

function showToast(message, isError = false) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.toggle('error', isError);
  toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 3200);
}

function render(state) {
  const focused = document.activeElement;
  const focusAction = focused?.closest?.('[data-launch],[data-open-file],[data-locate]');
  const focusKey = focusAction ? ['launch','openFile','locate'].find(key => focusAction.dataset[key]) : null;
  currentState = state;
  document.documentElement.dataset.theme = state.theme === 'dark' ? 'dark' : 'light';
  applyLanguage(state.language);

  const apps = Array.isArray(state.apps) ? state.apps : [];
  const count = Number(state.installedCount) || 0;
  const total = Number(state.totalCount) || 3;

  document.getElementById('home-app-grid').innerHTML = apps.map(appCard).join('');
  document.getElementById('apps-list').innerHTML = apps.map(appRow).join('');
  document.getElementById('nav-app-count').textContent = count + '/' + total;
  document.getElementById('ready-number').innerHTML = count + '<span>/' + total + '</span>';
  document.getElementById('footer-status').textContent = count === total
    ? t('allConnected')
    : count === 0
      ? t('noneConnected')
      : count + ' ' + t('someConnected');
  document.getElementById('suite-version').textContent = t('version') + ' ' + (state.suiteVersion || '0.1.0');
  document.getElementById('config-location').textContent = state.configLocation || 'Stored locally on this computer.';
  if (focusKey) {
    const selector = {launch:'data-launch',openFile:'data-open-file',locate:'data-locate'}[focusKey];
    const target = document.querySelector('.view.active [' + selector + '="' + focusAction.dataset[focusKey] + '"]');
    target?.focus({preventScroll:true});
  }
  document.querySelectorAll('[data-theme-choice]').forEach((button) => {
    button.classList.toggle('selected', button.dataset.themeChoice === state.theme);
  });
}

function setView(viewName) {
  document.querySelectorAll('.view').forEach((view) => {
    view.classList.toggle('active', view.id === 'view-' + viewName);
  });
  document.querySelectorAll('.nav-item[data-view]').forEach((button) => {
    button.classList.toggle('active', button.dataset.view === viewName);
    if (button.dataset.view === viewName) button.setAttribute('aria-current','page'); else button.removeAttribute('aria-current');
  });
  const main = document.querySelector('.main-content');
  if (main) main.scrollTop = 0;
}

async function refreshState() {
  const state = await window.suiteAPI.getState();
  render(state);
  return state;
}

async function launchApp(appId) {
  try {
    await window.suiteAPI.launchApp(appId);
    const app = currentState?.apps?.find((item) => item.id === appId);
    showToast(t('opening') + ' ' + (language() === 'he' ? (app?.hebrew || 'יישום') : (app?.name || 'application')) + '…');
  } catch (error) {
    showToast(error?.message || 'The application could not be opened.', true);
  }
}

async function openFileInApp(appId) {
  try {
    const result = await window.suiteAPI.openFile(appId);
    if (result?.opened) {
      const app = currentState?.apps?.find((item) => item.id === appId);
      showToast(t('opening') + ' ' + (language() === 'he' ? (app?.hebrew || 'יישום') : (app?.name || 'application')) + '…');
    }
  } catch (error) {
    showToast(error?.message || 'The selected file could not be opened.', true);
  }
}

async function locateApp(appId) {
  try {
    const state = await window.suiteAPI.locateApp(appId);
    render(state);
    const app = state.apps.find((item) => item.id === appId);
    if (app?.installed) showToast((language() === 'he' ? app.hebrew : app.name) + ' ' + t('connectedToast'));
  } catch (error) {
    showToast(error?.message || 'The application location could not be saved.', true);
  }
}

document.addEventListener('click', async (event) => {
  if (event.target.closest('#refresh-apps')) {
    const button=document.getElementById('refresh-apps');button.disabled=true;
    try { render(await window.suiteAPI.refresh()); } catch(error) { showToast(error?.message || t('actionFailed'),true); } finally { button.disabled=false; }
    return;
  }
  const navButton = event.target.closest('[data-view]');
  if (navButton) {
    setView(navButton.dataset.view);
    return;
  }

  const goButton = event.target.closest('[data-go]');
  if (goButton) {
    setView(goButton.dataset.go);
    return;
  }

  const launchButton = event.target.closest('[data-launch]');
  if (launchButton) {
    await launchApp(launchButton.dataset.launch);
    return;
  }

  const openFileButton = event.target.closest('[data-open-file]');
  if (openFileButton) {
    await openFileInApp(openFileButton.dataset.openFile);
    return;
  }

  const locateButton = event.target.closest('[data-locate]');
  if (locateButton) {
    await locateApp(locateButton.dataset.locate);
    return;
  }

  const themeChoice = event.target.closest('[data-theme-choice]');
  if (themeChoice) {
    try {
      render(await window.suiteAPI.setTheme(themeChoice.dataset.themeChoice));
    } catch (error) {
      showToast(error?.message || 'The appearance could not be changed.', true);
    }
    return;
  }

  if (event.target.closest('#theme-toggle')) {
    const nextTheme = currentState?.theme === 'dark' ? 'light' : 'dark';
    try {
      render(await window.suiteAPI.setTheme(nextTheme));
    } catch (error) {
      showToast(error?.message || 'The appearance could not be changed.', true);
    }
    return;
  }

  if (event.target.closest('#language-toggle')) {
    const nextLanguage = language() === 'he' ? 'en' : 'he';
    try {
      render(await window.suiteAPI.setLanguage(nextLanguage));
    } catch (error) {
      showToast(error?.message || 'The language could not be changed.', true);
    }
    return;
  }

  if (event.target.closest('#reset-locations')) {
    const confirmed = window.confirm(t('resetConfirm'));
    if (!confirmed) return;
    try {
      for (const app of (currentState?.apps || [])) {
        await window.suiteAPI.forgetApp(app.id);
      }
      await refreshState();
      showToast(t('resetDone'));
    } catch (error) {
      showToast(error?.message || 'The locations could not be reset.', true);
    }
  }
});

window.suiteAPI.onStateChanged((state) => render(state));

refreshState().catch((error) => {
  showToast(error?.message || 'Suite Home could not load its settings.', true);
  document.getElementById('footer-status').textContent = 'Unable to load local settings';
});
