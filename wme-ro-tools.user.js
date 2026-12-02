// ==UserScript==
// @name         WME RO Tools
// @namespace    https://greasyfork.org/users/5715-spookyx
// @version      0.69.1
// @name:ro      WME RO Tools
// @description:ro  Unelte pentru Waze Map Editor, pentru comunitatea din România (în dezvoltare/testare): lungimi și unghiuri la segmente/noduri, bară de butoane rapide, stare publicare Livemap, tăiere segmente, numere de imobil rapide, ajutor pentru instrucțiuni viraje, unelte pentru răspunsuri UR, coordonate GPS clicabile și altele. Interfață în română și engleză.
// @description  Waze Map Editor toolkit for the Romanian community (in development/testing): segment & node lengths/angles, quick-action toolbar, Livemap publish status, cut tool, quick house numbers, turn-instruction helper, UR reply tools, clickable GPS coordinates and more. UI in Romanian and English.
// @author       Paul (spookyx)
// @license      MIT
// @homepageURL  https://github.com/spookyx-pd/wme-ro-tools
// @supportURL   https://greasyfork.org/ro/scripts/601073-wme-ro-tools/feedback
// @match        https://www.waze.com/*/editor*
// @match        https://www.waze.com/editor*
// @match        https://beta.waze.com/*editor*
// @exclude      https://www.waze.com/*user/editor/*
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      update.greasyfork.org
// @connect      greasyfork.org
// @connect      ibb.co
// @connect      imgbb.com
// @connect      imgur.com
// @connect      postimg.cc
// @connect      maps.app.goo.gl
// @connect      goo.gl
// @connect      www.google.com
// @connect      maps.google.com
// @connect      *
// @run-at       document-idle
// ==/UserScript==

/* global GM_xmlhttpRequest, GM_info, unsafeWindow */

// v0.43: `@grant GM_xmlhttpRequest` (for the Greasy Fork update check - the
// WME page CSP blocks fetch to greasyfork.org). With a grant the userscript
// manager may run us in a sandbox, so `window` is rebound to the PAGE window
// (unsafeWindow) for the whole script; page globals are always read as
// `window.W`, `window.I18n`, `window.getWmeSdk`.
(function (window) {
  'use strict';

  // Renamed from "wme-node-angle-length" to "WME RO Tools" - now a
  // multitool. Node angle/length badges are the original feature; more
  // tools are added on top over time.
  const SCRIPT_ID = 'wme-ro-tools';
  const SCRIPT_NAME = 'WME RO Tools';
  const SCRIPT_VERSION = '0.69.1';

  // ---------------------------------------------------------------------
  // Language (v0.41, Paul: bilingual RO / EN UI).
  //
  // Only the INTERFACE is translated (buttons, settings, tooltips, windows,
  // messages). Content that ends up on the map or in the Waze app (turn TTS,
  // "Atenție! ..." warnings, Romanian road shields, UR reply separators)
  // stays Romanian - it is meant for Romanian drivers.
  //
  // Chosen once at load: the "language" setting ('auto' | 'ro' | 'en');
  // 'auto' follows the WME language from the URL ("/ro/editor" -> ro,
  // anything else -> en). Changing it needs a page reload.
  // `L(ro, en)` picks the string for the current language.
  // ---------------------------------------------------------------------
  const LANG = (() => {
    let pref = 'auto';
    try {
      const saved = JSON.parse(window.localStorage.getItem('wme-ro-tools-settings') || '{}');
      if (saved && (saved.language === 'ro' || saved.language === 'en')) pref = saved.language;
    } catch (e) {
      // no storage - auto
    }
    if (pref !== 'auto') return pref;
    return /^\/ro(?:[-_/]|$)/i.test(window.location.pathname) ? 'ro' : 'en';
  })();
  const L = (ro, en) => (LANG === 'ro' || en === undefined ? ro : en);

  // ---------------------------------------------------------------------
  // Customizable content texts (v0.42, Paul: the Romanian texts that end up
  // on the map / in UR replies can be personalized - or translated into
  // another language). Defaults are Romanian. Stored in
  // `settings.customTexts` ({ key: text }); an empty value = default.
  // Read through `CT(key)` every time, so changes apply without reload.
  // `{v}` = value, `{i}` / `{n}` = message number / total.
  // ---------------------------------------------------------------------
  const CUSTOM_TEXT_DEFS = [
    { group: 'ur', key: 'ur.paragraph', def: '⠀━◆━⠀', label: L('Separator paragraf (rând gol)', 'Paragraph separator (blank line)') },
    { group: 'ur', key: 'ur.line', def: '⠀-◇-⠀', label: L('Separator rând nou', 'Line break separator') },
    { group: 'ur', key: 'ur.msgHeader', def: '--- Mesaj {i}/{n} ---', label: L('Mesaj lung: antet bucată', 'Long message: part header') },
    { group: 'ur', key: 'ur.msgNext', def: '--- Urmează mesajul {i}/{n} ---', label: L('Mesaj lung: „urmează”', 'Long message: "next part"') },
    { group: 'ur', key: 'ur.msgEnd', def: '--- Sfârșitul mesajelor ---', label: L('Mesaj lung: final', 'Long message: end') },
    { group: 'ti', key: 'ti.height.chip', def: '⚠️H.max. = {v}m⚠️', label: L('Gabarit: caseta din Înspre', 'Height: Towards chip') },
    { group: 'ti', key: 'ti.height.tts', def: '... Atenție! Gabarit înălțime {v} metri', label: L('Gabarit: TTS', 'Height: TTS') },
    { group: 'ti', key: 'ti.weight.chip', def: '🚛⚠️ {v} t max ⚠️🚛', label: L('Tonaj: caseta din Înspre', 'Weight: Towards chip') },
    { group: 'ti', key: 'ti.weight.tts', def: '... Atenție! Maxim {v} tone', label: L('Tonaj: TTS', 'Weight: TTS') },
    { group: 'ti', key: 'ti.busTaxi.chip', def: '⚠️⛔Except.🚌Bus🚕Taxi⚠️', label: L('Bus/Taxi: caseta din Înspre', 'Bus/Taxi: Towards chip') },
    { group: 'ti', key: 'ti.busTaxi.tts', def: '... Atenție! Interzis cu excepția Bus, Taxi', label: L('Bus/Taxi: TTS', 'Bus/Taxi: TTS') },
    { group: 'ti', key: 'ti.ringRoad', def: 'Centura București', label: L('TTS pentru insigna DN „CB”', 'TTS for the DN "CB" shield') },
    // v0.45 (Paul): opening texts of the message to the suggester. {data} /
    // {ora} = when the suggestion was made, {nota} = the suggester's own
    // note (line removed when the note is not included).
    { group: 'es', key: 'es.introApprove', multiline: true, def: '👋 Salutare!\nAm aprobat editările pe care le-ai propus pentru harta Waze în data de {data}, {ora}, însă aș vrea să îți ofer câteva observații și recomandări care să te ajute să faci editări cât mai corecte pe viitor. 🙂\n✅ Aprobarea unei editări nu înseamnă neapărat că aceasta este complet corectă. Uneori, pentru a nu respinge întreaga contribuție, prefer să aprob editarea și apoi să fac eu ajustările necesare sau, după caz, să corectez ori să anulez anumite modificări.\n📝 Mai jos îți explic ce am observat, ce ar fi trebuit făcut diferit și de ce, astfel încât să îți fie mai ușor la următoarele editări.\n{nota}\nObservațiile mele:', label: L('Sugestii: început mesaj la APROBARE ({data}, {ora}, {nota})', 'Suggestions: message opening on APPROVAL ({data}, {ora}, {nota})') },
    { group: 'es', key: 'es.introReject', multiline: true, def: '👋 Salutare!\nAm verificat editările pe care le-ai propus pentru harta Waze în data de {data}, {ora}, însă de această dată nu le-am putut aproba.\nAș vrea să îți ofer câteva observații și recomandări care să te ajute să înțelegi ce a fost corect, ce trebuie îmbunătățit și cum să faci editări cât mai bune pe viitor. 🙂\n❌ Respingerea unei editări nu înseamnă neapărat că tot ceea ce ai făcut este greșit. Uneori, o editare poate conține atât modificări corecte, cât și unele care necesită ajustări. Din păcate, nu putem aproba doar o parte dintr-o editare, motiv pentru care poate fi necesară respingerea acesteia în întregime.\n📝 Mai jos îți explic ce am observat la fiecare modificare, ce ai făcut bine, ce ar fi trebuit făcut diferit și de ce, astfel încât să îți fie mai ușor la următoarele editări.\n{nota}\nObservațiile mele:', label: L('Sugestii: început mesaj la RESPINGERE ({data}, {ora}, {nota})', 'Suggestions: message opening on REJECTION ({data}, {ora}, {nota})') },
    { group: 'es', key: 'es.note', def: '🗒️ Nota ta: „{text}”', label: L('Sugestii: nota utilizatorului ({text})', "Suggestions: the user's note ({text})") },
    { group: 'es', key: 'es.ok', def: 'Corect', label: L('Sugestii: modificare corectă', 'Suggestions: correct change') },
    { group: 'es', key: 'es.bad', def: 'Greșit', label: L('Sugestii: modificare greșită', 'Suggestions: wrong change') },
    { group: 'es', key: 'es.redo', def: 'O refac eu', label: L('Sugestii: o refac eu', "Suggestions: I'll redo it") },
    { group: 'es', key: 'es.outro', def: '', label: L('Sugestii: text la final (opțional)', 'Suggestions: closing text (optional)') },
    { group: 'voice', key: 'voice.distance', def: 'În 800 de metri,', label: L('Distanță', 'Distance') },
    { group: 'voice', key: 'voice.CONTINUE', def: 'continuă pe', label: L('Continuă', 'Continue') },
    { group: 'voice', key: 'voice.TURN_RIGHT', def: 'virează la dreapta pe', label: L('Virează la dreapta', 'Turn right') },
    { group: 'voice', key: 'voice.TURN_LEFT', def: 'virează la stânga pe', label: L('Virează la stânga', 'Turn left') },
    { group: 'voice', key: 'voice.KEEP_RIGHT', def: 'ține dreapta pe', label: L('Ține dreapta', 'Keep right') },
    { group: 'voice', key: 'voice.KEEP_LEFT', def: 'ține stânga pe', label: L('Ține stânga', 'Keep left') },
    { group: 'voice', key: 'voice.EXIT_RIGHT', def: 'ieși prin dreapta pe', label: L('Ieși prin dreapta', 'Exit right') },
    { group: 'voice', key: 'voice.EXIT_LEFT', def: 'ieși prin stânga pe', label: L('Ieși prin stânga', 'Exit left') },
    { group: 'voice', key: 'voice.UTURN', def: 'întoarce-te pe', label: L('Întoarce-te', 'U-turn') },
    { group: 'voice', key: 'voice.ROUNDABOUT', def: 'la sensul giratoriu ieși pe', label: L('Sens giratoriu', 'Roundabout') },
  ];
  const CUSTOM_TEXT_DEFAULTS = Object.fromEntries(CUSTOM_TEXT_DEFS.map((d) => [d.key, d.def]));
  // `settings` is declared further down; CT is only called at run time.
  function CT(key) {
    const own = settings && settings.customTexts && settings.customTexts[key];
    return typeof own === 'string' && own.trim() !== '' ? own : CUSTOM_TEXT_DEFAULTS[key];
  }

  // Version history shown in the "Ce e nou" window (UI text, Romanian).
  // New features / complex changes only (0.35, 0.36...); bug-fix releases
  // (0.34.1, 0.34.2...) bump the version but are not listed here - the full
  // history is in the project's CHANGELOG.md.
  const VERSION_HISTORY = [
    { v: '0.69', items: [
      L('Scurtături Tastatură: grupul „WME RO Tools” are acum toate pericolele fără tastă în WME (cu „None” până le dai o tastă) - le poți aloca direct din dialog sau din meniul „⚠️PH”. Scriptul ține minte tastele, inclusiv pentru „Taie segmentul”.', 'Keyboard Shortcuts: the "WME RO Tools" group now lists every hazard without a key in WME ("None" until you give it one) - assign them right in the dialog or from the "⚠️PH" menu. The script remembers the keys, also for "Cut segment".'),
    ] },
    { v: '0.68', items: [
      L('Scurtături pentru pericolele care n-au tastă în WME (Curbe periculoase, Zonă școlară, Trecere cale ferată, camerele…): în meniul „⚠️PH”, click pe „⌨” de lângă pericol și apeși combinația dorită. Scriptul o ține minte și o arată și în Scurtături Tastatură.', 'Shortcuts for the hazards that have no key in WME (Sharp curve, School zone, Railroad crossing, the cameras…): in the "⚠️PH" menu, click "⌨" next to the hazard and press the combination you want. The script remembers it and also lists it in Keyboard Shortcuts.'),
    ] },
    { v: '0.67', items: [
      L('„Mutare noduri” păstrează unghiul cu care pleacă din nod celelalte drumuri (primul punct de geometrie se mută odată cu nodul) și scoate automat punctele de geometrie inutile de lângă nod (bifă în panou).', '"Move nodes" keeps the angle the other roads leave the node with (their first geometry point moves with the node) and automatically removes unneeded geometry points near the node (checkbox in the panel).'),
    ] },
    { v: '0.66', items: [
      L('„Mutare noduri” la intersecții și bifurcații (ex. ieșire de autostradă): „In” merge mereu - drumurile care continuă în linie preiau traseul (se pot suprapune); la „Out” drumul de continuare se alege după unghi, apoi după același nume / tip de drum, iar dacă tot nu e clar îl alegi tu din panou.', '"Move nodes" at intersections and forks (e.g. a motorway exit): "In" always works - the roads that continue straight on take the path (they may overlap); for "Out" the continuing road is picked by angle, then by the same name / road type, and if it is still unclear you pick it in the panel.'),
    ] },
    { v: '0.65', items: [
      L('Butonul „⚠️PH” din bara rapidă deschide o copie a meniului WME „+” > Pericol: toate tipurile, cu aceleași grupe (Semafoare, Camere), iconițe și scurtături; cele dezactivate în WME apar estompate. Alegerea pornește plasarea direct, și pentru tipurile fără scurtătură (ex. Pod îngust, Zonă școlară).', 'The "⚠️PH" button of the quick bar opens a copy of WME\'s "+" > Hazard menu: every type, with the same groups (Traffic lights, Cameras), icons and shortcuts; types disabled in WME are dimmed. Picking one starts placing it directly, also for the types without a shortcut (e.g. Narrow bridge, School zone).'),
    ] },
    { v: '0.64', items: [
      L('Voce la benzi: iconița difuzorului (tăiat = „Fără voce”, normal = „Cu voce”) arată pe hartă virajele ale căror benzi au la „Voce” altceva decât „Implicit Waze”: pe segmentul de intrare, înainte de intersecție, în toată zona vizibilă, și lângă săgeata verde când selectezi segmentul.', 'Lane voice: a speaker icon (crossed out = "Display only", normal = "Display and voice") marks on the map the turns whose lanes have a "Voice" setting other than "Waze default": on the approach segment before the intersection, everywhere in view, and next to the green arrow when you select the segment.'),
    ] },
    { v: '0.63', items: [
      L('Hărți externe: deasupra siglei Google din dreapta jos, iconițe care deschid OpenStreetMap, Yandex, HERE WeGo și Mapillary la centrul hărții.', 'External maps: icons above the Google logo at the bottom right open OpenStreetMap, Yandex, HERE WeGo and Mapillary at the map centre.'),
    ] },
    { v: '0.62', items: [
      L('„Scurtături Taste”: butonul „🎹 Tastatură” desenează tastatura cu tastele alocate (Ctrl / Shift / Alt rămân apăsate, combinațiile se văd pe rând), cu numele comenzii la hover și lista scurtăturilor ordonată după tastă, plus comenzile fără tastă („None”).', '"Keyboard shortcuts": the "🎹 Keyboard" button draws the keyboard with the assigned keys (Ctrl / Shift / Alt stay pressed, one combination at a time), the action name on hover and the list of shortcuts sorted by key, plus the actions without a key ("None").'),
      L('Meniul „+” și „Straturi hartă”: un cerculeț albastru arată comenzile care au scurtătură în WME, dar fără tastă alocată; click pe el o găsește în „Scurtături Taste”.', 'The "+" menu and "Map layers": a small blue ring marks the actions that have a WME shortcut but no key assigned; clicking it finds the action in "Keyboard shortcuts".'),
    ] },
    { v: '0.61', items: [
      L('Ora și minutul la datele din conversațiile UR (și la celelalte date lungi din panoul lateral), ex. „25 Noiembrie 2026, 20:17”.', 'Hour and minute on the dates in UR conversations (and the other long dates in the side panel), e.g. "25 November 2026, 20:17".'),
    ] },
    { v: '0.60', items: [
      L('Drumuri închise: la Editează, Duplicat, Ziua următoare și Șterge din fereastra unei închideri, dacă aceeași închidere e pusă și pe alte segmente, alegi unde se aplică: doar segmentul acesta, toată strada, toate segmentele cu aceeași închidere sau tot evenimentul.', 'Road closures: for Edit, Duplicate, Next day and Delete in a closure window, if the same closure is also on other segments you pick where it applies: this segment only, the whole street, every segment with the same closure or the whole event.'),
    ] },
    { v: '0.59', items: [
      L('WME Bug fix: avertizare când un loc modificat are două vârfuri identice una după alta (WME refuză atunci salvarea cu „geometrie invalidă”); un click pe „Curăță” le șterge (nesalvat, anulabil).', 'WME Bug fix: warning when an edited place has two identical consecutive vertices (WME then refuses to save with "invalid geometry"); one click on "Clean" removes them (unsaved, undoable).'),
    ] },
    { v: '0.58', items: [
      L('Note de hartă: titlul apare pe hartă, în mijlocul notei (ca numele locurilor), iar dacă ții mouse-ul puțin deasupra notei se deschide o fereastră cu titlul, textul, comentariile, blocarea, expirarea și autorii. Ambele se pot opri din setări.', 'Map notes: the title is shown on the map, in the middle of the note (like place names), and if you rest the mouse over a note a window opens with its title, text, comments, lock, expiry and authors. Both can be turned off in the settings.'),
    ] },
    { v: '0.57', items: [
      L('Istoricul segmentului: eticheta „Included Sugestie de <editor>” nu mai e tăiată - se văd linkul spre profilul editorului și butonul de chat 💬.', 'Segment history: the "Included Suggestion by <editor>" badge is no longer cut off - the editor profile link and the 💬 chat button are visible.'),
    ] },
    { v: '0.56', items: [
      L('Monitor resurse: „⏺ Analiză continuă” - analiza tuturor scripturilor rulează cât vrei tu (lucrezi normal, poți închide monitorul; jos rămâne un indicator cu „⏹ Oprește”), cu fir ocupat în medie, modificări în pagină și cadre lungi pe script.', 'Resource monitor: "⏺ Continuous analysis" - the all-scripts analysis runs as long as you want (work normally, you can close the monitor; a small indicator with "⏹ Stop" stays at the bottom), with average main-thread load, DOM changes and long frames per script.'),
    ] },
    { v: '0.55', items: [
      L('Monitor de resurse (link „📊 Monitor resurse” în setări): cât procesor consumă fiecare funcție a scriptului, memoria și încărcarea paginii, cadrele lungi pe script și o analiză de 5 s a tuturor scripturilor. Plus: pastilele de pe hartă nu mai consumă procesor când harta stă pe loc.', 'Resource monitor ("📊 Resource monitor" link in the settings): how much CPU each function of the script uses, page memory and load, long frames per script and a 5 s analysis of all scripts. Also: the map pills no longer use CPU while the map is idle.'),
    ] },
    { v: '0.54', items: [
      L('Insigna de drum din numele străzii: la un segment cu strada fără insignă (DC300, DJ105B, DN1, A1, E60, DEX…), butonul „🛡 Setează insigna” din panou o setează automat (ex. DC300 → Drum Comunal „300”).', 'Road shield from the street name: for a segment whose street has no shield (DC300, DJ105B, DN1, A1, E60, DEX…), the "🛡 Set the shield" button in the panel sets it automatically (e.g. DC300 → Communal road "300").'),
    ] },
    { v: '0.53', items: [
      L('Căutare locație îmbunătățită: click-ul în afară nu mai sare la un rezultat, caseta se golește după alegere, rezultatele au sursa și distanța, apar și străzile / locurile de pe hartă, poți căuta după ID de segment sau de loc și ai istoricul ultimelor căutări.', 'Better location search: clicking outside no longer jumps to a result, the box is emptied after a pick, results show source and distance, streets / places on the map appear too, you can search by segment or place ID and you get the history of recent searches.'),
    ] },
    { v: '0.52', items: [
      L('Pastilele de publicare (portocaliu / verde / albastru): textul se încadrează pe mai multe rânduri și au linkul „📜 Istoric recent” - modificările recente ale segmentului (ce s-a schimbat, cine, când, starea pe Livemap), încărcate doar la cerere.', 'Publish pills (orange / green / blue): the text wraps and they have a "📜 Recent history" link - the recent edits of the segment (what changed, who, when, Livemap status), loaded only on demand.'),
    ] },
    { v: '0.51', items: [
      L('Drumuri închise: cu mouse-ul pe simbolul unei închideri vezi detaliile ei (descriere, interval, sens, noduri, detectarea traficului, cine a creat-o / actualizat-o) și ai butoanele „Editează” (deschide direct formularul), „Duplicat”, „Ziua următoare” și „Șterge”.', 'Road closures: hovering a closure symbol shows its details (description, period, direction, nodes, traffic detection, who created / updated it) with "Edit" (opens the form directly), "Duplicate", "Next day" and "Delete" buttons.'),
    ] },
    { v: '0.50', items: [
      L('Pastila de nivel 1: cu mouse-ul deasupra alegi rapid nivelul de blocare pentru segment.', 'Level 1 pill: hover it to quickly pick the lock level for the segment.'),
    ] },
    { v: '0.49', items: [
      L('Buton 🔗 lângă căutare: lipești un permalink WME (și beta), un link Google Maps / Waze sau coordonate și mergi acolo fără reîncărcarea paginii - deschizi tot sau doar locația / segmentele / locul / UR-ul; setările straturilor sunt ignorate, iar „↩ Înapoi” te duce unde lucrai.', '🔗 button next to search: paste a WME permalink (beta too), a Google Maps / Waze link or coordinates and go there without reloading the page - open everything or only the location / segments / place / UR; layer settings are ignored, and "↩ Go back" returns you to where you were working.'),
    ] },
    { v: '0.48', items: [
      L('Hartă mai aerisită: problemele de hartă la jumătate, pericolele permanente mai mici, camerele și trecerile CF la mărimea celorlalte pericole.', 'Less crowded map: map problems at half size, permanent hazards smaller, cameras and railroad crossings at the size of the other hazards.'),
      L('Semafoarele în fundal: se desenează sub segmente și nu mai fură clicul (Alt apăsat le aduce deasupra).', 'Traffic lights in the background: drawn under segments, they no longer steal the click (hold Alt to bring them on top).'),
    ] },
    { v: '0.47', items: [
      L('Junction Box: când selectezi, creezi sau modifici un JB, o avertizare arată rutele nepermise (dinspre ce segment, spre ce segment, de ce), cu ruta desenată pe hartă.', 'Junction Box: when you select, create or edit a JB, a warning shows its routes that are not allowed (from which segment, to which segment, why), with the route drawn on the map.'),
      L('Pastilă portocalie discretă (lacăt + 1) lângă segmentele blocate la nivelul 1.', 'Discreet orange pill (lock + 1) next to segments locked at level 1.'),
      L('Lungimea în timp real, într-o pastilă lângă cursor, cât desenezi un segment nou.', 'Live length in a pill next to the cursor while drawing a new segment.'),
    ] },
    { v: '0.46', items: [
      L('Poze din linkuri în UR / MP: buton 🖼 lângă link, poza se vede într-o fereastră în editor, cu zoom, mutare și rotire (imgbb, imgur, postimg, linkuri directe; punctul de după link e ignorat).', 'Pictures from links in UR / MP: 🖼 button next to the link, the picture opens in a window inside the editor, with zoom, pan and rotate (imgbb, imgur, postimg, direct links; a dot after the link is ignored).'),
    ] },
    { v: '0.45', items: [
      L('Sugestii de hartă: după respingere, modificările apar într-o listă în dreapta sus; cele nemarcate greșite se aplică pe hartă - inclusiv segment nou, neasfaltat, viraje și întoarceri U. Pentru nume de stradă și numere de imobil pe drum fără nume poți alege un nume din jur.', 'Map suggestions: after rejecting, the changes go to a list at the top right; those not marked wrong can be applied - including a new segment, unpaved, turns and U-turns. For street names and house numbers on an unnamed road you can pick a nearby name.'),
      L('„💬 Trimite în chat”: analiza ajunge în chatul WME cu utilizatorul (tu apeși Trimite), utilă și când aprobi sugestia. Întoarcerile U sunt numite clar în analiză.', '"💬 Send in chat": the review goes to the WME chat with the user (you press Send), useful also when you approve. U-turns are clearly named in the review.'),
      L('Mesajul către utilizator începe cu un text de aprobare sau de respingere (data și ora sugestiei completate automat), opțional cu nota lui; textele se pot modifica din „Texte personalizabile”.', 'The message to the user starts with an approval or rejection text (date and time of the suggestion filled in), optionally with his note; the texts can be changed in "Customizable texts".'),
    ] },
    { v: '0.44', items: [
      L('Sugestii de hartă: „📝 Analiză modificări” - fiecare modificare propusă cu stare (corectă / greșită / o refac eu), explicație și „Aplică pe hartă” pentru tip drum, nume stradă și numere de imobil.', 'Map suggestions: "📝 Review changes" - each proposed change with a status (correct / wrong / I\'ll redo it), an explanation and "Apply on the map" for road type, street name and house numbers.'),
      L('Fereastra de respingere e mai mare, cu lista modificărilor de inserat, „Inserează analiza” și ciornă păstrată pe fiecare sugestie. După respingere poți aplica modificările bune.', 'The rejection dialog is bigger, with the list of changes to insert, "Insert the review" and a draft kept per suggestion. After rejecting you can apply the good changes.'),
    ] },
    { v: '0.43', items: [L(
      'La pornirea WME, scriptul verifică dacă pe Greasy Fork există o versiune nouă și afișează un anunț cu butonul „Actualizează”. Verificare manuală din setări: „Verifică actualizări”.',
      'When WME starts, the script checks Greasy Fork for a new version and shows a notice with an "Update" button. Manual check in the settings: "Check for updates".'
    )] },
    { v: '0.42', items: [
      L('Textele în română care ajung pe hartă sau în răspunsurile UR (separatoare, „Mesaj lung”, avertizări și TTS la viraje, simulare vocală) se pot personaliza sau traduce din setări → „Texte personalizabile”, cu export / import JSON.',
        'The Romanian texts that end up on the map or in UR replies (separators, "Long message", turn warnings and TTS, voice simulation) can be customized or translated in the settings → "Customizable texts", with JSON export / import.'),
      L('Opțiunile care repară probleme ale WME au eticheta „WME Bug fix”.', 'Options that work around WME bugs are marked "WME Bug fix".'),
    ] },
    { v: '0.41', items: [L(
      'Script bilingv: interfața e în română sau engleză, după limba WME (sau aleasă din setări: Auto / Română / English). Textele care ajung pe hartă (TTS, avertizări, insigne) rămân în română.',
      'Bilingual script: the interface is in Romanian or English, following the WME language (or chosen in the settings: Auto / Română / English). Texts that end up on the map (TTS, warnings, road shields) stay in Romanian.'
    )] },
    { v: '0.40', items: [L(
      'Coordonatele GPS din conversațiile problemelor de hartă (44.223232, 23.0909034 sau 45°03\'19.8"N 26°25\'37.8"E) devin clicabile: click centrează harta pe punct, cu un cerc care pulsează.',
      'GPS coordinates in map problem conversations (44.223232, 23.0909034 or 45°03\'19.8"N 26°25\'37.8"E) become clickable: a click centers the map on the point, with a pulsing circle.'
    )] },
    { v: '0.39', items: [L(
      'Stare Livemap mai clară: „Editat: …” (când s-a modificat) și „Live: …” (când a apărut sau va apărea pe Livemap - ultima asamblare de acum X ore / asamblare din data și ora / estimat). Aceleași texte pe bulinele de pe hartă, în tooltip-ul din bara segmentului și într-un rând nou sub „Ultima actualizare” în panoul lateral.',
      'Clearer Livemap status: "Edited: …" (when it was changed) and "Live: …" (when it reached or will reach Livemap - latest build X hours ago / build of date and time / estimated). The same texts on the map pills, in the segment toolbar tooltip and in a new line under "Last update" in the sidebar.'
    )] },
    { v: '0.38', items: [L(
      'Pastilele de pe hartă apar acum și pentru modificările deja pe Livemap din ultimul build (verde) și pentru cele recente (albastru), nu doar pentru cele nepublicate (portocaliu). Se poate opri din setări.',
      'Map pills now also show edits already on Livemap from the latest build (green) and recent ones (blue), not only unpublished ones (orange). Can be turned off in the settings.'
    )] },
    { v: '0.37', items: [L(
      'Stare publicare pe Livemap: verde = modificare intrată în ultimul build (deja pe Livemap), albastru = recentă (până la 3 zile înainte), gri = mai veche, portocaliu = încă nu. Lângă iconiță apare vechimea („1d 21h”, „3d”); aceleași culori și în panoul lateral.',
      'Livemap publish status: green = edit included in the latest build (already on Livemap), blue = recent (up to 3 days before), grey = older, orange = not yet. The edit age is shown next to the icon ("1d 21h", "3d"); same colors in the sidebar.'
    )] },
    { v: '0.36', items: [L(
      '„Instrucțiuni viraje”: casetele de text și insignele au un mâner „⋮” - le tragi la stânga / dreapta în aceeași zonă; TTS-ul automat se reface.',
      '"Turn instructions": text boxes and shields have a "⋮" handle - drag them left / right within the same area; the automatic TTS is rebuilt.'
    )] },
    { v: '0.35', items: [L(
      'Fereastra „Ce e nou”: după o actualizare vezi ce s-a schimbat față de versiunea ta; „Changelog complet” și linkul din setări arată tot istoricul.',
      '"What\'s new" window: after an update you see what changed since your version; "Full changelog" and the settings link show the whole history.'
    )] },
    { v: '0.34', items: [
      L('„Instrucțiuni viraje”: ⚡ Implicit (insigna + numele local al drumului-țintă, „»” în Înspre, TTS), „»” și „·” la cursor, „+ nume local”.',
        '"Turn instructions": ⚡ Default (shield + local name of the target road, "»" in Towards, TTS), "»" and "·" at the cursor, "+ local name".'),
      L('Insigne tastate (A2, DN1A, E60, DEx12, DJ601, DC43, CB) și insignele văzute pe hartă în județ - fără segmente helper.',
        'Typed shields (A2, DN1A, E60, DEx12, DJ601, DC43, CB) and the shields seen on the map in the county - no helper segments needed.'),
      L('Avertizări gabarit / tonaj / Bus-Taxi în Înspre și TTS; unelte TTS (⟳ Tot, +P, +Î, 🗑) și simulare vocală completă.',
        'Height / weight / Bus-Taxi warnings in Towards and TTS; TTS tools (⟳ All, +P, +T, 🗑) and full voice simulation.'),
    ] },
    { v: '0.33', items: [
      L('„Scurtături Tastatură”: căutare, căutare după tastă, confirmare înainte să iei o tastă deja alocată.',
        '"Keyboard shortcuts": search, search by key, confirmation before taking a key that is already assigned.'),
      L('Tastele afișate în Straturi hartă și în meniul „+”; butoane rapide pentru straturi în dreapta hărții.',
        'Keys shown in Map layers and in the "+" menu; quick layer buttons on the right of the map.'),
    ] },
    { v: '0.32', items: [L(
      '„Mesaj lung”: previzualizare live, opțiunea de rânduri noi, se deschide lângă fereastra UR și preia textul scris; caseta UR are 12 rânduri.',
      '"Long message": live preview, line-break option, opens next to the UR window and takes over the text already typed; the UR box has 12 lines.'
    )] },
    { v: '0.31', items: [L(
      'Răspunsuri UR: rândurile noi devin separatoare vizibile (aplicația Waze nu le afișează), cu previzualizare înainte de trimitere.',
      'UR replies: line breaks become visible separators (the Waze app does not show them), with a preview before sending.'
    )] },
    { v: '0.30', items: [L(
      'Avertizările salvate cu „Salvează oricum” rămân într-o listă pe sesiune (fereastră + indicator), cu buton „du-mă acolo”.',
      'Warnings saved with "Save anyway" stay in a per-session list (window + badge), with a "take me there" button.'
    )] },
    { v: '0.29', items: [L('„HN rapid” plasează pe orice segment al aceleiași străzi (cel mai apropiat de click).', '"Quick HN" places numbers on any segment of the same street (the one closest to the click).')] },
    { v: '0.28', items: [L('Ciorna răspunsului la UR (caseta + „Mesaj lung”) se păstrează pe fiecare UR și revine după reîncărcarea ferestrei.', 'The UR reply draft (box + "Long message") is kept per UR and restored after the window reloads.')] },
    { v: '0.27', items: [L('Eticheta „Oraș, Județ” de deasupra hărții se reface singură când WME o lasă doar cu țara.', 'The "City, County" label above the map is restored when WME drops it to just the country.')] },
    { v: '0.26', items: [L('Issue Tracker: harta poate arăta toate problemele deschise, iar lista rămâne filtrată.', 'Issue Tracker: the map can show all open issues while the list stays filtered.')] },
    { v: '0.25', items: [L('Bulinele „nepublicat” stau acum sub panourile WME (fereastra UR, Straturi, panoul lateral).', 'The "unpublished" pills now stay under the WME panels (UR window, Layers, sidebar).')] },
    { v: '0.22', items: [L('„HN rapid” pornește singur stratul Numere imobile; „Taie segmentul” acceptă click-uri mult mai departe de segment.', '"Quick HN" turns on the house numbers layer by itself; "Cut segment" accepts clicks much farther from the segment.')] },
    { v: '0.20', items: [L('Setări cu descriere scurtă + „More…” pentru detalii.', 'Settings with a short description + "More…" for details.')] },
  ];
  const LS_SEEN_VERSION = 'wme-ro-tools.seenVersion';
  // Public page on Greasy Fork (Paul, 2026-10-19).
  const GREASYFORK_URL = 'https://greasyfork.org/ro/scripts/601073-wme-ro-tools';
  const GREASYFORK_FEEDBACK_URL = `${GREASYFORK_URL}/feedback`;
  // Shown on first install and on top of the full changelog (Paul, v0.40.1).
  const DEV_WARNING_TEXT = L(
    'Script în dezvoltare și testare, destinat comunității Waze din România. Funcțiile se pot schimba de la o versiune la alta și unele pot avea erori. Verifică editările înainte de a salva. Problemele și sugestiile le poți trimite pe Greasy Fork, la ',
    'Script in development and testing, intended for the Waze community in Romania. Features may change from one version to another and some may have bugs. Check your edits before saving. Send problems and suggestions on Greasy Fork, in '
  );

  // localStorage key (per-origin, not per-script) for settings saved from
  // the UserScripts panel tab.
  const SETTINGS_STORAGE_KEY = 'wme-ro-tools-settings';

  // ---------------------------------------------------------------------
  // Config
  // ---------------------------------------------------------------------

  // ---------------------------------------------------------------------
  // Resource monitor (v0.54.1). Paul: the editor felt laggy, the tab at
  // 50-60% CPU in Chrome's Task Manager - "nu știu dacă scriptul acesta
  // începe să consume multe resurse [...] un buton care deschide o
  // fereastră care să monitorizeze resursele consumate de acest script".
  // Every periodic function of the script (setInterval polls, rAF loops,
  // the closure hover) runs through `perfFn` / `perfRaf`, which add up
  // calls and time per name (2 performance.now() per call). The window
  // shows them per second, plus page figures (JS heap, DOM, layers,
  // loaded objects, main-thread estimate), long frames per script
  // (long-animation-frame entries) and, on demand, a 5 s analysis of all
  // scripts: WME SDK / layout / DOM-query calls timed and attributed by
  // call stack (userscript name / extension file / WME). Chrome gives no
  // per-script memory, only the page's.
  // ---------------------------------------------------------------------
  const perfStats = new Map(); // name -> { n, ms, max }

  function perfRun(name, fn, args) {
    const t = performance.now();
    try {
      return fn(...args);
    } finally {
      const d = performance.now() - t;
      let e = perfStats.get(name);
      if (!e) {
        e = { n: 0, ms: 0, max: 0 };
        perfStats.set(name, e);
      }
      e.n++;
      e.ms += d;
      if (d > e.max) e.max = d;
    }
  }

  function perfFn(name, fn) {
    return (...args) => perfRun(name, fn, args);
  }

  function perfRaf(name, fn) {
    return requestAnimationFrame((ts) => perfRun(name, fn, [ts]));
  }

  const PERF_PANEL_ID = 'wme-ro-tools-perf';
  const PERF_WINDOW_S = 5;
  const PERF_LABELS = {
    unpublishedWarnRafLoop: L('Pastile publicare - poziționare', 'Publish pills - positioning'),
    unpublishedWarnRescan: L('Pastile publicare - căutare', 'Publish pills - scan'),
    lock1Raf: L('Pastile nivel 1 - poziționare', 'Level 1 pills - positioning'),
    lock1Rescan: L('Pastile nivel 1 - căutare', 'Level 1 pills - scan'),
    segmentRafLoop: L('Segment selectat - insignă lungime', 'Selected segment - length badge'),
    multiSegmentRafLoop: L('Segmente selectate - lungimi', 'Selected segments - lengths'),
    rafLoop: L('Nod selectat - unghiuri / lungimi', 'Selected node - angles / lengths'),
    moveNodesLengthBadgesRafLoop: L('Mutare noduri - lungimi', 'Moving nodes - lengths'),
    drawLenFrame: L('Desenare segment - lungime', 'Drawing a segment - length'),
    drawLenWatch: L('Desenare segment - detectare', 'Drawing a segment - detection'),
    checkSelection: L('Selecție - verificare', 'Selection check'),
    publishSidebarRefresh: L('Stare publicare în panou', 'Publish status in the panel'),
    enforceSidebarOpen: L('Panou lateral mereu deschis', 'Sidebar always open'),
    urBulkPoll: L('UR - formular / acțiuni', 'UR - form / actions'),
    coordPoll: L('Coordonate', 'Coordinates'),
    imgPoll: L('Imagini locuri', 'Place images'),
    jbPoll: L('Intersecții (JB)', 'Junction boxes'),
    mapIconsApply: L('Iconițe hartă compacte', 'Compact map icons'),
    plPoll: L('Buton „Deschide un link”', '"Open a link" button'),
    emPoll: L('Hărți externe (dreapta jos)', 'External maps (bottom right)'),
    rsPoll: L('Buton insignă de drum', 'Road shield button'),
    srPoll: L('Căutare locație', 'Location search'),
    esPoll: L('Editare rapidă / sugestii', 'Quick edit / suggestions'),
    savedWarnPoll: L('Avertismente salvare', 'Save warnings'),
    kbLayerPoll: L('Scurtături / butoane straturi', 'Shortcuts / layer buttons'),
    kbViewPoll: L('Scurtături - vizualizare tastatură', 'Shortcuts - keyboard view'),
    tiPoll: L('Instrucțiuni viraj', 'Turn instructions'),
    lvbPoll: L('Voce la benzi (săgeți viraj)', 'Lane voice (turn arrows)'),
    lvaPoll: L('Voce la benzi (harta)', 'Lane voice (map)'),
    scSyncPoll: L('Scurtături (salvarea tastelor)', 'Shortcuts (saving the keys)'),
    rcHover: L('Drumuri închise - hover', 'Road closures - hover'),
    mnRaf: L('Note hartă - titluri', 'Map notes - titles'),
    mnRescan: L('Note hartă - căutare', 'Map notes - scan'),
    mnHover: L('Note hartă - hover', 'Map notes - hover'),
    dvgPoll: L('Vârfuri duplicate la locuri', 'Duplicate place vertices'),
    svePoll: L('Erori la salvare: viraje', 'Save errors: turns'),
    hmfPoll: L('Pericole mutate cu drumul', 'Hazards moved with the road'),
    quickBarRefresh: L('Bara rapidă segment', 'Segment quick bar'),
  };

  const perfState = { timer: null, hist: [], loaf: [], loafObs: null, idle: { sum: 0, t0: 0, on: false } };

  // Script / file name from one stack line.
  function perfWho(line) {
    let m = /userscript\.html\?name=([^&:)]+)/.exec(line);
    if (m) {
      let n = m[1];
      // Tampermonkey encodes the name twice ("URO%252B" -> "URO+").
      for (let i = 0; i < 2; i++) {
        try {
          n = decodeURIComponent(n);
        } catch (e) {
          break;
        }
      }
      return n.replace(/\.user\.js$/, '');
    }
    m = /chrome-extension:\/\/[^/]+\/(?:[^:)]*\/)?([^/:)?]+)/.exec(line);
    if (m) return `${m[1]} (ext.)`;
    if (/waze\.com/.test(line)) return 'WME';
    return null;
  }

  function perfWhoFromStack(stack) {
    let wme = false;
    for (const line of String(stack || '').split('\n').slice(1)) {
      if (/roPerfProbe/.test(line)) continue;
      const w = perfWho(line);
      if (!w) continue;
      if (w === 'WME') {
        wme = true;
        continue;
      }
      return w;
    }
    return wme ? 'WME' : L('altul', 'other');
  }

  function perfLoafStart() {
    if (perfState.loafObs || typeof window.PerformanceObserver === 'undefined') return;
    try {
      perfState.loafObs = new window.PerformanceObserver((list) => {
        const now = performance.now();
        for (const e of list.getEntries()) {
          const by = {};
          for (const sc of e.scripts || []) {
            const w = perfWho(sc.sourceURL || '') || (sc.sourceURL ? L('altul', 'other') : L('necunoscut (cod din pagină)', 'unknown (inline code)'));
            by[w] = (by[w] || 0) + sc.duration;
          }
          perfState.loaf.push({ t: now, d: e.duration, by });
        }
        perfState.loaf = perfState.loaf.filter((x) => now - x.t < 30000);
      });
      perfState.loafObs.observe({ type: 'long-animation-frame', buffered: false });
    } catch (e) {
      perfState.loafObs = null;
    }
  }

  // Main-thread estimate: idle time reported by requestIdleCallback.
  function perfIdleStart() {
    const idle = perfState.idle;
    if (idle.on || typeof window.requestIdleCallback !== 'function') return;
    idle.on = true;
    idle.sum = 0;
    idle.t0 = performance.now();
    const tick = (dl) => {
      if (!idle.on) return;
      idle.sum += dl.timeRemaining();
      window.requestIdleCallback(tick);
    };
    window.requestIdleCallback(tick);
  }

  // Orphaned notification timers (v0.56.2). Found in Paul's session: every
  // WazeWrap alert (toastr 2.1.5 with a progress bar) leaves a 10 ms
  // setInterval running forever after the toast is gone - 262 of them took
  // a whole core while the editor was idle. Detection: for 400 ms, count
  // the distinct `.toast-progress` elements that getComputedStyle is called
  // on while they are no longer in the page (that is what the leaked
  // `updateProgress` does). Rechecked every 5 s while the monitor is open.
  function perfOrphanToastsCheck() {
    if (perfState.orphanBusy) return;
    perfState.orphanBusy = true;
    const orig = window.getComputedStyle;
    const seen = new Set();
    try {
      window.getComputedStyle = function roPerfProbe(el, ...a) {
        if (el && el.classList && el.classList.contains('toast-progress') && !el.isConnected) seen.add(el);
        return orig.call(window, el, ...a);
      };
    } catch (e) {
      perfState.orphanBusy = false;
      return;
    }
    setTimeout(() => {
      try {
        window.getComputedStyle = orig;
      } catch (e) {
        // ignore
      }
      perfState.orphans = seen.size;
      perfState.orphanT = performance.now();
      perfState.orphanBusy = false;
    }, 400);
  }

  function perfSnapshot() {
    const snap = {};
    perfStats.forEach((v, k) => {
      snap[k] = { n: v.n, ms: v.ms };
    });
    return { t: performance.now(), snap };
  }

  function perfCell(tr, text, right) {
    const td = document.createElement('td');
    td.textContent = text;
    td.style.cssText = `padding:1px 6px; ${right ? 'text-align:right; font-variant-numeric:tabular-nums;' : ''}`;
    tr.appendChild(td);
    return td;
  }

  function perfTable(head, rows) {
    const tb = document.createElement('table');
    tb.style.cssText = 'width:100%; border-collapse:collapse; font-size:11.5px; margin:2px 0 8px;';
    const th = document.createElement('tr');
    head.forEach((h, i) => {
      const c = perfCell(th, h, i > 0);
      c.style.fontWeight = '600';
      c.style.opacity = '0.75';
    });
    tb.appendChild(th);
    for (const r of rows) {
      const tr = document.createElement('tr');
      r.forEach((v, i) => perfCell(tr, v, i > 0));
      tb.appendChild(tr);
    }
    return tb;
  }

  function perfSection(parent, title) {
    const h = document.createElement('div');
    h.textContent = title;
    h.style.cssText = 'font-weight:600; margin:6px 0 2px;';
    parent.appendChild(h);
  }

  function perfRender(box) {
    const body = box.querySelector('.ro-perf-body');
    if (!body) return;
    const now = perfSnapshot();
    perfState.hist.push(now);
    while (perfState.hist.length > PERF_WINDOW_S + 1) perfState.hist.shift();
    const base = perfState.hist[0];
    const secs = Math.max(0.001, (now.t - base.t) / 1000);
    const rows = [];
    let total = 0;
    for (const [k, v] of Object.entries(now.snap)) {
      const b = base.snap[k] || { n: 0, ms: 0 };
      const ms = (v.ms - b.ms) / secs;
      const n = (v.n - b.n) / secs;
      total += ms;
      if (n > 0) rows.push({ k, ms, n, max: (perfStats.get(k) || {}).max || 0 });
    }
    rows.sort((a, b) => b.ms - a.ms);
    body.textContent = '';

    perfSection(body, L(`${SCRIPT_NAME} - funcții periodice (ultimele ${Math.round(secs)} s)`, `${SCRIPT_NAME} - periodic functions (last ${Math.round(secs)} s)`));
    const tot = document.createElement('div');
    tot.style.cssText = 'font-size:12px; margin-bottom:2px;';
    tot.textContent = L(`Total: ${total.toFixed(1)} ms/s ≈ ${(total / 10).toFixed(1)}% dintr-un nucleu`, `Total: ${total.toFixed(1)} ms/s ≈ ${(total / 10).toFixed(1)}% of one core`);
    body.appendChild(tot);
    body.appendChild(
      perfTable(
        [L('Funcție', 'Function'), L('apeluri/s', 'calls/s'), 'ms/s', L('max ms', 'max ms')],
        rows.slice(0, 14).map((r) => [PERF_LABELS[r.k] || r.k, r.n.toFixed(1), r.ms.toFixed(2), r.max.toFixed(1)])
      )
    );

    perfSection(body, L('Pagina (tot editorul, toate scripturile)', 'Page (whole editor, all scripts)'));
    const page = [];
    const idle = perfState.idle;
    if (idle.on) {
      const el = performance.now() - idle.t0;
      if (el > 1500) {
        page.push([L('Fir principal ocupat (estimare)', 'Main thread busy (estimate)'), `${Math.max(0, Math.min(100, 100 - (idle.sum / el) * 100)).toFixed(0)}%`]);
        idle.sum = 0;
        idle.t0 = performance.now();
        perfState.lastBusy = page[0][1];
      } else if (perfState.lastBusy) page.push([L('Fir principal ocupat (estimare)', 'Main thread busy (estimate)'), perfState.lastBusy]);
    }
    const mem = performance.memory;
    if (mem) page.push([L('Memorie JS (heap)', 'JS memory (heap)'), `${Math.round(mem.usedJSHeapSize / 1048576)} / ${Math.round(mem.jsHeapSizeLimit / 1048576)} MB`]);
    page.push([L('Elemente DOM', 'DOM elements'), String(document.getElementsByTagName('*').length)]);
    if (!perfState.orphanT || performance.now() - perfState.orphanT > 5000) perfOrphanToastsCheck();
    if (perfState.orphans != null) {
      page.push([
        L('Notificări rămase active (bucle orfane)', 'Notifications still running (orphan loops)'),
        perfState.orphans ? L(`⚠️ ${perfState.orphans} - reîncarcă tabul`, `⚠️ ${perfState.orphans} - reload the tab`) : '0 ✓',
      ]);
    }
    try {
      const Wm = window.W;
      if (Wm && Wm.map && Wm.map.getLayers) page.push([L('Straturi hartă', 'Map layers'), String(Wm.map.getLayers().length)]);
      if (Wm && Wm.model) {
        page.push([
          L('Obiecte încărcate', 'Loaded objects'),
          L(
            `${Wm.model.segments.getObjectArray().length} segm. · ${Wm.model.nodes.getObjectArray().length} noduri · ${Wm.model.venues.getObjectArray().length} locuri`,
            `${Wm.model.segments.getObjectArray().length} segm. · ${Wm.model.nodes.getObjectArray().length} nodes · ${Wm.model.venues.getObjectArray().length} places`
          ),
        ]);
      }
    } catch (e) {
      // WME internals changed - skip
    }
    body.appendChild(perfTable([L('Indicator', 'Metric'), L('Valoare', 'Value')], page));

    perfSection(body, L('Cadre lungi (peste 50 ms) în ultimele 30 s, pe script', 'Long frames (over 50 ms) in the last 30 s, per script'));
    const cut = performance.now() - 30000;
    const by = {};
    let frames = 0;
    for (const f of perfState.loaf) {
      if (f.t < cut) continue;
      frames++;
      for (const [w, d] of Object.entries(f.by)) by[w] = (by[w] || 0) + d;
    }
    const lrows = Object.entries(by)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([w, d]) => [w, `${Math.round(d)} ms`]);
    if (!perfState.loafObs) lrows.push([L('indisponibil în acest browser', 'not available in this browser'), '']);
    else if (!lrows.length) lrows.push([L('niciunul', 'none'), '']);
    body.appendChild(perfTable([L(`Script (${frames} cadre)`, `Script (${frames} frames)`), L('timp', 'time')], lrows));

    perfAnRender(body);
  }

  // ---------------------------------------------------------------------
  // All-scripts analysis (v0.55: 5 s; v0.56: also open-ended, until
  // stopped). Paul: "dă-mi un buton de stop și lasă-mă să ruleze cât vreau
  // eu analiza [...] chiar dacă închid monitorul de resurse, să rămână doar
  // un mic indicator undeva că analiza rulează în continuare". While it
  // runs, a few hot page APIs (shared prototypes, so other scripts' calls go
  // through them too) are timed and attributed by call stack; it also counts
  // DOM changes, long frames per script and the main-thread idle time.
  // Everything is restored on stop. Auto-stop after PERF_AN_MAX_MS.
  // ---------------------------------------------------------------------
  const PERF_AN_MAX_MS = 30 * 60 * 1000;
  const PERF_AN_IND_ID = 'wme-ro-tools-perf-an';
  const perfAn = { running: false };

  function perfFmtDur(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  // Rows + summary from the current (running) or last (finished) analysis.
  function perfAnResult(src) {
    const dur = (src.end || performance.now()) - src.t0;
    const rows = Object.entries(src.agg)
      .sort((a, b) => b[1].ms - a[1].ms)
      .slice(0, 15)
      .map(([w, v]) => [w, String(v.n), v.ms.toFixed(0), `${((v.ms / Math.max(1, dur)) * 100).toFixed(1)}%`, src.loafBy[w] ? `${Math.round(src.loafBy[w])}` : '']);
    if (!rows.length) rows.push([L('niciun apel', 'no calls'), '', '', '', '']);
    const busy = dur > 1500 ? `${Math.max(0, Math.min(100, 100 - (src.idle / dur) * 100)).toFixed(0)}%` : '…';
    const summary = L(
      `Durată ${perfFmtDur(dur)} · fir principal ocupat în medie ${busy} · ${src.mutBatches} loturi / ${src.mutRecs} modificări în pagină · ${src.loafN} cadre lungi (${Math.round(src.loafMs)} ms)`,
      `Duration ${perfFmtDur(dur)} · main thread busy on average ${busy} · ${src.mutBatches} batches / ${src.mutRecs} DOM changes · ${src.loafN} long frames (${Math.round(src.loafMs)} ms)`
    );
    return { dur, rows, summary };
  }

  function perfAnRender(body) {
    let src = null;
    let title = '';
    if (perfAn.running) {
      src = perfAn;
      title = perfAn.limitMs
        ? L(`Analiză toate scripturile - în curs (${perfFmtDur(performance.now() - perfAn.t0)} / ${perfFmtDur(perfAn.limitMs)})`, `All-scripts analysis - running (${perfFmtDur(performance.now() - perfAn.t0)} / ${perfFmtDur(perfAn.limitMs)})`)
        : L(`Analiză toate scripturile - în curs (${perfFmtDur(performance.now() - perfAn.t0)}), o oprești tu`, `All-scripts analysis - running (${perfFmtDur(performance.now() - perfAn.t0)}), you stop it`);
    } else if (perfState.analysis) {
      src = perfState.analysis;
      title = L(`Analiză toate scripturile - ${src.startedAt}, ${perfFmtDur(src.end - src.t0)}`, `All-scripts analysis - ${src.startedAt}, ${perfFmtDur(src.end - src.t0)}`);
    }
    if (!src) return;
    const res = perfAnResult(src);
    perfSection(body, title);
    const sum = document.createElement('div');
    sum.style.cssText = 'font-size:11.5px; margin-bottom:2px;';
    sum.textContent = res.summary;
    body.appendChild(sum);
    body.appendChild(perfTable([L('Script', 'Script'), L('apeluri', 'calls'), 'ms', L('% timp', '% time'), L('cadre lungi ms', 'long frames ms')], res.rows));
    const note = document.createElement('div');
    note.style.cssText = 'font-size:11px; opacity:0.7; margin-top:-4px;';
    note.textContent = L(
      '„ms” = doar apelurile la WME SDK (hartă / date), măsurătorile de layout și căutările în pagină, cronometrate și atribuite după cine le-a făcut - un indiciu, nu tot timpul fiecărui script; la scripturile cu foarte multe apeluri ieftine e umflat de măsurarea însăși. „cadre lungi” = timpul scriptului în cadrele de peste 50 ms (blocaje simțite).',
      '"ms" = only calls to the WME SDK (map / data), layout reads and page queries, timed and attributed to whoever made them - an indication, not each script\'s full time; for scripts with very many cheap calls it is inflated by the measuring itself. "long frames" = the script\'s time in frames over 50 ms (felt stalls).'
    );
    body.appendChild(note);
  }

  function perfAnIndicator() {
    let el = document.getElementById(PERF_AN_IND_ID);
    const show = perfAn.running && !document.getElementById(PERF_PANEL_ID);
    if (!show) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      const t = currentTheme();
      el = document.createElement('div');
      el.id = PERF_AN_IND_ID;
      el.style.cssText = `position:fixed; left:50%; bottom:34px; transform:translateX(-50%); z-index:100003; display:flex; align-items:center; gap:8px; padding:5px 8px 5px 12px; background:${t.menuBg}; color:${t.menuText}; border:1px solid #f18200; border-radius:16px; box-shadow:0 4px 14px rgba(0,0,0,0.35); font:12px/1.3 Rubik, Arial, sans-serif;`;
      const txt = document.createElement('span');
      txt.className = 'ro-perf-an-txt';
      const mk = (label, title, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.title = title;
        b.style.cssText = 'padding:2px 9px; font-size:12px; border:1px solid rgba(128,128,128,.6); border-radius:12px; background:transparent; color:inherit; cursor:pointer;';
        b.addEventListener('click', fn);
        return b;
      };
      el.append(
        txt,
        mk(L('📊 Vezi', '📊 View'), L('Deschide monitorul de resurse cu rezultatele de până acum', 'Open the resource monitor with the results so far'), () => perfOpen()),
        mk(L('⏹ Oprește', '⏹ Stop'), L('Oprește analiza și arată rezultatele', 'Stop the analysis and show the results'), () => perfAnStop(true))
      );
      document.body.appendChild(el);
    }
    const txt = el.querySelector('.ro-perf-an-txt');
    const s = L(`🔬 Analiza scripturilor rulează · ${perfFmtDur(performance.now() - perfAn.t0)}`, `🔬 Script analysis running · ${perfFmtDur(performance.now() - perfAn.t0)}`);
    if (txt.textContent !== s) txt.textContent = s;
  }

  function perfAnStart(limitMs) {
    if (perfAn.running) return;
    const agg = {};
    const restore = [];
    const wrapProto = (proto, name) => {
      if (!proto || typeof proto[name] !== 'function') return;
      const orig = proto[name];
      proto[name] = function roPerfProbe(...a) {
        const t = performance.now();
        try {
          return orig.apply(this, a);
        } finally {
          const d = performance.now() - t;
          const w = perfWhoFromStack(new Error().stack);
          const e = agg[w] || (agg[w] = { n: 0, ms: 0 });
          e.n++;
          e.ms += d;
        }
      };
      restore.push(() => {
        proto[name] = orig;
      });
    };
    Object.assign(perfAn, {
      running: true,
      t0: performance.now(),
      end: 0,
      limitMs: limitMs || 0,
      startedAt: new Date().toLocaleTimeString(),
      agg,
      restore,
      oldLimit: Error.stackTraceLimit,
      mutBatches: 0,
      mutRecs: 0,
      loafN: 0,
      loafMs: 0,
      loafBy: {},
      idle: 0,
    });
    Error.stackTraceLimit = 25;
    try {
      const P = (o) => (o ? Object.getPrototypeOf(o) : null);
      for (const m of ['getPixelFromLonLat', 'getLonLatFromPixel', 'getZoomLevel', 'getMapCenter', 'getMapExtent']) wrapProto(P(sdk.Map), m);
      for (const dm of ['Segments', 'Nodes', 'Venues', 'Streets', 'Cities']) {
        for (const m of ['getById', 'getAll']) wrapProto(P(sdk.DataModel[dm]), m);
      }
      wrapProto(P(sdk.Editing), 'getSelection');
      wrapProto(window.Element.prototype, 'getBoundingClientRect');
      for (const m of ['querySelector', 'querySelectorAll']) {
        wrapProto(window.Element.prototype, m);
        wrapProto(window.Document.prototype, m);
      }
    } catch (e) {
      // partial wrap is fine
    }
    try {
      perfAn.mo = new window.MutationObserver((list) => {
        perfAn.mutBatches++;
        perfAn.mutRecs += list.length;
      });
      perfAn.mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {
      perfAn.mo = null;
    }
    try {
      perfAn.po = new window.PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          perfAn.loafN++;
          perfAn.loafMs += e.duration;
          for (const sc of e.scripts || []) {
            const w = perfWho(sc.sourceURL || '') || (sc.sourceURL ? L('altul', 'other') : 'WME/altul');
            perfAn.loafBy[w] = (perfAn.loafBy[w] || 0) + sc.duration;
          }
        }
      });
      perfAn.po.observe({ type: 'long-animation-frame', buffered: false });
    } catch (e) {
      perfAn.po = null;
    }
    if (typeof window.requestIdleCallback === 'function') {
      const tick = (dl) => {
        if (!perfAn.running) return;
        perfAn.idle += dl.timeRemaining();
        window.requestIdleCallback(tick);
      };
      window.requestIdleCallback(tick);
    }
    perfAn.timer = setInterval(() => {
      const el = performance.now() - perfAn.t0;
      if ((perfAn.limitMs && el >= perfAn.limitMs) || el >= PERF_AN_MAX_MS) {
        perfAnStop(!perfAn.limitMs);
        return;
      }
      perfAnIndicator();
    }, 1000);
    perfAnSyncButtons();
  }

  // `openMonitor`: show the results when the monitor is closed (the stop
  // came from the small indicator, or the open-ended run hit the cap).
  function perfAnStop(openMonitor) {
    if (!perfAn.running) return;
    perfAn.restore.forEach((f) => f());
    Error.stackTraceLimit = perfAn.oldLimit;
    clearInterval(perfAn.timer);
    try {
      if (perfAn.mo) perfAn.mo.disconnect();
      if (perfAn.po) perfAn.po.disconnect();
    } catch (e) {
      // ignore
    }
    perfAn.running = false;
    perfAn.end = performance.now();
    perfState.analysis = {
      t0: perfAn.t0,
      end: perfAn.end,
      startedAt: perfAn.startedAt,
      agg: perfAn.agg,
      mutBatches: perfAn.mutBatches,
      mutRecs: perfAn.mutRecs,
      loafN: perfAn.loafN,
      loafMs: perfAn.loafMs,
      loafBy: perfAn.loafBy,
      idle: perfAn.idle,
    };
    perfAnIndicator();
    perfAnSyncButtons();
    const box = document.getElementById(PERF_PANEL_ID);
    if (box) perfRender(box);
    else if (openMonitor) perfOpen();
  }

  // Monitor buttons follow the analysis state.
  function perfAnSyncButtons() {
    const box = document.getElementById(PERF_PANEL_ID);
    if (!box) return;
    const quick = box.querySelector('.ro-perf-an-quick');
    const cont = box.querySelector('.ro-perf-an-cont');
    if (!quick || !cont) return;
    quick.style.display = perfAn.running ? 'none' : '';
    cont.textContent = perfAn.running ? L('⏹ Oprește analiza', '⏹ Stop the analysis') : L('⏺ Analiză continuă (o oprești tu)', '⏺ Continuous analysis (you stop it)');
    cont.style.borderColor = perfAn.running ? '#f18200' : 'rgba(128,128,128,.6)';
  }

  function perfClose() {
    const box = document.getElementById(PERF_PANEL_ID);
    if (box) box.remove();
    clearInterval(perfState.timer);
    perfState.timer = null;
    perfState.idle.on = false;
    if (perfState.loafObs) {
      try {
        perfState.loafObs.disconnect();
      } catch (e) {
        // ignore
      }
      perfState.loafObs = null;
    }
    perfState.loaf = [];
    perfState.hist = [];
    // A running analysis keeps going - the small indicator takes over.
    perfAnIndicator();
  }

  function perfOpen() {
    if (document.getElementById(PERF_PANEL_ID)) return;
    const t = currentTheme();
    const box = document.createElement('div');
    box.id = PERF_PANEL_ID;
    box.style.cssText = `position:fixed; top:64px; right:16px; z-index:100003; width:460px; max-width:calc(100vw - 32px); max-height:calc(100vh - 90px); overflow:auto; background:${t.menuBg}; color:${t.menuText}; border:1px solid ${t.menuBorder}; border-radius:8px; box-shadow:0 8px 28px rgba(0,0,0,0.45); padding:10px 12px; box-sizing:border-box; font:12px/1.4 Rubik, Arial, sans-serif;`;
    const head = document.createElement('div');
    head.style.cssText = 'display:flex; align-items:center; gap:8px; margin-bottom:4px;';
    const title = document.createElement('div');
    title.textContent = L('📊 Monitor resurse', '📊 Resource monitor');
    title.style.cssText = 'font-weight:600; font-size:14px; flex:1;';
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '✕';
    x.title = L('Închide', 'Close');
    x.style.cssText = 'border:none; background:transparent; color:inherit; font-size:15px; cursor:pointer;';
    x.addEventListener('click', perfClose);
    head.append(title, x);
    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex; flex-wrap:wrap; gap:6px; margin:2px 0 6px;';
    const mkBtn = (cls, label, title, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = cls;
      b.textContent = label;
      b.title = title;
      b.style.cssText = 'padding:3px 10px; font-size:12px; border:1px solid rgba(128,128,128,.6); border-radius:14px; background:transparent; color:inherit; cursor:pointer;';
      b.addEventListener('click', fn);
      btnRow.appendChild(b);
      return b;
    };
    mkBtn(
      'ro-perf-an-quick',
      L('🔬 Analiză 5 s', '🔬 5 s analysis'),
      L(
        'Timp de 5 s cronometrează apelurile la WME SDK, măsurătorile de layout și căutările în pagină și arată ce script le face. Mută harta în timpul analizei ca să vezi ce încetinește la mișcare.',
        'For 5 s, times calls to the WME SDK, layout reads and page queries and shows which script makes them. Move the map during the analysis to see what slows panning.'
      ),
      () => perfAnStart(5000)
    );
    mkBtn(
      'ro-perf-an-cont',
      '',
      L(
        'Analiza rulează până o oprești (maxim 30 de minute): lucrează normal în editor, poți închide monitorul - jos rămâne un indicator cu „⏹ Oprește”. Cât rulează, editorul e puțin mai lent (fiecare apel măsurat își notează proveniența).',
        'The analysis runs until you stop it (30 minutes at most): work normally in the editor, you can close the monitor - a small indicator with "⏹ Stop" stays at the bottom. While it runs the editor is slightly slower (every measured call records where it came from).'
      ),
      () => (perfAn.running ? perfAnStop(false) : perfAnStart(0))
    );
    const bodyEl = document.createElement('div');
    bodyEl.className = 'ro-perf-body';
    const foot = document.createElement('div');
    foot.style.cssText = 'font-size:11px; opacity:0.7; margin-top:4px;';
    foot.textContent = L(
      'Chrome nu oferă memoria consumată de fiecare script, doar pe a paginii. Timpul funcțiilor periodice ale scriptului e măsurat exact; fereastra însăși consumă foarte puțin și se oprește când o închizi.',
      'Chrome gives no per-script memory, only the page\'s. The time of the script\'s periodic functions is measured exactly; the window itself costs very little and stops when closed.'
    );
    box.append(head, btnRow, bodyEl, foot);
    document.body.appendChild(box);
    perfState.hist = [perfSnapshot()];
    perfState.lastBusy = null;
    perfLoafStart();
    perfIdleStart();
    perfAnSyncButtons();
    perfAnIndicator();
    perfRender(box);
    perfState.timer = setInterval(() => perfRender(box), 1000);
  }

  // Selection-change poll interval - no confirmed SDK event for this.
  const SELECTION_POLL_MS = 350;

  // Poll interval for detecting whether the WME sidebar (#sidebar) is
  // hidden/collapsed, used by the "keep sidebar open" option.
  const FORCE_SIDEBAR_OPEN_POLL_MS = 500;
  // Tab opened by "Keep sidebar open" when the sidebar was left without one.
  const SIDEBAR_FALLBACK_TAB = 'issue_tracker';

  // Screen-pixel distance from the node for the LENGTH badge, along each
  // segment's direction. Kept clear of WME's native Junction Angle Info
  // circles (~44px from the node).
  const LENGTH_BADGE_OFFSET_PX = 84;

  // Pixel distance for the ANGLE badge, on the bisector between two
  // consecutive segments. Kept close to the node to overlap WME's own
  // Junction Angle Info circles by design.
  const ANGLE_BADGE_OFFSET_PX = 44;

  // Meters above which a node move is considered real drag, not rounding
  // noise between the Mercator conversion and SDK geometry.
  const DRAG_THRESHOLD_M = 0.05;

  const EARTH_RADIUS_M = 6371000;
  const TWO_PI = Math.PI * 2;

  // Viewport-edge margin (px) used when clamping a long segment's length
  // badge to stay on screen (see computeSegmentBadgePosition).
  const VIEWPORT_CLAMP_MARGIN_PX = 24;

  // Sideways offset (px, perpendicular to the segment) for the length
  // badge, so it doesn't sit directly on the segment line.
  const SEGMENT_LENGTH_BADGE_SIDE_OFFSET_PX = 20;

  // Window (px along the path) used to sample a segment's LOCAL direction
  // around a point (see pointAtLength) - on dense geometries the vector
  // between two adjacent vertices can be near (0,0), hence the min-vector
  // fallback below.
  const DIRECTION_SAMPLE_WINDOW_PX = 10;
  const MIN_DIRECTION_VECTOR_PX = 0.5;

  // Pixel gap below the selected segment's length badge for the
  // quick-action toolbar. Only a minimum/visual gap now - actual position
  // is computed separately (see computeQuickBarPosition) to avoid
  // overlapping vertical (N-S) segments.
  const QUICK_BAR_OFFSET_BELOW_BADGE_PX = 18;

  // Extra margin (px) added to half the toolbar's real width/height so it
  // never touches the segment line, regardless of orientation.
  const QUICK_BAR_CLEAR_MARGIN_PX = 12;

  // Extra fixed clearance (px) on top of the geometric clearance above,
  // so the toolbar also clears nearby native angle/direction arrows near
  // nodes without needing an explicit list of them.
  const QUICK_BAR_EXTRA_CLEARANCE_PX = 50;

  // Z-index for own UI elements (badge, bar, menus). Kept below native WME
  // modals (seen starting at z-index 999+, e.g. the restrictions modal at
  // 1002) but above the map layers.
  const OWN_UI_Z_INDEX = 500;
  const OWN_UI_MENU_Z_INDEX = 501;

  // Gap (px) between the quick-action bar and the vertical dropdown menus
  // (lock level / direction) it opens.
  const QUICK_BAR_DROPDOWN_GAP_PX = 2;

  // ---------------------------------------------------------------------
  // Light/dark colors for own UI elements (badge + bar + menus). We don't
  // rely on any specific dark-mode script; native WME dark theme sets
  // `wz-theme="dark"` on <html>, which is what detectDarkMode reads.
  // ---------------------------------------------------------------------

  const THEME_LIGHT = {
    badgeBg: 'rgba(255, 255, 255, 0.92)',
    badgeBorder: 'rgba(0, 0, 0, 0.25)',
    badgeText: '#2a2a2a',
    barBg: 'rgba(255, 255, 255, 0.92)',
    barBorder: 'rgba(0, 0, 0, 0.18)',
    barText: '#2a2a2a',
    menuBg: '#ffffff',
    menuBorder: 'rgba(0, 0, 0, 0.2)',
    menuText: '#2a2a2a',
    menuHoverBg: 'rgba(0, 0, 0, 0.06)',
    activeBg: 'rgba(25, 118, 210, 0.18)',
  };
  const THEME_DARK = {
    badgeBg: 'rgba(45, 45, 48, 0.92)',
    badgeBorder: 'rgba(255, 255, 255, 0.28)',
    badgeText: '#e8e8e8',
    barBg: 'rgba(45, 45, 48, 0.92)',
    barBorder: 'rgba(255, 255, 255, 0.22)',
    barText: '#e8e8e8',
    menuBg: '#2c2c2e',
    menuBorder: 'rgba(255, 255, 255, 0.22)',
    menuText: '#e8e8e8',
    menuHoverBg: 'rgba(255, 255, 255, 0.14)',
    activeBg: 'rgba(90, 170, 255, 0.32)',
  };

  // Reads WME's native `wz-theme` attribute on <html> as the source of
  // truth. Falls back to a background-color sample only if that attribute
  // is ever missing (#sidebar itself stays white even in dark theme, so
  // it's not a reliable primary signal).
  function detectDarkMode() {
    try {
      const theme = document.documentElement.getAttribute('wz-theme');
      if (theme === 'dark') return true;
      if (theme === 'light') return false;
    } catch (e) {
      // fall through to the color-sample fallback below
    }
    try {
      const bg = getComputedStyle(document.body).backgroundColor;
      const nums = bg.match(/[\d.]+/g);
      if (!nums || nums.length < 3) return false;
      const [r, g, b] = nums.map(Number);
      const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      return luminance < 0.5;
    } catch (e) {
      return false;
    }
  }

  function currentTheme() {
    return detectDarkMode() ? THEME_DARK : THEME_LIGHT;
  }

  let sdk = null;

  // State for the NODE tool (angle + length on node): active node,
  // connected segments (with precomputed info), DOM badges, drag state.
  const state = {
    nodeId: null,
    segments: [], // { segmentId, anchorLonLat, fixedRemainderM, lengthBadge, lastBearing, angleBadge }
    rafId: null,
    wasDragging: false,
  };

  // State for the SEGMENT tool (length on selected segment) - independent
  // of `state` (node and segment selection are mutually exclusive in WME).
  const segmentState = {
    segmentId: null,
    badge: null,
    rafId: null,
    quickBar: null, // quick-action toolbar DOM container
    quickBarEls: null, // refs to individual buttons in the bar
    quickBarRefreshId: null, // setInterval id for the bar's state refresh
    openDropdown: null, // currently open vertical menu (lock level / direction), if any
    dragHandle: null, // "⋮" handle for manually dragging the toolbar
    publishDot: null, // "published on Livemap" status dot
    publishDotLastStatus: null, // last shown 'status|age' key - avoids redundant DOM writes
    manualOffset: { dx: 0, dy: 0 }, // manual offset (px) on top of the auto-computed position, while the segment stays selected
    dragCleanup: null, // cleans up active drag listeners if a drag is in progress on deselect
  };

  // State for length badges on a MULTI-segment selection: one badge per
  // segment, no quick-action toolbar (that stays single-segment only).
  // Independent of `state`/`segmentState` - node/single-segment/multi-segment
  // selection are always mutually exclusive.
  const multiSegmentState = {
    segmentIds: [], // current selection's ids, to detect changes
    badges: new Map(), // segmentId -> badge DOM element
    rafId: null,
  };

  // ---------------------------------------------------------------------
  // Settings (own tab in the "UserScripts" sidebar panel)
  // ---------------------------------------------------------------------

  // Defaults - all existing tools on, matching pre-settings-tab behavior.
  const DEFAULT_SETTINGS = {
    // UI language: 'auto' (follows the WME URL locale) | 'ro' | 'en' - see LANG.
    language: 'auto',
    // Customizable content texts (CT, v0.42): { key: text }.
    customTexts: {},
    // v0.43: check Greasy Fork for a newer version when WME opens.
    updateCheck: true,
    // v0.44: helper for map edit suggestions (review, rejection dialog, apply).
    editSuggestionHelper: true,
    // v0.45: include the suggester's own note in the message (checkbox).
    esIncludeNote: false,
    // v0.45.8: on rejection, also put the message in the WME chat.
    esAlsoChat: false,
    nodeAngleLength: true, // angle + length on selected node
    segmentLength: true, // length on selected segment
    segmentAutomation: true, // segment parameter automation (unpaved/road type)
    segmentQuickBar: true, // quick-action toolbar near segment length badge
    uturnDetection: false, // U-turn detection + warning - DISABLED (see UTURN_FEATURE_AVAILABLE)
    urBulkSender: true, // bulk UR message sender
    // v0.40: GPS coordinates in UR/MP texts (decimal or DMS) become
    // clickable - a click centers the map on them.
    urCoordLinks: true,
    // v0.46: 🖼 preview button after image links in UR / MP conversations.
    urImagePreview: true,
    // v0.47: warning for Junction Box routes that are not allowed.
    jbWarnings: true,
    // Off by default (unlike the rest) - forces the WME sidebar to stay
    // open, correcting any collapse/hide. Defensive measure, may conflict
    // with legitimate native behavior on narrow screens.
    forceSidebarOpen: false,
    // "Move nodes" button in the segment quick-action bar - opens a panel
    // with Node A/Node B, each "inward"/"outward", moving the node along
    // existing geometry by a configurable distance (meters).
    moveNodesTool: true,
    // "HN rapid" button in the segment quick-action bar - opens a panel
    // for quickly adding sequential house numbers (prefix + incrementing/
    // decrementing letter or number).
    hnRapidTool: true,
    // Status dot in the selected segment's badge, right before the length,
    // showing whether the segment's last edit has reached Livemap yet.
    publishStatusIndicator: true,
    // "Cut segment" (✂️) button in the quick-action bar - arms a cut mode
    // with a visual indicator (white dot + dashed line anchored to the
    // segment geometry); a single map click cuts via
    // `sdk.DataModel.Segments.splitSegment`.
    cutSegmentTool: true,
    // Warning pill (⚠️) next to EVERY visible segment not yet published to
    // Livemap - not just the selected one (that's `publishStatusIndicator`).
    // Selection-independent watchdog, like `forceSidebarOpen`.
    unpublishedSegmentsWarning: true,
    // v0.47.1: orange lock-1 pill next to every visible level 1 segment.
    lock1Badges: true,
    // v0.58.0: map notes (map comments) - title on the map, like place
    // names, and an info window when the pointer rests on the note.
    mapNoteTitles: true,
    mapNoteHover: true,
    // v0.59.0 "WME Bug fix": warns about consecutive identical vertices in
    // places with unsaved geometry edits (Save would be refused) and offers
    // to remove them.
    dupVertexGuard: true,
    // v0.62.1 "WME Bug fix": a Save refused because of a turn (e.g. lane
    // voice on a lane that no longer goes straight) - show which turn it is.
    saveErrorTurns: true,
    // v0.62.2 "WME Bug fix": permanent hazards WME moves together with a
    // node / segment are sent on Save (otherwise refused: "too far").
    hazardMoveFix: true,
    // v0.47.5: live length pill while drawing a new segment.
    drawLengthBadge: true,
    // v0.51: Edit / Delete buttons when hovering a road closure marker.
    closureQuickActions: true,
    // v0.48: smaller map icons (map problems at half size, permanent
    // hazards ~10% smaller, camera / railroad pins at normal hazard size).
    compactMapIcons: true,
    // v0.48: traffic lights drawn under segments and not clickable (clicks
    // reach segments / nodes / MPs); hold Alt to bring them back on top.
    trafficLightsBehind: true,
    // v0.49: 🔗 button next to the top search box - open a WME permalink
    // (beta too) / Google Maps / Waze link / coordinates without reloading.
    permalinkTool: true,
    // v0.53: better location search (no jump on blur, box emptied after a
    // pick, Waze / Google + distance, results from the map, segment / place
    // ID, links, history).
    searchHelper: true,
    // v0.53.1: the Google logo opens Google Maps with the traffic layer.
    googleTrafficLink: true,
    // v0.63.0: icons above the Google logo open other maps (OSM, Yandex,
    // HERE, Mapillary) at the map centre.
    externalMapsBar: true,
    // v0.57: the "Included Suggestion by <editor>" badge in the segment
    // history wraps instead of cutting off the profile / chat buttons.
    suggestionBadgeWrap: true,
    // v0.61: hour and minute added to the WME "long" date format (UR
    // conversations, other side-panel dates).
    dateWithTime: true,
    // v0.54: button that sets the road shield from the street name.
    roadShieldButton: true,
    // v0.38: the map pills also show for 'fresh' (green, in the last
    // build) and 'recent' (blue) edits, not only for unpublished ones.
    publishPillsFreshRecent: true,
    // Restores the city/county name above the map when WME drops it to
    // just the country (WME bug - see `locationLabelFix`).
    locationLabelFix: true,
    // Keeps the reply being written to a UR/MP (native box + "Mesaj lung"
    // draft) and restores it if WME re-renders the conversation window.
    urDraftSaver: true,
    // After "Salvează oricum" (saving despite WME's validation warnings),
    // keeps those warnings in a session-only list (window + toolbar
    // indicator) with a "go to" button for each - see `initSavedWarnings`.
    savedWarningsList: true,
    // UR/MP replies: new lines are replaced with visible separators on Send
    // (the Waze app drops line breaks), with a preview first. Also the
    // state of the checkbox next to the native Send button.
    urReplaceNewlines: true,
    // "Mesaj lung" window: live preview (as the app shows it) to the right
    // of the draft box. Toggled from the window itself, not the settings tab.
    urLongLivePreview: true,
    // Keyboard shortcuts dialog: search/filter, lookup by key, confirm
    // before taking a key from another command; key hints in "Straturi
    // hartă" and the "+" menu (see `initShortcutsAndLayerButtons`).
    shortcutsHelper: true,
    // Quick toggle buttons under Layers / Reload / Permalink (right side):
    // Google places, extra satellite imagery, house numbers, hazards.
    layerQuickButtons: true,
    // "Instrucțiuni viraje" window: default fill, », ·, local name,
    // typed/seen road shields, warnings, TTS tools and full voice
    // simulation (see `initTurnInstructionsHelper`).
    turnInstructionsHelper: true,
    // v0.64.0: speaker icon next to the turn arrows whose lanes have a voice
    // setting other than "Waze default".
    laneVoiceBadge: true,
  };

  // U-turn detection/warning is unreliable and withdrawn until reworked:
  // no settings toggle, always off. Code kept for the future rework.
  const UTURN_FEATURE_AVAILABLE = false;

  let settings = { ...DEFAULT_SETTINGS };
  // key -> settings-tab checkbox, for settings changed from elsewhere.
  const settingsToggleEls = {};

  // Options that work around WME bugs (badge "WME Bug fix" in the
  // settings tab, v0.42).
  const WME_BUGFIX_KEYS = ['locationLabelFix', 'forceSidebarOpen', 'saveErrorTurns', 'hazardMoveFix'];

  function loadSettings() {
    try {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      const merged = { ...DEFAULT_SETTINGS, ...parsed };
      // Feature withdrawn for now - ignore a previously saved `true`.
      if (!UTURN_FEATURE_AVAILABLE) merged.uturnDetection = false;
      return merged;
    } catch (e) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch (e) {
      // localStorage unavailable (private mode, quota, etc.) - setting
      // stays valid for this session only.
      console.warn(`${SCRIPT_NAME}: nu am putut salva setările în localStorage.`, e);
    }
  }

  // ---------------------------------------------------------------------
  // "Keep sidebar open" (option, off by default)
  // ---------------------------------------------------------------------
  //
  // No SDK method exists for this - `sdk.Sidebar` only exposes
  // `registerScriptTab`/`removeScriptTab`, nothing about visibility.
  // `#sidebar` is wrapped by `<div class="app container-fluid
  // show-sidebar">`; the `show-sidebar` class is a vestige of an older
  // (Bootstrap) WME version and has no CSS effect today (no stylesheet
  // references it anymore).
  //
  // Since the exact hide mechanism can't be pinned down, we instead poll
  // the visible RESULT - if the sidebar looks hidden/collapsed to zero,
  // for any reason - and correct it immediately. This works regardless of
  // which mechanism actually caused the hide.
  function isSidebarHidden(sidebar) {
    if (!sidebar) return false;
    const style = getComputedStyle(sidebar);
    if (style.display === 'none' || style.visibility === 'hidden') return true;
    const rect = sidebar.getBoundingClientRect();
    if (rect.width === 0) return true;
    return false;
  }

  // Sidebar's natural width when open normally - used only as a last
  // resort (step 4 below) if the collapse comes from an external CSS
  // rule rather than an inline style we can just remove.
  const SIDEBAR_NATURAL_WIDTH_PX = 330;

  // v0.47.3 (Paul: "se închide și se redeschide... face un flickering și
  // îmi fug ferestrele"): act only when the sidebar has stayed hidden for
  // two polls in a row (~1 s), so a short hide during WME's own panel
  // switch is not fought (that back-and-forth was the flicker).
  let sidebarHiddenPolls = 0;

  function enforceSidebarOpen() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar || !isSidebarHidden(sidebar)) {
      sidebarHiddenPolls = 0;
      return;
    }
    sidebarHiddenPolls++;
    if (sidebarHiddenPolls < 2) return;

    // Step 1: restore the `show-sidebar` class on `.app`, in case a
    // future WME version starts relying on it again (currently inert).
    const appEl = document.querySelector('.app.container-fluid');
    if (appEl && !appEl.classList.contains('show-sidebar')) {
      appEl.classList.add('show-sidebar');
    }

    // Step 2: force `display`/`visibility` directly, covers an inline
    // `display:none`/`visibility:hidden` on `#sidebar`.
    if (isSidebarHidden(sidebar)) {
      sidebar.style.setProperty('display', 'flex', 'important');
      sidebar.style.setProperty('visibility', 'visible', 'important');
    }

    // Step 3: if still hidden, it's likely a WIDTH collapse (width/
    // flex-basis to 0) - clear any inline override of those properties so
    // the element regains its natural CSS width.
    if (isSidebarHidden(sidebar)) {
      ['width', 'min-width', 'flex-basis', 'flex'].forEach((prop) => sidebar.style.removeProperty(prop));
    }

    // Step 4, last resort: if the collapse comes from an external CSS rule
    // (not inline), force the measured natural width explicitly.
    if (isSidebarHidden(sidebar)) {
      sidebar.style.setProperty('width', `${SIDEBAR_NATURAL_WIDTH_PX}px`, 'important');
      sidebar.style.setProperty('min-width', `${SIDEBAR_NATURAL_WIDTH_PX}px`, 'important');
      sidebar.style.setProperty('flex', `0 0 ${SIDEBAR_NATURAL_WIDTH_PX}px`, 'important');
    }

    // Step 5: steps 1-4 only force the visual CSS result, not WME's
    // internal state of which tab is active. If no tab was active when
    // the sidebar got hidden, other native/script panels that position
    // themselves off real state (not our CSS) still behave as if no
    // sidebar column exists and overlap the one we forced visible.
    //
    // Fix: explicitly select a real tab so the sidebar keeps an active tab
    // recognized by the rest of the app. Since v0.47.3 (Paul: "hai să
    // încercăm cu a deschide issue_tracker") it is the Issue Tracker, not
    // `feature_editor` (the empty "nothing selected" screen).
    //
    // No SDK method for this. A synthetic click on the tab button
    // (`wz-navigation-item`) has no effect - WME ignores untrusted mouse
    // events there. What works: change the `tab` URL param via
    // `history.replaceState` (not `pushState`, would flood browser
    // history on every poll) and dispatch a `popstate` event manually -
    // the event WME's internal router listens for on URL changes.
    selectSidebarFallbackTab();
  }

  function selectSidebarFallbackTab() {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('tab') === SIDEBAR_FALLBACK_TAB) return;
      url.searchParams.set('tab', SIDEBAR_FALLBACK_TAB);
      history.replaceState(history.state, '', url.toString());
      window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    } catch (e) {
      // best-effort - if WME's routing ever changes, steps 1-4's CSS fix
      // still applies.
    }
  }

  let forceSidebarOpenIntervalId = null;

  function startForceSidebarOpenWatchdog() {
    if (forceSidebarOpenIntervalId) return;
    enforceSidebarOpen();
    forceSidebarOpenIntervalId = setInterval(perfFn('enforceSidebarOpen', enforceSidebarOpen), FORCE_SIDEBAR_OPEN_POLL_MS);
  }

  function stopForceSidebarOpenWatchdog() {
    if (forceSidebarOpenIntervalId) {
      clearInterval(forceSidebarOpenIntervalId);
      forceSidebarOpenIntervalId = null;
    }
    // Clear forced styles so the sidebar reverts to native behavior when
    // the option is turned off.
    const sidebar = document.getElementById('sidebar');
    if (sidebar) {
      ['display', 'visibility', 'width', 'min-width', 'flex-basis', 'flex'].forEach((prop) =>
        sidebar.style.removeProperty(prop)
      );
    }
  }

  // Builds the settings tab in the "UserScripts" sidebar panel, one
  // checkbox per tool. Toggling takes effect immediately (no page
  // refresh needed).
  async function buildSettingsTab() {
    let tabLabel;
    let tabPane;
    try {
      ({ tabLabel, tabPane } = await sdk.Sidebar.registerScriptTab());
    } catch (e) {
      console.error(`${SCRIPT_NAME}: nu am putut înregistra tab-ul de setări.`, e);
      return;
    }

    tabLabel.innerText = 'RO Tools';
    tabLabel.title = SCRIPT_NAME;

    const wrap = document.createElement('div');
    wrap.style.cssText = 'padding: 10px;';

    const title = document.createElement('h4');
    title.textContent = L(`${SCRIPT_NAME} - setări`, `${SCRIPT_NAME} - settings`);
    title.style.cssText = 'margin: 0 0 4px 0;';
    wrap.appendChild(title);

    const version = document.createElement('div');
    version.textContent = L(`Versiune: ${SCRIPT_VERSION} · `, `Version: ${SCRIPT_VERSION} · `);
    version.style.cssText = 'color: #888; font-size: 11px; margin-bottom: 12px;';
    const historyLink = document.createElement('a');
    historyLink.href = '#';
    historyLink.textContent = L('Ce e nou / istoric versiuni', "What's new / version history");
    historyLink.addEventListener('click', (ev) => {
      ev.preventDefault();
      showWhatsNew(true);
    });
    version.appendChild(historyLink);
    version.append(' · ');
    const gfLink = document.createElement('a');
    gfLink.href = GREASYFORK_URL;
    gfLink.target = '_blank';
    gfLink.rel = 'noopener noreferrer';
    gfLink.textContent = 'Greasy Fork / Feedback';
    gfLink.title = L('Pagina scriptului pe Greasy Fork: actualizări, descriere, raportare probleme', 'Script page on Greasy Fork: updates, description, bug reports');
    version.appendChild(gfLink);
    version.append(' · ');
    const updLink = document.createElement('a');
    updLink.href = '#';
    updLink.textContent = L('Verifică actualizări', 'Check for updates');
    updLink.addEventListener('click', (ev) => {
      ev.preventDefault();
      updLink.textContent = L('Se verifică…', 'Checking…');
      updateCheck(true, (latest) => {
        if (!latest) updLink.textContent = L('Verificare eșuată', 'Check failed');
        else if (compareVersions(latest, SCRIPT_VERSION) > 0) updLink.textContent = L(`Versiune nouă: ${latest}`, `New version: ${latest}`);
        else updLink.textContent = L('Ai ultima versiune ✓', 'You have the latest version ✓');
      });
    });
    version.appendChild(updLink);
    version.append(' · ');
    const perfLink = document.createElement('a');
    perfLink.href = '#';
    perfLink.textContent = L('📊 Monitor resurse', '📊 Resource monitor');
    perfLink.title = L('Cât procesor consumă funcțiile scriptului, plus memoria și încărcarea paginii', 'How much CPU the script functions use, plus the page memory and load');
    perfLink.addEventListener('click', (ev) => {
      ev.preventDefault();
      perfOpen();
    });
    version.appendChild(perfLink);
    wrap.appendChild(version);

    // Language selector (v0.41). Applied on page reload - LANG is fixed at load.
    const langRow = document.createElement('div');
    langRow.style.cssText = 'display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin:-6px 0 12px; font-size:12px;';
    const langLabel = document.createElement('span');
    langLabel.textContent = 'Limbă / Language:';
    const langSelect = document.createElement('select');
    langSelect.style.cssText = 'font-size:12px;';
    [
      ['auto', L('Auto (după limba WME)', 'Auto (WME language)')],
      ['ro', 'Română'],
      ['en', 'English'],
    ].forEach(([value, text]) => {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = text;
      langSelect.appendChild(o);
    });
    langSelect.value = settings.language || 'auto';
    const langNote = document.createElement('span');
    langNote.style.cssText = 'color:#f18200; display:none;';
    langNote.textContent = 'Reîncarcă pagina pentru a aplica. / Reload the page to apply.';
    langSelect.addEventListener('change', () => {
      settings.language = langSelect.value;
      saveSettings();
      langNote.style.display = 'inline';
    });
    langRow.append(langLabel, langSelect, langNote);
    wrap.appendChild(langRow);

    // `shortText`: one short line, always visible. `moreText`: full
    // explanation (optional) shown as a native tooltip on the "More…"
    // label - keeps the settings list scannable without losing detail.
    function addToggle(key, labelText, shortText, moreText) {
      const row = document.createElement('label');
      row.style.cssText = 'display: flex; align-items: flex-start; gap: 6px; margin-bottom: 10px; cursor: pointer;';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = !!settings[key];
      checkbox.style.cssText = 'margin-top: 2px;';
      settingsToggleEls[key] = checkbox;
      checkbox.addEventListener('change', () => {
        if (key === 'shortcutsHelper' || key === 'layerQuickButtons') {
          settings[key] = checkbox.checked;
          saveSettings();
          if (key === 'shortcutsHelper' && !checkbox.checked) {
            kbRemoveAllHints();
            const bar = document.getElementById(KB_TOOLBAR_ID);
            if (bar) bar.remove();
          }
          if (key === 'layerQuickButtons') layerBtnsRefresh();
          return;
        }
        if (key === 'turnInstructionsHelper') {
          settings[key] = checkbox.checked;
          saveSettings();
          if (!checkbox.checked) tiRemoveAll();
          return;
        }
        if (key === 'urReplaceNewlines') {
          settings[key] = checkbox.checked;
          saveSettings();
          urNlSyncCheckboxes();
          return;
        }
        if (key === 'jbWarnings') {
          settings[key] = checkbox.checked;
          saveSettings();
          if (!checkbox.checked) jbHide();
          return;
        }
        if (key === 'urImagePreview') {
          settings[key] = checkbox.checked;
          saveSettings();
          if (!checkbox.checked) imgRemoveAll();
          return;
        }
        if (key === 'savedWarningsList') {
          settings[key] = checkbox.checked;
          saveSettings();
          savedWarnRender();
          return;
        }
        if (key === 'locationLabelFix') {
          settings[key] = checkbox.checked;
          saveSettings();
          if (checkbox.checked) locationLabelSchedule();
          return;
        }
        settings[key] = checkbox.checked;
        saveSettings();
        // "Keep sidebar open" is unrelated to any active selection -
        // starts/stops its watchdog directly and returns early.
        if (key === 'forceSidebarOpen') {
          if (checkbox.checked) {
            startForceSidebarOpenWatchdog();
          } else {
            stopForceSidebarOpenWatchdog();
          }
          return;
        }
        // Same pattern as "Keep sidebar open" - selection-independent
        // watchdog, started/stopped directly.
        if (key === 'drawLengthBadge') return;
        if (key === 'closureQuickActions') {
          if (!checkbox.checked) rcHide();
          return;
        }
        if (key === 'searchHelper') {
          srPoll();
          return;
        }
        if (key === 'dateWithTime') {
          dateTimeApply();
          return;
        }
        if (key === 'permalinkTool') {
          if (checkbox.checked) plEnsureButton();
          else plRemoveAll();
          return;
        }
        if (key === 'compactMapIcons' || key === 'trafficLightsBehind') {
          mapIconsApply(true);
          return;
        }
        if (key === 'lock1Badges') {
          if (checkbox.checked) startLock1Badges();
          else stopLock1Badges();
          return;
        }
        if (key === 'mapNoteTitles' || key === 'mapNoteHover') {
          mapNotesSync();
          return;
        }
        if (key === 'dupVertexGuard') {
          if (checkbox.checked) startDvg();
          else stopDvg();
          return;
        }
        if (key === 'saveErrorTurns') {
          if (checkbox.checked) startSve();
          else stopSve();
          return;
        }
        if (key === 'hazardMoveFix') {
          if (checkbox.checked) startHmf();
          else stopHmf();
          return;
        }
        if (key === 'unpublishedSegmentsWarning') {
          if (checkbox.checked) {
            startUnpublishedWarnWatchdog();
          } else {
            stopUnpublishedWarnWatchdog();
          }
          return;
        }
        // Immediate effect: if the tool was just unchecked and was active
        // on the current selection, deactivate it now.
        if (!checkbox.checked) {
          if (key === 'nodeAngleLength' && state.nodeId) deactivate();
          if (key === 'segmentLength' && segmentState.segmentId) deactivateSegment();
          if (key === 'segmentLength' && multiSegmentState.badges.size) deactivateMultiSegment();
          if (key === 'segmentQuickBar' && segmentState.quickBar) removeQuickActionBar();
          if (key === 'moveNodesTool') {
            closeMoveNodesPanel();
            if (segmentState.quickBar && segmentState.segmentId) {
              removeQuickActionBar();
              createQuickActionBar(segmentState.segmentId);
            }
          }
          if (key === 'uturnDetection') removeUturnAlert();
          if (key === 'hnRapidTool') {
            closeHnPanel();
            if (segmentState.quickBar && segmentState.segmentId) {
              removeQuickActionBar();
              createQuickActionBar(segmentState.segmentId);
            }
          }
          if (key === 'publishStatusIndicator' && segmentState.publishDot) {
            segmentState.publishDot.style.display = 'none';
          }
          if (key === 'cutSegmentTool') {
            if (cutState.active) cutDisarm();
            if (segmentState.quickBar && segmentState.segmentId) {
              removeQuickActionBar();
              createQuickActionBar(segmentState.segmentId);
            }
            // Release the X shortcut too, if registered, so it's not left
            // reserved for a now-hidden button.
            scDelete(`${SCRIPT_ID}-cut-segment`);
          }
          if (key === 'urCoordLinks' && !checkbox.checked) coordUnlinkAll();
          if (key === 'urBulkSender') {
            urBulkClosePanel();
            if (urBulkState.triggerBtn) {
              urBulkState.triggerBtn.remove();
              urBulkState.triggerBtn = null;
            }
            urBulkState.formEl = null;
          }
          // segmentAutomation has no per-selection "active" state - it's
          // just a flag read in the click handlers.
        } else if (key === 'segmentQuickBar' && segmentState.segmentId && !segmentState.quickBar) {
          // Special case: segment already active (badge shown), only the
          // bar was missing - checkSelection() wouldn't re-trigger
          // (segmentId unchanged), so create the bar directly.
          createQuickActionBar(segmentState.segmentId);
        } else if (key === 'moveNodesTool' && segmentState.quickBar && segmentState.segmentId) {
          // Re-enable: bar already exists (another setting created it) -
          // rebuild it so the "Move nodes" button appears too.
          removeQuickActionBar();
          createQuickActionBar(segmentState.segmentId);
        } else if (key === 'hnRapidTool' && segmentState.quickBar && segmentState.segmentId) {
          // Re-enable: bar already exists - rebuild it so the "HN rapid"
          // button appears too.
          removeQuickActionBar();
          createQuickActionBar(segmentState.segmentId);
        } else if (key === 'cutSegmentTool') {
          // Re-enable: re-register the X shortcut + rebuild the bar if it
          // already exists.
          registerCutShortcut();
          if (segmentState.quickBar && segmentState.segmentId) {
            removeQuickActionBar();
            createQuickActionBar(segmentState.segmentId);
          }
        } else {
          // Re-enabled - force an immediate selection recheck instead of
          // waiting up to SELECTION_POLL_MS.
          checkSelection();
        }
      });

      const textWrap = document.createElement('div');
      const strong = document.createElement('div');
      strong.textContent = labelText;
      strong.style.cssText = 'font-weight: 600;';
      if (WME_BUGFIX_KEYS.includes(key)) {
        // v0.42 (Paul): mark the options that work around WME bugs.
        const chip = document.createElement('span');
        chip.textContent = 'WME Bug fix';
        chip.title = L(
          'Corectează un comportament greșit al WME. Poate deveni inutilă când Waze repară problema.',
          'Works around a WME bug. May become unnecessary once Waze fixes the problem.'
        );
        chip.style.cssText =
          'display:inline-block; margin-left:6px; padding:0 5px; border-radius:8px; background:#f18200; color:#fff; font:600 10px/16px Arial, sans-serif; vertical-align:1px; white-space:nowrap;';
        strong.appendChild(chip);
      }
      textWrap.appendChild(strong);
      if (shortText) {
        const small = document.createElement('div');
        small.style.cssText = 'color: #888; font-size: 11px;';
        small.textContent = shortText;
        if (moreText) {
          small.textContent = `${shortText} `;
          const more = document.createElement('span');
          more.textContent = 'More…';
          more.title = moreText;
          more.style.cssText = 'text-decoration: underline dotted; cursor: help; white-space: nowrap;';
          small.appendChild(more);
        }
        textWrap.appendChild(small);
      }

      row.appendChild(checkbox);
      row.appendChild(textWrap);
      wrap.appendChild(row);
    }

    addToggle(
      'nodeAngleLength',
      L('Unghi + lungime la nodul selectat', 'Angle + length on selected node'),
      L('Etichete de lungime + unghi la selectarea unui nod cu 2+ segmente.', 'Length + angle labels when selecting a node with 2+ segments.'),
      L('Etichete cu lungimea fiecărui segment + unghiuri (cât timp tragi nodul), la selectarea unui nod cu 2+ segmente conectate.', 'Labels with the length of each segment + angles (while dragging the node), when selecting a node with 2+ connected segments.')
    );
    addToggle(
      'segmentLength',
      L('Lungime la segmentul (segmentele) selectat(e)', 'Length on selected segment(s)'),
      L('Etichetă de lungime la selectarea unui segment sau mai multe.', 'Length label when selecting one or more segments.'),
      L('Etichetă cu lungimea totală la selectarea unui singur segment (+ bara de butoane rapide, dacă e activă) sau câte o etichetă per segment la selecția mai multor segmente deodată.', 'Total length label when selecting a single segment (+ the quick-action bar, if enabled), or one label per segment when selecting several segments at once.')
    );
    addToggle(
      'segmentAutomation',
      L('Automatizare parametri segment', 'Segment parameter automation'),
      L('Setează automat viteză/lock level/headlights la Neasfaltat/tip drum.', 'Auto-sets speed/lock level/headlights on Unpaved/road type.'),
      L('La apăsarea butonului Neasfaltat sau a unui buton de tip drum din panoul de detalii, setează automat viteză/lock level/headlights conform regulilor stabilite.', 'When clicking the Unpaved button or a road type button in the details panel, automatically sets speed/lock level/headlights according to the set rules.')
    );
    addToggle(
      'segmentQuickBar',
      L('Bară de butoane rapide', 'Quick-action bar'),
      L('Rând de iconițe rapide sub eticheta de lungime a segmentului.', 'Row of quick icons under the segment length label.'),
      L('Rând de iconițe sub eticheta de lungime a segmentului selectat: neasfaltat, faruri, HOV, nivel de blocare, direcție, HN rapid, taxă (toll), restricții. Necesită și "Lungime la segmentul selectat" activ (bara e poziționată relativ la etichetă).', 'Row of icons under the selected segment\'s length label: unpaved, headlights, HOV, lock level, direction, HN rapid, toll, restrictions. Also requires "Length on selected segment" enabled (the bar is positioned relative to the label).')
    );
    // 'uturnDetection' toggle hidden - feature withdrawn (UTURN_FEATURE_AVAILABLE).
    addToggle(
      'urBulkSender',
      L('Trimițător de mesaje lungi pentru UR', 'Long message sender for URs'),
      L('Împarte automat un mesaj lung în bucăți, la o Solicitare de actualizare.', 'Automatically splits a long message into parts, in an Update Request.'),
      L('Buton "Mesaj lung" lângă Trimite, în conversația unei Solicitări de actualizare (UR/PUR/MP): împarte automat un text de peste 2000 caractere în mai multe bucăți, trimise manual, una câte una.', '"Long message" button next to Send, in an Update Request conversation (UR/PUR/MP): automatically splits a text over 2000 characters into several parts, sent manually, one by one.')
    );
    addToggle(
      'updateCheck',
      L('Verifică actualizările la pornire', 'Check for updates on startup'),
      L('Anunță când pe Greasy Fork e o versiune nouă, cu buton de actualizare.', 'Tells you when Greasy Fork has a new version, with an update button.'),
      L('La deschiderea WME (cel mult o dată la 6 ore), scriptul citește versiunea de pe Greasy Fork. Dacă e mai nouă, apare sus un anunț cu „Actualizează” (deschide instalarea în Tampermonkey; apoi reîncarci WME), „Ce e nou” și „Mai târziu” (nu mai apare pentru acea versiune). Verificarea manuală: linkul „Verifică actualizări” de mai sus.', 'When WME opens (at most every 6 hours), the script reads the version on Greasy Fork. If it is newer, a notice appears at the top with "Update" (opens the install in Tampermonkey; then reload WME), "What\'s new" and "Later" (not shown again for that version). Manual check: the "Check for updates" link above.')
    );
    addToggle(
      'editSuggestionHelper',
      L('Ajutor pentru sugestiile de hartă', 'Map edit suggestions helper'),
      L('Analiză pe fiecare modificare propusă, mesaj la respingere sau în chat, aplicarea modificărilor bune după respingere.', 'Review each proposed change, message on rejection or in the chat, apply the good changes after rejecting.'),
      L('În fereastra „Sugestie hartă”: butonul „📝 Analiză modificări” deschide un panou cu fiecare modificare propusă (valoarea veche tăiată, cea nouă, locul; întoarcerile U sunt numite ca atare), cu stare (✔ corectă / ✖ greșită / ↻ o refac eu) și explicație. Mesajul compus merge în fereastra de respingere („Respinge cu acest mesaj” - ajunge prin e-mail) sau în chatul WME cu utilizatorul („💬 Trimite în chat” - tu apeși Trimite; merge și când aprobi sugestia). Fereastra nativă de respingere devine mai mare, are lista modificărilor (click = inserează la cursor) și „Inserează analiza”; textul se păstrează pe fiecare sugestie. După respingere, modificările apar într-o listă în dreapta sus (butonul 📝 de lângă Salvează o redeschide): cele care nu sunt marcate greșite se pot aplica pe hartă - segment nou, tip drum, nume stradă (cu nume din jur la alegere), număr de imobil, neasfaltat, viraje și întoarceri U - ca editări nesalvate, pe care le verifici și le salvezi. Textele de stare se pot personaliza din „Texte personalizabile”.', 'In the "Map suggestion" window: the "📝 Review changes" button opens a panel with each proposed change (old value struck out, new value, location; U-turns are named as such), a status (✔ correct / ✖ wrong / ↻ I\'ll redo it) and an explanation. The composed message goes to the rejection dialog ("Reject with this message" - sent by e-mail) or to the WME chat with the user ("💬 Send in chat" - you press Send; also works when you approve). The native rejection dialog gets bigger, with the list of changes (click = insert at the cursor) and "Insert the review"; the text is kept per suggestion. After rejecting, the changes go to a list at the top right (the 📝 button next to Save reopens it): those not marked wrong can be applied on the map - new segment, road type, street name (with nearby names to choose from), house number, unpaved, turns and U-turns - as unsaved edits you check and save. The status texts can be customized in "Customizable texts".')
    );
    addToggle(
      'jbWarnings',
      L('Avertizare rute nepermise în Junction Box', 'Junction Box: routes not allowed warning'),
      L('Când selectezi, creezi sau modifici un JB, arată rutele lui nepermise (dinspre ce segment, spre ce segment, de ce).', 'When you select, create or edit a JB, shows its routes that are not allowed (from which segment, to which segment, why).'),
      L('Doar cât timp e selectat un singur Junction Box (click pe el, imediat după ce îl creezi sau cât îl modifici): fereastra de sub bara de sus listează rutele nepermise - dinspre ce stradă / segment, spre ce stradă / segment, prin câte segmente și motivul (interzisă, viraj dificil, restricție după program sau pe vehicule). Mouse-ul pe un rând desenează ruta pe hartă. Nu apare dacă toate rutele sunt permise. ✕ o ascunde până se schimbă rutele. Utilă mai ales când un JB recreat apare cu ruta principală dezactivată (bug WME).', 'Only while a single Junction Box is selected (clicked, just created or being edited): the window under the top bar lists the routes that are not allowed - from which street / segment, to which street / segment, through how many segments and why (not allowed, difficult turn, scheduled or vehicle restriction). Hovering a row draws the route on the map. It does not appear if all routes are allowed. ✕ hides it until the routes change. Useful especially when a recreated JB comes with its main route disabled (WME bug).')
    );
    addToggle(
      'urImagePreview',
      L('Previzualizare poze din linkuri (UR / MP)', 'Image link preview (UR / MP)'),
      L('Buton 🖼 lângă linkurile din conversație; poza se deschide într-o fereastră în editor, cu zoom și mutare.', '🖼 button next to links in the conversation; the picture opens in a window inside the editor, with zoom and pan.'),
      L('În conversația UR / MP, după fiecare link apare 🖼. Click = fereastră în editor cu poza: rotița mouse-ului face zoom la cursor, tragi cu mouse-ul ca să muți poza, dublu-click = potrivește / 2x, butoane −/+, Potrivește, 1:1, rotire 90°, ↗ deschide linkul într-un tab nou, Esc închide. Fereastra se mută de bara de titlu și se redimensionează din colț. Merge cu linkuri directe la poze și cu pagini de găzduire (imgbb / ibb.co, imgur, postimg etc. - poza e luată din pagină). Punctul (sau altă punctuație) pus după link e ignorat. La primul link de pe un site nou Tampermonkey poate cere permisiunea de acces.', 'In the UR / MP conversation, a 🖼 appears after every link. Click = a window in the editor with the picture: mouse wheel zooms at the cursor, drag to move the picture, double click = fit / 2x, −/+ buttons, Fit, 1:1, rotate 90°, ↗ opens the link in a new tab, Esc closes. Drag the window by its title bar and resize it from the corner. Works with direct picture links and with hosting pages (imgbb / ibb.co, imgur, postimg etc. - the picture is taken from the page). A dot (or other punctuation) typed after the link is ignored. For the first link from a new site, Tampermonkey may ask for access permission.')
    );
    addToggle(
      'urCoordLinks',
      L('Coordonate GPS clicabile în conversații', 'Clickable GPS coordinates in conversations'),
      L('Click pe coordonatele dintr-o problemă de hartă centrează harta pe ele.', 'Clicking coordinates in a map issue centers the map on them.'),
      L('În conversația și detaliile unei Solicitări de actualizare / Probleme de hartă, coordonatele scrise de utilizatori devin linkuri (subliniate punctat): atât forma zecimală (44.223232, 23.0909034, sau cu virgulă, ca în Google Maps pe telefonul în română: 44,223232, 23,0909034) cât și grade-minute-secunde (45°03\'19.8"N 26°25\'37.8"E). Click: harta se centrează pe punct (zoom minim 17) și un cerc pulsează câteva secunde acolo. Fereastra problemei rămâne deschisă.', 'In the conversation and details of an Update Request / Map Problem, coordinates written by users become links (dotted underline): both decimal (44.223232, 23.0909034, or with a decimal comma as Google Maps shows it on a phone in Romanian: 44,223232, 23,0909034) and degrees-minutes-seconds (45°03\'19.8"N 26°25\'37.8"E). Click: the map centers on the point (min. zoom 17) and a circle pulses there for a few seconds. The issue window stays open.')
    );
    addToggle(
      'urDraftSaver',
      L('Păstrează ciorna răspunsului la UR', 'Keep UR reply draft'),
      L('Mesajul început la un UR nu se mai pierde la reîncărcarea ferestrei.', 'A reply started on a UR is no longer lost when the window reloads.'),
      L('Memorează, pentru fiecare UR/MP în parte, textul scris în caseta de comentariu și în "Mesaj lung". Dacă fereastra UR se reîncarcă (după o salvare, o altă modificare pe hartă sau chiar după reîncărcarea paginii), textul e pus la loc automat. Ciorna se șterge când trimiți mesajul, când închizi UR-ul (Rezolvat/Neidentificat) sau după 7 zile.', 'Remembers, for each UR/MP, the text written in the comment box and in "Long message". If the UR window reloads (after a save, another map change or even a page reload), the text is restored automatically. The draft is cleared when you send the message, when you close the UR (Solved/Not identified) or after 7 days.')
    );
    addToggle(
      'urReplaceNewlines',
      L('UR: înlocuiește rândurile noi la trimitere', 'UR: replace line breaks on send'),
      L('Aplicația Waze nu afișează rândurile noi - le înlocuim cu separatoare vizibile.', 'The Waze app doesn\'t show new lines - we replace them with visible separators.'),
      L('Aplicația Waze afișează comentariile la UR/MP fără rânduri noi (WME le arată, aplicația nu), deci un răspuns bine aranjat ajunge la utilizator ca un singur bloc de text. Când e activă, la Trimite: un rând gol (2 sau mai multe rânduri noi) devine „⠀━◆━⠀”, iar un singur rând nou devine „⠀-◇-⠀”. Înainte de trimitere apare o previzualizare - așa vede utilizatorul mesajul în aplicație - cu "Trimite" sau "Înapoi la editare". Aceeași opțiune e și bifa "Înlocuiește rândurile noi" din stânga butonului Trimite. Funcționează și cu "Mesaj lung".', 'The Waze app shows UR/MP comments without new lines (WME shows them, the app doesn\'t), so a nicely formatted reply reaches the user as a single block of text. When enabled, on Send: a blank line (2 or more new lines) becomes “⠀━◆━⠀”, and a single new line becomes “⠀-◇-⠀”. Before sending, a preview shows how the user will see the message in the app - with "Send" or "Back to editing". The same option is the "Replace line breaks" checkbox to the left of the Send button. Also works with "Long message".')
    );
    addToggle(
      'shortcutsHelper',
      L('Ajutor pentru scurtături de tastatură', 'Keyboard shortcuts helper'),
      L('Căutare în "Scurtături Tastatură", confirmare la tastă deja alocată, taste afișate în meniuri.', 'Search in "Keyboard shortcuts", confirmation for an already assigned key, keys shown in menus.'),
      L('În fereastra "Scurtături Tastatură": câmp de căutare (după numele comenzii sau după tastă, ex. "Shift+H"), buton "Caută după tastă" (apeși o combinație și vezi ce comandă o folosește sau că e liberă) și bifa "Doar cu tastă alocată"; comenzile fără tastă apar estompate. Când aloci unei comenzi o tastă deja folosită de alta, WME o mută fără avertizare - acum întreabă înainte ("Înlocuiește" / "Anulează"). În plus, tasta fiecărei comenzi apare lângă ea în "Straturi hartă" și în meniul "+" (Drum, Giratoriu, Pericol etc.); un cerculeț albastru arată comenzile care au scurtătură în WME, dar fără tastă (click pe el o găsește în listă). Butonul "🎹 Tastatură" desenează tastatura: tastele alocate sunt albastre (roșu = mai multe comenzi pe aceeași tastă), Ctrl / Shift / Alt rămân apăsate la click și arată combinațiile lor, iar la hover vezi comanda; în dreapta, scurtăturile combinației ordonate după tastă (semne, cifre, litere, restul) și comenzile fără tastă ("None").', 'In the "Keyboard shortcuts" window: a search field (by command name or by key, e.g. "Shift+H"), a "Search by key" button (press a combination and see which command uses it, or that it\'s free) and an "Only with assigned key" checkbox; commands without a key are dimmed. When you assign a key already used by another command, WME moves it without warning - now it asks first ("Replace" / "Cancel"). Also, each command\'s key is shown next to it in "Map layers" and in the "+" menu (Road, Roundabout, Hazard etc.); a small blue ring marks the actions that have a WME shortcut but no key (clicking it finds the action in the list). The "🎹 Keyboard" button draws the keyboard: assigned keys are blue (red = several actions on the same key), Ctrl / Shift / Alt stay pressed when clicked and show their combinations, and hovering shows the action; on the right, the combination\'s shortcuts sorted by key (symbols, digits, letters, the rest) and the actions without a key ("None").')
    );
    addToggle(
      'layerQuickButtons',
      L('Butoane rapide pentru straturi (dreapta hărții)', 'Quick layer buttons (right of the map)'),
      L('Locuri Google, imagini satelit suplimentare, numere de imobil, pericole.', 'Google places, extra satellite imagery, house numbers, hazards.'),
      L('Patru butoane rotunde sub Straturi / Reîncarcă / Permalink, în dreapta hărții, care comută straturile: Locuri Google, Imagini din satelit suplimentare, Numere de imobil și Pericole. Fiecare buton arată starea curentă (albastru = activ) și se actualizează și când stratul e schimbat din "Straturi hartă" sau din tastatură.', 'Four round buttons under Layers / Reload / Permalink, on the right of the map, toggling the layers: Google places, Additional satellite imagery, House numbers and Hazards. Each button shows the current state (blue = on) and also updates when the layer is changed from "Map layers" or the keyboard.')
    );
    addToggle(
      'laneVoiceBadge',
      L('Voce la benzi pe hartă', 'Lane voice on the map'),
      L('Iconița difuzorului pe virajele ale căror benzi au „Fără voce” sau „Cu voce”: în toată zona vizibilă și lângă săgeata verde.', 'A speaker icon on the turns whose lanes have "Display only" or "Display and voice": everywhere in view and next to the green arrow.'),
      L('Virajele ale căror benzi au la „Voce” (tabul „Benzi”, ghidarea pe benzi) altceva decât „Implicit Waze” sunt marcate cu iconița din editorul de benzi: difuzor tăiat pentru „Fără voce” (afișare doar), difuzor pentru „Cu voce” (afișare și voce). Fără nicio selecție, iconița stă pe segmentul de intrare, puțin înainte de intersecție (de la zoom 16 în sus, pentru tot ce a încărcat WME în zona vizibilă - nu cere date în plus). Când selectezi segmentul sau nodul, iconița trece în dreapta săgeții verzi a virajului. Așa vezi aceste viraje fără să deschizi tabul „Benzi”. Doar afișare - nu modifică nimic și nu ia click-urile.', 'Turns whose lanes have a "Voice" setting (the "Lanes" tab, lane guidance) other than "Waze default" are marked with the icon from the lanes editor: a crossed-out speaker for display only, a speaker for display and voice. With nothing selected, the icon sits on the approach segment, a little before the intersection (from zoom 16 up, for everything WME has loaded in view - no extra data is requested). When you select the segment or the node, the icon moves to the right of the turn\'s green arrow. So you see these turns without opening the "Lanes" tab. Display only - it changes nothing and takes no clicks.')
    );
    addToggle(
      'turnInstructionsHelper',
      L('Ajutor pentru „Instrucțiuni viraje”', 'Helper for "Turn instructions"'),
      L('Completare implicită, », ·, nume local, insigne fără segmente helper, avertizări, TTS și simulare vocală.', 'Default fill, », ·, local name, shields without helper segments, warnings, TTS and voice simulation.'),
      L('În fereastra „Instrucțiuni viraje” (creionul de la Instrucțiuni, în meniul săgeții verzi) apar butoane noi: „⚡ Implicit” (principal = insigna + numele local al drumului spre care se face virajul, Înspre = „»”, TTS refăcut - cu confirmare dacă există deja date), „»” și „·” inserate unde e cursorul, „+ nume local” lângă Înspre, „🛡 Insigne” (tastezi A2, DN1A, E60, DEx12, DJ601, DC43, CB sau alegi din insignele văzute pe hartă în județ - fără segmente helper), „⚠️ Avertizare” (gabarit înălțime, tonaj, Bus/Taxi - în Înspre și în TTS). Lângă TTS: „⟳ Tot”, „+P”, „+Î”, „🗑” și „🔊 Simulare” (vocea WME: „În 800 de metri, virează la dreapta pe …”). Nimic nu ajunge pe hartă până nu apeși „Aplică”.', 'In the "Turn instructions" window (the pencil next to Instructions, in the green arrow menu) new buttons appear: "⚡ Default" (primary = shield + local name of the road being turned onto, Towards = "»", TTS rebuilt - with confirmation if data already exists), "»" and "·" inserted at the cursor, "+ local name" next to Towards, "🛡 Shields" (type A2, DN1A, E60, DEx12, DJ601, DC43, CB or pick from the shields seen on the map in the county - without helper segments), "⚠️ Warning" (height clearance, weight, Bus/Taxi - in Towards and in TTS). Next to TTS: "⟳ All", "+P", "+T", "🗑" and "🔊 Simulate" (the WME voice: "În 800 de metri, virează la dreapta pe …"). Nothing goes onto the map until you press "Apply".')
    );
    addToggle(
      'forceSidebarOpen',
      L('Ține panoul lateral mereu deschis', 'Keep the sidebar always open'),
      L('Redeschide automat panoul lateral dacă se ascunde singur. Oprită implicit.', 'Automatically reopens the sidebar if it hides by itself. Off by default.'),
      L('Verifică des dacă panoul lateral (Toate problemele / editare segment) e ascuns sau restrâns și îl redeschide imediat. Implicit oprită - activeaz-o doar dacă panoul chiar ți se închide singur.', 'Frequently checks whether the sidebar (All issues / segment editing) is hidden or collapsed and reopens it immediately. Off by default - enable it only if the sidebar really closes by itself.')
    );
    addToggle(
      'moveNodesTool',
      L('Buton "Mutare noduri" în bara rapidă', '"Move nodes" button in the quick bar'),
      L('Mută un nod de-a lungul geometriei existente, o distanță configurabilă.', 'Moves a node along the existing geometry, by a configurable distance.'),
      L('La selectarea unui singur segment, buton care deschide un panou cu Nod A / Nod B - „In” scurtează capătul de-a lungul segmentului, „Out” îl lungește (preluând geometrie de la drumul conectat, dacă există). Distanța (metri) e configurabilă din panou. La intersecții și bifurcații: la „In”, drumul de continuare (dacă e clar) preia traseul eliberat, iar celelalte drumuri își păstrează unghiul cu care pleacă din nod (primul punct de geometrie se mută odată cu nodul); la „Out” nodul se mută de-a lungul drumului de continuare, ales după unghi, apoi după același nume de stradă, același tip de drum sau singurul care nu e bretea - dacă tot nu e clar, panoul îți arată drumurile și alegi tu. Cu bifa din panou, după fiecare mutare se scot punctele de geometrie inutile de lângă nod (aproape în linie sau dublate). Toate drumurile conectate trebuie să fie încărcate.', 'When a single segment is selected, a button opens a panel with Node A / Node B - "In" shortens that end along the segment, "Out" extends it (taking geometry from the connected road, if any). The distance (meters) is configurable in the panel. At intersections and forks: for "In", the continuing road (when clear) takes the vacated path, and the other roads keep the angle they leave the node with (their first geometry point moves with the node); for "Out" the node moves along the continuing road, picked by angle, then by the same street name, the same road type or the only non-ramp - if it is still unclear, the panel lists the roads and you pick. With the panel checkbox, unneeded geometry points near the node (almost in line or duplicated) are removed after each move. All connected roads must be loaded.')
    );
    addToggle(
      'hnRapidTool',
      L('Buton "HN rapid" (numere de imobil secvențiale)', '"HN rapid" button (sequential house numbers)'),
      L('Adaugă rapid, prin click pe hartă, numere de imobil secvențiale.', 'Quickly adds sequential house numbers by clicking on the map.'),
      L('Înlocuiește vechiul buton "+HN" (care doar deschidea fluxul nativ de adăugare) din bara rapidă, în aceeași poziție. La selectarea unui singur segment, buton care deschide un panou pentru adăugare rapidă de numere de imobil: prefix liber + sufix literă (A-Z, fără diacritice) sau număr, crescător sau descrescător. După Start, fiecare click pe hartă adaugă numărul curent prin SDK pe segmentul selectat la Start (rămâne modificare NESALVATĂ, ca orice editare - anulabilă cu Undo/Ctrl+Z, definitivă doar la Salvează); verifică automat dubluri (deja salvate) pe toată strada înainte de fiecare adăugare. Dezactivată, bara rapidă rămâne fără niciun buton de HN (nu revine la vechiul "+HN").', 'Replaces the old "+HN" button (which only opened the native add flow) in the quick bar, in the same position. When a single segment is selected, a button opens a panel for quickly adding house numbers: free prefix + letter suffix (A-Z, no diacritics) or number, ascending or descending. After Start, each map click adds the current number via the SDK to the segment selected at Start (it stays an UNSAVED change, like any edit - undoable with Undo/Ctrl+Z, final only on Save); duplicates (already saved) along the whole street are checked automatically before each add. When disabled, the quick bar has no HN button at all (it does not revert to the old "+HN").')
    );
    addToggle(
      'publishStatusIndicator',
      L('Indicator stare publicare pe Livemap', 'Livemap publish status indicator'),
      L('Iconiță + vechime lângă lungime: verde = în ultimul build, albastru = recent, gri = mai vechi, portocaliu = încă nu.', 'Icon + age next to the length: green = in the last build, blue = recent, grey = older, orange = not yet.'),
      L('La selectarea unui singur segment, o iconiță (aceeași ca în istoricul nativ) imediat înaintea lungimii, cu vechimea ultimei modificări: portocaliu = nu a ajuns încă pe Livemap ("5h"); verde = a intrat în ULTIMUL build, deci e deja pe Livemap ("1d 21h"); albastru = publicată, cu până la 3 zile înainte de ultimul build ("3d"); gri = mai veche. Aceleași culori și la iconița „Ultima actualizare” din panoul lateral. Tooltip: data exactă și, la portocaliu, când va apărea estimativ pe Livemap. Sursa: fișierul public de stare a build-urilor (același ca istoricul WME). Necesită și "Lungime la segmentul selectat" activ pentru bara de lângă segment.', 'When a single segment is selected, an icon (the same as in the native history) right before the length, with the age of the last edit: orange = not on Livemap yet ("5h"); green = included in the LAST build, so already on Livemap ("1d 21h"); blue = published up to 3 days before the last build ("3d"); grey = older. The same colors on the "Last update" icon in the sidebar. Tooltip: the exact date and, for orange, an estimate of when it will appear on Livemap. Source: the public build status file (the same one the WME history uses). Also requires "Length on selected segment" enabled for the bar next to the segment.')
    );
    addToggle(
      'cutSegmentTool',
      L('Buton "Taie segmentul" (✂️) / scurtătură X', '"Cut segment" button (✂️) / X shortcut'),
      L('Un click pe hartă, lângă orice segment, îl taie exact în acel punct.', 'One click on the map, next to any segment, cuts it exactly at that point.'),
      L('Armează un mod de tăiere GLOBAL, FĂRĂ să fie nevoie de vreun segment selectat în prealabil: apare un punct alb + linie punctată, care urmăresc cursorul și se "prind" automat de segmentul cel mai apropiat, dintre toate cele încărcate - un singur click pe hartă, lângă orice segment, îl taie exact în acel punct (adaugă un nod nou), prin SDK (`splitSegment`). Rămâne modificare NESALVATĂ, ca orice editare - anulabilă cu Undo/Ctrl+Z. Escape anulează armarea fără să taie. Are și scurtătură de tastatură (X, vizibilă în panoul nativ "Scurtături Tastatură") - funcționează doar dacă tasta X e liberă (nu mai e folosită de alt script); butonul ✂️ (vizibil doar când e selectat un singur segment) armează exact aceeași unealtă globală.', 'Arms a GLOBAL cut mode, WITHOUT needing a segment selected beforehand: a white dot + dashed line appear, follow the cursor and automatically snap to the nearest segment among all loaded ones - a single map click next to any segment cuts it exactly at that point (adds a new node), via the SDK (`splitSegment`). It stays an UNSAVED change, like any edit - undoable with Undo/Ctrl+Z. Escape cancels without cutting. It also has a keyboard shortcut (X, visible in the native "Keyboard shortcuts" panel) - works only if the X key is free (not used by another script); the ✂️ button (visible only when a single segment is selected) arms exactly the same global tool.')
    );
    addToggle(
      'unpublishedSegmentsWarning',
      L('Avertizare segmente nepublicate, pe toată zona vizibilă', 'Unpublished segments warning, across the whole visible area'),
      L('Pastilă ⚠️ lângă fiecare segment vizibil nepublicat încă pe Livemap.', '⚠️ pill next to every visible segment not yet published on Livemap.'),
      L('O pastilă rotundă lângă FIECARE segment vizibil pe hartă a cărui ultimă modificare NU a ajuns încă pe Livemap (nu doar la segmentul selectat - asta face deja "Indicator stare publicare pe Livemap" de mai sus). Poziționată lângă segment, fără să-l acopere (ca pastila de lungime). Trece cu mouse-ul peste ea: se extinde și arată exact "Ultima actualizare: ... de <utilizator>" (ca la istoricul segmentului), cu link către profilul utilizatorului. Funcționează independent de orice selecție - poate rămâne activă tot timpul.', 'A round pill next to EVERY segment visible on the map whose last edit has NOT reached Livemap yet (not just the selected segment - that is what "Livemap publish status indicator" above does). Placed next to the segment without covering it (like the length pill). Hover over it: it expands and shows exactly "Last update: ... by <user>" (as in the segment history), with a link to the user\'s profile. Works independently of any selection - can stay on all the time.')
    );
    addToggle(
      'closureQuickActions',
      L('Butoane rapide la drumurile închise', 'Quick buttons on road closures'),
      L('Cu mouse-ul pe simbolul unui drum închis vezi detaliile și ai Editează, Duplicat, Ziua următoare, Șterge.', 'Hovering a road closure symbol shows its details with Edit, Duplicate, Next day, Delete.'),
      L('Când ții mouse-ul deasupra simbolului roșu al unui drum închis (pe hartă), apare deasupra lui o fereastră mică cu starea (activă / programată / încheiată), descrierea (sau „fără descriere”), intervalul și durata, sensul (A → B, B → A sau ambele), nodul de început cu numele lui și dacă e închis, detectarea traficului (activă / dezactivată), cine a creat-o și când, ultima actualizare. Butoane: „✏️ Editează” selectează segmentul, deschide tabul „Drumuri închise” și formularul de editare al închiderii; „⧉ Duplicat” și „↻ Ziua următoare” rulează acțiunile WME din meniul închiderii; „🗑 Șterge” rulează „Șterge” din meniul închiderii (acțiunea WME): ambele sensuri dacă sunt pe aceeași fișă, cu confirmarea WME, și se salvează imediat, ca în WME (nu rămâne de salvat și nu se anulează cu Ctrl+Z); WME o păstrează apoi ca „Încheiată mai devreme”. La închiderile deja încheiate apare doar „Editează”. Dacă aceeași închidere (aceeași descriere, același interval, același eveniment) e pusă și pe alte segmente încărcate pe hartă, butoanele întreabă întâi unde se aplică: doar segmentul acesta, toată strada (segmentele cu același nume), toate segmentele cu aceeași închidere sau tot evenimentul; pentru mai multe segmente scriptul le selectează și folosește fișa comună a WME (sau marchează fișele, dacă WME le împarte după sens / interval).', 'When you hover the red symbol of a road closure (on the map), a small window shows above it with the status (active / scheduled / finished), description (or "no description"), period and duration, direction (A → B, B → A or both), the start node with its name and whether it is closed, traffic detection (enabled / disabled), who created it and when, last update. Buttons: "✏️ Edit" selects the segment, opens the "Closures" tab and the closure\'s edit form; "⧉ Duplicate" and "↻ Next day" run the WME actions from the closure menu; "🗑 Delete" runs "Delete" from the closure menu (the WME action): both directions if they are on the same card, with WME\'s confirmation, and it is saved right away, as in WME (nothing is left to save and Ctrl+Z does not undo it); WME then keeps it as "Finished early". Closures that already ended only get "Edit". If the same closure (same description, period and event) is also on other loaded segments, the buttons first ask where it applies: this segment only, the whole street (segments with the same name), every segment with the same closure or the whole event; for several segments the script selects them and uses WME\x27s shared card (or outlines the cards when WME splits them by direction / period).')
    );
    addToggle(
      'drawLengthBadge',
      L('Lungime în timp real la desenarea unui segment', 'Live length while drawing a segment'),
      L('Cât desenezi un segment nou, o pastilă lângă cursor arată lungimea lui.', 'While you draw a new segment, a pill next to the cursor shows its length.'),
      L('Când desenezi un drum nou (unealta de desenare segment), lângă cursor apare aceeași pastilă ca la mutarea unui nod, cu lungimea totală a segmentului desenat până acum, inclusiv bucata până la cursor, actualizată în timp real. Dispare când termini sau anulezi desenul.', 'When you draw a new road (segment drawing tool), the same pill as when moving a node appears next to the cursor, with the total length of the segment drawn so far, including the piece up to the cursor, updated live. It disappears when you finish or cancel the drawing.')
    );
    addToggle(
      'searchHelper',
      L('Căutare locație îmbunătățită', 'Better location search'),
      L('Fără salturi la click în afară, rezultate de pe hartă, distanță, ID segment / loc, istoric.', 'No jumps on clicking outside, results from the map, distance, segment / place ID, history.'),
      L('Bara de căutare de sus: (1) click-ul în afara casetei nu mai selectează un rezultat și nu mai readuce locul căutat anterior (Enter merge ca înainte); (2) după ce alegi un rezultat, caseta se golește; (3) rezultatele au sursa (Waze / Google) și distanța față de centrul hărții; (4) primele rezultate sunt cele „🗺 pe hartă”, din datele deja încărcate - o stradă (îi selectează segmentele încărcate) sau un loc (îl selectează); (5) un număr = ID de segment, n.n.n = ID de loc: îl selectează, iar dacă nu e încărcat îi găsește locația în istoricul WME; (6) un permalink, link Google / Waze sau coordonate în grade-minute-secunde → „🔗 Deschide linkul”; (7) caseta goală arată ultimele 15 căutări (păstrate în browser), cu „Șterge istoricul”.', 'Top search box: (1) clicking outside the box no longer selects a result or brings the previous place back (Enter works as before); (2) after you pick a result the box is emptied; (3) results show their source (Waze / Google) and the distance from the map center; (4) the first results are "🗺 on the map" ones, from the data already loaded - a street (selects its loaded segments) or a place (selects it); (5) a number = segment ID, n.n.n = place ID: it gets selected, and if it is not loaded its location is found in the WME history; (6) a permalink, a Google / Waze link or degrees-minutes-seconds coordinates → "🔗 Open the link"; (7) an empty box shows the last 15 searches (kept in the browser), with "Clear the history".')
    );
    addToggle(
      'suggestionBadgeWrap',
      L('Istoric: „Inclus din sugestie” pe două rânduri', 'History: "Included suggestion" on two lines'),
      L('În istoricul segmentului, eticheta „Included Sugestie de <editor>” nu mai e tăiată: se văd linkul spre profil și butonul de chat.', 'In the segment history, the "Included Suggestion by <editor>" badge is no longer cut off: the profile link and the chat button are visible.'),
      L('WME taie eticheta cu „…” când numele editorului e mai lung, așa că butonul de chat (💬) și iconița de profil nu se văd. Cu opțiunea activă eticheta trece pe două rânduri; numele duce la profilul editorului, iar 💬 (colorat) deschide chatul cu el - ambele sunt butoanele native WME.', 'WME cuts the badge with "…" when the editor name is longer, so the chat button (💬) and the profile icon are hidden. With this option the badge wraps onto two lines; the name opens the editor\'s profile and 💬 (highlighted) opens the chat with them - both are the native WME buttons.')
    );
    addToggle(
      'dateWithTime',
      L('Ora și minutul la datele din conversațiile UR', 'Hour and minute on UR conversation dates'),
      L('În conversația unui UR, lângă dată apare și ora (ex. „25 Noiembrie 2026, 20:17”), ca să vezi când a răspuns fiecare.', 'In a UR conversation the date also shows the time (e.g. "25 November 2026, 20:17"), so you can see when everyone replied.'),
      L('WME arată la mesajele din conversația unui UR (și la alte date lungi din panoul lateral) doar ziua, luna și anul. Cu opțiunea activă se adaugă ora și minutul, în ora calculatorului tău. Se aplică la următoarea deschidere a UR-ului. Dacă alt script (ex. WME Fix UI) a pus deja ora în formatul datei, opțiunea nu mai schimbă nimic.', 'WME shows only the day, month and year on the messages of a UR conversation (and on other long dates in the side panel). With this option the hour and minute are added, in your computer\x27s time. It applies the next time the UR is opened. If another script (e.g. WME Fix UI) already put the time in the date format, the option changes nothing.')
    );
    addToggle(
      'externalMapsBar',
      L('Hărți externe deasupra siglei Google', 'External maps above the Google logo'),
      L('Iconițe deasupra siglei Google din dreapta jos: OpenStreetMap, Yandex, HERE WeGo și Mapillary, deschise la centrul hărții.', 'Icons above the Google logo at the bottom right: OpenStreetMap, Yandex, HERE WeGo and Mapillary, opened at the map centre.'),
      L('Deasupra siglei Google din colțul din dreapta jos al hărții apare un rând de iconițe: OSM (OpenStreetMap), Я (Yandex Maps), HERE (HERE WeGo) și M (Mapillary). Click pe una deschide harta respectivă într-un tab nou, la centrul și zoom-ul hărții WME (limitat la zoom-ul maxim al fiecărei hărți). Click cu rotița sau Ctrl+click merg ca la orice link. Bara stă lipită de sigla Google, deci rămâne la locul ei și când redimensionezi fereastra.', 'A row of icons appears above the Google logo in the bottom right corner of the map: OSM (OpenStreetMap), Я (Yandex Maps), HERE (HERE WeGo) and M (Mapillary). Clicking one opens that map in a new tab at the WME map centre and zoom (capped at each map\'s maximum zoom). Middle click or Ctrl+click work as for any link. The bar is attached to the Google logo, so it stays in place when you resize the window.')
    );
    addToggle(
      'googleTrafficLink',
      L('Sigla Google deschide harta cu trafic', 'Google logo opens the map with traffic'),
      L('Click pe sigla Google din dreapta jos deschide Google Maps cu stratul de trafic activ.', 'Clicking the Google logo at the bottom right opens Google Maps with the traffic layer on.'),
      L('Sigla Google din colțul din dreapta jos al hărții deschide Google Maps la centrul hărții WME; cu opțiunea activă, se deschide direct cu stratul de trafic pornit și la zoom-ul din WME (punctul rămâne marcat).', 'The Google logo at the bottom right corner of the map opens Google Maps at the WME map center; with this option it opens with the traffic layer already on and at the WME zoom (the point stays marked).')
    );
    addToggle(
      'roadShieldButton',
      L('Buton „Setează insigna” din numele străzii', '"Set the shield" button from the street name'),
      L('La un segment cu strada fără insignă (DC300, DJ105B, DN1, A1, E60, DEX…), sus în panou apare un buton care o setează automat.', 'For a segment whose street has no shield (DC300, DJ105B, DN1, A1, E60, DEX…), a button at the top of the panel sets it automatically.'),
      L('Numele străzii (partea dinainte de „ - ”) dă tipul și textul: DC → Drum Comunal, DJ → Drum Județean, DN → Drum Național (doar numărul, ex. „300”), A1 → Autostradă „A1”, E60 → Drum European „E60”, DEX… → Drum Expres. Se iau în calcul strada principală și numele alternative ale segmentelor selectate. Ca la dialogul WME, insigna se aplică străzii, deci tuturor segmentelor care o au; e o modificare nesalvată, se poate anula cu Undo.', 'The street name (the part before " - ") gives the type and text: DC → Communal road, DJ → County road, DN → National road (number only, e.g. "300"), A1 → Motorway "A1", E60 → European road "E60", DEX… → Expressway. The primary street and the alternate names of the selected segments are checked. As with the WME dialog, the shield is applied to the street, so to every segment that has it; it is an unsaved edit and can be undone with Undo.')
    );
    addToggle(
      'permalinkTool',
      L('Buton „Deschide un link” lângă căutare', '"Open a link" button next to search'),
      L('🔗 lângă bara de căutare: lipești un permalink (și beta), un link Google Maps / Waze sau coordonate și mergi acolo fără reîncărcarea paginii.', '🔗 next to the search bar: paste a permalink (beta too), a Google Maps / Waze link or coordinates and go there without reloading the page.'),
      L('Fereastra arată ce conține linkul și cât de departe e de vizualizarea ta. Pentru un permalink WME (www sau beta) ai butoane separate: „Deschide tot” (ca și cum l-ai deschide în browser: locația, obiectele selectate, UR-ul / problema deschisă), „Doar locația”, „Selectează segmentele / nodurile / locul / JB-ul…” (cu zoom cât să se vadă toate) și „Deschide UR-ul / problema”. Obiectele selectate sunt și evidențiate cu mov, ca să le vezi și după ce UR-ul deschis le deselectează. Setările straturilor din permalink (s=…) și orice alt parametru sunt ignorate. Pentru Google Maps (inclusiv linkuri scurte maps.app.goo.gl), Waze sau coordonate GPS (și cu virgulă zecimală: 46,4098013, 22,4830233), harta se mută la coordonate. Punctul exact al coordonatelor din link e marcat pe hartă cu un cerc roșu (rămâne și când faci zoom, până apeși „Șterge marcajele”, „↩ Înapoi” sau deschizi alt link). Locația de unde ai plecat e memorată pe durata sesiunii, cu buton „↩ Înapoi”; se păstrează cât treci de la un link la altul și se înlocuiește doar dacă te-ai întors singur departe (peste 2 km) de ultimul link deschis.', 'The window shows what the link contains and how far it is from your view. For a WME permalink (www or beta) there are separate buttons: "Open everything" (as if you opened it in the browser: location, selected objects, open UR / issue), "Location only", "Select the segments / nodes / place / JB…" (zoomed to show them all) and "Open the UR / issue". Selected objects are also highlighted in purple, so you still see them after the opened UR deselects them. Layer settings in the permalink (s=…) and any other parameter are ignored. For Google Maps (incl. maps.app.goo.gl short links), Waze or GPS coordinates (a decimal comma works too: 46,4098013, 22,4830233) the map moves to the coordinates. The exact point of the coordinates in the link is marked on the map with a red circle (it stays when you zoom, until "Clear markers", "↩ Go back" or another link). The place you left from is remembered for the session, with a "↩ Go back" button; it is kept while you move from link to link and replaced only if you went back by yourself far (over 2 km) from the last opened link.')
    );
    addToggle(
      'compactMapIcons',
      L('Iconițe mai mici pe hartă', 'Smaller map icons'),
      L('Problemele de hartă la jumătate, pericolele permanente mai mici, camerele și trecerile CF la mărimea celorlalte pericole.', 'Map problems at half size, permanent hazards smaller, cameras and railroad crossings at the size of the other hazards.'),
      L('Pentru zonele aglomerate (ex. București la zoom 13-14): iconițele problemelor de hartă (MP - cercul alb cu magazin / casă) apar la jumătate din mărime, cu vârful în același punct. Camerele (de viteză, semafor, bandă autobuz, false) și trecerile la nivel cu calea ferată, care aveau pinul mare în stil vechi, ajung la mărimea celorlalte pericole permanente (limitatoare, treceri înălțate...). Toate pericolele permanente sunt cu ~10% mai mici, iar semafoarele cu ~20%. Se schimbă doar desenul - datele și selectarea rămân la fel.', 'For crowded areas (e.g. Bucharest at zoom 13-14): map problem icons (MP - the white circle with a store / house) are shown at half size, with the tip at the same point. Cameras (speed, red light, bus lane, dummy) and railroad crossings, which had the big old-style pin, get the size of the other permanent hazards (speed bumps, raised crosswalks...). All permanent hazards are ~10% smaller, traffic lights ~20%. Only the drawing changes - data and selection stay the same.')
    );
    addToggle(
      'trafficLightsBehind',
      L('Semafoarele în fundal', 'Traffic lights in the background'),
      L('Semafoarele se desenează sub segmente și nu mai prind clicul; ține Alt apăsat ca să le aduci deasupra.', 'Traffic lights are drawn under the segments and no longer catch the click; hold Alt to bring them on top.'),
      L('WME pune iconițele pericolelor permanente deasupra tuturor segmentelor și problemelor de hartă, așa că un semafor de lângă un nod sau un segment îți „fură” clicul și trebuie să faci mult zoom ca să selectezi ce e lângă el. Cu opțiunea activă, semafoarele (stratul „semafoare și indicatoare”) se desenează sub segmente, iar clicul ajunge la segmentul, nodul sau problema de dedesubt. Când vrei să selectezi chiar semaforul, ține apăsată tasta Alt: cât e apăsată, semafoarele revin deasupra și pot fi selectate.', 'WME draws permanent hazard icons above all segments and map problems, so a traffic light next to a node or segment "steals" your click and you have to zoom in a lot to select what is next to it. With this option, traffic lights (the "traffic lights and signs" layer) are drawn under the segments and the click reaches the segment, node or problem underneath. When you want to select the traffic light itself, hold the Alt key: while it is down, traffic lights come back on top and can be selected.')
    );
    addToggle(
      'lock1Badges',
      L('Indicator segmente blocate la nivel 1', 'Level 1 locked segments indicator'),
      L('Pastilă portocalie mică (lacăt + 1) lângă fiecare segment vizibil blocat la nivelul 1.', 'Small orange pill (lock + 1) next to every visible segment locked at level 1.'),
      L('O pastilă portocalie discretă, cu un lacăt și cifra 1, apare lângă FIECARE segment vizibil pe hartă care are nivelul de blocare 1 (cel mai mic). Stă pe partea opusă a segmentului față de pastila de publicare, ca să nu se suprapună. Cel mult 150 de pastile simultan. Cu mouse-ul deasupra apare un meniu cu nivelurile de blocare: un click blochează segmentul la nivelul ales. Doar nivelurile până la al tău și doar dacă ai drept să editezi segmentul; modificarea e nesalvată, se anulează cu Ctrl+Z. Cât ții apăsat mouse-ul sau Shift / Ctrl, pastilele lasă click-urile să treacă spre hartă.', 'A discreet orange pill, with a lock and the number 1, appears next to EVERY segment visible on the map with lock level 1 (the lowest). It sits on the opposite side of the segment from the publish pill, so they do not overlap. At most 150 pills at once. Hovering it opens a menu with the lock levels: one click locks the segment at the chosen level. Only levels up to yours and only if you may edit the segment; the change is unsaved, Ctrl+Z undoes it. While the mouse button or Shift / Ctrl is held, the pills let clicks through to the map.')
    );
    addToggle(
      'mapNoteTitles',
      L('Note de hartă: titlul pe hartă', 'Map notes: title on the map'),
      L('Titlul fiecărei note de hartă apare scris în mijlocul ei, ca numele locurilor.', 'The title of each map note is written in its middle, like place names.'),
      L('Titlul notei (subiectul ei) se afișează pe hartă, în centrul zonei notei (sub marcaj, la notele punct), cu contur alb. Textul nu prinde clicul - nota rămâne selectabilă. Dacă nota e mai mare decât ecranul, titlul rămâne în partea ei vizibilă. Se vede doar cât stratul „Note de hartă” e activ.', 'The note title (its subject) is shown on the map, in the centre of the note area (below the marker for point notes), with a white outline. The text does not catch the click - the note stays selectable. If the note is bigger than the screen, the title stays in its visible part. Only shown while the "Map comments" layer is on.')
    );
    addToggle(
      'mapNoteHover',
      L('Note de hartă: fereastră la hover', 'Map notes: window on hover'),
      L('Dacă ții mouse-ul puțin deasupra unei note, apare o fereastră cu titlul, textul, comentariile, blocarea, expirarea și autorii.', 'If you rest the mouse over a note, a window shows its title, text, comments, lock, expiry and authors.'),
      L('Fereastra apare doar după ce oprești mouse-ul ~0,45 s deasupra notei (nu când treci peste ea) și dispare când ieși din notă. Arată titlul, textul, numărul de comentarii, nivelul de blocare, data expirării (dacă are), cine și când a creat / actualizat nota. Nu apare cât ții apăsat mouse-ul sau Shift / Ctrl (selecție, mutarea hărții).', 'The window appears only after you rest the mouse ~0.45 s over the note (not while passing over it) and disappears when you leave the note. It shows the title, text, number of comments, lock level, expiry date (if any), who created / updated the note and when. It does not appear while the mouse button or Shift / Ctrl is held (selection, moving the map).')
    );
    addToggle(
      'dupVertexGuard',
      L('Avertizare vârfuri duplicate la locuri (WME Bug fix)', 'Duplicate place vertices warning (WME Bug fix)'),
      L('Când modifici geometria unui loc și apar două vârfuri identice, te avertizează și le poți șterge cu un click.', 'When you edit a place geometry and two identical vertices appear, it warns you and you can remove them with one click.'),
      L('Un bug din WME poate crea, la modificarea unui loc (mutarea unui nod sau tragerea unui nod nou de pe margine), două vârfuri în exact același loc. Geometria devine invalidă și salvarea e refuzată. Scriptul verifică locurile cu modificări nesalvate doar când se schimbă lista de acțiuni și, dacă găsește vârfuri consecutive identice, arată un card cu „Curăță” (șterge vârfurile în plus - modificare nesalvată, Ctrl+Z o anulează), „Arată locul” și „Ignoră”. Nu salvează niciodată nimic.', 'A WME bug can, when you edit a place (moving a vertex or dragging a new vertex out of an edge), create two vertices at exactly the same spot. The geometry becomes invalid and Save is refused. The script checks the places with unsaved changes only when the action list changes and, if it finds consecutive identical vertices, shows a card with “Clean” (removes the extra vertices - an unsaved edit, Ctrl+Z undoes it), “Show the place” and “Ignore”. It never saves anything.')
    );
    addToggle(
      'saveErrorTurns',
      L('Erori la salvare: arată virajul', 'Save errors: show the turn'),
      L('Când salvarea e refuzată din cauza unui viraj, arată care e virajul și buton „Arată virajul”.', 'When Save is refused because of a turn, shows which turn it is and a “Show the turn” button.'),
      L('Unele erori de salvare privesc un viraj (legătura dintre două segmente), de exemplu „Modifying GuidanceMode is allowed only for CS Lanes”. WME scrie doar mesajul, fără buton de focalizare, deși serverul spune exact care e virajul. Scriptul adaugă sub eroare segmentele virajului („de pe … spre …”), butonul „📍 Arată virajul” (selectează segmentul de plecare și centrează harta pe nod) și, la erorile cunoscute, o explicație în română. Pentru eroarea GuidanceMode: virajul are la „Voce” „Afișare doar” / „Afișare și voce”, dar săgeata benzii nu mai e „Drept” - WME recalculează săgețile când muți un nod sau schimbi geometria; serverul acceptă vocea doar pe benzile care merg drept. Nu modifică și nu salvează nimic.', 'Some save errors are about a turn (the connection between two segments), e.g. “Modifying GuidanceMode is allowed only for CS Lanes”. WME writes only the message, with no focus button, although the server says exactly which turn it is. The script adds under the error the segments of the turn (“from … to …”), the “📍 Show the turn” button (selects the segment the turn starts from and centres the map on the node) and, for known errors, an explanation. For the GuidanceMode error: the turn has “Display only” / “Display and voice” as lane voice, but the lane arrow is no longer “Straight” - WME recomputes the arrows when you move a node or change the geometry; the server accepts the voice setting only on lanes that go straight. It does not change or save anything.')
    );
    addToggle(
      'hazardMoveFix',
      L('Pericole mutate odată cu drumul', 'Hazards moved with the road'),
      L('Când muți un nod sau schimbi forma unui segment, semafoarele / camerele / pericolele de pe el se salvează pe noua poziție, în loc ca salvarea să fie refuzată („too far from Segment”).', 'When you move a node or reshape a segment, the traffic lights / cameras / hazards on it are saved at their new position instead of the save being refused ("too far from Segment").'),
      L('Când muți un nod sau schimbi geometria unui segment, WME mută și pericolele permanente de pe el (semafoare, camere etc.), dar nu trimite noua lor poziție la server. Serverul le vede atunci în locul vechi, departe de drum, și refuză salvarea: „Permanent hazard location is too far from Segment …”. Până acum singura cale era Undo, ștergerea pericolului și refacerea editărilor. Cu opțiunea activă, scriptul marchează mutarea făcută de WME ca să fie trimisă la salvare (doar ultima mutare a fiecărui pericol, doar dacă s-a deplasat cu peste 0,5 m) și arată un mesaj scurt. Nu salvează nimic singur; Undo merge ca de obicei.', 'When you move a node or change the geometry of a segment, WME also moves the permanent hazards on it (traffic lights, cameras etc.), but does not send their new position to the server. The server then sees them at the old place, away from the road, and refuses the save: "Permanent hazard location is too far from Segment …". Until now the only way was Undo, deleting the hazard and redoing the edits. With this option the script marks the move made by WME so that it is sent on Save (only the last move of each hazard, only if it moved more than 0.5 m) and shows a short message. It never saves anything by itself; Undo works as usual.')
    );
    addToggle(
      'publishPillsFreshRecent',
      L('Pastile pe hartă și pentru modificările proaspete', 'Map pills for fresh edits too'),
      L('Pe lângă portocaliu: verde = în ultimul build, albastru = recente.', 'Besides orange: green = in the last build, blue = recent.'),
      L('Extinde pastilele de mai sus: pe lângă segmentele nepublicate (portocaliu) apar și cele a căror modificare a intrat în ULTIMUL build, deci e deja pe Livemap (verde), și cele modificate cu până la 3 zile înainte de el (albastru). Ajută să nu repari ceva deja reparat, raportat înainte să ajungă pe Livemap. Peste 60 de pastile vizibile au prioritate portocaliu, apoi verde, apoi albastru. Necesită „Avertizare segmente nepublicate” activ.', 'Extends the pills above: besides unpublished segments (orange), it also shows those whose edit made it into the LAST build, so already on Livemap (green), and those edited up to 3 days before it (blue). Helps you avoid fixing something already fixed, reported before it reached Livemap. Above 60 visible pills, priority goes to orange, then green, then blue. Requires "Unpublished segments warning" enabled.')
    );
    addToggle(
      'locationLabelFix',
      L('Numele localității deasupra hărții', 'Locality name above the map'),
      L('Readuce automat "Oraș, Județ" când WME afișează doar țara.', 'Automatically restores "City, County" when WME shows only the country.'),
      L('Deasupra hărții, WME afișează localitatea și județul zonei vizibile (ex. "Odorheiu Secuiesc, Județul Harghita"), dar adesea, după zoom sau mutarea hărții, rămâne doar țara ("Romania"). Cauza e un bug WME: localitatea e recalculată doar din ultimul lot de date primit, iar dacă lotul nu conține segmente, se pierde. Opțiunea recalculează localitatea din segmentele vizibile deja încărcate și reafișează numele, fără reîncărcarea hărții (nu e nevoie de butonul de reîncărcare).', 'Above the map, WME shows the city and county of the visible area (e.g. "Odorheiu Secuiesc, Județul Harghita"), but often, after zooming or moving the map, only the country remains ("Romania"). The cause is a WME bug: the location is recalculated only from the last batch of data received, and if that batch has no segments, it is lost. This option recalculates the location from the visible segments already loaded and shows the name again, without reloading the map (no need for the reload button).')
    );

    addToggle(
      'savedWarningsList',
      L('Lista avertizărilor salvate cu "Salvează oricum"', 'List of warnings saved with "Save anyway"'),
      L('Avertizările ignorate la salvare rămân într-o listă, ca să le repari ulterior.', 'Warnings ignored on save stay in a list, so you can fix them later.'),
      L('Când salvezi deși WME arată "S-ar putea să fie ceva neînregulă cu această editare" și apeși "Salvează", avertizările respective nu se mai pierd: apare o fereastră asemănătoare, cu fiecare avertizare în parte (inclusiv cele pe care WME le comasează), grupate pe salvări. Butonul de centrare (sau click pe text) mută harta pe problemă și selectează segmentul; coșul de gunoi șterge avertizarea din listă. Fereastra se poate restrânge sau ascunde - butonul portocaliu cu numărul de avertizări, de lângă Salvează, o redeschide. Lista ține doar în sesiunea curentă: dispare la reîncărcarea paginii.', 'When you save even though WME shows "Something might be wrong with this edit" and press "Save", those warnings are no longer lost: a similar window appears, with each warning listed separately (including those WME merges), grouped by save. The center button (or clicking the text) moves the map to the issue and selects the segment; the trash can removes the warning from the list. The window can be collapsed or hidden - the orange button with the warning count, next to Save, reopens it. The list lasts only for the current session: it is cleared on page reload.')
    );

    // --- Customizable texts (v0.42) ------------------------------------
    // The Romanian content that ends up on the map / in UR replies, editable
    // (or translatable). Empty field = default. Export / import as JSON.
    const ctDetails = document.createElement('details');
    ctDetails.style.cssText = 'margin: 14px 0 6px; border-top: 1px solid rgba(128,128,128,0.35); padding-top: 8px;';
    const ctSummary = document.createElement('summary');
    ctSummary.textContent = L('Texte personalizabile (conținut în română)', 'Customizable texts (Romanian content)');
    ctSummary.style.cssText = 'font-weight: 600; cursor: pointer;';
    ctDetails.appendChild(ctSummary);
    const ctInfo = document.createElement('div');
    ctInfo.style.cssText = 'color: #888; font-size: 11px; margin: 6px 0 8px;';
    ctInfo.textContent = L(
      'Textele care ajung pe hartă sau în răspunsurile UR. Le poți modifica sau traduce în limba ta. Câmp gol = textul implicit. {v} = valoare, {i} / {n} = numărul mesajului / total.',
      'The texts that end up on the map or in UR replies. You can change them or translate them into your language. Empty field = default text. {v} = value, {i} / {n} = message number / total.'
    );
    ctDetails.appendChild(ctInfo);
    const ctGroups = {
      ur: L('Răspunsuri UR', 'UR replies'),
      ti: L('Instrucțiuni viraje (avertizări, TTS)', 'Turn instructions (warnings, TTS)'),
      voice: L('Simulare vocală', 'Voice simulation'),
      es: L('Sugestii de hartă (mesaj de respingere)', 'Map suggestions (rejection message)'),
    };
    const ctInputs = {};
    const ctSave = () => {
      const out = {};
      Object.entries(ctInputs).forEach(([k, inp]) => {
        if (inp.value.trim() !== '' && inp.value !== CUSTOM_TEXT_DEFAULTS[k]) out[k] = inp.value;
      });
      settings.customTexts = out;
      saveSettings();
    };
    Object.entries(ctGroups).forEach(([g, gLabel]) => {
      const h = document.createElement('div');
      h.textContent = gLabel;
      h.style.cssText = 'font-weight: 600; font-size: 12px; margin: 8px 0 4px;';
      ctDetails.appendChild(h);
      CUSTOM_TEXT_DEFS.filter((d) => d.group === g).forEach((d) => {
        const r = document.createElement('label');
        r.style.cssText = 'display: block; font-size: 11px; margin-bottom: 5px;';
        const t = document.createElement('div');
        t.textContent = d.label;
        t.style.cssText = 'color: #888;';
        // Long templates: a textarea pre-filled with the default, so it can
        // be edited instead of retyped.
        const inp = document.createElement(d.multiline ? 'textarea' : 'input');
        if (d.multiline) {
          inp.rows = 8;
          inp.style.resize = 'vertical';
          inp.addEventListener('keydown', (ev) => ev.stopPropagation());
        } else inp.type = 'text';
        inp.placeholder = d.def;
        inp.value = (settings.customTexts && settings.customTexts[d.key]) || (d.multiline ? d.def : '');
        inp.style.cssText = `width: 100%; box-sizing: border-box; font-size: 12px;${d.multiline ? ' resize: vertical; font-family: inherit;' : ''}`;
        inp.addEventListener('change', ctSave);
        ctInputs[d.key] = inp;
        r.append(t, inp);
        ctDetails.appendChild(r);
      });
    });
    const ctBtns = document.createElement('div');
    ctBtns.style.cssText = 'display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px;';
    const ctBtn = (text, title, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.title = title;
      b.style.cssText = 'font-size: 11px; cursor: pointer;';
      b.addEventListener('click', fn);
      ctBtns.appendChild(b);
    };
    ctBtn(L('Copiază JSON', 'Copy JSON'), L('Copiază textele personalizate (de ex. o traducere) ca să le dai altcuiva', 'Copy the custom texts (e.g. a translation) to share them'), async () => {
      const json = JSON.stringify(settings.customTexts || {}, null, 2);
      try {
        await navigator.clipboard.writeText(json);
        phShowToast(L('Textele au fost copiate în clipboard.', 'Texts copied to the clipboard.'));
      } catch (e) {
        window.prompt(L('Copiază textul de mai jos:', 'Copy the text below:'), json);
      }
    });
    ctBtn(L('Importă JSON', 'Import JSON'), L('Lipește textele primite de la altcineva', 'Paste texts received from someone else'), () => {
      const raw = window.prompt(L('Lipește aici JSON-ul cu texte:', 'Paste the texts JSON here:'));
      if (!raw) return;
      try {
        const obj = JSON.parse(raw);
        Object.entries(ctInputs).forEach(([k, inp]) => {
          inp.value = typeof obj[k] === 'string' ? obj[k] : '';
        });
        ctSave();
        phShowToast(L('Textele au fost importate.', 'Texts imported.'));
      } catch (e) {
        phShowToast(L('JSON invalid.', 'Invalid JSON.'), true);
      }
    });
    ctBtn(L('Resetează tot', 'Reset all'), L('Revino la textele implicite (în română)', 'Back to the default (Romanian) texts'), () => {
      Object.values(ctInputs).forEach((inp) => {
        inp.value = '';
      });
      ctSave();
    });
    ctDetails.appendChild(ctBtns);
    wrap.appendChild(ctDetails);

    tabPane.appendChild(wrap);
  }

  // ---------------------------------------------------------------------
  // Utilitare geometrie
  // ---------------------------------------------------------------------

  function toRad(deg) {
    return (deg * Math.PI) / 180;
  }

  function normalizeAngle(rad) {
    let a = rad % TWO_PI;
    if (a < 0) a += TWO_PI;
    return a;
  }

  function haversineMeters(lon1, lat1, lon2, lat2) {
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS_M * c;
  }

  function pathLengthMeters(coords) {
    let total = 0;
    for (let i = 1; i < coords.length; i++) {
      total += haversineMeters(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
    }
    return total;
  }

  function toDeg(rad) {
    return (rad * 180) / Math.PI;
  }

  // Bearing (degrees, 0-360) from (lon1,lat1) to (lon2,lat2) - standard
  // great-circle initial bearing formula, used by "Move nodes" to
  // extrapolate a dead-end beyond its existing geometry.
  function bearingDeg(lon1, lat1, lon2, lat2) {
    const phi1 = toRad(lat1);
    const phi2 = toRad(lat2);
    const dLon = toRad(lon2 - lon1);
    const y = Math.sin(dLon) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  // Point at `distanceMeters` from (lon,lat) along `bearingDegVal`
  // (degrees) - standard "destination point given distance and bearing"
  // (great-circle) formula.
  function destinationPoint(lon, lat, bearingDegVal, distanceMeters) {
    const delta = distanceMeters / EARTH_RADIUS_M;
    const theta = toRad(bearingDegVal);
    const phi1 = toRad(lat);
    const lambda1 = toRad(lon);
    const phi2 = Math.asin(Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta));
    const lambda2 =
      lambda1 +
      Math.atan2(
        Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
        Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2)
      );
    return [toDeg(lambda2), toDeg(phi2)];
  }

  // Linear lon/lat interpolation (fine approximation at short distances,
  // not great-circle slerp).
  function interpolateLonLat(pA, pB, frac) {
    return [pA[0] + (pB[0] - pA[0]) * frac, pA[1] + (pB[1] - pA[1]) * frac];
  }

  // Walks along a polyline from `coords[0]` by `distanceMeters`, keeping
  // the exact shape of the traversed curve (interpolates precisely, not
  // just snapping to the next vertex).
  //
  // Returns null if `distanceMeters` >= the total length of `coords` (not
  // enough geometry left) - caller should treat this as "segment too
  // short".
  //
  // On success: { point, keptCoords, removedCoords }
  //   - point: the new point, exactly `distanceMeters` from coords[0]
  //   - keptCoords: remaining geometry on this side (starts with `point`)
  //   - removedCoords: points consumed from coords[0] onward (including
  //     coords[0], the old node position), old node -> new point order -
  //     so the segment on the other side of the node can reuse this
  //     geometry exactly, with no shape loss.
  function walkAlongFromStart(coords, distanceMeters) {
    if (distanceMeters <= 0) {
      return { point: coords[0].slice(), keptCoords: coords.map((c) => c.slice()), removedCoords: [coords[0].slice()] };
    }
    let cumulative = 0;
    for (let i = 1; i < coords.length; i++) {
      const segLen = haversineMeters(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
      if (cumulative + segLen >= distanceMeters - 1e-9) {
        const frac = segLen === 0 ? 0 : (distanceMeters - cumulative) / segLen;
        const point = interpolateLonLat(coords[i - 1], coords[i], Math.min(1, Math.max(0, frac)));
        const keptCoords = [point, ...coords.slice(i).map((c) => c.slice())];
        const removedCoords = coords.slice(0, i).map((c) => c.slice());
        return { point, keptCoords, removedCoords };
      }
      cumulative += segLen;
    }
    return null; // not enough geometry left
  }

  // Projected (EPSG:900913/3857) coords of a legacy OpenLayers feature,
  // converted back to WGS84 lon/lat (standard inverse Web Mercator).
  function mercatorToLonLat(x, y) {
    const lon = (x / 20037508.34) * 180;
    let lat = (y / 20037508.34) * 180;
    lat = (180 / Math.PI) * (2 * Math.atan(Math.exp((lat * Math.PI) / 180)) - Math.PI / 2);
    return [lon, lat];
  }

  // Live node position, read directly from the legacy OpenLayers layer
  // (W.map.nodeLayer), not sdk.DataModel: while a node is being dragged
  // (before mouseup), sdk.DataModel.Nodes.getById(...) stays frozen at
  // the pre-drag position, but the matching OpenLayers feature's geometry
  // updates every frame.
  function getLiveNodeLonLat(nodeId) {
    if (!window.W || !window.W.map || !window.W.map.nodeLayer || !window.W.map.nodeLayer.features) return null;
    const feat = window.W.map.nodeLayer.features.find(
      (f) => f.attributes && f.attributes.wazeFeature && f.attributes.wazeFeature.id === nodeId
    );
    if (!feat || !feat.geometry) return null;
    return mercatorToLonLat(feat.geometry.x, feat.geometry.y);
  }

  // Live full geometry of a SEGMENT, read from the legacy OpenLayers layer
  // (`W.map.segmentLayer`), not sdk.DataModel - same freeze-during-drag
  // issue as nodes. Unlike a node (where only one point is "live" and the
  // rest is computed via anchor + fixed remainder), here the whole
  // geometry (`geometry.components`) updates live from one source,
  // whichever point of the line is being dragged.
  function getLiveSegmentLonLatCoords(segmentId) {
    if (!window.W || !window.W.map || !window.W.map.segmentLayer || !window.W.map.segmentLayer.features) return null;
    const feat = window.W.map.segmentLayer.features.find(
      (f) => f.attributes && f.attributes.wazeFeature && f.attributes.wazeFeature.id === segmentId
    );
    if (!feat || !feat.geometry || !feat.geometry.components) return null;
    const coords = feat.geometry.components.map((c) => mercatorToLonLat(c.x, c.y));
    return coords.length >= 2 ? coords : null;
  }

  // ---------------------------------------------------------------------
  // Per-segment data prep
  // ---------------------------------------------------------------------

  // For a segment connected to the selected node, finds the neighboring
  // point (first geometry point that isn't the node) and the "fixed"
  // length of the rest of the segment (the part that doesn't change while
  // only the selected node moves). Live total length = live-node-distance
  // to neighbor + this fixed length.
  function buildSegmentInfo(node, segment) {
    const coords = segment.geometry && segment.geometry.coordinates;
    if (!coords || coords.length < 2) return null;

    const isFromEnd = segment.fromNodeId === node.id;
    const isToEnd = segment.toNodeId === node.id;
    if (!isFromEnd && !isToEnd) return null; // shouldn't happen
    if (isFromEnd && isToEnd) return null; // self-loop segment - unsupported

    let anchorLonLat;
    let restCoords;
    if (isFromEnd) {
      anchorLonLat = coords[1];
      restCoords = coords.slice(1);
    } else {
      anchorLonLat = coords[coords.length - 2];
      restCoords = coords.slice(0, coords.length - 1);
    }

    return {
      segmentId: segment.id,
      anchorLonLat,
      fixedRemainderM: pathLengthMeters(restCoords),
      lastBearing: undefined,
      lengthBadge: null,
      angleBadge: null,
    };
  }

  // Rebuilds the info (neighbor point + fixed length) for all current
  // segments from sdk.DataModel. Used after each drag drop to pick up real
  // geometry changes (e.g. node snapped to another node) without
  // recreating the DOM.
  function refreshSegmentGeometry() {
    let node;
    try {
      node = sdk.DataModel.Nodes.getById({ nodeId: state.nodeId });
    } catch (e) {
      return;
    }
    if (!node) return;

    state.segments.forEach((segInfo) => {
      const segment = sdk.DataModel.Segments.getById({ segmentId: segInfo.segmentId });
      if (!segment) return;
      const fresh = buildSegmentInfo(node, segment);
      if (!fresh) return;
      segInfo.anchorLonLat = fresh.anchorLonLat;
      segInfo.fixedRemainderM = fresh.fixedRemainderM;
    });
  }

  // ---------------------------------------------------------------------
  // DOM badges
  // ---------------------------------------------------------------------

  // LENGTH badge: pill shape (rounded rectangle) - deliberately different
  // from the angle circles (ours and WME's Junction Angle Info) so they
  // stay visually distinct even next to each other. Neutral colors,
  // adapted to light/dark.
  function createLengthBadge() {
    const el = document.createElement('div');
    el.className = 'wme-nal-length-badge';
    el.style.cssText = `
      position: fixed;
      left: 0;
      top: 0;
      transform: translate(-50%, -50%);
      min-width: 46px;
      min-height: 24px;
      padding: 0 8px;
      border-radius: 12px;
      border-width: 2px;
      border-style: solid;
      display: flex;
      align-items: center;
      justify-content: center;
      font: 700 11px/1 Arial, sans-serif;
      text-align: center;
      pointer-events: none;
      z-index: ${OWN_UI_Z_INDEX};
      box-shadow: 0 1px 4px rgba(0,0,0,0.35);
      white-space: nowrap;
    `;
    applyBadgeTheme(el);
    el.textContent = '-- m';
    document.body.appendChild(el);
    return el;
  }

  // Applies the current light/dark palette to a length badge.
  function applyBadgeTheme(el) {
    if (!el) return;
    const t = currentTheme();
    el.style.background = t.badgeBg;
    el.style.borderColor = t.badgeBorder;
    el.style.color = t.badgeText;
  }

  // Angle label styled after WME's native Junction Angle Info badge.
  // Only shown while actively dragging the node.
  function createAngleBadge() {
    const el = document.createElement('div');
    el.className = 'wme-nal-angle-badge';
    el.style.cssText = `
      position: fixed;
      left: 0;
      top: 0;
      transform: translate(-50%, -50%);
      width: 50px;
      height: 50px;
      border-radius: 50%;
      background: #f0b96b;
      border: 1px solid rgba(0, 0, 0, 0.15);
      color: #1a1208;
      display: none;
      align-items: center;
      justify-content: center;
      font: 700 12px/1.15 Arial, sans-serif;
      text-align: center;
      pointer-events: none;
      z-index: ${OWN_UI_Z_INDEX};
      box-shadow: 0 1px 4px rgba(0,0,0,0.35);
      white-space: nowrap;
    `;
    el.textContent = '--°';
    document.body.appendChild(el);
    return el;
  }

  function removeAllBadges() {
    state.segments.forEach((segInfo) => {
      if (segInfo.lengthBadge) segInfo.lengthBadge.remove();
      if (segInfo.angleBadge) segInfo.angleBadge.remove();
    });
  }

  // ---------------------------------------------------------------------
  // Livemap publish status. Shows an indicator on the selected segment's
  // toolbar reflecting "Not published yet" vs "Update is published on
  // the Livemap".
  //
  // WME itself determines published/pending status by comparing
  // `modificationData.updatedOn` (exposed by the SDK on any Segment)
  // against `previous_build.last_edit_time` from a small public JSON
  // file (no auth required) hosted on Google Cloud Storage, one per
  // region - the same file backing the "last updated" icon in the
  // native sidebar history. Only one network request is needed (the
  // file itself is refreshed periodically); after that, checking any
  // number of segments is just a timestamp comparison with no extra
  // network cost per segment.
  // ---------------------------------------------------------------------

  const TILE_BUILD_STATUS_URLS = {
    row: 'https://storage.googleapis.com/waze-tile-build-public/current-build/intl-status.json',
    il: 'https://storage.googleapis.com/waze-tile-build-public/current-build/il-status.json',
    usa: 'https://storage.googleapis.com/waze-tile-build-public/current-build/na-status.json',
  };
  // The livemap build cycle runs roughly once a day (per the file's
  // `current_build`/`next_build` fields); refreshing every few minutes
  // is more than enough and avoids unnecessary network requests.
  const TILE_BUILD_STATUS_REFRESH_MS = 5 * 60 * 1000;

  const tileBuildStatusState = {
    data: null,
    lastFetchedAt: 0,
    fetchPromise: null,
    windowsFor: null, // `data` the cached `windows` were computed for
    windows: null,
  };

  // WME region comes from the URL's `env` param (`row` for
  // Romania/rest-of-world, same as everywhere except Israel and the
  // US) - the same key WME uses internally to pick the file.
  function detectWmeRegion() {
    try {
      const params = new URLSearchParams(window.location.search);
      const env = params.get('env');
      if (env && TILE_BUILD_STATUS_URLS[env]) return env;
    } catch (e) {
      // ignore - fall back to the default region below
    }
    return 'row';
  }

  function refreshTileBuildStatus() {
    const url = TILE_BUILD_STATUS_URLS[detectWmeRegion()];
    if (!url) return Promise.resolve(null);
    return fetch(url, { credentials: 'omit', cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        tileBuildStatusState.data = json;
        tileBuildStatusState.lastFetchedAt = Date.now();
        return json;
      })
      .catch((e) => {
        console.warn(`${SCRIPT_NAME}: nu am putut prelua starea de build a hărții (${url}).`, e);
        return null;
      });
  }

  // Starts a refresh only if data is missing/stale and none is already
  // in flight - safe to call often (e.g. from the live loop), since the
  // common case costs just a timestamp comparison.
  function ensureTileBuildStatusFresh() {
    const now = Date.now();
    if (tileBuildStatusState.data && now - tileBuildStatusState.lastFetchedAt < TILE_BUILD_STATUS_REFRESH_MS) {
      return;
    }
    if (tileBuildStatusState.fetchPromise) return;
    tileBuildStatusState.fetchPromise = refreshTileBuildStatus().finally(() => {
      tileBuildStatusState.fetchPromise = null;
    });
  }

  // Freshness classes (v0.37, Paul: make "already in the last build" edits
  // visibly different from older ones, so a fresh report about an edit
  // made two days ago doesn't look like it still needs fixing):
  //   'pending' - after previous_build.last_edit_time (not on Livemap yet);
  //   'fresh'   - published by the LAST build (after the build before it);
  //   'recent'  - up to 3 days older than that;
  //   'old'     - anything older;
  //   'unknown' - no build data yet / no modification info.
  const PUBLISH_RECENT_WINDOW_MS = 3 * 24 * 3600 * 1000;
  const PUBLISH_BUILD_PERIOD_MS = 24 * 3600 * 1000;
  const LS_TILE_BUILDS = 'wme-ro-tools.tileBuilds';

  function segmentEditTs(segment) {
    if (!segment || !segment.modificationData) return null;
    const ts = segment.modificationData.updatedOn ?? segment.modificationData.createdOn;
    return ts === null || ts === undefined ? null : ts;
  }

  // The status file only describes the previous build. Each previous build
  // seen is remembered (localStorage, per region) so the one before it is
  // known exactly; without it (first day, or WME not opened for a while)
  // builds are assumed daily: previous last_edit_time - 24h.
  function tileBuildHistoryRemember(prev) {
    let list = [];
    try {
      list = JSON.parse(localStorage.getItem(`${LS_TILE_BUILDS}.${detectWmeRegion()}`) || '[]');
    } catch (e) {
      list = [];
    }
    if (!Array.isArray(list)) list = [];
    if (list.some((b) => b.id === prev.build_id)) return list;
    list.push({ id: prev.build_id, lastEdit: prev.last_edit_time, release: prev.release_time || null });
    list = list.slice(-10);
    try {
      localStorage.setItem(`${LS_TILE_BUILDS}.${detectWmeRegion()}`, JSON.stringify(list));
    } catch (e) {
      // storage unavailable - fall back to the 24h assumption
    }
    return list;
  }

  // { prevLastEdit, prevPrevLastEdit, prevPrevExact, currentLastEdit,
  //   currentEta, prevRelease } or null.
  function tileBuildWindows() {
    const data = tileBuildStatusState.data;
    if (!data || !data.previous_build || !data.previous_build.last_edit_time) return null;
    const prevLastEdit = Date.parse(data.previous_build.last_edit_time);
    if (Number.isNaN(prevLastEdit)) return null;
    if (tileBuildStatusState.windowsFor === data) return tileBuildStatusState.windows;
    const list = tileBuildHistoryRemember(data.previous_build);
    let prevPrevLastEdit = prevLastEdit - PUBLISH_BUILD_PERIOD_MS;
    let prevPrevExact = false;
    // The newest remembered build before this one, if it is really the
    // one right before (12h-36h earlier).
    const older = list
      .filter((b) => b.id < data.previous_build.build_id)
      .map((b) => Date.parse(b.lastEdit))
      .filter((t) => !Number.isNaN(t) && t < prevLastEdit)
      .sort((a, b) => b - a)[0];
    if (older && prevLastEdit - older >= 12 * 3600 * 1000 && prevLastEdit - older <= 36 * 3600 * 1000) {
      prevPrevLastEdit = older;
      prevPrevExact = true;
    }
    const cur = data.current_build || {};
    const windows = {
      prevLastEdit,
      prevPrevLastEdit,
      prevPrevExact,
      currentLastEdit: Date.parse(cur.last_edit_time) || null,
      currentEta: Date.parse(cur.estimated_completion_time) || null,
      prevRelease: Date.parse(data.previous_build.release_time) || null,
    };
    windows.history = list;
    tileBuildStatusState.windowsFor = data;
    tileBuildStatusState.windows = windows;
    return windows;
  }

  function classifyEditTs(ts) {
    if (ts === null || ts === undefined) return 'unknown';
    const w = tileBuildWindows();
    if (!w) return 'unknown';
    if (ts > w.prevLastEdit) return 'pending';
    if (ts > w.prevPrevLastEdit) return 'fresh';
    if (ts > w.prevPrevLastEdit - PUBLISH_RECENT_WINDOW_MS) return 'recent';
    return 'old';
  }

  // 'pending' | 'fresh' | 'recent' | 'old' | 'unknown' (see above).
  function getSegmentPublishStatus(segment) {
    return classifyEditTs(segmentEditTs(segment));
  }

  // Short age of an edit: "3d" for 'recent' / 'old', "1d 21h" / "21h" /
  // "35m" for 'fresh' / 'pending'.
  function formatEditAge(ts, status) {
    const ms = Math.max(0, Date.now() - ts);
    const days = Math.floor(ms / 86400000);
    const hours = Math.floor((ms % 86400000) / 3600000);
    if (status === 'recent' || status === 'old') return `${Math.max(1, days)}d`;
    if (days > 0) return hours ? `${days}d ${hours}h` : `${days}d`;
    if (hours > 0) return `${hours}h`;
    return `${Math.max(1, Math.floor(ms / 60000))}m`;
  }

  // "Joi 15.10, 05:30" (short weekday, like the native "Mar 13-10-2026").
  const RO_WEEKDAYS_SHORT = L(['Dum', 'Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm'], ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  function formatShortDateTime(ts) {
    const d = new Date(ts);
    return `${RO_WEEKDAYS_SHORT[d.getDay()]} ${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  // "45 min" / "1 oră" / "9 ore" / "1 zi 3 ore" / "3 zile".
  function formatAgoRo(ts) {
    const ms = Math.max(0, Date.now() - ts);
    const mins = Math.floor(ms / 60000);
    if (mins < 60) return `${Math.max(1, mins)} min`;
    const hours = Math.floor(mins / 60);
    const h = (n) => (n === 1 ? L('1 oră', '1 hour') : L(`${n} ore`, `${n} hours`));
    if (hours < 24) return h(hours);
    const days = Math.floor(hours / 24);
    const rest = hours % 24;
    const d = days === 1 ? L('1 zi', '1 day') : L(`${days} zile`, `${days} days`);
    return rest ? `${d} ${h(rest)}` : d;
  }

  // Short status words (Paul, v0.38.1/v0.39) - same on the map pills, the
  // segment toolbar tooltip and the sidebar row.
  const PUBLISH_STATUS_TEXT = {
    pending: L('Nu e încă pe Livemap', 'Not on Livemap yet'),
    fresh: L('Deja pe Livemap', 'Already on Livemap'),
    recent: L('Modificat recent', 'Recently edited'),
    old: L('Pe Livemap (modificare mai veche)', 'On Livemap (older edit)'),
  };

  // Release time of the build that carried an edit made at `ts` (already
  // published): exact from the remembered builds when known, otherwise
  // estimated from the daily cycle (previous release - k days).
  function buildReleaseForEdit(ts, w) {
    const known = (w.history || [])
      .map((b) => ({ lastEdit: Date.parse(b.lastEdit), release: Date.parse(b.release) }))
      .filter((b) => !Number.isNaN(b.lastEdit) && !Number.isNaN(b.release) && b.lastEdit >= ts)
      .sort((x, y) => x.lastEdit - y.lastEdit)[0];
    // Exact only if no unknown build can sit between the edit and it.
    if (known && known.lastEdit - ts < PUBLISH_BUILD_PERIOD_MS) return { release: known.release, approx: false };
    if (!w.prevRelease) return null;
    const k = Math.floor((w.prevLastEdit - ts) / PUBLISH_BUILD_PERIOD_MS);
    return { release: w.prevRelease - k * PUBLISH_BUILD_PERIOD_MS, approx: k > 0 };
  }

  // "Live: ..." line:
  //   pending - in the running build: "Live: estimat Vin 16.10, 06:30",
  //             else "Live: la asamblarea următoare";
  //   fresh   - "Live: ultima asamblare, de acum 9 ore (Joi 15.10, 05:30)";
  //   recent / old - "Live: asamblare din Mar 13.10, 05:30" ("≈" = estimated).
  function publishLiveText(ts, status) {
    const w = tileBuildWindows();
    if (!w || ts === null || ts === undefined) return '';
    if (status === 'pending') {
      if (w.currentLastEdit && ts <= w.currentLastEdit && w.currentEta) {
        return L(`Live: estimat ${formatShortDateTime(w.currentEta)} (asamblare în lucru)`, `Live: estimated ${formatShortDateTime(w.currentEta)} (build in progress)`);
      }
      return L('Live: la asamblarea următoare', 'Live: in the next build');
    }
    if (status === 'fresh') {
      if (!w.prevRelease) return L('Live: ultima asamblare', 'Live: last build');
      return L(`Live: ultima asamblare, de acum ${formatAgoRo(w.prevRelease)} (${formatShortDateTime(w.prevRelease)})`, `Live: last build, ${formatAgoRo(w.prevRelease)} ago (${formatShortDateTime(w.prevRelease)})`);
    }
    const r = buildReleaseForEdit(ts, w);
    if (!r) return '';
    return L(`Live: asamblare din ${r.approx ? '≈ ' : ''}${formatShortDateTime(r.release)}`, `Live: build of ${r.approx ? '≈ ' : ''}${formatShortDateTime(r.release)}`);
  }

  function publishStatusTitle(ts, status) {
    return [
      PUBLISH_STATUS_TEXT[status] || '',
      L(`Editat: ${formatNativeHistoryDate(ts)} (acum ${formatAgoRo(ts)})`, `Edited: ${formatNativeHistoryDate(ts)} (${formatAgoRo(ts)} ago)`),
      publishLiveText(ts, status),
    ]
      .filter(Boolean)
      .join('\n');
  }

  // Updates the status dot on the selected segment's badge - cheap no-op
  // (a string comparison) if nothing changed, to avoid needless DOM writes
  // every frame.
  function updatePublishStatusDot(segment) {
    if (!segmentState.publishDot) return;
    if (!settings.publishStatusIndicator) {
      segmentState.publishDot.style.display = 'none';
      return;
    }
    const ts = segmentEditTs(segment);
    const status = getSegmentPublishStatus(segment);
    // No age for 'old' edits ("4312d" says nothing useful).
    const age = status === 'unknown' || status === 'old' ? '' : formatEditAge(ts, status);
    const key = `${status}|${age}`;
    if (key === segmentState.publishDotLastStatus) return;
    segmentState.publishDotLastStatus = key;
    const dot = segmentState.publishDot;
    if (status === 'unknown') {
      dot.style.display = 'none';
      return;
    }
    dot.style.display = 'inline-flex';
    dot.innerHTML = age
      ? `${publishStatusIconSvg(status)}<span style="margin-left:3px; font-size:0.85em; color:${PUBLISH_STATUS_COLORS[status]};">${age}</span>`
      : publishStatusIconSvg(status);
    dot.title = publishStatusTitle(ts, status);
  }

  // Recolors the native "Last update" icon in the sidebar (the first
  // `i.status-icon` of the single selected segment's history list) with
  // the same classes. Polled; React may re-render the icon at any time.
  const PUBLISH_SIDEBAR_ATTR = 'data-wme-ro-pub';
  // Plus an own row right under the native "Last update" row, with the
  // status words and the "Live: ..." line (the native row keeps WME's
  // "Ultima actualizare" wording, it is React-owned).
  const PUBLISH_SIDEBAR_ROW_CLASS = 'wme-ro-tools-pub-live-row';
  function publishSidebarRemoveRow() {
    document.querySelectorAll(`.${PUBLISH_SIDEBAR_ROW_CLASS}`).forEach((el) => el.remove());
  }
  function publishSidebarRefresh() {
    const icon = document.querySelector('#edit-panel i.status-icon');
    if (!settings.publishStatusIndicator) {
      document.querySelectorAll(`[${PUBLISH_SIDEBAR_ATTR}]`).forEach((el) => {
        el.style.backgroundImage = '';
        el.removeAttribute(PUBLISH_SIDEBAR_ATTR);
      });
      publishSidebarRemoveRow();
      return;
    }
    if (!icon) {
      publishSidebarRemoveRow();
      return;
    }
    ensureTileBuildStatusFresh();
    let segment = null;
    try {
      const sel = sdk.Editing.getSelection();
      if (sel && sel.objectType === 'segment' && sel.ids.length === 1) {
        segment = sdk.DataModel.Segments.getById({ segmentId: sel.ids[0] });
      }
    } catch (e) {
      segment = null;
    }
    const status = segment ? getSegmentPublishStatus(segment) : 'unknown';

    // Info row under the native one.
    const li = icon.closest('li');
    const text =
      status === 'unknown'
        ? ''
        : [PUBLISH_STATUS_TEXT[status], publishLiveText(segmentEditTs(segment), status)].filter(Boolean).join(' · ');
    if (!li || !text) {
      publishSidebarRemoveRow();
    } else {
      let row = li.nextElementSibling;
      if (!row || !row.classList.contains(PUBLISH_SIDEBAR_ROW_CLASS)) {
        publishSidebarRemoveRow();
        row = document.createElement('li');
        row.className = PUBLISH_SIDEBAR_ROW_CLASS;
        row.style.cssText = 'list-style:none; font-size:12px; line-height:1.35; margin:1px 0 4px 15px;';
        li.insertAdjacentElement('afterend', row);
      }
      const color = PUBLISH_STATUS_COLORS[status] || '';
      if (row.textContent !== text) row.textContent = text;
      if (row.style.color !== color) row.style.color = color;
    }

    // 'pending' keeps WME's own orange icon.
    const want = status === 'fresh' || status === 'recent' || status === 'old' ? status : '';
    const key = want ? `${want}|${icon.className}` : '';
    if ((icon.getAttribute(PUBLISH_SIDEBAR_ATTR) || '') === key) return;
    if (want) {
      icon.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(publishStatusIconSvg(want, 11))}")`;
      icon.setAttribute(PUBLISH_SIDEBAR_ATTR, key);
    } else {
      icon.style.backgroundImage = '';
      icon.removeAttribute(PUBLISH_SIDEBAR_ATTR);
    }
  }

  // Same badge as for a node, but a separate CSS class (handy for
  // debugging/inspection) - identical style.
  function createSegmentLengthBadge() {
    const el = createLengthBadge();
    el.className = 'wme-nal-segment-length-badge';
    return el;
  }

  function formatLength(m) {
    if (m < 10) return `${m.toFixed(1)} m`;
    return `${Math.round(m)} m`;
  }

  function formatAngle(deg) {
    return `${deg.toFixed(1)}°`;
  }

  // ---------------------------------------------------------------------
  // Live loop (requestAnimationFrame) - runs while the node is active
  // ---------------------------------------------------------------------

  function rafLoop() {
    if (!state.nodeId) return;

    const liveLonLat = getLiveNodeLonLat(state.nodeId);
    if (!liveLonLat) {
      // Node disappeared from the layer (deselected, deleted, or W.map
      // unavailable) - stop cleanly.
      deactivate();
      return;
    }

    const nodePix = sdk.Map.getPixelFromLonLat({ lonLat: { lon: liveLonLat[0], lat: liveLonLat[1] } });

    // Update length badges and store each segment's screen-space bearing.
    state.segments.forEach((segInfo) => {
      const anchorPix = sdk.Map.getPixelFromLonLat({
        lonLat: { lon: segInfo.anchorLonLat[0], lat: segInfo.anchorLonLat[1] },
      });
      const dx = anchorPix.x - nodePix.x;
      const dy = anchorPix.y - nodePix.y;
      const dist = Math.hypot(dx, dy) || 1;

      const bx = nodePix.x + (dx / dist) * LENGTH_BADGE_OFFSET_PX;
      const by = nodePix.y + (dy / dist) * LENGTH_BADGE_OFFSET_PX;
      segInfo.lengthBadge.style.left = `${bx}px`;
      segInfo.lengthBadge.style.top = `${by}px`;

      const liveEdgeM = haversineMeters(liveLonLat[0], liveLonLat[1], segInfo.anchorLonLat[0], segInfo.anchorLonLat[1]);
      segInfo.lengthBadge.textContent = formatLength(liveEdgeM + segInfo.fixedRemainderM);

      segInfo.lastBearing = normalizeAngle(Math.atan2(dy, dx));
    });

    // Detect active drag by comparing the live position (legacy layer)
    // with sdk.DataModel's position, which stays frozen at the
    // pre-drag location until mouseup.
    let isDragging = false;
    try {
      const settledNode = sdk.DataModel.Nodes.getById({ nodeId: state.nodeId });
      if (settledNode) {
        const settled = settledNode.geometry.coordinates;
        const driftM = haversineMeters(liveLonLat[0], liveLonLat[1], settled[0], settled[1]);
        isDragging = driftM > DRAG_THRESHOLD_M;
      }
    } catch (e) {
      isDragging = false;
    }

    if (isDragging) {
      updateAngleBadges(nodePix);
    } else if (state.wasDragging) {
      // Drag just ended (drop). Hide angle badges - JAI repositions its
      // own labels from here - and refresh geometry (neighbor point +
      // fixed length) for any real change (e.g. snapping to a node).
      hideAngleBadges();
      refreshSegmentGeometry();
    }
    state.wasDragging = isDragging;

    state.rafId = perfRaf('rafLoop', rafLoop);
  }

  function hideAngleBadges() {
    state.segments.forEach((segInfo) => {
      if (segInfo.angleBadge) segInfo.angleBadge.style.display = 'none';
    });
  }

  // Computes the angle between each 2 consecutive segments (ordered by
  // bearing around the node) and places the label on each pair's
  // bisector - matches WME's Junction Angle Info visual convention, but
  // recalculated live every frame while dragging.
  function updateAngleBadges(nodePix) {
    const segs = state.segments;
    const n = segs.length;
    if (n < 2) return;

    const order = segs.map((_, i) => i).sort((a, b) => segs[a].lastBearing - segs[b].lastBearing);

    for (let i = 0; i < n; i++) {
      const curIdx = order[i];
      const nextIdx = order[(i + 1) % n];
      const curBearing = segs[curIdx].lastBearing;
      let nextBearing = segs[nextIdx].lastBearing;
      if (nextBearing <= curBearing) nextBearing += TWO_PI;

      const gap = nextBearing - curBearing;
      const bisector = curBearing + gap / 2;
      const angleDeg = (gap * 180) / Math.PI;

      const badge = segs[curIdx].angleBadge;
      badge.style.display = 'flex';
      badge.style.left = `${nodePix.x + Math.cos(bisector) * ANGLE_BADGE_OFFSET_PX}px`;
      badge.style.top = `${nodePix.y + Math.sin(bisector) * ANGLE_BADGE_OFFSET_PX}px`;
      badge.textContent = formatAngle(angleDeg);
    }
  }

  // ---------------------------------------------------------------------
  // Length badge for a selected SEGMENT
  // ---------------------------------------------------------------------

  // Computes where to place the selected segment's length badge:
  // - if the segment's geometric midpoint (by length, not point count)
  //   is on screen, place the badge there (like a node);
  // - if the segment is long enough that its midpoint is off-screen,
  //   find the point on the path closest to the screen center and, if
  //   even that isn't fully visible, clamp it inside the viewport (with
  //   a small margin) so the badge stays visible, as close to center as
  //   possible.
  function computeSegmentBadgePosition(coords) {
    const pix = coords.map((c) => fastPx(c[0], c[1]));
    if (pix.length === 0) return null;
    if (pix.length === 1) return { x: pix[0].x, y: pix[0].y };

    // Screen-pixel length of each sub-segment between consecutive points,
    // plus total length, to find the midpoint by length.
    const segLens = [];
    let totalLen = 0;
    for (let i = 1; i < pix.length; i++) {
      const d = Math.hypot(pix[i].x - pix[i - 1].x, pix[i].y - pix[i - 1].y);
      segLens.push(d);
      totalLen += d;
    }

    // Position only (no direction) at a given traveled length (px) along
    // the path - reused below to sample direction over a window instead
    // of just the next sub-segment.
    function pointOnlyAtLength(targetLen) {
      let remaining = targetLen;
      for (let i = 0; i < segLens.length; i++) {
        if (remaining <= segLens[i] || i === segLens.length - 1) {
          const t = segLens[i] > 0 ? Math.min(1, Math.max(0, remaining / segLens[i])) : 0;
          return {
            x: pix[i].x + (pix[i + 1].x - pix[i].x) * t,
            y: pix[i].y + (pix[i + 1].y - pix[i].y) * t,
          };
        }
        remaining -= segLens[i];
      }
      const lastIdx = pix.length - 1;
      return { x: pix[lastIdx].x, y: pix[lastIdx].y };
    }

    // Returns the point plus local direction (unnormalized dx, dy) around
    // it - needed to offset the badge perpendicular to the line instead
    // of placing it exactly on it.
    //
    // Direction is sampled over a `DIRECTION_SAMPLE_WINDOW_PX` window on
    // both sides of the point rather than just the immediate neighbor:
    // on dense/near-duplicate point geometry, the sub-segment the
    // midpoint falls on can have near-zero pixel length, giving a
    // degenerate (~0,0) direction with nothing valid to offset against.
    // If the windowed direction is still near-zero (very short path),
    // fall back to the segment's overall end-to-end direction.
    function pointAtLength(targetLen) {
      const p = pointOnlyAtLength(targetLen);
      const behind = pointOnlyAtLength(Math.max(0, targetLen - DIRECTION_SAMPLE_WINDOW_PX));
      const ahead = pointOnlyAtLength(Math.min(totalLen, targetLen + DIRECTION_SAMPLE_WINDOW_PX));
      let dx = ahead.x - behind.x;
      let dy = ahead.y - behind.y;
      if (Math.hypot(dx, dy) < MIN_DIRECTION_VECTOR_PX) {
        const lastIdx = pix.length - 1;
        dx = pix[lastIdx].x - pix[0].x;
        dy = pix[lastIdx].y - pix[0].y;
      }
      return { x: p.x, y: p.y, dx, dy };
    }

    // Offsets a point perpendicular to the given (dx, dy) direction by
    // SEGMENT_LENGTH_BADGE_SIDE_OFFSET_PX pixels, so the badge sits
    // beside the segment line instead of on top of it.
    function offsetSideways(point) {
      const len = Math.hypot(point.dx, point.dy) || 1;
      // Perpendicular to (dx, dy): (-dy, dx), normalized.
      const nx = -point.dy / len;
      const ny = point.dx / len;
      return {
        x: point.x + nx * SEGMENT_LENGTH_BADGE_SIDE_OFFSET_PX,
        y: point.y + ny * SEGMENT_LENGTH_BADGE_SIDE_OFFSET_PX,
      };
    }

    // `viewportEl.clientWidth`/`clientHeight` only give the map's SIZE,
    // not its position in the window - the map doesn't start at x=0 when
    // the left sidebar is open, it starts at
    // `viewportEl.getBoundingClientRect().left`. `pix` coordinates (from
    // `sdk.Map.getPixelFromLonLat`) are already in window space (like
    // `ev.clientX`/`clientY`), so the "in viewport" clamp/check must use
    // [vx0, vx0+vw] / [vy0, vy0+vh], not [0, vw] / [0, vh].
    const { vw, vh, vx0, vy0 } = getMapViewportBounds();
    const margin = VIEWPORT_CLAMP_MARGIN_PX;
    const inView = (p) =>
      p.x >= vx0 + margin && p.x <= vx0 + vw - margin && p.y >= vy0 + margin && p.y <= vy0 + vh - margin;

    const mid = pointAtLength(totalLen / 2);
    if (inView(mid)) {
      return {
        ...clampToViewport(offsetSideways(mid), vw, vh, margin, vx0, vy0),
        rawX: mid.x,
        rawY: mid.y,
        dx: mid.dx,
        dy: mid.dy,
        segPix: pix,
      };
    }

    // Midpoint not visible (segment too long, off-screen) - find the
    // point on the path closest to the map's center (not the whole
    // window's).
    const cx = vx0 + vw / 2;
    const cy = vy0 + vh / 2;
    let best = mid;
    let bestDist = Infinity;
    for (let i = 1; i < pix.length; i++) {
      const ax = pix[i - 1].x;
      const ay = pix[i - 1].y;
      const bx = pix[i].x;
      const by = pix[i].y;
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      let t = lenSq > 0 ? ((cx - ax) * dx + (cy - ay) * dy) / lenSq : 0;
      t = Math.min(1, Math.max(0, t));
      const px = ax + dx * t;
      const py = ay + dy * t;
      const dist = Math.hypot(px - cx, py - cy);
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: px, y: py, dx, dy };
      }
    }
    // Same guard as `pointAtLength`: if the sub-segment closest to the
    // screen center has a near-(0,0) direction (near-duplicate points),
    // fall back to the overall end-to-end direction.
    if (Math.hypot(best.dx, best.dy) < MIN_DIRECTION_VECTOR_PX) {
      const lastIdx = pix.length - 1;
      best = { x: best.x, y: best.y, dx: pix[lastIdx].x - pix[0].x, dy: pix[lastIdx].y - pix[0].y };
    }

    // Clamp inside the viewport (with margin) so the badge stays visible
    // even if the closest path point is still off-screen (segment that
    // never crosses the visible center).
    return {
      ...clampToViewport(offsetSideways(best), vw, vh, margin, vx0, vy0),
      rawX: best.x,
      rawY: best.y,
      dx: best.dx,
      dy: best.dy,
      segPix: pix,
    };
  }

  // `x0`/`y0` (default 0, for callers already working in full-window
  // space, e.g. menus/panels anchored to `window.innerWidth/innerHeight`)
  // = top-left corner of the valid area in window space. See
  // `computeSegmentBadgePosition` for the map case, which does NOT
  // start at (0,0) when the sidebar is open.
  function clampToViewport(point, vw, vh, margin, x0 = 0, y0 = 0) {
    return {
      x: Math.min(x0 + vw - margin, Math.max(x0 + margin, point.x)),
      y: Math.min(y0 + vh - margin, Math.max(y0 + margin, point.y)),
    };
  }

  // Map viewport bounds in window pixel space: { vw, vh, vx0, vy0 }.
  // `vx0`/`vy0` are the map's real top-left corner - normally read from
  // the map viewport element's own rect, but also pushed right past
  // `#sidebar`'s right edge when it's wider than that rect accounts for
  // (some sidebar panels, e.g. a problem/UR conversation, can visually
  // cover part of the map without the viewport element's own layout
  // rect shrinking to match - own badges/pills must still avoid them).
  // Perf: called from several rAF loops per frame. v0.55.3: cached for
  // 500 ms (was one frame) - each getBoundingClientRect forces a layout when
  // WME / other scripts just changed the DOM, which during a map pan is
  // every frame (measured ~6 ms per forced layout in Paul's session). The
  // map viewport only moves when the sidebar opens / closes / resizes, so a
  // <=0.5 s lag there is invisible; window resizes drop the cache.
  // v0.55.4: no TTL polling any more (each re-read during a pan was a
  // forced layout of ~11 ms - 10 of them = 109 ms in an 8 s pan, measured):
  // the caches are dropped only when the map viewport or the sidebar
  // actually change size (ResizeObserver) or the window is resized; 5 s TTL
  // kept only as a safety net.
  const VIEWPORT_BOUNDS_TTL_MS = 5000;
  let viewportBoundsCache = null;
  let viewportBoundsCacheT = -1;
  let viewportRo = null;
  const viewportRoTargets = new Set();
  function viewportCachesDrop() {
    viewportBoundsCache = null;
    olViewportRect = null;
  }
  window.addEventListener('resize', viewportCachesDrop);
  function viewportWatch() {
    if (typeof window.ResizeObserver !== 'function') return;
    if (!viewportRo) viewportRo = new window.ResizeObserver(viewportCachesDrop);
    const els = [sdk.Map.getMapViewportElement ? sdk.Map.getMapViewportElement() : null, document.getElementById('sidebar')];
    for (const el of els) {
      if (el && !viewportRoTargets.has(el)) {
        viewportRoTargets.add(el);
        viewportRo.observe(el);
      }
    }
  }
  function getMapViewportBounds() {
    const now = performance.now();
    if (viewportBoundsCache && now - viewportBoundsCacheT < VIEWPORT_BOUNDS_TTL_MS) return viewportBoundsCache;
    viewportWatch();
    viewportBoundsCache = getMapViewportBoundsNow();
    viewportBoundsCacheT = now;
    return viewportBoundsCache;
  }

  // Fast lon/lat -> window pixel (v0.54.1). Measured in Paul's session:
  // `sdk.Map.getPixelFromLonLat` costs ~20 µs and reads the layout each
  // call; the pills / lock badges / rescans made ~700 calls/s with the map
  // idle. WME's map is Web Mercator with no rotation, so pixel = affine
  // function of the mercator meters: calibrated from 2 SDK calls (cached
  // one frame), then pure math (~45x faster, max diff 1.2 px = the SDK's
  // own rounding). Falls back to the SDK if the calibration fails.
  const MERC_R = 6378137;
  let pxCal = null;
  function mercX(lon) {
    return (lon * Math.PI * MERC_R) / 180;
  }
  function mercY(lat) {
    return MERC_R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  }
  function pxCalibrate(now) {
    pxCal = null;
    try {
      const c = sdk.Map.getMapCenter();
      const a = { lon: c.lon, lat: c.lat };
      const b = { lon: c.lon + 0.01, lat: c.lat + 0.01 };
      const pa = sdk.Map.getPixelFromLonLat({ lonLat: a });
      const pb = sdk.Map.getPixelFromLonLat({ lonLat: b });
      const ax = (pb.x - pa.x) / (mercX(b.lon) - mercX(a.lon));
      const ay = (pb.y - pa.y) / (mercY(b.lat) - mercY(a.lat));
      if (!Number.isFinite(ax) || !Number.isFinite(ay) || !ax || !ay) return;
      pxCal = { t: now, ax, ay, bx: pa.x - ax * mercX(a.lon), by: pa.y - ay * mercY(a.lat) };
    } catch (e) {
      pxCal = null;
    }
  }
  // v0.55.3: the calibration itself (2 SDK calls) forced a layout on every
  // frame during a pan (66 calls = 419 ms + 414 ms in 8 s, measured). Now
  // the projection comes straight from the OpenLayers map state - center
  // (mercator meters), resolution and size are plain fields, no layout -
  // plus the viewport element's rect (cached 500 ms). Checked against the
  // SDK on 200 segments: max diff 0.5 px. SDK calibration = fallback.
  let olViewportRect = null;
  let olViewportRectT = -1;
  function pxFromOl(now) {
    try {
      const Wm = window.W && window.W.map;
      const om = Wm && (Wm.getOLMap ? Wm.getOLMap() : Wm.olMap);
      if (!om) return null;
      const c = om.getCenter();
      const res = om.getResolution();
      const size = om.getSize();
      if (!c || !res || !size) return null;
      if (!olViewportRect || now - olViewportRectT > VIEWPORT_BOUNDS_TTL_MS) {
        const vp = sdk.Map.getMapViewportElement ? sdk.Map.getMapViewportElement() : null;
        if (!vp) return null;
        viewportWatch();
        const r = vp.getBoundingClientRect();
        olViewportRect = { left: r.left, top: r.top };
        olViewportRectT = now;
      }
      return {
        t: now,
        ax: 1 / res,
        bx: olViewportRect.left + size.w / 2 - c.lon / res,
        ay: -1 / res,
        by: olViewportRect.top + size.h / 2 + c.lat / res,
      };
    } catch (e) {
      return null;
    }
  }
  function fastPx(lon, lat) {
    const now = performance.now();
    if (!pxCal || now - pxCal.t > 8) {
      pxCal = pxFromOl(now);
      if (!pxCal) pxCalibrate(now);
    }
    if (!pxCal) return sdk.Map.getPixelFromLonLat({ lonLat: { lon, lat } });
    return { x: pxCal.ax * mercX(lon) + pxCal.bx, y: pxCal.ay * mercY(lat) + pxCal.by };
  }
  // Signature of the current map view: unchanged signature = the overlays
  // don't need to move. v0.55.1: built ONLY from values that don't read
  // the layout - measured in Paul's session with the DOM dirty:
  // getMapCenter 0.01 ms, getZoomLevel 0.005 ms, but getPixelFromLonLat /
  // getBoundingClientRect 0.6 ms+ each (forced layout). The first version
  // (projection + viewport rect) made the publish-pill loop pay a forced
  // layout on every frame (60 calls/s, 15 ms/s in the resource monitor).
  // A sidebar resize without a map move is picked up by the 1 s rescans
  // (they set `dirty`).
  let viewSigCache = { t: -1, v: '' };
  function mapViewSig() {
    const now = performance.now();
    if (now - viewSigCache.t < 8) return viewSigCache.v;
    let v;
    try {
      const c = sdk.Map.getMapCenter();
      v = `${c.lon}|${c.lat}|${sdk.Map.getZoomLevel()}|${window.innerWidth}x${window.innerHeight}`;
    } catch (e) {
      v = String(now);
    }
    viewSigCache = { t: now, v };
    return v;
  }
  // Writes position / visibility only when they change (no style
  // invalidation -> no layout work on idle frames).
  function setOverlayPos(el, x, y) {
    const l = `${x}px`;
    const t = `${y}px`;
    if (el.style.display !== 'flex') el.style.display = 'flex';
    if (el.style.left !== l) el.style.left = l;
    if (el.style.top !== t) el.style.top = t;
  }
  function hideOverlay(el) {
    if (el.style.display !== 'none') el.style.display = 'none';
  }

  function getMapViewportBoundsNow() {
    const viewportEl = sdk.Map.getMapViewportElement ? sdk.Map.getMapViewportElement() : null;
    const vpRect = viewportEl ? viewportEl.getBoundingClientRect() : null;
    let vw = (viewportEl && viewportEl.clientWidth) || window.innerWidth;
    const vh = (viewportEl && viewportEl.clientHeight) || window.innerHeight;
    let vx0 = vpRect ? vpRect.left : 0;
    const vy0 = vpRect ? vpRect.top : 0;
    try {
      const sidebarEl = document.getElementById('sidebar');
      const sbRect = sidebarEl ? sidebarEl.getBoundingClientRect() : null;
      if (sbRect && sbRect.width > 0 && sbRect.right > vx0) {
        vw = vx0 + vw - sbRect.right; // keep the map's right edge fixed
        vx0 = sbRect.right;
      }
    } catch (e) {
      // ignore - falls back to the viewport element's own rect
    }
    return { vw, vh, vx0, vy0 };
  }

  // Liang-Barsky test for a line segment (x1,y1)-(x2,y2) intersecting an
  // axis-aligned rectangle (AABB) [left,right]x[top,bottom]. Used below
  // to check whether the badge+quick-bar rectangle truly never touches
  // the segment's polyline, not just whether it's far from a single
  // local tangent.
  function segmentIntersectsAABB(x1, y1, x2, y2, left, top, right, bottom) {
    let tmin = 0;
    let tmax = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const p = [-dx, dx, -dy, dy];
    const q = [x1 - left, right - x1, y1 - top, bottom - y1];
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) {
        if (q[i] < 0) return false;
      } else {
        const r = q[i] / p[i];
        if (p[i] < 0) {
          if (r > tmax) return false;
          if (r > tmin) tmin = r;
        } else {
          if (r < tmin) return false;
          if (r < tmax) tmax = r;
        }
      }
    }
    return true;
  }

  // Checks whether a rectangle (centered at cx,cy, given width/height)
  // intersects the segment's FULL polyline (segPix, screen-px points) -
  // not just the local direction from a single sample point.
  //
  // On a short, tightly curved segment, the quick-action bar can be
  // wide enough that checking only the perpendicular distance from one
  // local tangent isn't enough: the wide rectangle can still cross the
  // curve elsewhere, where the path bends back toward it. This checks
  // the real intersection against the whole polyline instead.
  function rectIntersectsPolyline(cx, cy, w, h, segPix) {
    const left = cx - w / 2;
    const right = cx + w / 2;
    const top = cy - h / 2;
    const bottom = cy + h / 2;
    for (let i = 1; i < segPix.length; i++) {
      if (segmentIntersectsAABB(segPix[i - 1].x, segPix[i - 1].y, segPix[i].x, segPix[i].y, left, top, right, bottom)) {
        return true;
      }
    }
    return false;
  }

  // Checks whether a segment's path (lon/lat coords) physically
  // intersects the current map viewport (screen-px bounding box), with
  // no clamping - used only for multi-segment selection, where clamping
  // (like for a single selected segment) would pile up overlapping
  // badges at the screen edge for segments fully out of view. Tested
  // against the bounding box (not just endpoints) to also catch a
  // segment that crosses the viewport without any vertex actually
  // visible.
  function isSegmentPathInViewport(coords, vw, vh, x0 = 0, y0 = 0) {
    if (!coords.length) return false;
    // v0.56.1: bounding box in lon/lat, then only its 2 corners projected -
    // the projection is monotonic on each axis (x grows with lon, y falls
    // with lat), so the pixel box is the same as projecting every point.
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const c of coords) {
      if (c[0] < minLon) minLon = c[0];
      if (c[0] > maxLon) maxLon = c[0];
      if (c[1] < minLat) minLat = c[1];
      if (c[1] > maxLat) maxLat = c[1];
    }
    const a = fastPx(minLon, maxLat);
    const b = fastPx(maxLon, minLat);
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    // `x0`/`y0` = the map's real top-left corner - see
    // `computeSegmentBadgePosition`.
    return maxX >= x0 && minX <= x0 + vw && maxY >= y0 && minY <= y0 + vh;
  }

  // Computes the quick-action bar position, independent of the length
  // badge (not just "below" it) - a fixed vertical-only offset would be
  // parallel to a vertical (N-S) segment and never actually clear it.
  // 1. Start from the same raw path point (rawX/rawY) and local
  //    direction (dx, dy) used for the badge.
  // 2. Compute how far the bar must be pushed perpendicular to fully
  //    clear its own rectangle (real width/height, measured from the
  //    DOM) from the line, regardless of segment angle:
  //    |nx|*halfWidth + |ny|*halfHeight + margin.
  // 3. Pick whichever of the 2 opposite perpendicular directions moves
  //    the bar toward screen center rather than toward the edge.
  // `QUICK_BAR_PUSH_MAX_STEPS`/`_STEP_PX` bound how many extra push
  // steps are tried beyond the minimum (which only clears the local
  // tangent) before giving up and using the last attempted position.
  const QUICK_BAR_PUSH_MAX_STEPS = 6;
  const QUICK_BAR_PUSH_STEP_PX = 24;

  function computeQuickBarPosition(pos, barW, barH, vw, vh, margin, segPix, x0 = 0, y0 = 0) {
    const len = Math.hypot(pos.dx, pos.dy) || 1;
    const nx = -pos.dy / len;
    const ny = pos.dx / len;
    const halfW = (barW || 160) / 2;
    const halfH = (barH || 28) / 2;
    const clearance = Math.abs(nx) * halfW + Math.abs(ny) * halfH + QUICK_BAR_CLEAR_MARGIN_PX;
    const baseMag =
      SEGMENT_LENGTH_BADGE_SIDE_OFFSET_PX + QUICK_BAR_OFFSET_BELOW_BADGE_PX + QUICK_BAR_EXTRA_CLEARANCE_PX + clearance;
    // `x0`/`y0` = the map's real top-left corner (see
    // `computeSegmentBadgePosition`) - the center used to pick the
    // perpendicular direction must be the map's center, not the window's.
    const cx = x0 + vw / 2;
    const cy = y0 + vh / 2;

    // On a short/tight curve, the bar's real rectangle (measured from
    // the DOM) can still overlap the path even when its center is at
    // the minimum perpendicular distance (`baseMag`) from a single
    // point - the polyline can bend back toward it elsewhere. When full
    // geometry (`segPix`) is available, test the real rectangle-vs-
    // polyline intersection and, if still overlapping, push further
    // along the already-chosen direction, up to a max attempt count
    // (then keep the last position as a best-effort fallback).
    function buildCandidate(mag) {
      const plus = { x: pos.rawX + nx * mag, y: pos.rawY + ny * mag };
      const minus = { x: pos.rawX - nx * mag, y: pos.rawY - ny * mag };
      const distPlus = Math.hypot(plus.x - cx, plus.y - cy);
      const distMinus = Math.hypot(minus.x - cx, minus.y - cy);
      return distMinus < distPlus ? minus : plus;
    }

    let chosen = buildCandidate(baseMag);

    if (segPix && segPix.length >= 2) {
      let mag = baseMag;
      let attempts = 0;
      while (
        rectIntersectsPolyline(chosen.x, chosen.y, barW || 160, barH || 28, segPix) &&
        attempts < QUICK_BAR_PUSH_MAX_STEPS
      ) {
        mag += QUICK_BAR_PUSH_STEP_PX;
        chosen = buildCandidate(mag);
        attempts++;
      }
    }

    return clampToViewport(chosen, vw, vh, margin, x0, y0);
  }

  function segmentRafLoop() {
    if (!segmentState.segmentId) return;

    let segment;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId: segmentState.segmentId });
    } catch (e) {
      segment = null;
    }
    if (!segment) {
      deactivateSegment();
      return;
    }
    // Live geometry (legacy OpenLayers layer) with SDK fallback - see
    // getLiveSegmentLonLatCoords: keeps length updated in real time
    // while dragging an endpoint node or a shape point of the selected
    // segment.
    const liveCoords = getLiveSegmentLonLatCoords(segmentState.segmentId);
    const coords = liveCoords || (segment.geometry && segment.geometry.coordinates);
    if (!coords || coords.length < 2) {
      deactivateSegment();
      return;
    }

    if (settings.publishStatusIndicator) {
      // Cheap check (a timestamp comparison in the common case) - the
      // status file is actually refreshed at most every 5 minutes (see
      // `ensureTileBuildStatusFresh`), so calling this from the live
      // loop (60 fps) adds no network cost.
      ensureTileBuildStatusFresh();
      updatePublishStatusDot(segment);
    }

    const pos = computeSegmentBadgePosition(coords);
    if (pos) {
      if (segmentState.lengthTextEl) {
        segmentState.lengthTextEl.textContent = formatLength(pathLengthMeters(coords));
      } else {
        segmentState.badge.textContent = formatLength(pathLengthMeters(coords));
      }

      if (segmentState.quickBar) {
        // Badge + quick bar are one merged visual element - position the
        // whole thing using its real (wider, due to the buttons)
        // measured size so it doesn't overlap the segment line. Uses the
        // map's real corner (`vx0`/`vy0`), not (0,0) - see
        // `computeSegmentBadgePosition` - otherwise it could get clamped
        // over the sidebar.
        const { vw, vh, vx0, vy0 } = getMapViewportBounds();
        const rect = segmentState.badge.getBoundingClientRect();
        const merged = computeQuickBarPosition(
          pos,
          rect.width,
          rect.height,
          vw,
          vh,
          VIEWPORT_CLAMP_MARGIN_PX,
          pos.segPix,
          vx0,
          vy0
        );
        // Manual offset (drag handle / length click, see
        // `wireQuickBarDrag`) applied on top of the auto-computed
        // position, not instead of it - the toolbar stays anchored to
        // the segment on pan/zoom, with just an extra adjustable offset.
        // Re-clamped to the viewport so dragging can't push it fully
        // off-screen.
        const withManualOffset = {
          x: merged.x + segmentState.manualOffset.dx,
          y: merged.y + segmentState.manualOffset.dy,
        };
        const final = clampToViewport(withManualOffset, vw, vh, VIEWPORT_CLAMP_MARGIN_PX, vx0, vy0);
        segmentState.badge.style.left = `${final.x}px`;
        segmentState.badge.style.top = `${final.y}px`;
      } else {
        segmentState.badge.style.left = `${pos.x}px`;
        segmentState.badge.style.top = `${pos.y}px`;
      }
    }

    segmentState.rafId = perfRaf('segmentRafLoop', segmentRafLoop);
  }

  function deactivateSegment() {
    if (segmentState.rafId) cancelAnimationFrame(segmentState.rafId);
    segmentState.rafId = null;
    if (segmentState.dragCleanup) segmentState.dragCleanup();
    segmentState.dragCleanup = null;
    if (segmentState.badge) segmentState.badge.remove();
    segmentState.badge = null;
    segmentState.lengthTextEl = null;
    segmentState.dragHandle = null;
    segmentState.publishDot = null;
    segmentState.publishDotLastStatus = null;
    segmentState.manualOffset = { dx: 0, dy: 0 };
    removeQuickActionBar();
    removeUturnAlert();
    segmentState.segmentId = null;
  }

  function activateForSegment(segmentId) {
    deactivateSegment();

    let segment;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId });
    } catch (e) {
      return;
    }
    if (!segment) return;

    segmentState.segmentId = segmentId;
    segmentState.badge = createSegmentLengthBadge();
    // Clear the default text content ("-- m", set by `createLengthBadge`)
    // before appending our own children (handle + text) - otherwise the
    // original text node stays as the first child, duplicating `textEl`
    // below.
    segmentState.badge.textContent = '';
    // Drag handle, first element in the badge - see
    // `createDragHandle`/`wireQuickBarDrag`.
    const dragHandle = createDragHandle();
    segmentState.badge.appendChild(dragHandle);
    segmentState.dragHandle = dragHandle;
    wireQuickBarDrag(dragHandle);
    // Livemap publish status dot - second element in the badge, between
    // the handle and the length text. Hidden by default ('display:
    // none') until a known status is available (see
    // `updatePublishStatusDot`), to avoid flashing a wrong symbol on
    // every selection.
    const publishDot = document.createElement('span');
    publishDot.className = 'wme-nal-publish-status-dot';
    // `pointer-events: auto` is required here: the parent badge
    // (`createLengthBadge`) sets `pointer-events: none`, so without this
    // override hover never reaches this element and the native `title`
    // tooltip never shows, even though it's set - same issue as
    // `dragHandle` below. `display: inline-flex` (set in
    // `updatePublishStatusDot`) is needed so the icon SVG's
    // `align-items: center` keeps it aligned with the length text next
    // to it, like the script's other icons.
    publishDot.style.cssText =
      'display: none; align-items: center; margin-right: 3px; line-height: 1; cursor: default; pointer-events: auto;';
    segmentState.badge.appendChild(publishDot);
    segmentState.publishDot = publishDot;
    segmentState.publishDotLastStatus = null;
    // Length text lives in its own <span>, not directly on the element,
    // so the quick-action bar can be added as a sibling inside the same
    // badge container without per-frame text updates wiping it out.
    const textEl = document.createElement('span');
    textEl.className = 'wme-nal-pill-length-text';
    textEl.textContent = '-- m';
    segmentState.badge.appendChild(textEl);
    segmentState.lengthTextEl = textEl;
    // Clicking the length value also drags the toolbar, not just the
    // handle.
    wireQuickBarDrag(textEl);
    textEl.style.cursor = 'grab';

    if (settings.segmentQuickBar) {
      createQuickActionBar(segmentId);
    }
    if (settings.publishStatusIndicator) {
      ensureTileBuildStatusFresh();
      updatePublishStatusDot(segment);
    }
    // Check the selected segment's current state immediately (not only
    // after a change) - covers a segment already drawn in a problematic
    // configuration, with no click needed.
    checkAndAlertUturn(segmentId);
    segmentState.rafId = perfRaf('segmentRafLoop', segmentRafLoop);
  }

  // ---------------------------------------------------------------------
  // Length badges for a MULTI-segment selection. One badge per selected
  // segment, no quick-action bar (that stays exclusive to a single
  // selected segment) - reuses `createSegmentLengthBadge` /
  // `computeSegmentBadgePosition` / `pathLengthMeters`, applied per id
  // in the selection instead of a single one.
  // ---------------------------------------------------------------------

  // Compares 2 id lists as sets (ignoring order) - WME should always
  // return the same order for the same selection, but comparing as a
  // set avoids needlessly recreating badges (flicker) if the order
  // still varies between 2 reads.
  function sameSegmentIdSet(a, b) {
    if (a.length !== b.length) return false;
    const setB = new Set(b);
    return a.every((id) => setB.has(id));
  }

  function deactivateMultiSegment() {
    if (multiSegmentState.rafId) cancelAnimationFrame(multiSegmentState.rafId);
    multiSegmentState.rafId = null;
    multiSegmentState.badges.forEach((badge) => badge.remove());
    multiSegmentState.badges.clear();
    multiSegmentState.segmentIds = [];
  }

  function activateForMultiSegments(segmentIds) {
    deactivateMultiSegment();
    multiSegmentState.segmentIds = segmentIds.slice();
    segmentIds.forEach((segmentId) => {
      multiSegmentState.badges.set(segmentId, createSegmentLengthBadge());
    });
    multiSegmentState.rafId = perfRaf('multiSegmentRafLoop', multiSegmentRafLoop);
  }

  function multiSegmentRafLoop() {
    if (multiSegmentState.badges.size === 0) return;

    const { vw, vh, vx0, vy0 } = getMapViewportBounds();

    multiSegmentState.badges.forEach((badge, segmentId) => {
      let segment;
      try {
        segment = sdk.DataModel.Segments.getById({ segmentId });
      } catch (e) {
        segment = null;
      }
      if (!segment) {
        // Segment disappeared from selection/map (deselected
        // individually, deleted, etc.) - remove only its badge, keep the
        // rest.
        badge.remove();
        multiSegmentState.badges.delete(segmentId);
        return;
      }
      const liveCoords = getLiveSegmentLonLatCoords(segmentId);
      const coords = liveCoords || (segment.geometry && segment.geometry.coordinates);
      if (!coords || coords.length < 2) {
        badge.remove();
        multiSegmentState.badges.delete(segmentId);
        return;
      }

      // In a multi-selection, a segment fully outside the current
      // viewport does not get a clamped edge badge (that would pile up
      // overlapping badges where several segments exit the same side of
      // the screen). Hide it entirely - it reappears with the correct
      // position as soon as it comes into view (map pan).
      if (!isSegmentPathInViewport(coords, vw, vh, vx0, vy0)) {
        badge.style.display = 'none';
        return;
      }

      const pos = computeSegmentBadgePosition(coords);
      if (pos) {
        badge.style.display = 'flex';
        badge.style.left = `${pos.x}px`;
        badge.style.top = `${pos.y}px`;
        badge.textContent = formatLength(pathLengthMeters(coords));
      }
    });

    if (multiSegmentState.badges.size === 0) {
      multiSegmentState.rafId = null;
      multiSegmentState.segmentIds = [];
      return;
    }

    multiSegmentState.rafId = perfRaf('multiSegmentRafLoop', multiSegmentRafLoop);
  }

  // ---------------------------------------------------------------------
  // Unpublished-segments warning, across the whole visible area.
  //
  // Unlike the per-selected-segment badge (`segmentState`) or the
  // multi-selection badges (`multiSegmentState`), this scans ALL loaded
  // segments (not just selected ones) and shows a warning badge (⚠️,
  // orange - same meaning as the 🟠 toolbar dot, for consistency) for
  // each one that is "pending" (unpublished) and visible on screen.
  // Currently selected segment(s) are excluded - they already have
  // their own 🔵/🟠 indicator (`publishStatusIndicator`), avoiding
  // duplicate/overlapping badges.
  //
  // Cost: the check itself (a per-segment timestamp comparison) is
  // negligible at any scale - the real cost is repeated DOM element
  // creation/removal. So the list of visible unpublished segments is
  // recomputed only periodically (`UNPUBLISHED_WARN_RESCAN_MS`), not
  // every frame - but already-created badges are repositioned every
  // frame (RAF) to track pan/zoom smoothly, like the rest of the
  // script's badges. `UNPUBLISHED_WARN_MAX_BADGES` caps the number of
  // simultaneous badges in a very dense area as a silent safety net (no
  // warning when hit - the oldest found during the scan stay shown).
  //
  // Runs independently of any selection (global watchdog, like
  // `forceSidebarOpen`) - active whenever the
  // `unpublishedSegmentsWarning` setting is on, regardless of what's
  // selected on the map.
  const UNPUBLISHED_WARN_RESCAN_MS = 1000;
  const UNPUBLISHED_WARN_MAX_BADGES = 60;
  // Extra offset (px) on top of the length-badge side offset
  // (`SEGMENT_LENGTH_BADGE_SIDE_OFFSET_PX`) so this warning pill doesn't
  // overlap a length badge shown for a multi-selected segment.
  const UNPUBLISHED_WARN_EXTRA_OFFSET_PX = 26;

  const unpublishedWarnState = {
    active: false, // toggled by `startUnpublishedWarnWatchdog`/`stopUnpublishedWarnWatchdog`
    badges: new Map(), // segmentId -> pill DOM element
    rafId: null,
    rescanIntervalId: null,
  };

  // The native history panel's "Last update" row shows a blue icon
  // (`status-icon status-created-icon`, same as "Created") when that edit is
  // already published, and an orange icon (`status-updated-icon`) when it
  // isn't - the icon reflects publish state, not row type. Matches our own
  // `getSegmentPublishStatus` detection. Both SVGs are copied inline here
  // rather than referenced from WME's versioned CDN URL, which would break
  // silently on a WME update. Only the orange variant is used below (this
  // pill only shows for unpublished segments); the toolbar status dot
  // (`updatePublishStatusDot`) uses both, replacing the old 🔵/🟠 emoji.
  const STATUS_ICON_ORANGE_SVG =
    '<svg width="12" height="12" viewBox="0 0 11 11" fill="none" xmlns="http://www.w3.org/2000/svg" style="flex-shrink:0;"><path d="M5.5 11C2.46632 11 0 8.53368 0 5.5C0 2.46632 2.46632 0 5.5 0C8.53368 0 11 2.46632 11 5.5C11 8.53368 8.53368 11 5.5 11ZM8.58 4.97895H7.74632L6.93579 3.35789C6.83158 3.18421 6.65789 3.06842 6.46105 3.06842C6.26421 3.06842 6.07895 3.18421 5.99789 3.35789L4.53895 6.24105L4.05263 5.26842C3.96 5.09474 3.78632 4.97895 3.58947 4.97895H2.43158C2.14211 4.97895 1.91053 5.21053 1.91053 5.5C1.91053 5.78947 2.14211 6.02105 2.43158 6.02105H3.26526L4.07579 7.64211C4.24947 7.98947 4.82842 7.98947 5.00211 7.64211L6.44947 4.75895L6.94737 5.74316C7.04 5.91684 7.21368 6.03263 7.41053 6.03263H8.56842C8.85789 6.03263 9.08947 5.80105 9.08947 5.51158C9.08947 5.22211 8.86947 4.97895 8.58 4.97895Z" fill="#F18200"/></svg>';
  const STATUS_ICON_BLUE_SVG =
    '<svg width="12" height="12" viewBox="0 0 11 11" fill="none" xmlns="http://www.w3.org/2000/svg" style="flex-shrink:0;"><path d="M5.5 11C2.46632 11 0 8.53368 0 5.5C0 2.46632 2.46632 0 5.5 0C8.53368 0 11 2.46632 11 5.5C11 8.53368 8.53368 11 5.5 11ZM8.58 4.97895H7.74632L6.93579 3.35789C6.83158 3.18421 6.65789 3.06842 6.46105 3.06842C6.26421 3.06842 6.07895 3.18421 5.99789 3.35789L4.53895 6.24105L4.05263 5.26842C3.96 5.09474 3.78632 4.97895 3.58947 4.97895H2.43158C2.14211 4.97895 1.91053 5.21053 1.91053 5.5C1.91053 5.78947 2.14211 6.02105 2.43158 6.02105H3.26526L4.07579 7.64211C4.24947 7.98947 4.82842 7.98947 5.00211 7.64211L6.44947 4.75895L6.94737 5.74316C7.04 5.91684 7.21368 6.03263 7.41053 6.03263H8.56842C8.85789 6.03263 9.08947 5.80105 9.08947 5.51158C9.08947 5.22211 8.86947 4.97895 8.58 4.97895Z" fill="#0099FF"/></svg>';
  // v0.37 colors: green = in the last build, blue = recent (3 days
  // before that), grey = older, orange = not published yet.
  const PUBLISH_STATUS_COLORS = {
    pending: '#F18200',
    fresh: '#2DB84C',
    recent: '#0099FF',
    old: '#9AA0A6',
  };
  function publishStatusIconSvg(status, size) {
    const base = status === 'pending' ? STATUS_ICON_ORANGE_SVG : STATUS_ICON_BLUE_SVG;
    let svg = base.replace(/#0099FF|#F18200/g, PUBLISH_STATUS_COLORS[status] || '#9AA0A6');
    if (size) svg = svg.replace('width="12" height="12"', `width="${size}" height="${size}"`);
    return svg;
  }
  // Alias kept so the warning pill code below doesn't need to reference
  // STATUS_ICON_ORANGE_SVG directly; always the orange variant.
  const UNPUBLISHED_WARN_ICON_SVG = STATUS_ICON_ORANGE_SVG;

  // Matches the native history panel's date format ("Joi 24-09-2026, 21:31").
  const RO_WEEKDAYS = L(['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'], ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
  function pad2(n) {
    return String(n).padStart(2, '0');
  }
  function formatNativeHistoryDate(ts) {
    const d = new Date(ts);
    return `${RO_WEEKDAYS[d.getDay()]} ${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  // Per-username cache (editor rank rarely changes) to avoid refetching on
  // repeated hovers. Caches the PROMISE itself, not just the result, so two
  // near-simultaneous hovers on the same user don't fire two requests.
  const unpublishedWarnUserCache = new Map(); // userName -> Promise<{rankDisplay, profileUrl}|null>
  function unpublishedWarnGetUserInfo(userName) {
    if (!userName) return Promise.resolve(null);
    if (unpublishedWarnUserCache.has(userName)) return unpublishedWarnUserCache.get(userName);
    const p = (async () => {
      try {
        const user = await sdk.DataModel.Users.getByUserName({ userName });
        let profileUrl = null;
        try {
          profileUrl = sdk.DataModel.Users.getUserProfileLink({ userName });
        } catch (e) {
          profileUrl = null;
        }
        const rankDisplay = user && typeof user.rank === 'number' ? user.rank + 1 : null;
        return { rankDisplay, profileUrl };
      } catch (e) {
        return null;
      }
    })();
    unpublishedWarnUserCache.set(userName, p);
    return p;
  }

  // Card of a publish-status pill (v0.58.2, Paul: info windows in the style
  // of the Nearby Google Places cards). Opens after the pointer rests on the
  // pill (PILL_HOVER_DELAY_MS) and shows the same facts the widened pill used
  // to: status chip, "Edited / Created: date (ago) by <editor + rank link>",
  // the Livemap line and the "Recent history" button. `rank` from the SDK is
  // 0-indexed (like segment `lockRank`), so we display `rank + 1`. One card
  // at a time (`pcState`); it stays while the pointer is on the pill or on
  // the card and goes ~300 ms after it leaves both.
  const PC_CLASS = 'wme-ro-tools-pill-card';
  const pcState = { box: null, owner: null, hideT: null };

  function pcHide() {
    clearTimeout(pcState.hideT);
    pcState.hideT = null;
    if (pcState.box) pcState.box.remove();
    pcState.box = null;
    pcState.owner = null;
  }

  function pcCancelHide() {
    clearTimeout(pcState.hideT);
    pcState.hideT = null;
  }

  function pcScheduleHide() {
    clearTimeout(pcState.hideT);
    pcState.hideT = setTimeout(pcHide, 300);
  }

  // Map viewport for placing cards: WME's own button column on the right
  // (`#overlay-buttons`, z-index 1) paints OVER our overlay container
  // (z-index 0, see `getMapOverlayContainer`), so a card placed up to the
  // viewport edge was cut off by it (seen live, 0.58.2 test: the "6" level
  // chip hidden). Leave that column free.
  function getCardViewportBounds() {
    const b = getMapViewportBounds();
    const ob = document.getElementById('overlay-buttons');
    if (!ob) return b;
    const cut = b.vx0 + b.vw - ob.getBoundingClientRect().left;
    return cut > 0 && cut < 120 ? { ...b, vw: b.vw - cut } : b;
  }

  // Above the anchor, centred; below it if there is no room at the top;
  // always inside the map viewport (minus the button column).
  function pcPlace(box, anchorEl, keepLeft) {
    const pr = anchorEl.getBoundingClientRect();
    const br = box.getBoundingClientRect();
    const { vw, vh, vx0, vy0 } = getCardViewportBounds();
    let left = keepLeft && box.style.left ? parseFloat(box.style.left) : pr.left + pr.width / 2 - br.width / 2;
    left = Math.max(vx0 + 4, Math.min(vx0 + vw - br.width - 4, left));
    let top = pr.top - br.height - 6;
    if (top < vy0 + 4) top = pr.bottom + 6;
    top = Math.max(vy0 + 4, Math.min(vy0 + vh - br.height - 4, top));
    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(top)}px`;
  }

  function publishPillCard(el, segmentId) {
    if (pcState.owner === el && pcState.box) {
      pcCancelHide();
      return;
    }
    pcHide();
    lock1HideMenu();
    let segment;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId });
    } catch (e) {
      segment = null;
    }
    const md = (segment && segment.modificationData) || {};
    // Never-updated segments: fall back to the creation (same rule as
    // `segmentEditTs`).
    const updated = md.updatedOn !== null && md.updatedOn !== undefined;
    const userName = updated ? md.updatedBy : md.createdBy;
    const ts = updated ? md.updatedOn : md.createdOn;
    const status = el.dataset.pubStatus || 'pending';
    const color = PUBLISH_STATUS_COLORS[status] || '#9AA0A6';
    const card = icCard({
      className: PC_CLASS,
      width: 330,
      interactive: true,
      accent: color,
      tint: status === 'pending' ? color : '',
      title: L(`Segment ${segmentId}`, `Segment ${segmentId}`),
      chips: PUBLISH_STATUS_TEXT[status] ? [{ text: PUBLISH_STATUS_TEXT[status], color }] : [],
    });
    const box = card.box;
    box.addEventListener('mouseenter', pcCancelHide);
    box.addEventListener('mouseleave', pcScheduleHide);
    ['mousedown', 'mouseup', 'click', 'dblclick', 'wheel'].forEach((n) => box.addEventListener(n, (ev) => ev.stopPropagation()));

    const who = card.row('✏️', updated ? L('Editat', 'Edited') : L('Creat', 'Created'), '');
    if (!userName || !ts) {
      who.textContent = L('Nu am putut citi ultima actualizare.', 'Could not read the last update.');
    } else {
      who.textContent = L('Se încarcă…', 'Loading…');
      const dateStr = formatNativeHistoryDate(ts);
      unpublishedWarnGetUserInfo(userName).then((info) => {
        // The card may have been closed meanwhile.
        if (!box.isConnected) return;
        who.textContent = '';
        who.append(L(`${updated ? 'Editat' : 'Creat'}: ${dateStr} (acum ${formatAgoRo(ts)}) de `, `${updated ? 'Edited' : 'Created'}: ${dateStr} (${formatAgoRo(ts)} ago) by `));
        const link = document.createElement('a');
        link.href = (info && info.profileUrl) || `https://www.waze.com/user/editor/${userName}`;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = info && info.rankDisplay != null ? `${userName}(${info.rankDisplay})` : userName;
        link.style.cssText = `color:${IC_ACCENT}; font-weight:600;`;
        link.addEventListener('click', (ev) => ev.stopPropagation());
        who.appendChild(link);
      });
    }
    const liveText = ts ? publishLiveText(ts, status) : '';
    if (liveText) card.row('📡', L('Livemap', 'Livemap'), liveText);
    // v0.52: recent history on demand (one request, only when clicked).
    card.footer().appendChild(
      icButton(
        L('📜 Istoric recent', '📜 Recent history'),
        L('Arată modificările recente ale segmentului (nepublicate, din ultimul build și cele recente), luate din istoricul WME.', 'Shows the recent edits of the segment (unpublished, last build and recent ones), from the WME history.'),
        () => {
          const r = el.getBoundingClientRect();
          pcHide();
          histOpen(segmentId, r);
        },
        'primary'
      )
    );
    getMapOverlayContainer().appendChild(box);
    pcPlace(box, el);
    pcState.box = box;
    pcState.owner = el;
  }

  // ---------------------------------------------------------------------
  // Recent history of a segment (v0.52). Paul: "să ne preia de acolo
  // modificările recente, nu tot istoricul [...] modificarea care n-a
  // ajuns pe live, dar poate afișăm și modificările recente [...] verde
  // [...] albastru", without loading memory for every pill - so it is
  // fetched only when "📜 Recent history" is clicked, one segment at a time.
  // Source = the same request as WME's "Show history" button:
  // GET /<region>-Descartes/app/ElementHistory?objectID=<id>&objectType=
  // segment (row-Descartes / il-Descartes / Descartes for usa) ->
  // { users, streets, cities, ..., transactions: { objects: [{ date,
  // userID, actionType, objects: [{ objectType, objectID, actionType,
  // oldValue, newValue }], editProposals: [{ createdBy }] }] } }.
  // Shown: the transactions classified pending / fresh / recent (same
  // windows as the pills); if none, the newest one. Small cache (last 10
  // segments, 2 min).
  // ---------------------------------------------------------------------
  // ---------------------------------------------------------------------
  // Info cards (v0.58.1). Paul: every information window of the script -
  // those shown today and future ones - has the look of the hover cards of
  // WME Nearby Google Places (`renderCardHtml` there): rounded card in the
  // WME theme variables (so it also works with "WME Dark Mode"), an accent
  // bar on the left, bold title with a status chip, rows with an icon and a
  // thin divider, rounded blue buttons at the bottom. Build such windows
  // with `icCard()` / `icButton()` instead of styling them by hand. Text is
  // only ever set with `textContent` (it may come from other editors).
  // ---------------------------------------------------------------------
  const IC_ACCENT = '#3a7bd5';
  const IC_DIVIDER = '1px solid var(--hairline, rgba(128,128,128,0.28))';
  const IC_FONT = 'Rubik, Arial, sans-serif';

  function icEl(tag, css, text) {
    const e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // opts: { width (px, or 'auto' = as wide as the content), compact (tighter
  // paddings and title), inlineChips (chips on the title row), z,
  // interactive (receives the mouse), id, className,
  // accent (left bar colour), tint (gradient behind the header), title,
  // circle: { text, title } (round badge at the right of the title),
  // chips: [{ text, color, dark }] (status chips), sub (grey text after the
  // chips), onClose (adds a ✕) }.
  // Returns { box, head, row(icon, label, content, dim), section(css),
  // footer() }; `content` is a string or a Node.
  function icCard(opts) {
    const o = opts || {};
    const box = icEl(
      'div',
      `position:fixed; left:0; top:0; z-index:${o.z || OWN_UI_MENU_Z_INDEX}; width:${o.width === 'auto' ? 'max-content' : `${o.width || 310}px`}; max-width:calc(100vw - 16px); box-sizing:border-box; background:var(--background_default, #fff); color:var(--content_default, #202124); border-radius:10px; box-shadow:0 4px 18px rgba(0,0,0,0.55); font:12px/16px ${IC_FONT}; overflow:hidden; pointer-events:${o.interactive ? 'auto' : 'none'};`
    );
    if (o.id) box.id = o.id;
    if (o.className) box.className = o.className;
    const accent = o.accent || IC_ACCENT;
    const pad = o.compact ? '3px 10px' : '5px 12px';
    const head = icEl('div', `padding:${o.compact ? '6px 10px 5px' : '9px 12px 8px'}; border-left:5px solid ${accent};${o.tint ? ` background:linear-gradient(90deg, ${o.tint}33, transparent 70%);` : ''}`);
    const top = icEl('div', `display:flex; align-items:${o.inlineChips ? 'center' : 'flex-start'}; gap:6px;`);
    top.appendChild(icEl('div', `flex:1; min-width:0; font-weight:700; font-size:${o.compact ? 13 : 14}px; line-height:${o.compact ? 16 : 18}px; overflow-wrap:anywhere;${o.inlineChips ? ' white-space:nowrap;' : ''}`, o.title || ''));
    const chipEl = (ch) => icEl('span', `display:inline-block; flex:none; padding:1px 8px; border-radius:10px; font-weight:700; font-size:11px; background:${ch.color}; color:${ch.dark ? '#000' : '#fff'};`, ch.text);
    if (o.inlineChips) (o.chips || []).forEach((ch) => top.appendChild(chipEl(ch)));
    if (o.circle) {
      const c = icEl('span', `flex:none; width:18px; height:18px; border-radius:50%; background:${IC_ACCENT}; color:#fff; font-size:11px; font-weight:700; display:flex; align-items:center; justify-content:center;`, o.circle.text);
      if (o.circle.title) c.title = o.circle.title;
      top.appendChild(c);
    }
    if (o.onClose) {
      const x = icEl('button', 'flex:none; border:none; background:transparent; color:inherit; cursor:pointer; font-size:13px; line-height:18px; padding:0 2px;', '✕');
      x.type = 'button';
      x.title = L('Închide', 'Close');
      x.addEventListener('click', o.onClose);
      top.appendChild(x);
    }
    head.appendChild(top);
    if ((!o.inlineChips && o.chips && o.chips.length) || o.sub) {
      const line = icEl('div', 'display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-top:5px;');
      if (!o.inlineChips) (o.chips || []).forEach((ch) => line.appendChild(chipEl(ch)));
      if (o.sub) line.appendChild(icEl('span', 'opacity:0.8;', o.sub));
      head.appendChild(line);
    }
    box.appendChild(head);
    return {
      box,
      head,
      row(icon, label, content, dim) {
        const r = icEl('div', `display:flex; gap:8px; padding:${pad}; border-top:${IC_DIVIDER};`);
        const i = icEl('span', 'flex:none; width:16px; text-align:center;', icon);
        if (label) i.title = label;
        const v = icEl('div', `flex:1; min-width:0; overflow-wrap:anywhere;${dim ? ' opacity:0.6;' : ''}`);
        if (content instanceof Node) v.appendChild(content);
        else v.textContent = content;
        r.append(i, v);
        box.appendChild(r);
        return v;
      },
      section(css) {
        const s = icEl('div', `padding:${o.compact ? '5px 10px' : '8px 12px'}; border-top:${IC_DIVIDER};${css || ''}`);
        box.appendChild(s);
        return s;
      },
      footer() {
        const f = icEl('div', `display:flex; flex-wrap:wrap; gap:6px; padding:${o.compact ? '5px 10px' : '8px 12px'}; border-top:${IC_DIVIDER};`);
        box.appendChild(f);
        return f;
      },
    };
  }

  // kind: 'primary' (filled blue) | 'secondary' (blue outline, default) |
  // 'danger' (red outline).
  function icButton(label, title, onClick, kind) {
    const c = kind === 'danger' ? '#e5484d' : IC_ACCENT;
    const filled = kind === 'primary';
    const b = icEl(
      'button',
      `padding:5px 10px; border-radius:8px; cursor:pointer; font:${filled ? 700 : 600} 12px/16px ${IC_FONT}; white-space:nowrap; border:1px solid ${c}; ${filled ? `background:${c}; color:#fff;` : `background:transparent; color:${c};`}`,
      label
    );
    b.type = 'button';
    if (title) b.title = title;
    b.addEventListener('mouseenter', () => {
      b.style.background = filled ? '#2f68b8' : `${c}22`;
    });
    b.addEventListener('mouseleave', () => {
      b.style.background = filled ? c : 'transparent';
    });
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (onClick) onClick(b);
    });
    return b;
  }

  const HIST_PANEL_ID = 'wme-ro-tools-hist-panel';
  const HIST_MAX_ITEMS = 15;
  const histCache = new Map(); // segmentId -> { at, data }

  function histBase() {
    const env = detectWmeRegion();
    return env === 'usa' ? '/Descartes' : `/${env}-Descartes`;
  }

  async function histFetch(segmentId) {
    const c = histCache.get(segmentId);
    if (c && Date.now() - c.at < 120000) return c.data;
    const r = await window.fetch(`${histBase()}/app/ElementHistory?objectID=${encodeURIComponent(segmentId)}&objectType=segment`, { credentials: 'include' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    histCache.set(segmentId, { at: Date.now(), data });
    while (histCache.size > 10) histCache.delete(histCache.keys().next().value);
    return data;
  }

  const HIST_FIELD_LABELS = {
    primaryStreetID: L('Stradă', 'Street'),
    streetIDs: L('Nume alternative', 'Alternative names'),
    roadType: L('Tip drum', 'Road type'),
    lockRank: L('Blocare', 'Lock'),
    fwdMaxSpeed: L('Viteză A→B', 'Speed A→B'),
    revMaxSpeed: L('Viteză B→A', 'Speed B→A'),
    fwdDirection: L('Sens A→B', 'Direction A→B'),
    revDirection: L('Sens B→A', 'Direction B→A'),
    flags: L('Atribute', 'Attributes'),
    level: L('Elevație', 'Elevation'),
    geometry: L('Geometrie', 'Geometry'),
    fromNodeID: L('Nod A', 'Node A'),
    toNodeID: L('Nod B', 'Node B'),
    restrictions: L('Restricții', 'Restrictions'),
    hasHNs: L('Numere de imobil', 'House numbers'),
    routingRoadType: L('Tip drum pentru rutare', 'Routing road type'),
    fwdTurnsLocked: L('Viraje A blocate', 'Turns A locked'),
    revTurnsLocked: L('Viraje B blocate', 'Turns B locked'),
    validated: L('Validat', 'Validated'),
    separator: L('Separator', 'Separator'),
  };
  const HIST_SKIP = new Set(['updatedBy', 'updatedOn', 'createdOn', 'createdBy', 'length', 'version', 'permissions', 'id']);

  function histStreet(data, id) {
    if (id === null || id === undefined) return '—';
    const st = ((data.streets && data.streets.objects) || []).find((x) => x.id === id);
    if (!st) return `#${id}`;
    if (st.isEmpty || !st.name) return L('fără nume', 'no name');
    const city = ((data.cities && data.cities.objects) || []).find((x) => x.id === st.cityID);
    return city && city.name ? `${st.name} (${city.name})` : st.name;
  }

  function histUser(data, id) {
    const u = ((data.users && data.users.objects) || []).find((x) => x.id === id);
    if (!u) return id != null ? `#${id}` : '?';
    return Number.isFinite(u.rank) ? `${u.userName}(${u.rank + 1})` : u.userName;
  }

  function histFlags(v) {
    if (v === null || v === undefined) return '—';
    const n = Number(v);
    const names = [];
    if (n & 1) names.push(L('tunel', 'tunnel'));
    if (n & 16) names.push(L('neasfaltat', 'unpaved'));
    return names.length ? `${n} (${names.join(', ')})` : String(n);
  }

  function histValue(data, key, v) {
    if (v === undefined) return '—';
    if (v === null) return L('nimic', 'none');
    if (key === 'primaryStreetID') return histStreet(data, v);
    if (key === 'streetIDs') return Array.isArray(v) && v.length ? v.map((id) => histStreet(data, id)).join(', ') : L('niciunul', 'none');
    if (key === 'roadType' || key === 'routingRoadType') return ROAD_TYPE_LABEL[v] || String(v);
    if (key === 'lockRank') return String(Number(v) + 1);
    if (key === 'flags') return histFlags(v);
    if (typeof v === 'boolean') return v ? L('da', 'yes') : L('nu', 'no');
    if (Array.isArray(v)) return v.length ? `${v.length} ${L('elemente', 'items')}` : L('niciuna', 'none');
    if (typeof v === 'object') return '{…}';
    return String(v);
  }

  // One transaction object -> text lines.
  function histObjectLines(data, o) {
    const kind = o.objectType === 'segment' ? L('segment', 'segment') : o.objectType;
    if (o.actionType === 'ADD') return [`➕ ${kind} ${L('creat', 'created')}`];
    if (o.actionType === 'DELETE') return [`✖ ${kind} ${L('șters', 'deleted')}`];
    const oldV = o.oldValue || {};
    const newV = o.newValue || {};
    const keys = [...new Set([...Object.keys(oldV), ...Object.keys(newV)])].filter((k) => !HIST_SKIP.has(k));
    if (o.objectType !== 'segment') return [`${kind}: ${keys.map((k) => HIST_FIELD_LABELS[k] || k).join(', ') || L('modificat', 'changed')}`];
    return keys.map((k) => {
      const label = HIST_FIELD_LABELS[k] || k;
      if (k === 'geometry') return `${label}: ${L('modificată', 'changed')}`;
      return `${label}: ${histValue(data, k, oldV[k])} → ${histValue(data, k, newV[k])}`;
    });
  }

  // v0.53.1 (Paul: "să dispară la scurt timp după ce mut mouse-ul în afară
  // sau dau click undeva pe hartă"): the window closes ~0.8 s after the
  // pointer leaves it (and the pill it was opened from), or at once on a
  // click outside it. The ✕ still works.
  const HIST_AUTO_CLOSE_MS = 800;
  const histAuto = { t: null, anchor: null, bound: false };

  function histClose() {
    const p = document.getElementById(HIST_PANEL_ID);
    if (p) p.remove();
    clearTimeout(histAuto.t);
    histAuto.t = null;
  }

  function histAutoBind() {
    if (histAuto.bound) return;
    histAuto.bound = true;
    const inside = (x, y, r, pad) => r && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
    document.addEventListener(
      'mousemove',
      (ev) => {
        const box = document.getElementById(HIST_PANEL_ID);
        if (!box) return;
        if (inside(ev.clientX, ev.clientY, box.getBoundingClientRect(), 6) || inside(ev.clientX, ev.clientY, histAuto.anchor, 10)) {
          clearTimeout(histAuto.t);
          histAuto.t = null;
          return;
        }
        if (!histAuto.t) histAuto.t = setTimeout(histClose, HIST_AUTO_CLOSE_MS);
      },
      { passive: true, capture: true }
    );
    document.addEventListener(
      'mousedown',
      (ev) => {
        const box = document.getElementById(HIST_PANEL_ID);
        if (box && !box.contains(ev.target)) histClose();
      },
      true
    );
  }

  async function histOpen(segmentId, anchorRect) {
    histClose();
    const card = icCard({
      id: HIST_PANEL_ID,
      width: 360,
      z: OWN_UI_MENU_Z_INDEX + 1,
      interactive: true,
      title: L(`📜 Istoric recent · segment ${segmentId}`, `📜 Recent history · segment ${segmentId}`),
      onClose: histClose,
    });
    const box = card.box;
    ['mousedown', 'mouseup', 'click', 'dblclick', 'wheel'].forEach((n) => box.addEventListener(n, (ev) => ev.stopPropagation()));
    const body = card.section('max-height:52vh; overflow-y:auto;');
    body.textContent = L('Se încarcă istoricul…', 'Loading the history…');
    getMapOverlayContainer().appendChild(box);
    histAuto.anchor = anchorRect;
    histAutoBind();
    // Next to the pill, inside the map.
    const { vw, vh, vx0, vy0 } = getCardViewportBounds();
    const place = () => {
      const br = box.getBoundingClientRect();
      let left = anchorRect.right + 8;
      if (left + br.width > vx0 + vw - 4) left = anchorRect.left - br.width - 8;
      left = Math.max(vx0 + 4, left);
      let top = anchorRect.top;
      top = Math.max(vy0 + 4, Math.min(vy0 + vh - br.height - 4, top));
      box.style.left = `${Math.round(left)}px`;
      box.style.top = `${Math.round(top)}px`;
    };
    place();

    let data;
    try {
      data = await histFetch(segmentId);
    } catch (e) {
      if (!box.isConnected) return;
      body.textContent = L('Istoricul nu a putut fi încărcat.', 'The history could not be loaded.');
      return;
    }
    if (!box.isConnected) return;
    const all = ((data.transactions && data.transactions.objects) || []).slice().sort((a, b) => b.date - a.date);
    let list = all.filter((tr) => ['pending', 'fresh', 'recent'].includes(classifyEditTs(tr.date))).slice(0, HIST_MAX_ITEMS);
    body.textContent = '';
    if (!list.length) {
      const n = document.createElement('div');
      n.style.cssText = 'opacity:0.7; margin-bottom:4px;';
      n.textContent = L('Nicio modificare recentă. Ultima modificare:', 'No recent edits. Last edit:');
      body.appendChild(n);
      list = all.slice(0, 1);
    }
    list.forEach((tr) => {
      const st = classifyEditTs(tr.date);
      const item = document.createElement('div');
      item.style.cssText = `padding:5px 0 5px 8px; border-left:3px solid ${PUBLISH_STATUS_COLORS[st] || '#9AA0A6'}; margin-bottom:6px;`;
      const h = document.createElement('div');
      h.style.cssText = 'font-weight:700;';
      const prop = (tr.editProposals || [])[0];
      h.textContent = `${formatNativeHistoryDate(tr.date)} · ${histUser(data, tr.userID)}${prop && prop.createdBy != null && prop.createdBy !== tr.userID ? L(` · sugestie de la ${histUser(data, prop.createdBy)}`, ` · suggestion by ${histUser(data, prop.createdBy)}`) : ''}`;
      item.appendChild(h);
      if (PUBLISH_STATUS_TEXT[st]) {
        const s2 = document.createElement('div');
        s2.style.cssText = `color:${PUBLISH_STATUS_COLORS[st]}; font-weight:600;`;
        s2.textContent = PUBLISH_STATUS_TEXT[st];
        item.appendChild(s2);
      }
      const mine = (tr.objects || []).filter((o) => o.objectType === 'segment' && o.objectID === segmentId);
      const others = (tr.objects || []).length - mine.length;
      mine.forEach((o) => {
        histObjectLines(data, o).forEach((line) => {
          const d = document.createElement('div');
          d.style.cssText = 'overflow-wrap:anywhere;';
          d.textContent = `• ${line}`;
          item.appendChild(d);
        });
      });
      if (others > 0) {
        const d = document.createElement('div');
        d.style.cssText = 'opacity:0.65;';
        d.textContent = L(`+ ${others} ${others === 1 ? 'alt obiect' : 'alte obiecte'} în aceeași salvare`, `+ ${others} other ${others === 1 ? 'object' : 'objects'} in the same save`);
        item.appendChild(d);
      }
      body.appendChild(item);
    });
    place();
  }

  // While Shift / Ctrl+Shift / Ctrl is held (WME box selection, multi-
  // select) or a mouse button is down on the map (drag), the pills become
  // click-through: no hover expansion and no pointer capture. Otherwise
  // passing over a pill steals the mouse events from the map and cancels
  // the Shift box selection. Expanded pills collapse when this starts.
  const UNPUBLISHED_WARN_PASSTHROUGH_CLASS = 'wme-ro-tools-pill-passthrough';
  let unpublishedWarnModKeys = false;
  let unpublishedWarnMouseDown = false;

  // Dwell time before a pill (publish status / level 1) opens on hover
  // (v0.58.0); same value as the closure popup (`RC_HOVER_DELAY_MS`).
  const PILL_HOVER_DELAY_MS = 450;
  // True while a box selection / map drag is in progress - the dwell timer
  // must not open a pill then (the `mouseenter` check is stale by now).
  function pillHoverBlocked() {
    return unpublishedWarnModKeys || unpublishedWarnMouseDown;
  }

  function unpublishedWarnApplyPassthrough() {
    const on = unpublishedWarnModKeys || unpublishedWarnMouseDown;
    const root = document.documentElement;
    if (on === root.classList.contains(UNPUBLISHED_WARN_PASSTHROUGH_CLASS)) return;
    root.classList.toggle(UNPUBLISHED_WARN_PASSTHROUGH_CLASS, on);
    if (on) {
      pcHide();
      lock1HideMenu();
    }
  }

  function initUnpublishedWarnPassthrough() {
    const style = document.createElement('style');
    style.textContent = `.${UNPUBLISHED_WARN_PASSTHROUGH_CLASS} .wme-nal-unpublished-warn-pill { pointer-events: none !important; }`;
    document.head.appendChild(style);
    const onKey = (ev) => {
      unpublishedWarnModKeys = ev.shiftKey || ev.ctrlKey || ev.metaKey;
      unpublishedWarnApplyPassthrough();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener(
      'mousedown',
      (ev) => {
        // Clicks on a pill itself (e.g. the profile link) stay normal.
        // Same for the lock-1 quick menu (v0.49.2) - otherwise the
        // passthrough kicks in between mousedown and mouseup and the click
        // on a level button never happens.
        if (ev.target && ev.target.closest && ev.target.closest('.wme-nal-unpublished-warn-pill, .wme-ro-tools-lock1-menu, .wme-ro-tools-pill-card, .wme-ro-tools-dvg-card')) return;
        unpublishedWarnModKeys = ev.shiftKey || ev.ctrlKey || ev.metaKey;
        unpublishedWarnMouseDown = true;
        unpublishedWarnApplyPassthrough();
      },
      true
    );
    window.addEventListener(
      'mouseup',
      (ev) => {
        unpublishedWarnMouseDown = false;
        unpublishedWarnModKeys = ev.shiftKey || ev.ctrlKey || ev.metaKey;
        unpublishedWarnApplyPassthrough();
      },
      true
    );
    // Keys released while the window was unfocused (Alt+Tab).
    window.addEventListener('blur', () => {
      unpublishedWarnModKeys = false;
      unpublishedWarnMouseDown = false;
      unpublishedWarnApplyPassthrough();
    });
  }

  // Round pill using the same orange icon as the native history panel,
  // deliberately different from the script's rectangular length badges so
  // it stands out on the map. On hover (after a short rest) it opens a card
  // with "Last update: ..." (see `publishPillCard`) - needs
  // `pointer-events: auto` (length badges use `none`).
  //
  // Uses the same semi-transparent, theme-aware background as the other
  // badges (`applyBadgeTheme`) rather than a solid orange fill, which
  // blended into orange/brown satellite imagery instead of standing out.
  function createUnpublishedWarnPill(segmentId, status) {
    const el = document.createElement('div');
    el.className = 'wme-nal-unpublished-warn-pill';
    el.style.cssText = `
      position: fixed;
      left: 0;
      top: 0;
      transform: translate(-50%, -50%);
      height: 22px;
      max-width: 24px;
      padding: 0 4px;
      border-radius: 11px;
      border-width: 2px;
      border-style: solid;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      white-space: nowrap;
      font: 600 11px/1 Arial, sans-serif;
      cursor: default;
      z-index: ${OWN_UI_Z_INDEX};
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
      pointer-events: auto;
      transition: max-width 180ms ease, padding 180ms ease;
    `;
    // No `gap` on the container - it reserves space regardless of child
    // width, which would nudge the icon even with collapsed text. The
    // icon-text spacing is `margin-left` on the text instead, animated to
    // 0 on collapse.
    applyBadgeTheme(el);

    const iconEl = document.createElement('span');
    iconEl.style.cssText = 'display: inline-flex; flex-shrink: 0;';
    iconEl.innerHTML = status && status !== 'pending' ? publishStatusIconSvg(status) : UNPUBLISHED_WARN_ICON_SVG;
    el.appendChild(iconEl);
    el.dataset.pubStatus = status || 'pending';

    // v0.58.0 (Paul: sweeping the mouse over the map opened many pills at
    // once): the card opens only after the pointer has rested on the pill
    // for PILL_HOVER_DELAY_MS. v0.58.2: card (publishPillCard) instead of
    // the widening pill.
    let dwellT = null;
    el.addEventListener('mouseenter', (ev) => {
      // Shift/Ctrl held or a button pressed = box selection / map drag in
      // progress - don't open (see `initUnpublishedWarnPassthrough`).
      if (ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.buttons) return;
      if (pcState.owner === el) pcCancelHide();
      clearTimeout(dwellT);
      dwellT = setTimeout(() => {
        dwellT = null;
        if (!el.isConnected || !el.matches(':hover') || pillHoverBlocked()) return;
        publishPillCard(el, segmentId);
      }, PILL_HOVER_DELAY_MS);
    });
    el.addEventListener('mouseleave', () => {
      clearTimeout(dwellT);
      dwellT = null;
      if (pcState.owner === el) pcScheduleHide();
    });

    getMapOverlayContainer().appendChild(el);
    return el;
  }

  // Container for own map-anchored elements that must stay UNDER WME
  // panels. A z-index on an element attached to <body> can't do that: the
  // map, the layers menu and the UR/problem window all live inside
  // `.edit-area-main` (z-index 1), which competes as ONE block with
  // body-level elements - so anything in <body> is either above all of it
  // (panels included) or below all of it (map included). Inside
  // `#waze-map-container` (the parent of `#WazeMap`, z-index auto) the
  // siblings are (live-checked): `#WazeMap` z 0, `#overlay-buttons` z 1,
  // layers menu z 2, `#tippy-container` z 4, UR window
  // `#ISSUE_WINDOW_UPDATE_REQUEST` z 6. This container uses z-index 0 and
  // is appended AFTER `#WazeMap`, so it paints above the map (same z,
  // later in DOM) and below every WME panel; the left sidebar (z 5, outside
  // `.edit-area-main`) also covers it. Re-attached if WME re-renders.
  let mapOverlayContainerEl = null;

  function getMapOverlayContainer() {
    const wazeMapEl = document.getElementById('WazeMap');
    const parent = wazeMapEl && wazeMapEl.parentElement ? wazeMapEl.parentElement : document.body;
    if (!mapOverlayContainerEl) {
      mapOverlayContainerEl = document.createElement('div');
      mapOverlayContainerEl.id = 'wme-ro-tools-map-overlay';
      mapOverlayContainerEl.style.cssText =
        'position: fixed; left: 0; top: 0; width: 0; height: 0; pointer-events: none; z-index: 0;';
    }
    if (mapOverlayContainerEl.parentElement !== parent) parent.appendChild(mapOverlayContainerEl);
    return mapOverlayContainerEl;
  }

  // Starts from the same base position as the length badge
  // (`computeSegmentBadgePosition` - segment midpoint, clamped to the
  // viewport) and pushes it further out along the same perpendicular by
  // `UNPUBLISHED_WARN_EXTRA_OFFSET_PX`, so it doesn't overlap the length
  // badge. Overlap with WME panels is handled by stacking, not here - see
  // `getMapOverlayContainer`.
  function computeUnpublishedWarnPosition(coords) {
    const base = computeSegmentBadgePosition(coords);
    if (!base) return null;
    const len = Math.hypot(base.dx, base.dy) || 1;
    const nx = -base.dy / len;
    const ny = base.dx / len;
    const { vw, vh, vx0, vy0 } = getMapViewportBounds();
    return clampToViewport(
      { x: base.x + nx * UNPUBLISHED_WARN_EXTRA_OFFSET_PX, y: base.y + ny * UNPUBLISHED_WARN_EXTRA_OFFSET_PX },
      vw,
      vh,
      VIEWPORT_CLAMP_MARGIN_PX,
      vx0,
      vy0
    );
  }

  // Currently selected segments already show their own status indicator
  // (`publishStatusIndicator`), so they're excluded here to avoid duplicating it.
  function unpublishedWarnExcludedIds() {
    const excluded = new Set();
    if (segmentState.segmentId) excluded.add(segmentState.segmentId);
    multiSegmentState.segmentIds.forEach((id) => excluded.add(id));
    return excluded;
  }

  // Periodically (not every frame) recomputes the visible unpublished
  // segments: creates pills for newly found ones, removes pills for
  // segments no longer unpublished/visible/loaded (or now excluded).
  // v0.56.1: `Segments.getAll()` serializes every loaded segment (10.5 ms
  // for 5424 segments, measured) - the 2 rescans (publish pills, level-1
  // pills) run every second, so they share one copy for 900 ms.
  let segAllCache = null;
  let segAllCacheT = -1;
  function segAllShared() {
    const now = performance.now();
    if (!segAllCache || now - segAllCacheT > 900) {
      segAllCache = sdk.DataModel.Segments.getAll();
      segAllCacheT = now;
    }
    return segAllCache;
  }

  function unpublishedWarnRescan() {
    if (!unpublishedWarnState.active) return;
    // Geometry / pills may have changed - reposition on the next frame.
    unpublishedWarnState.dirty = true;

    ensureTileBuildStatusFresh();

    const { vw, vh, vx0, vy0 } = getMapViewportBounds();

    let segments;
    try {
      segments = segAllShared();
    } catch (e) {
      segments = [];
    }

    const excluded = unpublishedWarnExcludedIds();
    const wantedIds = new Set();
    const rank = settings.publishPillsFreshRecent ? { pending: 0, fresh: 1, recent: 2 } : { pending: 0 };
    const candidates = [];
    for (const segment of segments) {
      if (excluded.has(segment.id)) continue;
      const coords = segment.geometry && segment.geometry.coordinates;
      if (!coords || coords.length < 2) continue;
      const status = getSegmentPublishStatus(segment);
      if (!(status in rank)) continue;
      if (!isSegmentPathInViewport(coords, vw, vh, vx0, vy0)) continue;
      candidates.push({ id: segment.id, status });
    }
    // Over the cap: orange first, then green, then blue.
    candidates.sort((a, b) => rank[a.status] - rank[b.status]);
    for (const { id, status } of candidates.slice(0, UNPUBLISHED_WARN_MAX_BADGES)) {
      wantedIds.add(id);
      const existing = unpublishedWarnState.badges.get(id);
      if (existing && existing.dataset.pubStatus !== status) {
        // Status changed (e.g. a build was released) - rebuild the pill.
        existing.remove();
        unpublishedWarnState.badges.delete(id);
      }
      if (!unpublishedWarnState.badges.has(id)) {
        unpublishedWarnState.badges.set(id, createUnpublishedWarnPill(id, status));
      }
    }

    unpublishedWarnState.badges.forEach((badge, segmentId) => {
      if (!wantedIds.has(segmentId)) {
        badge.remove();
        unpublishedWarnState.badges.delete(segmentId);
      }
    });
    if (pcState.owner && !pcState.owner.isConnected) pcHide();
  }

  // Repositions already-created pills every frame (cheap - just lon/lat ->
  // pixel projection for segments already filtered by `unpublishedWarnRescan`)
  // so they track the map smoothly during pan/zoom.
  function unpublishedWarnRafLoop() {
    if (!unpublishedWarnState.active) {
      unpublishedWarnState.rafId = null;
      return;
    }
    // Perf (v0.54.1): only when the view moved or after a rescan (dirty) -
    // with the map idle nothing is recomputed or written.
    const sig = unpublishedWarnState.badges.size ? mapViewSig() : '';
    if (sig === unpublishedWarnState.lastSig && !unpublishedWarnState.dirty) {
      unpublishedWarnState.rafId = perfRaf('unpublishedWarnRafLoop', unpublishedWarnRafLoop);
      return;
    }
    unpublishedWarnState.lastSig = sig;
    unpublishedWarnState.dirty = false;
    // Cheap check - re-attaches the container if WME re-rendered the map.
    if (unpublishedWarnState.badges.size) getMapOverlayContainer();
    unpublishedWarnState.badges.forEach((badge, segmentId) => {
      let segment;
      try {
        segment = sdk.DataModel.Segments.getById({ segmentId });
      } catch (e) {
        segment = null;
      }
      const coords = segment && segment.geometry && segment.geometry.coordinates;
      if (!coords || coords.length < 2) {
        hideOverlay(badge);
        return;
      }
      const pos = computeUnpublishedWarnPosition(coords);
      if (!pos) {
        hideOverlay(badge);
        return;
      }
      setOverlayPos(badge, pos.x, pos.y);
    });
    unpublishedWarnState.rafId = perfRaf('unpublishedWarnRafLoop', unpublishedWarnRafLoop);
  }

  function startUnpublishedWarnWatchdog() {
    if (unpublishedWarnState.active) return;
    unpublishedWarnState.active = true;
    ensureTileBuildStatusFresh();
    unpublishedWarnRescan();
    if (!unpublishedWarnState.rafId) unpublishedWarnState.rafId = perfRaf('unpublishedWarnRafLoop', unpublishedWarnRafLoop);
    if (!unpublishedWarnState.rescanIntervalId) {
      unpublishedWarnState.rescanIntervalId = setInterval(perfFn('unpublishedWarnRescan', unpublishedWarnRescan), UNPUBLISHED_WARN_RESCAN_MS);
    }
  }

  function stopUnpublishedWarnWatchdog() {
    unpublishedWarnState.active = false;
    if (unpublishedWarnState.rescanIntervalId) clearInterval(unpublishedWarnState.rescanIntervalId);
    unpublishedWarnState.rescanIntervalId = null;
    if (unpublishedWarnState.rafId) cancelAnimationFrame(unpublishedWarnState.rafId);
    unpublishedWarnState.rafId = null;
    unpublishedWarnState.badges.forEach((badge) => badge.remove());
    unpublishedWarnState.badges.clear();
  }

  // ---------------------------------------------------------------------
  // Lock level 1 indicator (v0.47.1, Paul: "un indicator lângă segmentele
  // care sunt blocate la nivel 1 [...] pe ceva portocaliu că e un fel de
  // avertizare. să fie discret precum iconița care ne arată un segment
  // modificat recent" - for all L1 segments, Paul's choice).
  // Small orange pill (lock + "1") next to every visible segment with
  // `lockRank === 0` (= level 1), on the opposite side of the segment from
  // the publish-status pill so the two never overlap. Same machinery as
  // those pills: rescan every second, reposition every frame.
  // ---------------------------------------------------------------------
  const LOCK1_PILL_CLASS = 'wme-ro-tools-lock1-pill';
  const LOCK1_RESCAN_MS = 1000;
  const LOCK1_MAX_BADGES = 150;
  const LOCK1_SVG =
    '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="3"><rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  const lock1State = { active: false, badges: new Map(), rafId: null, intervalId: null, styled: false, menu: null, menuSeg: null, hideT: null, confirm: null };

  function lock1Style() {
    if (lock1State.styled) return;
    lock1State.styled = true;
    const st = document.createElement('style');
    // Only the pill lets clicks through while the mouse is held - the
    // quick lock menu must keep its clicks (see the mousedown exception in
    // `initUnpublishedWarnPassthrough`).
    st.textContent = `.${UNPUBLISHED_WARN_PASSTHROUGH_CLASS} .${LOCK1_PILL_CLASS} { pointer-events: none !important; }`;
    document.head.appendChild(st);
  }

  // Same look as the publish-status pill (v0.47.2, Paul: "fă-l să arate
  // similar cu ceva margine neagră și tooltip"): round dark badge with the
  // theme's border, orange lock + 1; on hover it widens and says what it is.
  function lock1CreatePill(segmentId) {
    const el = document.createElement('div');
    el.className = LOCK1_PILL_CLASS;
    el.style.cssText = `position:fixed; left:0; top:0; transform:translate(-50%,-50%); height:22px; max-width:30px; padding:0 4px; border-radius:11px; border-width:2px; border-style:solid; display:flex; align-items:center; justify-content:center; overflow:hidden; white-space:nowrap; font:600 11px/1 Arial, sans-serif; cursor:default; z-index:${OWN_UI_Z_INDEX}; box-shadow:0 1px 4px rgba(0,0,0,0.35); pointer-events:auto; transition:max-width 180ms ease, padding 180ms ease;`;
    applyBadgeTheme(el);
    const icon = document.createElement('span');
    icon.style.cssText = 'display:inline-flex; align-items:center; gap:1px; flex-shrink:0; color:#F18200; font:700 10px/1 Arial, sans-serif;';
    icon.innerHTML = `${LOCK1_SVG}<span>1</span>`;
    el.appendChild(icon);
    // v0.58.0: opens only after the pointer rests on the pill
    // (PILL_HOVER_DELAY_MS), not while sweeping the mouse over the map.
    // v0.58.2: a card with the lock menu (lock1ShowMenu).
    let dwellT = null;
    el.addEventListener('mouseenter', (ev) => {
      if (ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.buttons) return;
      if (lock1State.menu && lock1State.menuSeg === segmentId) clearTimeout(lock1State.hideT);
      clearTimeout(dwellT);
      dwellT = setTimeout(() => {
        dwellT = null;
        if (!el.isConnected || !el.matches(':hover') || pillHoverBlocked()) return;
        lock1ShowMenu(el, segmentId);
      }, PILL_HOVER_DELAY_MS);
    });
    el.addEventListener('mouseleave', () => {
      clearTimeout(dwellT);
      dwellT = null;
      lock1ScheduleHideMenu();
    });
    getMapOverlayContainer().appendChild(el);
    return el;
  }

  // Opposite side of the segment from the publish-status pill.
  function lock1Position(coords) {
    const base = computeSegmentBadgePosition(coords);
    if (!base || base.rawX == null) return null;
    // `base` is already pushed to one side of the segment (length badge /
    // publish pill side) - start from the point on the segment instead and
    // go the other way.
    const len = Math.hypot(base.dx, base.dy) || 1;
    const nx = base.dy / len;
    const ny = -base.dx / len;
    const off = SEGMENT_LENGTH_BADGE_SIDE_OFFSET_PX;
    const { vw, vh, vx0, vy0 } = getMapViewportBounds();
    return clampToViewport({ x: base.rawX + nx * off, y: base.rawY + ny * off }, vw, vh, VIEWPORT_CLAMP_MARGIN_PX, vx0, vy0);
  }

  function lock1Rescan() {
    if (!lock1State.active) return;
    lock1State.dirty = true;
    const { vw, vh, vx0, vy0 } = getMapViewportBounds();
    let segments;
    try {
      segments = segAllShared();
    } catch (e) {
      segments = [];
    }
    const wanted = new Set();
    for (const seg of segments) {
      if (wanted.size >= LOCK1_MAX_BADGES) break;
      if (seg.lockRank !== 0) continue;
      const c = seg.geometry && seg.geometry.coordinates;
      if (!c || c.length < 2 || !isSegmentPathInViewport(c, vw, vh, vx0, vy0)) continue;
      wanted.add(seg.id);
      if (!lock1State.badges.has(seg.id)) lock1State.badges.set(seg.id, lock1CreatePill(seg.id));
    }
    lock1State.badges.forEach((el, id) => {
      if (!wanted.has(id)) {
        el.remove();
        lock1State.badges.delete(id);
      }
    });
    if (lock1State.menu && !lock1State.badges.has(lock1State.menuSeg)) lock1HideMenu();
  }

  // --- Quick lock menu on hover (v0.50.0) -----------------------------
  // Paul: "când mă duc cu mouse-ul deasupra [...] să-mi apară [...] niște
  // butoane deasupra lui cu nivelul de blocare dorit. Și [...] un buton
  // fix all on screen [...] doar segmentele care sunt blocate la nivel 1
  // [...] to level 3". One shared menu above the hovered pill: levels for
  // this segment, and the same levels for ALL level-1 segments visible on
  // screen (3 highlighted; 2-step confirm). Only levels up to the user's
  // own rank and only segments the user may edit. Plain edits - they go
  // into the normal undo / save flow.
  const LOCK1_MENU_CLASS = 'wme-ro-tools-lock1-menu';
  const LOCK1_FIX_ALL_DEFAULT = 3;

  function lock1MaxLevel() {
    try {
      const r = sdk.State.getUserInfo().rank;
      if (Number.isFinite(r)) return Math.min(6, r + 1);
    } catch (e) {
      // fall through
    }
    return 6;
  }

  function lock1CanEdit(id) {
    try {
      return sdk.DataModel.Segments.hasPermissions({ segmentId: id }) !== false;
    } catch (e) {
      return true;
    }
  }

  // All level-1 segments visible on screen that the user may edit (not
  // limited to the 150 pills).
  function lock1VisibleIds() {
    const { vw, vh, vx0, vy0 } = getMapViewportBounds();
    let segments;
    try {
      segments = sdk.DataModel.Segments.getAll();
    } catch (e) {
      segments = [];
    }
    return segments
      .filter((seg) => {
        if (seg.lockRank !== 0) return false;
        const c = seg.geometry && seg.geometry.coordinates;
        return c && c.length >= 2 && isSegmentPathInViewport(c, vw, vh, vx0, vy0) && lock1CanEdit(seg.id);
      })
      .map((seg) => seg.id);
  }

  function lock1Apply(ids, level) {
    let ok = 0;
    ids.forEach((id) => {
      try {
        sdk.DataModel.Segments.updateSegment({ segmentId: id, lockRank: levelToRank(level) });
        ok++;
      } catch (e) {
        console.warn(`${SCRIPT_NAME}: nu am putut schimba nivelul de blocare pentru segmentul ${id}.`, e);
      }
    });
    lock1HideMenu();
    lock1Rescan();
    const fail = ids.length - ok;
    phShowToast(
      L(
        `${ok === 1 ? 'Un segment blocat' : `${ok} segmente blocate`} la nivelul ${level}${fail ? ` (${fail} nereușite)` : ''}. Nesalvat - Ctrl+Z anulează.`,
        `${ok === 1 ? 'One segment' : `${ok} segments`} locked at level ${level}${fail ? ` (${fail} failed)` : ''}. Not saved - Ctrl+Z undoes.`
      ),
      fail > 0
    );
  }

  function lock1HideMenu() {
    clearTimeout(lock1State.hideT);
    lock1State.hideT = null;
    if (lock1State.menu) lock1State.menu.remove();
    lock1State.menu = null;
    lock1State.menuSeg = null;
    lock1State.confirm = null;
  }

  function lock1ScheduleHideMenu() {
    clearTimeout(lock1State.hideT);
    lock1State.hideT = setTimeout(lock1HideMenu, 300);
  }

  // Level chip of the lock card: a compact icButton ('primary' = the
  // suggested "all on screen" level).
  function lock1Chip(label, title, onClick, strong) {
    const b = icButton(label, title, onClick, strong ? 'primary' : 'secondary');
    b.style.minWidth = '22px';
    b.style.padding = '1px 6px';
    return b;
  }

  function lock1ShowMenu(pill, segmentId) {
    if (lock1State.menu && lock1State.menuSeg === segmentId) {
      clearTimeout(lock1State.hideT);
      return;
    }
    lock1HideMenu();
    pcHide();
    const max = lock1MaxLevel();
    const levels = [];
    for (let lv = 2; lv <= max; lv++) levels.push(lv);
    const card = icCard({
      className: LOCK1_MENU_CLASS,
      width: 'auto',
      compact: true,
      inlineChips: true,
      interactive: true,
      accent: '#F18200',
      title: L('Segment blocat', 'Segment locked'),
      chips: [{ text: L('Nivel 1', 'Level 1'), color: '#F18200' }],
    });
    const menu = card.box;
    menu.addEventListener('mouseenter', () => clearTimeout(lock1State.hideT));
    menu.addEventListener('mouseleave', lock1ScheduleHideMenu);
    // Keep map clicks / WME handlers away from the card.
    ['mousedown', 'mouseup', 'click', 'dblclick', 'wheel'].forEach((n) => menu.addEventListener(n, (ev) => ev.stopPropagation()));

    // A row = icon + label + the level chips (wrapping).
    const levelRow = (icon, label) => {
      const holder = icEl('div', 'display:flex; flex-wrap:nowrap; align-items:center; gap:4px; white-space:nowrap;');
      holder.appendChild(icEl('span', 'opacity:0.85; margin-right:2px;', label));
      card.row(icon, label, holder);
      return holder;
    };

    if (!lock1CanEdit(segmentId)) {
      card.row('⛔', '', L('Nu ai drept de editare pe acest segment.', 'You may not edit this segment.'));
    } else {
      const r1 = levelRow('🔒', L('Segmentul ăsta:', 'This segment:'));
      levels.forEach((lv) => r1.appendChild(lock1Chip(String(lv), L(`Blochează segmentul la nivelul ${lv}`, `Lock the segment at level ${lv}`), () => lock1Apply([segmentId], lv))));
    }
    // "All on screen" only for level 6 editors (v0.50.1, Paul: "să apară
    // doar pentru editorii de nivel 6 [...] Pentru restul [...] doar
    // segmentul respectiv").
    const ids = max >= 6 ? lock1VisibleIds() : [];
    if (ids.length > 1) {
      const r2 = levelRow('🗺️', L(`Toate ${ids.length} de pe ecran:`, `All ${ids.length} on screen:`));
      levels.forEach((lv) => {
        const tip = L(`Toate segmentele de nivel 1 vizibile (${ids.length}) la nivelul ${lv} - click de 2 ori`, `All visible level 1 segments (${ids.length}) to level ${lv} - click twice`);
        r2.appendChild(
          lock1Chip(
            String(lv),
            tip,
            (b) => {
              if (lock1State.confirm === b) {
                lock1Apply(lock1VisibleIds(), lv);
                return;
              }
              // First click: ask for confirmation on the same chip.
              if (lock1State.confirm) lock1State.confirm.textContent = lock1State.confirm.dataset.lv;
              lock1State.confirm = b;
              b.dataset.lv = String(lv);
              b.textContent = L(`Sigur? ${ids.length} seg. → nivel ${lv}`, `Sure? ${ids.length} seg. → level ${lv}`);
              // The card widens in place (no wrapping); keep it on screen.
              pcPlace(menu, pill, true);
            },
            lv === LOCK1_FIX_ALL_DEFAULT
          )
        );
      });
    }
    getMapOverlayContainer().appendChild(menu);
    pcPlace(menu, pill);
    lock1State.menu = menu;
    lock1State.menuSeg = segmentId;
  }

  function lock1Raf() {
    if (!lock1State.active) {
      lock1State.rafId = null;
      return;
    }
    // Perf (v0.54.1): same idle skip as the publish pills.
    const sig = lock1State.badges.size ? mapViewSig() : '';
    if (sig === lock1State.lastSig && !lock1State.dirty) {
      lock1State.rafId = perfRaf('lock1Raf', lock1Raf);
      return;
    }
    lock1State.lastSig = sig;
    lock1State.dirty = false;
    if (lock1State.badges.size) getMapOverlayContainer();
    lock1State.badges.forEach((el, id) => {
      let seg = null;
      try {
        seg = sdk.DataModel.Segments.getById({ segmentId: id });
      } catch (e) {
        seg = null;
      }
      const c = seg && seg.geometry && seg.geometry.coordinates;
      const pos = c && c.length >= 2 ? lock1Position(c) : null;
      if (!pos) {
        hideOverlay(el);
        return;
      }
      setOverlayPos(el, pos.x, pos.y);
    });
    lock1State.rafId = perfRaf('lock1Raf', lock1Raf);
  }

  function startLock1Badges() {
    if (lock1State.active) return;
    lock1Style();
    lock1State.active = true;
    lock1Rescan();
    if (!lock1State.rafId) lock1State.rafId = perfRaf('lock1Raf', lock1Raf);
    if (!lock1State.intervalId) lock1State.intervalId = setInterval(perfFn('lock1Rescan', lock1Rescan), LOCK1_RESCAN_MS);
  }

  function stopLock1Badges() {
    lock1State.active = false;
    if (lock1State.intervalId) clearInterval(lock1State.intervalId);
    lock1State.intervalId = null;
    if (lock1State.rafId) cancelAnimationFrame(lock1State.rafId);
    lock1State.rafId = null;
    lock1State.badges.forEach((el) => el.remove());
    lock1State.badges.clear();
    lock1HideMenu();
  }

  // ---------------------------------------------------------------------
  // Map notes (map comments): title on the map + info window on hover
  // (v0.58.0). Paul: "o opțiune de afișare titlu ca la locuri [...] când mă
  // duc cu mouse deasupra notei de hartă on mouse over - fereastră info".
  // Live facts (WME v2.378): `sdk.DataModel.MapComments.getAll()` returns the
  // loaded notes; each has `id` (STRING - `getById` needs a string),
  // `subject` (the title), `body`, `conversation[]`, `geometry`
  // (Polygon, or Point when `isPoint`), `endDate`, `lockRank` (0-based),
  // `modificationData`. The layer switch is
  // `#layer-switcher-item_map_comments` (wz-checkbox, `.checked`).
  // Both features use own overlay elements (no SDK / OpenLayers layer):
  // the title is a click-through label at the polygon centroid; the hover
  // window opens after the pointer rests PILL_HOVER_DELAY_MS on the note
  // (point-in-polygon in pixel space, throttled to one test per frame) and
  // is click-through too. All text comes from other editors - it is only
  // ever set with `textContent`.
  // ---------------------------------------------------------------------
  const MN_RESCAN_MS = 1000;
  const MN_MAX_ITEMS = 300;
  const MN_LABEL_MAX_CHARS = 80;
  const MN_BODY_MAX_CHARS = 300;
  const MN_POINT_HIT_PX = 18;
  const MN_REST_MOVE_PX = 4; // pointer moved more than this = not resting
  const MN_POPUP_ID = 'wme-ro-tools-mapnote-popup';
  const mnState = {
    active: false,
    items: [], // { id, title, shape }
    labels: new Map(), // id -> label element
    rafId: null,
    intervalId: null,
    lastSig: '',
    dirty: true,
    layerOn: true,
    bound: false,
    hoverRaf: null,
    mouse: null,
    dwellId: null,
    dwellT: null,
    dwellX: 0,
    dwellY: 0,
    popup: null,
    popupId: null,
  };

  // Geometry -> { kind: 'poly', ring, anchor } | { kind: 'point', pt, anchor }
  // (anchor = [lon, lat] where the title goes: the polygon's area centroid,
  // computed relative to the first vertex for numeric precision).
  function mnShape(m) {
    const g = m && m.geometry;
    if (!g || !Array.isArray(g.coordinates)) return null;
    if (g.type === 'Point') {
      const p = g.coordinates;
      return Number.isFinite(p[0]) && Number.isFinite(p[1]) ? { kind: 'point', pt: [p[0], p[1]], anchor: [p[0], p[1]] } : null;
    }
    if (g.type !== 'Polygon') return null;
    const ring = g.coordinates[0];
    if (!Array.isArray(ring) || ring.length < 3) return null;
    const ox = ring[0][0];
    const oy = ring[0][1];
    let a = 0;
    let cx = 0;
    let cy = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      const x0 = ring[i][0] - ox;
      const y0 = ring[i][1] - oy;
      const x1 = ring[j][0] - ox;
      const y1 = ring[j][1] - oy;
      const f = x0 * y1 - x1 * y0;
      a += f;
      cx += (x0 + x1) * f;
      cy += (y0 + y1) * f;
      minX = Math.min(minX, ring[i][0]);
      maxX = Math.max(maxX, ring[i][0]);
      minY = Math.min(minY, ring[i][1]);
      maxY = Math.max(maxY, ring[i][1]);
    }
    const anchor = Math.abs(a) > 1e-18 ? [ox + cx / (3 * a), oy + cy / (3 * a)] : [(minX + maxX) / 2, (minY + maxY) / 2];
    if (!Number.isFinite(anchor[0]) || !Number.isFinite(anchor[1])) return null;
    return { kind: 'poly', ring, anchor };
  }

  function mnLayerOn() {
    const cb = document.getElementById('layer-switcher-item_map_comments');
    return !cb || cb.checked !== false;
  }

  function mnCreateLabel() {
    const el = document.createElement('div');
    el.className = 'wme-ro-tools-mapnote-label';
    // Dark text with a white halo, like the place names; click-through so
    // the note stays selectable.
    el.style.cssText =
      'position:fixed; left:0; top:0; transform:translate(-50%,-50%); display:none; align-items:center; justify-content:center; max-width:180px; text-align:center; white-space:normal; overflow-wrap:anywhere; pointer-events:none; font:700 12px/1.2 Arial, sans-serif; color:#2b3a4a; text-shadow:-1px -1px 0 #fff, 1px -1px 0 #fff, -1px 1px 0 #fff, 1px 1px 0 #fff, 0 0 4px #fff;' +
      `z-index:${OWN_UI_Z_INDEX};`;
    getMapOverlayContainer().appendChild(el);
    return el;
  }

  function mnRescan() {
    if (!mnState.active) return;
    mnState.dirty = true;
    mnState.layerOn = mnLayerOn();
    let all = [];
    if (mnState.layerOn) {
      try {
        all = sdk.DataModel.MapComments.getAll();
      } catch (e) {
        all = [];
      }
    }
    const items = [];
    for (const m of all) {
      if (items.length >= MN_MAX_ITEMS) break;
      const shape = mnShape(m);
      if (!shape) continue;
      items.push({ id: String(m.id), shape, title: typeof m.subject === 'string' ? m.subject.trim() : '' });
    }
    mnState.items = items;
    const wanted = new Set();
    if (settings.mapNoteTitles) {
      for (const it of items) {
        if (!it.title) continue;
        wanted.add(it.id);
        let el = mnState.labels.get(it.id);
        if (!el) {
          el = mnCreateLabel();
          mnState.labels.set(it.id, el);
        }
        const txt = it.title.length > MN_LABEL_MAX_CHARS ? `${it.title.slice(0, MN_LABEL_MAX_CHARS)}…` : it.title;
        if (el.textContent !== txt) el.textContent = txt;
      }
    }
    mnState.labels.forEach((el, id) => {
      if (!wanted.has(id)) {
        el.remove();
        mnState.labels.delete(id);
      }
    });
    if (mnState.popupId && !items.some((it) => it.id === mnState.popupId)) mnPopupHide();
  }

  // Screen position of a note's title: the anchor when it is on screen,
  // else the centre of the polygon's on-screen part (a big note covering the
  // screen keeps its title), else null.
  function mnLabelPos(it, vw, vh, vx0, vy0) {
    const s = it.shape;
    const p = fastPx(s.anchor[0], s.anchor[1]);
    if (!p) return null;
    const y = p.y + (s.kind === 'point' ? 16 : 0);
    const inView = (x, yy) => x >= vx0 + 20 && x <= vx0 + vw - 20 && yy >= vy0 + 12 && yy <= vy0 + vh - 12;
    if (inView(p.x, y)) return { x: Math.round(p.x), y: Math.round(y) };
    if (s.kind !== 'poly') return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const c of s.ring) {
      const q = fastPx(c[0], c[1]);
      if (!q) return null;
      minX = Math.min(minX, q.x);
      maxX = Math.max(maxX, q.x);
      minY = Math.min(minY, q.y);
      maxY = Math.max(maxY, q.y);
    }
    const x0 = Math.max(minX, vx0 + 20);
    const x1 = Math.min(maxX, vx0 + vw - 20);
    const y0 = Math.max(minY, vy0 + 12);
    const y1 = Math.min(maxY, vy0 + vh - 12);
    if (x0 >= x1 || y0 >= y1) return null;
    return { x: Math.round((x0 + x1) / 2), y: Math.round((y0 + y1) / 2) };
  }

  function mnRaf() {
    if (!mnState.active) {
      mnState.rafId = null;
      return;
    }
    // Same idle skip as the pills: nothing moves while the view is unchanged.
    const sig = mnState.labels.size ? mapViewSig() : '';
    if (sig === mnState.lastSig && !mnState.dirty) {
      mnState.rafId = perfRaf('mnRaf', mnRaf);
      return;
    }
    mnState.lastSig = sig;
    mnState.dirty = false;
    if (mnState.labels.size) {
      getMapOverlayContainer();
      const { vw, vh, vx0, vy0 } = getMapViewportBounds();
      for (const it of mnState.items) {
        const el = mnState.labels.get(it.id);
        if (!el) continue;
        const pos = mnLabelPos(it, vw, vh, vx0, vy0);
        if (pos) setOverlayPos(el, pos.x, pos.y);
        else hideOverlay(el);
      }
    }
    mnState.rafId = perfRaf('mnRaf', mnRaf);
  }

  function mnPointInPoly(x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i];
      const b = pts[j];
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }

  // The note under the pointer (window pixels), or null.
  function mnHitTest(x, y) {
    for (const it of mnState.items) {
      const s = it.shape;
      if (s.kind === 'point') {
        const p = fastPx(s.pt[0], s.pt[1]);
        if (p && Math.hypot(p.x - x, p.y - y) <= MN_POINT_HIT_PX) return it;
        continue;
      }
      const pts = [];
      for (const c of s.ring) {
        const q = fastPx(c[0], c[1]);
        if (!q) break;
        pts.push(q);
      }
      if (pts.length === s.ring.length && mnPointInPoly(x, y, pts)) return it;
    }
    return null;
  }

  function mnPopupHide() {
    if (mnState.popup) mnState.popup.remove();
    mnState.popup = null;
    mnState.popupId = null;
  }

  function mnDwellCancel() {
    clearTimeout(mnState.dwellT);
    mnState.dwellT = null;
    mnState.dwellId = null;
  }

  function mnPopupShow(id, ev) {
    mnPopupHide();
    let m = null;
    try {
      m = sdk.DataModel.MapComments.getById({ mapCommentId: String(id) });
    } catch (e) {
      m = null;
    }
    if (!m || !ev) return;
    const subject = typeof m.subject === 'string' ? m.subject.trim() : '';
    const md = m.modificationData || {};
    const expired = typeof m.endDate === 'number' && m.endDate < Date.now();
    const card = icCard({
      width: 310,
      interactive: false,
      accent: expired ? '#8a8f98' : IC_ACCENT,
      tint: expired ? '#8a8f98' : '',
      title: subject || L('(fără titlu)', '(untitled)'),
      circle: { text: 'N', title: L('Notă de hartă', 'Map note') },
      chips: expired ? [{ text: L('Expirată', 'Expired'), color: '#8a8f98' }] : [],
      sub: m.isPoint ? L('Notă de hartă (punct)', 'Map note (point)') : L('Notă de hartă (zonă)', 'Map note (area)'),
    });
    const box = card.box;
    box.id = MN_POPUP_ID;
    const body = typeof m.body === 'string' ? m.body.trim() : '';
    if (body) card.row('📝', L('Text', 'Text'), body.length > MN_BODY_MAX_CHARS ? `${body.slice(0, MN_BODY_MAX_CHARS)}…` : body).style.whiteSpace = 'pre-wrap';
    const nc = Array.isArray(m.conversation) ? m.conversation.length : 0;
    card.row('💬', L('Comentarii', 'Comments'), nc ? L(`${nc} ${nc === 1 ? 'comentariu' : 'comentarii'}`, `${nc} ${nc === 1 ? 'comment' : 'comments'}`) : L('Fără comentarii', 'No comments'), !nc);
    card.row('🔒', L('Nivel blocare', 'Lock level'), m.lockRank !== null && m.lockRank !== undefined ? L(`Nivel blocare: ${m.lockRank + 1}`, `Lock level: ${m.lockRank + 1}`) : L('Nivel blocare: auto', 'Lock level: auto'));
    if (typeof m.endDate === 'number') card.row('⏳', L('Expirare', 'Expiry'), L(`${expired ? 'Expirată' : 'Expiră'}: ${formatNativeHistoryDate(m.endDate)}`, `${expired ? 'Expired' : 'Expires'}: ${formatNativeHistoryDate(m.endDate)}`));
    if (md.createdOn) card.row('👤', L('Creat', 'Created'), L(`Creat: ${formatNativeHistoryDate(md.createdOn)}${md.createdBy ? ` de ${md.createdBy}` : ''}`, `Created: ${formatNativeHistoryDate(md.createdOn)}${md.createdBy ? ` by ${md.createdBy}` : ''}`));
    if (md.updatedOn && md.updatedOn !== md.createdOn) card.row('✏️', L('Actualizat', 'Updated'), L(`Actualizat: ${formatNativeHistoryDate(md.updatedOn)}${md.updatedBy ? ` de ${md.updatedBy}` : ''}`, `Updated: ${formatNativeHistoryDate(md.updatedOn)}${md.updatedBy ? ` by ${md.updatedBy}` : ''}`));
    getMapOverlayContainer().appendChild(box);
    // Next to the pointer, kept inside the map viewport.
    const { vw, vh, vx0, vy0 } = getCardViewportBounds();
    const r = box.getBoundingClientRect();
    let left = ev.clientX + 16;
    let top = ev.clientY + 16;
    if (left + r.width > vx0 + vw - 4) left = ev.clientX - r.width - 12;
    if (top + r.height > vy0 + vh - 4) top = ev.clientY - r.height - 12;
    box.style.left = `${Math.round(Math.max(vx0 + 4, left))}px`;
    box.style.top = `${Math.round(Math.max(vy0 + 4, top))}px`;
    mnState.popup = box;
    mnState.popupId = String(id);
  }

  // One throttled test per frame. The window opens after the pointer has
  // rested MN_REST_MOVE_PX-still for PILL_HOVER_DELAY_MS over the note, and
  // closes as soon as the pointer leaves it (or a button / Shift / Ctrl is
  // pressed - box selection, drag).
  function mnHoverTick() {
    mnState.hoverRaf = null;
    const e = mnState.mouse;
    if (!e || !mnState.active || !settings.mapNoteHover) return;
    let hit = null;
    if (!e.buttons && !e.shiftKey && !e.ctrlKey && !e.metaKey && mnState.items.length) {
      const vp = sdk.Map.getMapViewportElement ? sdk.Map.getMapViewportElement() : null;
      if (vp && vp.contains(e.target)) hit = mnHitTest(e.clientX, e.clientY);
    }
    if (!hit) {
      mnDwellCancel();
      mnPopupHide();
      return;
    }
    if (mnState.popupId === hit.id) return; // already open, stays while over the note
    const moved = Math.hypot(e.clientX - mnState.dwellX, e.clientY - mnState.dwellY) > MN_REST_MOVE_PX;
    if (mnState.dwellId === hit.id && !moved) return; // still resting - timer runs
    mnDwellCancel();
    mnPopupHide();
    mnState.dwellId = hit.id;
    mnState.dwellX = e.clientX;
    mnState.dwellY = e.clientY;
    mnState.dwellT = setTimeout(() => {
      const id = mnState.dwellId;
      mnState.dwellT = null;
      mnState.dwellId = null;
      if (!id || !mnState.active || !settings.mapNoteHover) return;
      mnPopupShow(id, mnState.mouse);
    }, PILL_HOVER_DELAY_MS);
  }

  function mnInitHover() {
    if (mnState.bound) return;
    mnState.bound = true;
    document.addEventListener(
      'mousemove',
      (ev) => {
        if (!mnState.active || !settings.mapNoteHover) return;
        mnState.mouse = ev;
        if (!mnState.hoverRaf) mnState.hoverRaf = requestAnimationFrame(perfFn('mnHover', mnHoverTick));
      },
      { passive: true, capture: true }
    );
  }

  function startMapNotes() {
    if (mnState.active) return;
    mnState.active = true;
    mnState.dirty = true;
    mnInitHover();
    mnRescan();
    if (!mnState.rafId) mnState.rafId = perfRaf('mnRaf', mnRaf);
    if (!mnState.intervalId) mnState.intervalId = setInterval(perfFn('mnRescan', mnRescan), MN_RESCAN_MS);
  }

  function stopMapNotes() {
    mnState.active = false;
    if (mnState.intervalId) clearInterval(mnState.intervalId);
    mnState.intervalId = null;
    if (mnState.rafId) cancelAnimationFrame(mnState.rafId);
    mnState.rafId = null;
    mnState.labels.forEach((el) => el.remove());
    mnState.labels.clear();
    mnState.items = [];
    mnDwellCancel();
    mnPopupHide();
  }

  // Called when either option is toggled in the settings.
  function mapNotesSync() {
    if (settings.mapNoteTitles || settings.mapNoteHover) {
      startMapNotes();
      mnRescan();
    } else {
      stopMapNotes();
    }
    if (!settings.mapNoteHover) {
      mnDwellCancel();
      mnPopupHide();
    }
  }

  // ---------------------------------------------------------------------
  // Duplicate place vertices guard (v0.59.0, "WME Bug fix"). Paul: editing
  // a place polygon (dragging a vertex, or dragging a new vertex out of an
  // edge) sometimes ends in "invalid geometry" on Save. Found live
  // (2026-11-22, a 192-point forest polygon, 21 unsaved geometry edits):
  // ONE of the "add vertex" steps (`UPDATE_FEATURE_GEOMETRY`) inserted TWO
  // vertices at the very same coordinates - a zero-length edge - and Save
  // was refused; the other 9 "add vertex" steps inserted one each. Removing
  // the second vertex with `sdk.DataModel.Venues.updateVenue({ venueId,
  // geometry })` made the Save pass. This watchdog looks at the places with
  // unsaved changes (`W.model.venues.objects[id].state` UPDATE / INSERT),
  // only when the action stack changed, and offers to remove the extra
  // vertices (a normal undoable edit, never saved by the script).
  // ---------------------------------------------------------------------
  const DVG_POLL_MS = 800;
  const DVG_EPS_DEG = 1e-8; // ~1 mm: "the same place"
  const DVG_CARD_CLASS = 'wme-ro-tools-dvg-card';
  // `auto` = "remove automatically" ticked on the card: kept in memory only,
  // so it lasts for the current page session (a reload resets it).
  // `lastLen` = size of the action stack at the previous poll (to tell an
  // Undo from a new edit).
  const dvgState = { active: false, timer: null, sig: '', card: null, key: '', dismissed: new Set(), offenders: [], auto: false, autoFailed: new Set(), polling: false, lastLen: -1, doneT: null };
  const dvgKeyOf = (offs) => offs.map((o) => `${o.id}:${o.total}`).join('|');

  // Ids of the loaded places with unsaved changes.
  function dvgUnsavedVenueIds() {
    const out = [];
    try {
      const objs = window.W && window.W.model && window.W.model.venues && window.W.model.venues.objects;
      if (!objs) return out;
      for (const id of Object.keys(objs)) {
        const o = objs[id];
        const st = o && (o.state || (o.getState && o.getState()));
        if (st === 'UPDATE' || st === 'INSERT') out.push(String(id));
      }
    } catch (e) {
      // internal model not as expected - the guard stays silent
    }
    return out;
  }

  const dvgSame = (a, b) => Math.abs(a[0] - b[0]) < DVG_EPS_DEG && Math.abs(a[1] - b[1]) < DVG_EPS_DEG;

  // Indexes (of the 2nd vertex of each pair) where a vertex repeats the one
  // before it; the closing point counts as a vertex.
  function dvgDuplicateIndexes(ring) {
    const out = [];
    for (let i = 0; i < ring.length - 1; i++) if (dvgSame(ring[i], ring[i + 1])) out.push(i + 1);
    return out;
  }

  // Zero-width "spikes": A, B, A (the edge goes out and comes straight back).
  // They are what is left after removing the repeated vertex of A, A, B, A, so
  // they have to be removed too or the SDK still refuses the geometry.
  // Returns the index of B for each spike found in the already de-duplicated ring.
  function dvgSpikeIndexes(ring) {
    const out = [];
    const d = dvgDedupe(ring);
    for (let i = 1; i < d.length - 1; i++) if (dvgSame(d[i - 1], d[i + 1])) out.push(i);
    return out;
  }

  // Consecutive repeats removed; when the repeat is at the end the closing
  // point is the one that stays.
  function dvgDedupe(ring) {
    const out = [];
    ring.forEach((c, i) => {
      const prev = out[out.length - 1];
      if (!prev || !dvgSame(prev, c)) {
        out.push([c[0], c[1]]);
      } else if (i === ring.length - 1) {
        out[out.length - 1] = [c[0], c[1]];
      }
    });
    return out;
  }

  // The places with unsaved changes that have consecutive identical vertices.
  function dvgScan() {
    const res = [];
    for (const id of dvgUnsavedVenueIds()) {
      let v = null;
      try {
        v = sdk.DataModel.Venues.getById({ venueId: id });
      } catch (e) {
        v = null;
      }
      const g = v && v.geometry;
      if (!g || g.type !== 'Polygon' || !Array.isArray(g.coordinates)) continue;
      let total = 0;
      const at = [];
      g.coordinates.forEach((ring, r) => {
        const d = dvgDuplicateIndexes(ring);
        total += d.length;
        d.forEach((i) => at.push(`${r ? `${r}:` : ''}${i - 1}/${i}`));
        // spike: reported by the index it has after de-duplication
        const s = dvgSpikeIndexes(ring);
        total += s.length;
        s.forEach((i) => at.push(`${r ? `${r}:` : ''}${L('ghimpe', 'spike')} ${i}`));
      });
      if (total) res.push({ id, name: typeof v.name === 'string' ? v.name.trim() : '', total, at });
    }
    return res;
  }

  // A ring without the repeated vertices; when the repeat is at the end the
  // closing point is the one that stays.
  // Repeats removed, then zero-width spikes (A, B, A -> A), until stable.
  function dvgCleanRing(ring) {
    let out = dvgDedupe(ring);
    for (let guard = 0; guard < 200; guard++) {
      const s = dvgSpikeIndexes(out);
      if (!s.length) break;
      out.splice(s[0], 2);
      out = dvgDedupe(out);
    }
    return out;
  }

  // Returns { ok, fail }. `auto`: called by the automatic removal - the
  // result is shown as a short card (with the checkbox to turn it off)
  // instead of a toast.
  function dvgFix(offenders, auto) {
    let ok = 0;
    let fail = 0;
    offenders.forEach((o) => {
      try {
        const v = sdk.DataModel.Venues.getById({ venueId: o.id });
        const rings = v.geometry.coordinates.map(dvgCleanRing);
        if (rings.some((r) => r.length < 4)) throw new Error('too few vertices left');
        sdk.DataModel.Venues.updateVenue({ venueId: o.id, geometry: { type: 'Polygon', coordinates: rings } });
        ok++;
      } catch (e) {
        fail++;
        console.warn(`${SCRIPT_NAME}: nu am putut curăța vârfurile duplicate ale locului ${o.id}.`, e);
      }
    });
    if (!auto || !ok) {
      phShowToast(
        L(
          `${ok ? `Vârfuri duplicate șterse la ${ok === 1 ? 'un loc' : `${ok} locuri`}. Nesalvat - Ctrl+Z anulează.` : 'Nu am putut curăța vârfurile.'}${fail ? ` (${fail} nereușite)` : ''}`,
          `${ok ? `Duplicate vertices removed on ${ok === 1 ? 'one place' : `${ok} places`}. Not saved - Ctrl+Z undoes.` : 'Could not clean the vertices.'}${fail ? ` (${fail} failed)` : ''}`
        ),
        !ok
      );
    }
    // Failed ones are not retried automatically (no loop); the next poll
    // rescans. From the button, refresh the card now; inside a poll (auto)
    // the next tick does it.
    if (fail) dvgState.autoFailed.add(dvgKeyOf(offenders));
    dvgState.sig = '';
    if (!dvgState.polling) dvgPoll();
    if (auto && ok) dvgShowDone(ok);
    return { ok, fail };
  }

  function dvgHideCard() {
    clearTimeout(dvgState.doneT);
    dvgState.doneT = null;
    if (dvgState.card) dvgState.card.remove();
    dvgState.card = null;
    dvgState.key = '';
  }

  // The "remove automatically" checkbox row (this page session only).
  function dvgAutoRow(card, onChange) {
    const label = icEl('label', 'display:flex; align-items:center; gap:6px; cursor:pointer; user-select:none;');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = dvgState.auto;
    cb.style.cssText = 'margin:0; cursor:pointer;';
    cb.addEventListener('change', () => {
      dvgState.auto = cb.checked;
      if (onChange) onChange(cb.checked);
    });
    label.append(cb, icEl('span', '', L('Elimină automat (doar în sesiunea curentă)', 'Remove automatically (this session only)')));
    label.title = L('Cât ține sesiunea (până reîncarci pagina), vârfurile duplicate nou apărute se șterg singure. Ctrl+Z anulează o curățare; după un Ctrl+Z nu se mai curăță singure până la următoarea modificare.', 'For this page session (until you reload), newly appearing duplicate vertices are removed by themselves. Ctrl+Z undoes a cleaning; after a Ctrl+Z they are not cleaned automatically until the next edit.');
    card.row('⚙️', '', label);
  }

  // Short card after an automatic cleaning (the checkbox lets you turn the
  // automatic removal off again); closes itself after a few seconds.
  function dvgShowDone(ok) {
    dvgHideCard();
    const card = icCard({
      className: DVG_CARD_CLASS,
      width: 380,
      interactive: true,
      accent: '#2DB84C',
      title: L('🧹 Vârfuri duplicate șterse automat', '🧹 Duplicate vertices removed automatically'),
      chips: [{ text: ok === 1 ? L('1 loc', '1 place') : L(`${ok} locuri`, `${ok} places`), color: '#2DB84C' }],
      onClose: dvgHideCard,
    });
    card.row('ℹ️', '', L('Nesalvat - Ctrl+Z anulează curățarea.', 'Not saved - Ctrl+Z undoes the cleaning.'), true);
    dvgAutoRow(card, (on) => {
      if (!on) dvgHideCard();
    });
    const box = card.box;
    ['mousedown', 'mouseup', 'click', 'dblclick', 'wheel'].forEach((n) => box.addEventListener(n, (ev) => ev.stopPropagation()));
    getMapOverlayContainer().appendChild(box);
    const { vw, vx0, vy0 } = getCardViewportBounds();
    box.style.left = `${Math.round(vx0 + Math.max(8, (vw - box.getBoundingClientRect().width) / 2))}px`;
    box.style.top = `${Math.round(vy0 + 56)}px`;
    dvgState.card = box;
    dvgState.key = 'done';
    dvgState.doneT = setTimeout(dvgHideCard, 8000);
  }

  function dvgShowCard(offs) {
    const key = dvgKeyOf(offs);
    if (dvgState.card && dvgState.key === key) return;
    dvgHideCard();
    if (dvgState.dismissed.has(key)) return;
    const first = offs[0];
    const label = offs.length === 1 ? first.name || L('(fără nume)', '(no name)') : L(`${offs.length} locuri`, `${offs.length} places`);
    const card = icCard({
      className: DVG_CARD_CLASS,
      width: 380,
      interactive: true,
      accent: '#e5484d',
      tint: '#e5484d',
      title: L('⚠ Vârfuri duplicate la un loc', '⚠ Duplicate place vertices'),
      chips: [{ text: L('WME nu va putea salva', 'WME will refuse to save'), color: '#e5484d' }],
      onClose: () => {
        dvgState.dismissed.add(key);
        dvgHideCard();
      },
    });
    card.row('📍', L('Loc', 'Place'), offs.length === 1 ? `${label} · ${L('vârfuri identice', 'identical vertices')}: ${first.at.slice(0, 4).join(', ')}${first.at.length > 4 ? '…' : ''}` : label);
    card.row(
      'ℹ️',
      '',
      L(
        'Două vârfuri consecutive în același loc fac geometria invalidă la salvare (bug WME). „Curăță” le șterge pe cele în plus - modificare nesalvată, Ctrl+Z o anulează.',
        'Two consecutive vertices at the same spot make the geometry invalid on Save (a WME bug). "Clean" removes the extra ones - an unsaved edit, Ctrl+Z undoes it.'
      ),
      true
    );
    // Ticking it also cleans what is on the card right now.
    dvgAutoRow(card, (on) => {
      if (on) dvgFix(dvgState.offenders, true);
    });
    const foot = card.footer();
    foot.appendChild(icButton(L('🧹 Curăță', '🧹 Clean'), L('Șterge vârfurile duplicate (nesalvat, anulabil).', 'Removes the duplicate vertices (unsaved, undoable).'), () => dvgFix(dvgState.offenders), 'primary'));
    foot.appendChild(
      icButton(L('Arată locul', 'Show the place'), '', () => {
        try {
          sdk.Editing.setSelection({ selection: { ids: [first.id], objectType: 'venue' } });
        } catch (e) {
          // ignore
        }
      })
    );
    foot.appendChild(
      icButton(L('Ignoră', 'Ignore'), L('Nu mai arăta pentru această stare a locului.', "Don't show again for this state of the place."), () => {
        dvgState.dismissed.add(key);
        dvgHideCard();
      })
    );
    const box = card.box;
    ['mousedown', 'mouseup', 'click', 'dblclick', 'wheel'].forEach((n) => box.addEventListener(n, (ev) => ev.stopPropagation()));
    getMapOverlayContainer().appendChild(box);
    const { vw, vx0, vy0 } = getCardViewportBounds();
    box.style.left = `${Math.round(vx0 + Math.max(8, (vw - box.getBoundingClientRect().width) / 2))}px`;
    box.style.top = `${Math.round(vy0 + 56)}px`;
    dvgState.card = box;
    dvgState.key = key;
  }

  // Cheap: the places are only scanned when the action stack changed.
  function dvgPoll() {
    if (!dvgState.active) return;
    let sig;
    let len = -1;
    try {
      const am = window.W.model.actionManager;
      const acts = am.getActions ? am.getActions() : [];
      len = acts.length;
      sig = `${am.unsavedActionsNum ? am.unsavedActionsNum() : 0}:${len}:${len ? acts[len - 1]._actionId : ''}`;
    } catch (e) {
      sig = String(Date.now()); // unknown model: scan each time (cheap when nothing is unsaved)
    }
    if (sig === dvgState.sig) return;
    dvgState.sig = sig;
    // A shorter action stack = the user pressed Undo: the automatic removal
    // must not redo what was just undone (it would make Undo useless).
    const fromUndo = dvgState.lastLen >= 0 && len >= 0 && len < dvgState.lastLen;
    dvgState.lastLen = len;
    const offs = dvgScan();
    dvgState.offenders = offs;
    if (!offs.length) {
      // keep the short "removed automatically" card until it times out
      if (dvgState.key !== 'done') dvgHideCard();
      return;
    }
    if (dvgState.auto && !fromUndo && !dvgState.autoFailed.has(dvgKeyOf(offs))) {
      dvgState.polling = true;
      let r;
      try {
        r = dvgFix(offs, true);
      } finally {
        dvgState.polling = false;
      }
      if (!r.fail) return;
    }
    dvgShowCard(offs);
  }

  function startDvg() {
    if (dvgState.active) return;
    dvgState.active = true;
    dvgState.sig = '';
    dvgPoll();
    if (!dvgState.timer) dvgState.timer = setInterval(perfFn('dvgPoll', dvgPoll), DVG_POLL_MS);
  }

  function stopDvg() {
    dvgState.active = false;
    if (dvgState.timer) clearInterval(dvgState.timer);
    dvgState.timer = null;
    dvgHideCard();
  }

  // ---------------------------------------------------------------------
  // Save errors on turns (v0.62.1, "WME Bug fix"). When Save is refused
  // because of a turn, WME lists only the server message: the error has no
  // geometry, so there is no focus button and the editor cannot tell which
  // turn it is. Found live (2026-11-26): code 795 "Modifying GuidanceMode is
  // allowed only for CS Lanes"; the list item's React props are
  // { model, onFocusClick } with model = { code, details, geometry: null,
  // objects: [{ objectType: 'nodeConnection', id: { fromSegID, toSegID,
  // fromSegFwd, toSegFwd } }] }. Cause in that case: moving a node made WME
  // recompute the lane arrows (ResetNodeLaneAnglesAction -> SetTurn), a turn
  // went from "straight" (laneArrowAngle 0) to "slight left" (-45) but kept
  // guidanceMode 2 ("Display and voice"), which the server only accepts on
  // lanes that go straight. This adds, under each such error, the turn's
  // segments, a "Show the turn" button and an explanation. Read only.
  // ---------------------------------------------------------------------
  const SVE_POLL_MS = 700;
  const SVE_CLASS = 'wme-ro-tools-sve';
  const SVE_MAX_TURNS = 5;
  const sveState = { active: false, timer: null };

  // The error model WME rendered the list item from (null if the React
  // shape changed).
  function sveErrorModel(item) {
    const fk = Object.keys(item).find((k) => k.startsWith('__reactFiber'));
    let f = fk ? item[fk] : null;
    for (let i = 0; i < 6 && f; i++, f = f.return) {
      const p = f.memoizedProps;
      if (p && p.model && typeof p.model === 'object' && Array.isArray(p.model.objects)) return p.model;
    }
    return null;
  }

  function sveTurnsOf(model) {
    return model.objects
      .filter((o) => o && o.objectType === 'nodeConnection' && o.id && Number.isFinite(Number(o.id.fromSegID)) && Number.isFinite(Number(o.id.toSegID)))
      .slice(0, SVE_MAX_TURNS)
      .map((o) => ({ from: Number(o.id.fromSegID), to: Number(o.id.toSegID), fromFwd: o.id.fromSegFwd !== false }));
  }

  function sveSegName(id) {
    try {
      const seg = sdk.DataModel.Segments.getById({ segmentId: id });
      if (!seg) return null;
      const st = seg.primaryStreetId ? sdk.DataModel.Streets.getById({ streetId: seg.primaryStreetId }) : null;
      return st && st.name ? st.name : L('fără nume', 'no name');
    } catch (e) {
      return null;
    }
  }

  // The node the turn goes through: the end of the "from" segment in the
  // travel direction, else the node both segments share.
  function sveNodeOf(t) {
    try {
      const a = sdk.DataModel.Segments.getById({ segmentId: t.from });
      const b = sdk.DataModel.Segments.getById({ segmentId: t.to });
      if (!a) return null;
      let id = t.fromFwd ? a.toNodeId : a.fromNodeId;
      if (b && id !== b.fromNodeId && id !== b.toNodeId) {
        id = [a.fromNodeId, a.toNodeId].find((n) => n === b.fromNodeId || n === b.toNodeId) || id;
      }
      const node = id != null ? sdk.DataModel.Nodes.getById({ nodeId: id }) : null;
      const c = node && node.geometry && node.geometry.coordinates;
      return { id, lon: c ? c[0] : null, lat: c ? c[1] : null };
    } catch (e) {
      return null;
    }
  }

  // Lane data of the turn from WME's own turn graph (not in the SDK).
  function sveLaneData(t, nodeId) {
    try {
      const Wm = window.W && window.W.model;
      const a = Wm.segments.getObjectById(t.from);
      const b = Wm.segments.getObjectById(t.to);
      const n = Wm.nodes.getObjectById(nodeId);
      const turn = a && b && n ? Wm.getTurnGraph().getTurnThroughNode(n, a, b) : null;
      const td = turn && turn.getTurnData();
      const l = td && typeof td.hasLanes === 'function' && td.hasLanes() ? td.getLaneData() : null;
      return l && typeof l === 'object' ? l : null;
    } catch (e) {
      return null;
    }
  }

  function sveI18nLanes() {
    try {
      const I = window.I18n;
      return I.translations[I.currentLocale()].lanes || {};
    } catch (e) {
      return {};
    }
  }

  function sveAngleLabel(angle) {
    const t = sveI18nLanes().override;
    const v = t && t.angles && t.angles[String(angle)];
    return typeof v === 'string' ? v : `${angle}°`;
  }

  function sveVoiceLabel(mode) {
    const t = sveI18nLanes().instructions || {};
    if (mode === 1) return typeof t.DISPLAY === 'string' ? t.DISPLAY : L('Afișare doar', 'Display only');
    if (mode === 2) return typeof t.DISPLAY_AND_VOICE === 'string' ? t.DISPLAY_AND_VOICE : L('Afișare și voce', 'Display and voice');
    return String(mode);
  }

  const sveStraightLabel = () => sveAngleLabel(0);
  const sveDefaultVoiceLabel = () => {
    const t = sveI18nLanes().instructions || {};
    return typeof t.DEFAULT === 'string' ? t.DEFAULT : L('Implicit Waze', 'Waze default');
  };

  function sveExplainGuidance(lanes) {
    const fix = L(
      `Pune săgeata pe „${sveStraightLabel()}” (Înlocuiește indicațiile de viraj), dacă drumul chiar merge drept, sau Voce pe „${sveDefaultVoiceLabel()}”.`,
      `Set the arrow to “${sveStraightLabel()}” (override the turn instructions) if the road really goes straight, or the voice to “${sveDefaultVoiceLabel()}”.`
    );
    const gm = lanes ? Number(lanes.guidanceMode) : NaN;
    const angle = lanes ? (lanes.angleOverride != null ? Number(lanes.angleOverride) : Number(lanes.laneArrowAngle)) : NaN;
    if ((gm === 1 || gm === 2) && Number.isFinite(angle) && angle !== 0) {
      return L(
        `Benzile virajului au la Voce „${sveVoiceLabel(gm)}”, dar săgeata nu mai e „${sveStraightLabel()}” (acum „${sveAngleLabel(angle)}”). WME recalculează săgețile când muți un nod sau schimbi geometria, iar serverul acceptă vocea doar pe benzile care merg drept. ${fix}`,
        `The lanes of this turn have “${sveVoiceLabel(gm)}” as voice, but the arrow is no longer “${sveStraightLabel()}” (now “${sveAngleLabel(angle)}”). WME recomputes the arrows when you move a node or change the geometry, and the server accepts the voice setting only on lanes that go straight. ${fix}`
      );
    }
    return L(
      `Serverul acceptă „${sveVoiceLabel(1)}” / „${sveVoiceLabel(2)}” la Voce doar pe benzile care merg drept; săgeata acestui viraj probabil nu mai e „${sveStraightLabel()}” (WME o recalculează când muți un nod). ${fix}`,
      `The server accepts “${sveVoiceLabel(1)}” / “${sveVoiceLabel(2)}” as voice only on lanes that go straight; the arrow of this turn is probably no longer “${sveStraightLabel()}” (WME recomputes it when you move a node). ${fix}`
    );
  }

  function sveShow(t) {
    const node = sveNodeOf(t);
    try {
      if (node && node.lon != null) {
        sdk.Map.setMapCenter({ lonLat: { lon: node.lon, lat: node.lat }, zoomLevel: Math.max(sdk.Map.getZoomLevel(), 18) });
      }
      sdk.Editing.setSelection({ selection: { objectType: 'segment', ids: [t.from] } });
    } catch (e) {
      phShowToast(L(`Segmentul ${t.from} nu e încărcat pe hartă.`, `Segment ${t.from} is not loaded on the map.`), true);
    }
  }

  function sveBuild(model, turns) {
    const wrap = icEl('div', `display:flex; flex-direction:column; gap:5px; margin-top:6px; padding-top:6px; border-top:${IC_DIVIDER}; font:12px/16px ${IC_FONT};`);
    wrap.className = SVE_CLASS;
    const isGuidance = model.code === 795 || /GuidanceMode/i.test(String(model.details || ''));
    turns.forEach((t) => {
      const node = sveNodeOf(t);
      const line = icEl('div', 'overflow-wrap:anywhere;');
      const seg = (id) => {
        const n = sveSegName(id);
        return icEl('b', '', n ? `${n} (${id})` : String(id));
      };
      line.append(
        document.createTextNode(L('↪ Virajul de pe ', '↪ The turn from ')),
        seg(t.from),
        document.createTextNode(L(' spre ', ' to ')),
        seg(t.to),
        document.createTextNode(node && node.id != null ? L(` (nodul ${node.id})`, ` (node ${node.id})`) : '')
      );
      wrap.appendChild(line);
      if (isGuidance) wrap.appendChild(icEl('div', 'opacity:0.85;', sveExplainGuidance(node ? sveLaneData(t, node.id) : null)));
      const btns = icEl('div', 'display:flex; gap:6px;');
      btns.appendChild(icButton(L('📍 Arată virajul', '📍 Show the turn'), L('Selectează segmentul de plecare și centrează harta pe nodul virajului.', 'Selects the segment the turn starts from and centres the map on the node.'), () => sveShow(t)));
      wrap.appendChild(btns);
    });
    return wrap;
  }

  function svePoll() {
    if (!sveState.active) return;
    const list = document.querySelector('.save-popover .error-list');
    if (!list) return;
    list.querySelectorAll('[role="listitem"]').forEach((item) => {
      const model = sveErrorModel(item);
      const turns = model ? sveTurnsOf(model) : [];
      const sig = turns.map((t) => `${t.from}>${t.to}`).join(',');
      const old = item.querySelector(`.${SVE_CLASS}`);
      if (old && old.dataset.sig === sig) return;
      if (old) old.remove();
      if (!turns.length) return;
      const block = sveBuild(model, turns);
      block.dataset.sig = sig;
      (item.firstElementChild || item).appendChild(block);
    });
  }

  function startSve() {
    if (sveState.active) return;
    sveState.active = true;
    if (!sveState.timer) sveState.timer = setInterval(perfFn('svePoll', svePoll), SVE_POLL_MS);
  }

  function stopSve() {
    sveState.active = false;
    if (sveState.timer) clearInterval(sveState.timer);
    sveState.timer = null;
    document.querySelectorAll(`.${SVE_CLASS}`).forEach((e) => e.remove());
  }

  // ---------------------------------------------------------------------
  // Hazards moved with the road (v0.62.2, "WME Bug fix"). When a node is
  // moved or a segment reshaped, WME moves the permanent hazards that sit on
  // it (UpdateSegmentGeometry.doSideEffectsActions, snackbar "Hazard moved
  // to match road shape") with `UpdateObject` sub-actions created with
  // `shouldSerialize: false`, so the new position is never sent. The server
  // keeps the hazard where it was and refuses the save: code 859 "Permanent
  // hazard location is too far from Segment N" (geometry = the OLD hazard
  // position). Found live 2026-11-26 (traffic lights 1993780 / 1993782 /
  // 1993783 moved 20-25 m with a node). Marking the LAST such sub-action of
  // each moved hazard serializable (`serialize()` = { _objectType:
  // 'permanentHazard', action: 'UPDATE', attributes: { id,
  // geoJSONGeometry } }) made the very same save pass. Only one update per
  // hazard is sent: an earlier action we marked goes back to unmarked when
  // a newer move of the same hazard appears.
  // ---------------------------------------------------------------------
  const HMF_POLL_MS = 800;
  const HMF_MIN_MOVE_M = 0.5;
  const hmfState = { active: false, timer: null, sig: '', marked: new Set() };

  function hmfDistM(a, b) {
    const k = Math.cos((a[1] * Math.PI) / 180) * 111320;
    return Math.hypot((a[0] - b[0]) * k, (a[1] - b[1]) * 111320);
  }

  const hmfIsHazardMove = (a) =>
    a &&
    a.object &&
    typeof a.object.getType === 'function' &&
    a.object.getType() === 'permanentHazard' &&
    typeof a.serialize === 'function' &&
    'shouldSerialize' in a &&
    a.newAttributes &&
    a.newAttributes.geoJSONGeometry &&
    a.oldAttributes &&
    a.oldAttributes.geoJSONGeometry;

  function hmfPoll() {
    if (!hmfState.active) return;
    let am;
    let flat;
    try {
      am = window.W.model.actionManager;
      const acts = am.getActions();
      const len = acts.length;
      const sig = `${am.unsavedActionsNum()}:${len}:${len ? acts[len - 1]._actionId : ''}:${am.getRedoActionsLength ? am.getRedoActionsLength() : ''}`;
      if (sig === hmfState.sig) return;
      hmfState.sig = sig;
      flat = am.getFlatActions();
    } catch (e) {
      return; // unknown model shape - leave WME alone
    }
    if (!Array.isArray(flat)) return;
    // hazard id -> { first, last } among the unsaved actions
    const byId = new Map();
    flat.forEach((a) => {
      if (!hmfIsHazardMove(a)) return;
      const id = a.object.getID();
      const e = byId.get(id);
      if (e) e.last = a;
      else byId.set(id, { first: a, last: a });
    });
    const inStack = new Set(flat);
    // Our marks on actions that are gone (undone / saved) are forgotten;
    // a mark on an action that is no longer the last move of its hazard is
    // taken back (one update per hazard in the save).
    hmfState.marked.forEach((a) => {
      if (!inStack.has(a)) {
        hmfState.marked.delete(a);
        return;
      }
      const e = byId.get(a.object.getID());
      if (!e || e.last !== a) {
        a.shouldSerialize = false;
        hmfState.marked.delete(a);
      }
    });
    let added = 0;
    byId.forEach(({ first, last }) => {
      if (last.shouldSerialize !== false) return; // already sent (native move or ours)
      let moved;
      try {
        moved = hmfDistM(first.oldAttributes.geoJSONGeometry.coordinates, last.newAttributes.geoJSONGeometry.coordinates);
      } catch (e) {
        return;
      }
      if (!(moved > HMF_MIN_MOVE_M)) return;
      last.shouldSerialize = true;
      hmfState.marked.add(last);
      added++;
    });
    if (added) {
      phShowToast(
        L(
          `${added === 1 ? 'Un pericol permanent mutat' : `${added} pericole permanente mutate`} odată cu drumul: noua poziție se trimite la salvare (WME Bug fix).`,
          `${added === 1 ? 'A permanent hazard moved' : `${added} permanent hazards moved`} with the road: the new position is sent on Save (WME Bug fix).`
        )
      );
    }
  }

  function startHmf() {
    if (hmfState.active) return;
    hmfState.active = true;
    hmfState.sig = '';
    hmfPoll();
    if (!hmfState.timer) hmfState.timer = setInterval(perfFn('hmfPoll', hmfPoll), HMF_POLL_MS);
  }

  // Turning the option off takes our marks back (WME's own behaviour).
  function stopHmf() {
    hmfState.active = false;
    if (hmfState.timer) clearInterval(hmfState.timer);
    hmfState.timer = null;
    hmfState.marked.forEach((a) => {
      a.shouldSerialize = false;
    });
    hmfState.marked.clear();
  }

  // ---------------------------------------------------------------------
  // Open a link (v0.49): 🔗 button next to the top search box -> a small
  // window where you paste (or "Lipește" from the clipboard) a WME
  // permalink (www / beta, any language path), a Google Maps link (incl.
  // maps.app.goo.gl short links, resolved through GM_xmlhttpRequest), a
  // Waze app / Live Map link or plain coordinates. The page is NOT
  // reloaded: the map is moved with the SDK and the permalink's objects
  // are selected / opened on demand (all at once or one kind at a time).
  // Layer settings (`s=`) and every other parameter are ignored on purpose.
  // Permalink parameters handled (WME's own list): env, lat, lon,
  // zoomLevel (old `zoom` 0-10 = zoomLevel - 12), segments, nodes, venues,
  // bigJunctions, mapComments, mapUpdateRequest, mapProblem ("2/<uuid>"),
  // permanentHazards; `cameras` is only reported (no selectable type).
  // The view you leave from is remembered for the session (sessionStorage)
  // with a "↩ back" button - see `plRememberOrigin` for when it is replaced.
  // ---------------------------------------------------------------------
  const PL_BTN_ID = 'wme-ro-tools-pl-btn';
  const PL_PANEL_ID = 'wme-ro-tools-pl-panel';
  const PL_LAYER = 'wme-ro-tools-pl-highlight';
  const PL_ORIGIN_KEY = 'wme-ro-tools-pl-origin';
  const PL_POLL_MS = 2000;
  // Zoom at which segments / places are loaded by WME (below it the
  // objects can't be selected).
  const PL_OBJ_MIN_ZOOM = 16;
  // Current view farther than this from the last opened link = you went
  // back to work elsewhere -> a new jump remembers the new origin.
  const PL_ORIGIN_RESET_M = 2000;
  const plState = { parsed: null, layer: false, lastTarget: null, busy: false };

  // Kinds of selectable objects: permalink param -> SDK selection type,
  // W.model collection, SDK getter.
  const PL_KINDS = [
    { param: 'segments', type: 'segment', model: 'segments', get: (id) => sdk.DataModel.Segments.getById({ segmentId: id }), ro: ['segment', 'segmente'], en: ['segment', 'segments'] },
    { param: 'nodes', type: 'node', model: 'nodes', get: (id) => sdk.DataModel.Nodes.getById({ nodeId: id }), ro: ['nod', 'noduri'], en: ['node', 'nodes'] },
    { param: 'venues', type: 'venue', model: 'venues', str: true, get: (id) => sdk.DataModel.Venues.getById({ venueId: id }), ro: ['loc', 'locuri'], en: ['place', 'places'] },
    { param: 'bigJunctions', type: 'bigJunction', model: 'bigJunctions', get: (id) => sdk.DataModel.BigJunctions.getById({ bigJunctionId: id }), ro: ['Junction Box', 'Junction Box-uri'], en: ['Junction Box', 'Junction Boxes'] },
    { param: 'mapComments', type: 'mapComment', model: 'mapComments', str: true, get: (id) => sdk.DataModel.MapComments.getById({ mapCommentId: id }), ro: ['comentariu de hartă', 'comentarii de hartă'], en: ['map comment', 'map comments'] },
    { param: 'permanentHazards', type: 'permanentHazard', model: 'permanentHazards', get: (id) => sdk.DataModel.PermanentHazards.getById({ hazardId: id }), ro: ['pericol permanent', 'pericole permanente'], en: ['permanent hazard', 'permanent hazards'] },
  ];

  // --- parsing -----------------------------------------------------------

  function plNum(v) {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function plIds(v, str) {
    if (!v) return [];
    return String(v)
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => (str ? x : plNum(x)))
      .filter((x) => x !== null && x !== '');
  }

  // Geohash (Waze app share links waze.com/ul/h<geohash>) -> { lat, lon }.
  function plGeohash(hash) {
    const B32 = '0123456789bcdefghjkmnpqrstuvwxyz';
    let even = true;
    const lat = [-90, 90];
    const lon = [-180, 180];
    for (const ch of hash.toLowerCase()) {
      const v = B32.indexOf(ch);
      if (v < 0) return null;
      for (let b = 4; b >= 0; b--) {
        const r = even ? lon : lat;
        const mid = (r[0] + r[1]) / 2;
        if ((v >> b) & 1) r[0] = mid;
        else r[1] = mid;
        even = !even;
      }
    }
    return { lat: (lat[0] + lat[1]) / 2, lon: (lon[0] + lon[1]) / 2 };
  }

  function plValidLL(lat, lon) {
    return lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
  }

  // Google Maps URL (already resolved) -> { lat, lon, zoom } or null.
  // Priority: the place pin (!3d!4d), an explicit query, then the view.
  function plParseGoogle(url) {
    let u = url;
    try {
      u = decodeURIComponent(url);
    } catch (e) {
      // keep raw
    }
    const NUM = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
    let m = new RegExp(String.raw`!3d${NUM}!4d${NUM}`).exec(u);
    const view = new RegExp(String.raw`@${NUM},${NUM}(?:,(\d+(?:\.\d+)?)z)?`).exec(u);
    const zoom = view && view[3] ? Math.round(Number(view[3])) : null;
    if (m) return { lat: plNum(m[1]), lon: plNum(m[2]), zoom, src: 'pin' };
    m = new RegExp(String.raw`[?&](?:q|query|ll|center|destination|daddr|saddr|sll)=(?:loc:)?\s*${NUM}\s*,\s*\+?${NUM}`).exec(u);
    if (m) return { lat: plNum(m[1]), lon: plNum(m[2]), zoom, src: 'query' };
    m = new RegExp(String.raw`/(?:place|search|dir)/(?:[^/]*/)?${NUM}\s*,\s*\+?${NUM}`).exec(u);
    if (m) return { lat: plNum(m[1]), lon: plNum(m[2]), zoom, src: 'query' };
    if (view) return { lat: plNum(view[1]), lon: plNum(view[2]), zoom, src: 'view' };
    return null;
  }

  // Text -> parse result:
  //  { kind: 'wme', lat, lon, zoom, env, beta, ids: {param: [...]}, ur, mp, cameras, ignored: [...] }
  //  { kind: 'coords', source, lat, lon, zoom }
  //  { kind: 'short', url }      (needs resolving)
  //  { kind: 'error', msg }
  function plParse(text) {
    const raw = String(text || '').trim();
    if (!raw) return null;
    const urlMatch = /https?:\/\/[^\s<>"']+/i.exec(raw) || (/^(?:www\.|beta\.)?waze\.com\//i.test(raw) ? [`https://${raw}`] : null);
    if (urlMatch) {
      const href = urlMatch[0].replace(/[).,;]+$/, '');
      let u = null;
      try {
        u = new URL(href);
      } catch (e) {
        u = null;
      }
      if (u) {
        const host = u.hostname.toLowerCase();
        const p = u.searchParams;
        if (/(^|\.)waze\.com$/.test(host) && /editor/i.test(u.pathname)) {
          let zoom = plNum(p.get('zoomLevel'));
          if (zoom === null && p.get('zoom') !== null) {
            const z = plNum(p.get('zoom'));
            if (z !== null) zoom = z <= 10 ? z + 12 : z;
          }
          const ids = {};
          PL_KINDS.forEach((k) => {
            const v = plIds(p.get(k.param), k.str);
            if (v.length) ids[k.param] = v;
          });
          const known = new Set(['env', 'lat', 'lon', 'zoomLevel', 'zoom', 'mapUpdateRequest', 'mapProblem', 'cameras', ...PL_KINDS.map((k) => k.param)]);
          const ignored = [...p.keys()].filter((k) => !known.has(k));
          const res = {
            kind: 'wme',
            href,
            beta: /^beta\./.test(host) || /beta/i.test(u.pathname),
            env: p.get('env') || null,
            lat: plNum(p.get('lat')),
            lon: plNum(p.get('lon')),
            zoom,
            ids,
            ur: plNum(p.get('mapUpdateRequest')),
            mp: p.get('mapProblem') || null,
            cameras: plIds(p.get('cameras')),
            ignored,
          };
          if (!plValidLL(res.lat, res.lon)) {
            return { kind: 'error', msg: L('Permalinkul nu are coordonate (lat / lon).', 'The permalink has no coordinates (lat / lon).') };
          }
          return res;
        }
        if (/(^|\.)waze\.com$/.test(host)) {
          // App / Live Map links: ?ll=lat,lon | ?latlng= | to=ll.lat,lon | /ul/h<geohash>
          const ll = p.get('ll') || p.get('latlng') || (p.get('to') || '').replace(/^ll\./, '') || (p.get('from') || '').replace(/^ll\./, '');
          const m = /(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/.exec(ll || '');
          if (m && plValidLL(plNum(m[1]), plNum(m[2]))) return { kind: 'coords', source: 'Waze', lat: plNum(m[1]), lon: plNum(m[2]), zoom: plNum(p.get('zoom')) };
          const gh = /\/ul\/h([0-9a-z]{4,12})/i.exec(u.pathname);
          const g = gh && plGeohash(gh[1]);
          if (g) return { kind: 'coords', source: 'Waze', lat: g.lat, lon: g.lon, zoom: null };
          return { kind: 'error', msg: L('Link Waze fără coordonate recunoscute.', 'Waze link without recognised coordinates.') };
        }
        if (/^(maps\.app\.goo\.gl|goo\.gl)$/.test(host)) return { kind: 'short', url: href };
        if (/(^|\.)google\.[a-z.]+$/.test(host) || /^maps\.google\./.test(host)) {
          const g = plParseGoogle(href);
          if (g && plValidLL(g.lat, g.lon)) return { kind: 'coords', source: 'Google Maps', ...g };
          return { kind: 'error', msg: L('Linkul Google Maps nu conține coordonate (ex. un link de căutare după nume).', 'The Google Maps link has no coordinates (e.g. a search by name).') };
        }
        if (/openstreetmap\.org$/.test(host)) {
          const m = /map=(\d+)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/.exec(u.hash || href);
          if (m) return { kind: 'coords', source: 'OpenStreetMap', lat: plNum(m[2]), lon: plNum(m[3]), zoom: plNum(m[1]) };
        }
      }
    }
    const c = coordFind(raw);
    if (c && plValidLL(c.lat, c.lon)) return { kind: 'coords', source: L('coordonate', 'coordinates'), lat: c.lat, lon: c.lon, zoom: null };
    return { kind: 'error', msg: L('Nu am recunoscut linkul: permalink WME (și beta), Google Maps, Waze sau coordonate GPS.', 'Link not recognised: WME permalink (beta too), Google Maps, Waze or GPS coordinates.') };
  }

  // maps.app.goo.gl -> final Google URL (GM_xmlhttpRequest follows the
  // redirects; a consent page carries the target in `continue`).
  function plResolveShort(url) {
    return new Promise((resolve) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        resolve(null);
        return;
      }
      try {
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          timeout: 15000,
          onload: (r) => {
            let fin = r.finalUrl || '';
            try {
              const cu = new URL(fin);
              if (/consent\./.test(cu.hostname) && cu.searchParams.get('continue')) fin = cu.searchParams.get('continue');
            } catch (e) {
              // keep
            }
            let g = plParseGoogle(fin);
            // Some short links land on a page whose URL has no coordinates
            // but whose HTML does (canonical / og:url / "@lat,lon").
            if (!g || !plValidLL(g.lat, g.lon)) g = plParseGoogle(String(r.responseText || '').slice(0, 400000));
            resolve(g && plValidLL(g.lat, g.lon) ? g : null);
          },
          onerror: () => resolve(null),
          ontimeout: () => resolve(null),
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  // --- geometry / distance -------------------------------------------------

  function plDistM(a, b) {
    const R = 6371008.8;
    const toR = Math.PI / 180;
    const dLat = (b.lat - a.lat) * toR;
    const dLon = (b.lon - a.lon) * toR;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function plBearingName(a, b) {
    const toR = Math.PI / 180;
    const y = Math.sin((b.lon - a.lon) * toR) * Math.cos(b.lat * toR);
    const x = Math.cos(a.lat * toR) * Math.sin(b.lat * toR) - Math.sin(a.lat * toR) * Math.cos(b.lat * toR) * Math.cos((b.lon - a.lon) * toR);
    const deg = (Math.atan2(y, x) / toR + 360) % 360;
    const ro = ['N', 'NE', 'E', 'SE', 'S', 'SV', 'V', 'NV'];
    const en = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const i = Math.round(deg / 45) % 8;
    return L(ro[i], en[i]);
  }

  function plFmtDist(m) {
    if (m < 1000) return `${Math.round(m)} m`;
    const km = m < 100000 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000));
    return `${L(km.replace('.', ','), km)} km`;
  }

  function plFmtLL(p) {
    return `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`;
  }

  function plView() {
    try {
      const c = sdk.Map.getMapCenter();
      return { lat: c.lat, lon: c.lon, zoom: sdk.Map.getZoomLevel() };
    } catch (e) {
      return null;
    }
  }

  // GeoJSON geometry -> [minLon, minLat, maxLon, maxLat]
  function plBbox(geoms) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    const walk = (c) => {
      if (typeof c[0] === 'number') {
        b[0] = Math.min(b[0], c[0]);
        b[1] = Math.min(b[1], c[1]);
        b[2] = Math.max(b[2], c[0]);
        b[3] = Math.max(b[3], c[1]);
      } else c.forEach(walk);
    };
    geoms.forEach((g) => g && g.coordinates && walk(g.coordinates));
    return Number.isFinite(b[0]) ? b : null;
  }

  // --- origin (where you left from) -------------------------------------

  function plLoadOrigin() {
    try {
      const o = JSON.parse(window.sessionStorage.getItem(PL_ORIGIN_KEY) || 'null');
      if (o && plValidLL(o.lat, o.lon)) return o;
    } catch (e) {
      // no storage
    }
    return null;
  }

  function plSaveOrigin(o) {
    try {
      if (o) window.sessionStorage.setItem(PL_ORIGIN_KEY, JSON.stringify(o));
      else window.sessionStorage.removeItem(PL_ORIGIN_KEY);
    } catch (e) {
      // no storage - in-memory only
    }
    plState.origin = o;
  }

  function plOrigin() {
    if (plState.origin === undefined) plState.origin = plLoadOrigin();
    return plState.origin;
  }

  // Called before every jump. Keeps the FIRST origin while you move between
  // links; replaced only when you are back far from the last opened link
  // (you went back to your work by hand).
  function plRememberOrigin(target) {
    const cur = plView();
    if (!cur) return;
    const o = plOrigin();
    const last = plState.lastTarget || (o && o.lastTarget) || null;
    if (!o || (last && plDistM(cur, last) > PL_ORIGIN_RESET_M)) {
      plSaveOrigin({ lat: cur.lat, lon: cur.lon, zoom: cur.zoom, at: Date.now(), lastTarget: target });
    } else {
      plSaveOrigin({ ...o, lastTarget: target });
    }
    plState.lastTarget = target;
  }

  function plGoBack() {
    const o = plOrigin();
    if (!o) return;
    try {
      plCloseProblem();
      sdk.Editing.clearSelection();
    } catch (e) {
      // ignore
    }
    try {
      sdk.Map.setMapCenter({ lonLat: { lon: o.lon, lat: o.lat }, zoomLevel: o.zoom });
    } catch (e) {
      return;
    }
    plSaveOrigin(null);
    plState.lastTarget = null;
    plClearHighlight();
    plRender();
  }

  function plCloseProblem() {
    try {
      if (window.W && window.W.problemsController && window.W.problemsController.getCurrentProblem()) window.W.problemsController.closeProblem();
    } catch (e) {
      // ignore
    }
  }

  // --- highlight layer (stays visible when a UR panel deselects them) ----

  function plLayer() {
    if (plState.layer) return true;
    try {
      sdk.Map.addLayer({
        layerName: PL_LAYER,
        styleRules: [
          { predicate: (p) => p.kind === 'line', style: { strokeColor: '#c026d3', strokeWidth: 18, strokeOpacity: 0.55, strokeLinecap: 'round' } },
          { predicate: (p) => p.kind === 'point', style: { pointRadius: 16, fillColor: '#c026d3', fillOpacity: 0.15, strokeColor: '#c026d3', strokeWidth: 3, strokeOpacity: 0.9 } },
          { predicate: (p) => p.kind === 'area', style: { fillColor: '#c026d3', fillOpacity: 0.12, strokeColor: '#c026d3', strokeWidth: 4, strokeOpacity: 0.8 } },
          // v0.50.4: the link's exact coordinates (red dot + halo).
          { predicate: (p) => p.kind === 'target-halo', style: { pointRadius: 20, fillColor: '#e5484d', fillOpacity: 0.12, strokeColor: '#e5484d', strokeWidth: 2, strokeOpacity: 0.7 } },
          { predicate: (p) => p.kind === 'target', style: { pointRadius: 6, fillColor: '#e5484d', fillOpacity: 1, strokeColor: '#ffffff', strokeWidth: 2, strokeOpacity: 1 } },
        ],
      });
      plState.layer = true;
    } catch (e) {
      console.warn(`${SCRIPT_NAME}: stratul de evidențiere pentru permalink nu a putut fi creat.`, e);
    }
    return plState.layer;
  }

  // Highlighted objects (`hlFeats`) + the red marker at the link's exact
  // coordinates (`target`, v0.50.4 - Paul: "să apară [...] un cerc roșu
  // [...] unde sunt acele coordonate GPS", the map center is hard to tell
  // after zooming). Both stay anchored on the map until "Clear", "Go back"
  // or a new link.
  function plDraw() {
    if (!plLayer()) return;
    try {
      sdk.Map.removeAllFeaturesFromLayer({ layerName: PL_LAYER });
    } catch (e) {
      // ignore
    }
    const feats = (plState.hlFeats || []).slice();
    const t = plState.target;
    if (t) {
      const g = { type: 'Point', coordinates: [t.lon, t.lat] };
      feats.push({ type: 'Feature', id: 'pl-target-halo', geometry: g, properties: { kind: 'target-halo' } });
      feats.push({ type: 'Feature', id: 'pl-target', geometry: g, properties: { kind: 'target' } });
    }
    if (!feats.length) return;
    try {
      sdk.Map.addFeaturesToLayer({ layerName: PL_LAYER, features: feats });
    } catch (e) {
      // ignore
    }
  }

  function plClearHighlight() {
    plState.highlighted = false;
    plState.hlFeats = [];
    plState.target = null;
    if (!plState.layer) return;
    try {
      sdk.Map.removeAllFeaturesFromLayer({ layerName: PL_LAYER });
    } catch (e) {
      // ignore
    }
  }

  function plHighlight(found) {
    const feats = [];
    found.forEach((f, i) => {
      const g = f.geometry;
      if (!g) return;
      const kind = /Line/.test(g.type) ? 'line' : /Polygon/.test(g.type) ? 'area' : 'point';
      feats.push({ type: 'Feature', id: `pl-${i}`, geometry: g, properties: { kind } });
    });
    plState.hlFeats = feats;
    plState.highlighted = feats.length > 0 || !!plState.target;
    plDraw();
  }

  // --- actions -------------------------------------------------------------

  function plSleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  // Waits (max ~12 s) until the objects are loaded: [{ id, geometry }] of
  // those found (missing ones are simply absent).
  async function plWaitObjects(kind, ids) {
    const found = new Map();
    for (let i = 0; i < 40 && found.size < ids.length; i++) {
      ids.forEach((id) => {
        if (found.has(id)) return;
        try {
          const o = kind.get(id);
          if (o) found.set(id, { id, geometry: o.geometry || null });
        } catch (e) {
          // not loaded yet
        }
      });
      if (found.size < ids.length) await plSleep(300);
    }
    return ids.filter((id) => found.has(id)).map((id) => found.get(id));
  }

  async function plWaitProblem(isUr, id) {
    for (let i = 0; i < 40; i++) {
      try {
        const coll = isUr ? window.W.model.mapUpdateRequests : window.W.model.mapProblems;
        const o = coll && coll.getObjectById(id);
        if (o) return o;
      } catch (e) {
        // not loaded yet
      }
      await plSleep(300);
    }
    return null;
  }

  function plProblemGeometry(isUr, id) {
    try {
      const o = isUr ? sdk.DataModel.MapUpdateRequests.getById({ mapUpdateRequestId: id }) : sdk.DataModel.MapProblems.getById({ mapProblemId: id });
      return o && o.geometry;
    } catch (e) {
      return null;
    }
  }

  function plCenterOn(lat, lon, zoom) {
    sdk.Map.setMapCenter({ lonLat: { lon, lat }, zoomLevel: Math.round(Math.min(sdk.Map.MAX_ZOOM_LEVEL || 22, Math.max(sdk.Map.MIN_ZOOM_LEVEL || 3, zoom))) });
  }

  // Fit the found objects in view, without going below the zoom where
  // they stay loaded / selected.
  function plFit(found, minZoom) {
    const b = plBbox(found.map((f) => f.geometry));
    if (!b) return;
    const isPoint = b[0] === b[2] && b[1] === b[3];
    try {
      if (isPoint) {
        plCenterOn(b[1], b[0], Math.max(sdk.Map.getZoomLevel(), minZoom));
        return;
      }
      const padX = (b[2] - b[0]) * 0.25 + 0.0002;
      const padY = (b[3] - b[1]) * 0.25 + 0.0002;
      sdk.Map.zoomToExtent({ bbox: [b[0] - padX, b[1] - padY, b[2] + padX, b[3] + padY] });
      if (sdk.Map.getZoomLevel() < minZoom) plCenterOn((b[1] + b[3]) / 2, (b[0] + b[2]) / 2, minZoom);
    } catch (e) {
      // ignore
    }
  }

  function plStatus(msg, isError) {
    const el = document.querySelector(`#${PL_PANEL_ID} .pl-status`);
    if (!el) return;
    el.textContent = msg || '';
    el.style.color = isError ? '#e5484d' : '';
  }

  // One action at a time; every action starts with the origin bookkeeping.
  async function plRun(fn) {
    if (plState.busy) return;
    plState.busy = true;
    plPanelBusy(true);
    try {
      await fn();
    } catch (e) {
      console.warn(`${SCRIPT_NAME}: acțiune permalink eșuată.`, e);
      plStatus(L('A apărut o eroare - vezi consola.', 'Something went wrong - see the console.'), true);
    } finally {
      plState.busy = false;
      plPanelBusy(false);
      plRender(true);
    }
  }

  // Does the permalink select / open anything besides the location?
  function plHasObjects(p) {
    return !!(p && p.kind === 'wme' && (p.ur || p.mp || PL_KINDS.some((k) => p.ids[k.param])));
  }

  // Coordinates from Google / Waze / text: their zoom, but not a far-out
  // one (a Google link is often at city level), 17 when missing.
  function plCoordZoom(p) {
    return Math.max(p.zoom || 17, 15);
  }

  function plJump(p, zoom) {
    plRememberOrigin({ lat: p.lat, lon: p.lon });
    plCenterOn(p.lat, p.lon, zoom);
    plState.target = { lat: p.lat, lon: p.lon };
    plState.highlighted = true;
    plDraw();
  }

  // Select one kind of object from the permalink (and highlight it).
  async function plSelectKind(p, kind, opts) {
    const ids = p.ids[kind.param];
    const zoom = Math.max(p.zoom || 17, PL_OBJ_MIN_ZOOM);
    if (!(opts && opts.noJump)) {
      plCloseProblem();
      plJump(p, zoom);
    }
    plStatus(L(`Aștept să se încarce ${kind.ro[ids.length === 1 ? 0 : 1]}…`, `Waiting for the ${kind.en[ids.length === 1 ? 0 : 1]} to load…`));
    const found = await plWaitObjects(kind, ids);
    if (!found.length) {
      plStatus(L(`Nu s-a încărcat niciun ${kind.ro[0]} din permalink (șters sau pe alt server).`, `None of the permalink's ${kind.en[1]} loaded (deleted or on another server).`), true);
      return [];
    }
    sdk.Editing.setSelection({ selection: { objectType: kind.type, ids: found.map((f) => f.id) } });
    plHighlight(found);
    if (!(opts && opts.noFit)) plFit(found, PL_OBJ_MIN_ZOOM);
    const miss = ids.length - found.length;
    plStatus(
      miss
        ? L(`Selectat ${found.length} din ${ids.length} - ${miss} nu s-au încărcat (șterse sau mai departe).`, `Selected ${found.length} of ${ids.length} - ${miss} not loaded (deleted or farther away).`)
        : L(`Selectat: ${found.length} ${kind.ro[found.length === 1 ? 0 : 1]}.`, `Selected: ${found.length} ${kind.en[found.length === 1 ? 0 : 1]}.`)
    );
    return found;
  }

  async function plOpenProblem(p, isUr, opts) {
    const id = isUr ? p.ur : p.mp;
    if (!(opts && opts.noJump)) plJump(p, p.zoom || 17);
    plStatus(L('Aștept să se încarce problema…', 'Waiting for the issue to load…'));
    const o = await plWaitProblem(isUr, id);
    if (!o) {
      plStatus(L(`${isUr ? 'UR-ul' : 'Problema de hartă'} nu s-a încărcat (închis(ă), filtrat(ă) în Issue Tracker sau pe alt server).`, `The ${isUr ? 'UR' : 'map problem'} did not load (closed, filtered out in the Issue Tracker or on another server).`), true);
      return false;
    }
    if (!(opts && opts.noCenter)) {
      const g = plProblemGeometry(isUr, id);
      const b = g && plBbox([g]);
      if (b) plCenterOn((b[1] + b[3]) / 2, (b[0] + b[2]) / 2, Math.max(sdk.Map.getZoomLevel(), 17));
    }
    window.W.problemsController.showProblem(o);
    plStatus(L(`${isUr ? 'UR' : 'Problema de hartă'} deschis(ă).`, `${isUr ? 'UR' : 'Map problem'} opened.`));
    return true;
  }

  // "Everything" = what the permalink itself does: same view, objects
  // selected, issue opened. Selected objects are also highlighted, so they
  // stay visible when the UR panel takes the selection away.
  async function plOpenAll(p) {
    const kinds = PL_KINDS.filter((k) => p.ids[k.param]);
    const needObj = kinds.length > 0;
    plCloseProblem();
    plJump(p, needObj ? Math.max(p.zoom || 17, PL_OBJ_MIN_ZOOM) : p.zoom || 17);
    const allFound = [];
    for (const k of kinds) {
      const f = await plSelectKind(p, k, { noJump: true, noFit: true });
      allFound.push(...f);
    }
    if (allFound.length) plHighlight(allFound);
    if (p.ur) await plOpenProblem(p, true, { noJump: true, noCenter: true });
    else if (p.mp) await plOpenProblem(p, false, { noJump: true, noCenter: true });
    const parts = [];
    if (allFound.length) parts.push(L(`${allFound.length} obiecte selectate și evidențiate`, `${allFound.length} objects selected and highlighted`));
    if (p.ur || p.mp) parts.push(L('problema deschisă', 'issue opened'));
    plStatus(parts.length ? `${parts.join(' · ')}.` : L('Harta mutată la permalink.', 'Map moved to the permalink.'));
  }

  // --- UI --------------------------------------------------------------------

  function plMkBtn(label, title, onClick, primary) {
    const b = document.createElement('wz-button');
    b.setAttribute('size', 'sm');
    b.setAttribute('color', primary ? 'primary' : 'secondary');
    b.textContent = label;
    if (title) b.title = title;
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (b.hasAttribute('disabled')) return;
      onClick();
    });
    return b;
  }

  function plPanelBusy(on) {
    document.querySelectorAll(`#${PL_PANEL_ID} .pl-actions wz-button`).forEach((b) => {
      if (on) b.setAttribute('disabled', '');
      else b.removeAttribute('disabled');
    });
  }

  function plPositionPanel(box) {
    const btn = document.getElementById(PL_BTN_ID);
    const toolbar = document.querySelector('.toolbar');
    const top = toolbar ? toolbar.getBoundingClientRect().bottom + 6 : 44;
    let left = 200;
    if (btn) left = btn.getBoundingClientRect().right - 440;
    left = Math.max(8, Math.min(window.innerWidth - 448, left));
    box.style.top = `${Math.round(top)}px`;
    box.style.left = `${Math.round(left)}px`;
  }

  function plOpenPanel() {
    let box = document.getElementById(PL_PANEL_ID);
    if (box) {
      plClosePanel();
      return;
    }
    box = document.createElement('div');
    box.id = PL_PANEL_ID;
    box.className = 'save-popover'; // native look, dark / light
    box.style.cssText = 'position:fixed; z-index:9; width:440px; max-width:calc(100vw - 16px); max-height:75vh; overflow:auto; box-sizing:border-box; padding:12px 14px 14px; font:12px/1.45 Rubik, Arial, sans-serif;';
    box.addEventListener('keydown', (ev) => {
      ev.stopPropagation(); // keep WME shortcuts out of the input
      if (ev.key === 'Escape') plClosePanel();
    });

    const head = document.createElement('div');
    head.style.cssText = 'display:flex; align-items:center; gap:6px; margin-bottom:8px;';
    const title = document.createElement('div');
    title.style.cssText = 'flex:1; font-weight:600; font-size:13px;';
    title.textContent = L('Deschide un link', 'Open a link');
    head.appendChild(title);
    head.appendChild(savedWarnIconButton('w-icon-x', L('Închide', 'Close'), plClosePanel));
    box.appendChild(head);

    const row = document.createElement('div');
    row.style.cssText = 'display:flex; gap:6px; align-items:center;';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'pl-input';
    input.placeholder = L('Permalink WME / beta, Google Maps, Waze sau coordonate', 'WME / beta permalink, Google Maps, Waze or coordinates');
    input.style.cssText = 'flex:1; min-width:0; height:30px; box-sizing:border-box; padding:0 8px; border-radius:6px; border:1px solid rgba(128,128,128,0.5); background:transparent; color:inherit; font:inherit;';
    input.value = plState.text || '';
    let t = null;
    input.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => plSetText(input.value), 250);
    });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        plSetText(input.value).then(() => {
          const p = plState.parsed;
          if (p && plHasObjects(p)) plRun(() => plOpenAll(p));
          else if (p && p.kind === 'wme') plRun(async () => plJump(p, p.zoom || 17));
          else if (p && p.kind === 'coords') plRun(async () => plJump(p, plCoordZoom(p)));
        });
      }
    });
    row.appendChild(input);
    row.appendChild(
      plMkBtn(L('📋 Lipește', '📋 Paste'), L('Ia linkul din clipboard', 'Take the link from the clipboard'), async () => {
        try {
          const txt = await navigator.clipboard.readText();
          input.value = txt || '';
          plSetText(input.value);
        } catch (e) {
          plStatus(L('Browserul nu permite citirea clipboardului - apasă Ctrl+V în câmp.', 'The browser does not allow reading the clipboard - press Ctrl+V in the field.'), true);
          input.focus();
        }
      })
    );
    box.appendChild(row);

    const body = document.createElement('div');
    body.className = 'pl-body';
    box.appendChild(body);
    const status = document.createElement('div');
    status.className = 'pl-status';
    status.style.cssText = 'margin-top:8px; min-height:16px; opacity:0.9;';
    box.appendChild(status);
    const origin = document.createElement('div');
    origin.className = 'pl-origin';
    box.appendChild(origin);

    document.body.appendChild(box);
    plPositionPanel(box);
    plRender();
    setTimeout(() => input.focus(), 50);
  }

  function plClosePanel() {
    const box = document.getElementById(PL_PANEL_ID);
    if (box) box.remove();
  }

  async function plSetText(text) {
    plState.text = text;
    const tok = (plState.tok = (plState.tok || 0) + 1);
    let p = plParse(text);
    if (p && p.kind === 'short') {
      plState.parsed = null;
      plRender();
      plStatus(L('Rezolv linkul scurt Google…', 'Resolving the short Google link…'));
      const g = await plResolveShort(p.url);
      if (tok !== plState.tok) return;
      p = g ? { kind: 'coords', source: 'Google Maps', ...g } : { kind: 'error', msg: L('Linkul scurt nu a putut fi rezolvat (sau nu conține coordonate).', 'The short link could not be resolved (or has no coordinates).') };
      plStatus('');
    }
    if (tok !== plState.tok) return;
    if (!p || (plState.parsed && JSON.stringify(plState.parsed) !== JSON.stringify(p))) plClearHighlight();
    plState.parsed = p;
    plRender();
  }

  function plLine(parent, html) {
    const d = document.createElement('div');
    d.style.cssText = 'margin-top:4px;';
    d.textContent = html;
    parent.appendChild(d);
    return d;
  }

  // keepStatus: re-render after an action without wiping its message.
  function plRender(keepStatus) {
    const box = document.getElementById(PL_PANEL_ID);
    if (!box) return;
    plState.renderedView = plView();
    const body = box.querySelector('.pl-body');
    body.textContent = '';
    if (!keepStatus) plStatus('');
    const p = plState.parsed;
    if (p && p.kind === 'error') {
      plStatus(p.msg, true);
    } else if (p && (p.kind === 'wme' || p.kind === 'coords')) {
      const info = document.createElement('div');
      info.style.cssText = 'margin-top:10px; padding:8px 10px; border-radius:6px; background:rgba(128,128,128,0.12);';
      const cur = plView();
      if (p.kind === 'wme') {
        const envNow = (() => {
          try {
            return new URLSearchParams(location.search).get('env');
          } catch (e) {
            return null;
          }
        })();
        const what = [L('Permalink WME', 'WME permalink')];
        if (p.beta) what.push('beta');
        if (p.env) what.push(`env ${p.env}`);
        if (p.zoom) what.push(`zoom ${p.zoom}`);
        plLine(info, what.join(' · ')).style.fontWeight = '600';
        if (p.env && envNow && p.env !== envNow) {
          plLine(info, L(`⚠ Permalinkul e pe serverul „${p.env}”, tu ești pe „${envNow}”: obiectele nu se vor găsi, doar locația.`, `⚠ The permalink is on the "${p.env}" server, you are on "${envNow}": the objects won't be found, only the location.`)).style.color = '#e8590c';
        }
      } else {
        plLine(info, `${p.source}${p.zoom ? ` · zoom ${p.zoom}` : ''}`).style.fontWeight = '600';
      }
      const dist = cur ? ` - ${L('la', 'at')} ${plFmtDist(plDistM(cur, p))} ${L('spre', 'to the')} ${plBearingName(cur, p)} ${L('de vizualizarea ta', 'of your view')}` : '';
      plLine(info, `📍 ${plFmtLL(p)}${dist}`);
      if (p.kind === 'wme') {
        const parts = PL_KINDS.filter((k) => p.ids[k.param]).map((k) => {
          const n = p.ids[k.param].length;
          return `${n} ${L(k.ro[n === 1 ? 0 : 1], k.en[n === 1 ? 0 : 1])}`;
        });
        if (p.ur) parts.push(`UR ${p.ur}`);
        if (p.mp) parts.push(L('problemă de hartă', 'map problem'));
        if (p.cameras.length) parts.push(L(`${p.cameras.length} camere (vechi, nu se pot selecta)`, `${p.cameras.length} cameras (legacy, can't be selected)`));
        plLine(info, parts.length ? `${L('Conține', 'Contains')}: ${parts.join(', ')}` : L('Fără obiecte selectate - doar locația.', 'No selected objects - location only.'));
        if (p.ignored.length) {
          const ig = plLine(info, L(`Ignorat: ${p.ignored.join(', ')}${p.ignored.includes('s') ? ' (setările straturilor nu se aplică)' : ''}`, `Ignored: ${p.ignored.join(', ')}${p.ignored.includes('s') ? ' (layer settings are not applied)' : ''}`));
          ig.style.opacity = '0.7';
        }
      }
      body.appendChild(info);

      const acts = document.createElement('div');
      acts.className = 'pl-actions';
      acts.style.cssText = 'display:flex; flex-wrap:wrap; gap:6px; margin-top:10px;';
      // Only coordinates (no objects, no UR / MP): just "Open the location".
      const hasObj = plHasObjects(p);
      if (hasObj) {
        acts.appendChild(plMkBtn(L('▶ Deschide tot', '▶ Open everything'), L('Ca și cum ai deschide permalinkul în browser, fără reîncărcarea paginii: locația, obiectele selectate (și evidențiate), problema deschisă.', 'As if you opened the permalink in the browser, without reloading the page: the location, the selected (and highlighted) objects, the open issue.'), () => plRun(() => plOpenAll(p)), true));
      }
      acts.appendChild(
        plMkBtn(
          hasObj ? L('📍 Doar locația', '📍 Location only') : L('📍 Deschide locația', '📍 Open the location'),
          hasObj ? L('Mută harta la coordonate, fără să selecteze nimic.', 'Moves the map to the coordinates without selecting anything.') : L('Mută harta la coordonate.', 'Moves the map to the coordinates.'),
          () =>
            plRun(async () => {
              plJump(p, p.kind === 'wme' ? p.zoom || 17 : plCoordZoom(p));
              plStatus(L('Harta mutată.', 'Map moved.'));
            }),
          !hasObj
        )
      );
      if (p.kind === 'wme') {
        PL_KINDS.filter((k) => p.ids[k.param]).forEach((k) => {
          const n = p.ids[k.param].length;
          acts.appendChild(plMkBtn(L(`Selectează ${n === 1 ? k.ro[0] : `${n} ${k.ro[1]}`}`, `Select ${n === 1 ? k.en[0] : `${n} ${k.en[1]}`}`), L('Mută harta, selectează și evidențiază doar aceste obiecte (zoom cât să se vadă toate).', 'Moves the map, selects and highlights only these objects (zoomed to show them all).'), () => plRun(() => plSelectKind(p, k))));
        });
        if (p.ur) acts.appendChild(plMkBtn(L(`Deschide UR ${p.ur}`, `Open UR ${p.ur}`), '', () => plRun(() => plOpenProblem(p, true))));
        if (p.mp) acts.appendChild(plMkBtn(L('Deschide problema de hartă', 'Open the map problem'), '', () => plRun(() => plOpenProblem(p, false))));
      }
      if (plState.highlighted) acts.appendChild(plMkBtn(L('Șterge marcajele', 'Clear markers'), L('Șterge cercul roșu al coordonatelor și evidențierea mov a obiectelor.', 'Removes the red coordinates circle and the purple highlight of the objects.'), () => {
        plClearHighlight();
        plRender(true);
      }));
      body.appendChild(acts);
    } else if (!p) {
      plLine(body, L('Lipește un permalink WME (și beta), un link Google Maps / Waze sau coordonate GPS. Setările straturilor din permalink (s=…) sunt ignorate.', 'Paste a WME permalink (beta too), a Google Maps / Waze link or GPS coordinates. Layer settings in the permalink (s=…) are ignored.')).style.cssText = 'margin-top:8px; opacity:0.75;';
    }

    // Origin
    const ob = box.querySelector('.pl-origin');
    ob.textContent = '';
    const o = plOrigin();
    if (o) {
      ob.style.cssText = 'margin-top:10px; padding-top:8px; border-top:1px solid rgba(128,128,128,0.3); display:flex; align-items:center; gap:6px; flex-wrap:wrap;';
      const cur = plView();
      const txt = document.createElement('div');
      txt.style.cssText = 'flex:1; min-width:180px;';
      txt.textContent = L(`Ai plecat de la ${plFmtLL(o)} (zoom ${o.zoom}, ${savedWarnTime(o.at)})${cur ? ` - acum la ${plFmtDist(plDistM(cur, o))}` : ''}.`, `You left from ${plFmtLL(o)} (zoom ${o.zoom}, ${savedWarnTime(o.at)})${cur ? ` - now ${plFmtDist(plDistM(cur, o))} away` : ''}.`);
      ob.appendChild(txt);
      ob.appendChild(plMkBtn(L('↩ Înapoi', '↩ Go back'), L('Revino la locația și zoom-ul de unde ai plecat (închide problema, deselectează, șterge evidențierea).', 'Return to the location and zoom you left from (closes the issue, deselects, clears the highlight).'), plGoBack, true));
      ob.appendChild(plMkBtn(L('Uită', 'Forget'), L('Șterge locația memorată.', 'Forget the remembered location.'), () => {
        plSaveOrigin(null);
        plState.lastTarget = null;
        plRender(true);
      }));
    } else {
      ob.style.cssText = '';
    }
  }

  function plEnsureButton() {
    const existing = document.getElementById(PL_BTN_ID);
    if (!settings.permalinkTool) {
      if (existing) existing.remove();
      plClosePanel();
      return;
    }
    const search = document.getElementById('search-autocomplete');
    if (!search || !search.parentElement) return;
    if (existing && existing.isConnected) {
      plPlaceButton(existing, search);
      return;
    }
    const b = document.createElement('wz-button');
    b.id = PL_BTN_ID;
    b.setAttribute('color', 'clear-icon');
    b.setAttribute('size', 'sm');
    b.title = L('Deschide un link: permalink WME (și beta), Google Maps, Waze sau coordonate - fără reîncărcarea paginii', 'Open a link: WME permalink (beta too), Google Maps, Waze or coordinates - without reloading the page');
    // Absolute (not a flex item): the toolbar is `space-between`, a flex
    // item would land far from the search box and shift it.
    b.style.cssText = 'position:absolute; top:50%; transform:translateY(-50%); z-index:1;';
    const i = document.createElement('i');
    i.className = 'w-icon w-icon-link';
    b.appendChild(i);
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      plOpenPanel();
    });
    search.insertAdjacentElement('afterend', b);
    plPlaceButton(b, search);
  }

  function plPlaceButton(b, search) {
    const host = search.parentElement;
    const left = `${Math.round(search.getBoundingClientRect().right - host.getBoundingClientRect().left + 6)}px`;
    if (b.style.left !== left) b.style.left = left;
  }

  function plPoll() {
    try {
      plEnsureButton();
    } catch (e) {
      // toolbar not ready
    }
    // Panel open: refresh the distances once the map has moved.
    if (!plState.busy && document.getElementById(PL_PANEL_ID)) {
      const v = plView();
      const r = plState.renderedView;
      if (v && (!r || r.zoom !== v.zoom || plDistM(r, v) > 50)) plRender(true);
    }
  }

  function plRemoveAll() {
    plClosePanel();
    plClearHighlight();
    const b = document.getElementById(PL_BTN_ID);
    if (b) b.remove();
  }

  // ---------------------------------------------------------------------
  // Better location search (v0.53). Paul: the native search box "funcționează
  // total contraintuitiv": clicking outside jumps to a result, the last
  // place "stays stuck" in the box, results lack street / distance, no
  // history, no search by segment / place ID.
  // The box is a Stencil web component `wz-autocomplete#search-autocomplete`
  // (live-checked):
  //  - `getItems(query)` (a property set by WME's React code) returns
  //    [{ id, text, secondaryText, imagePath }]; the full places are kept in
  //    a React ref Map (id -> { poiId 'waze.street-…' / 'googleAddress.…',
  //    source 1 Waze / 2 Google, geometry.coordinate[0] {x, y}, address
  //    { street, houseNumber, city, state, country } }) - found by walking
  //    the component's React fiber hooks (`srPlaceMap`);
  //  - selecting emits `itemSelected` (detail = the item); WME moves the map;
  //  - `onBlur` (bound) -> `setValueAccordingToCurrentQuery()` selects the
  //    item whose text matches the query, else `reset()` = re-selects the
  //    previous value: THE "click outside jumps / old text comes back".
  // What we do (all reversible, re-applied if WME re-renders the box):
  //  - blur no longer selects or restores anything (Enter still does);
  //  - the box is emptied after a selection;
  //  - results get "· Waze / Google · 12 km" (distance from the map center)
  //    and, first, "On the map" matches from the loaded data (streets ->
  //    their loaded segments get selected, places -> selected);
  //  - a segment ID (digits) or a place ID (n.n.n) gives a result that
  //    selects it - if it is not loaded, its location comes from the WME
  //    history (ElementHistory, last geometry);
  //  - a permalink / Google / Waze link or DMS coordinates gives "Open the
  //    link" (the 🔗 "Open a link" logic);
  //  - empty box = the last 15 searches (localStorage), with "Clear".
  // Our own result ids start with `ro-sr:`; their `itemSelected` is stopped
  // (capture) before WME sees it and handled here.
  // ---------------------------------------------------------------------
  const SR_PREFIX = 'ro-sr:';
  const SR_HISTORY_KEY = 'wme-ro-tools-search-history';
  const SR_HISTORY_MAX = 15;
  const SR_LOCAL_MAX = 6;
  const srState = { el: null, origGetItems: null, custom: new Map(), placeMap: null, enter: false, bound: false };

  function srFold(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function srHistoryLoad() {
    try {
      const h = JSON.parse(window.localStorage.getItem(SR_HISTORY_KEY) || '[]');
      return Array.isArray(h) ? h : [];
    } catch (e) {
      return [];
    }
  }

  function srHistorySave(list) {
    try {
      window.localStorage.setItem(SR_HISTORY_KEY, JSON.stringify(list.slice(0, SR_HISTORY_MAX)));
    } catch (e) {
      // no storage
    }
  }

  function srHistoryAdd(entry) {
    if (!entry || !entry.label) return;
    const key = `${entry.kind}|${entry.label}|${entry.sub || ''}`;
    const list = srHistoryLoad().filter((h) => `${h.kind}|${h.label}|${h.sub || ''}` !== key);
    list.unshift({ ...entry, at: Date.now() });
    srHistorySave(list);
  }

  // The React ref Map with the full places of the last search.
  function srPlaceMap() {
    if (srState.placeMap && srState.placeMap.size >= 0 && srState.placeMapEl === srState.el) return srState.placeMap;
    const el = srState.el;
    if (!el) return null;
    const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
    let f = fk && el[fk];
    for (let i = 0; i < 15 && f; i++) {
      let h = f.memoizedState;
      for (let n = 0; n < 60 && h; n++) {
        const ms = h.memoizedState;
        for (const c of [ms, ms && ms.current]) {
          if (c instanceof Map && (!c.size || [...c.values()].some((v) => v && typeof v === 'object' && 'displayName' in v))) {
            // An empty Map can't be told apart - keep looking for a filled
            // one first, remember the empty one as a fallback.
            if (c.size) {
              srState.placeMap = c;
              srState.placeMapEl = el;
              return c;
            }
          }
        }
        h = h.next;
      }
      f = f.return;
    }
    return null;
  }

  function srCenter() {
    try {
      const c = sdk.Map.getMapCenter();
      return { lat: c.lat, lon: c.lon };
    } catch (e) {
      return null;
    }
  }

  function srAddItem(payload, text, secondaryText) {
    const id = `${SR_PREFIX}${srState.custom.size}-${Math.random().toString(36).slice(2, 7)}`;
    srState.custom.set(id, payload);
    return { id, text, secondaryText };
  }

  // GeoJSON -> { lon, lat } (bbox center) or null.
  function srGeomCenter(g) {
    const b = g ? plBbox([g]) : null;
    return b ? { lon: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2 } : null;
  }

  // "On the map": streets (grouped name + city, their loaded segments) and
  // places from the data already loaded.
  function srLocalItems(q) {
    const fq = srFold(q);
    if (fq.length < 3) return [];
    const center = srCenter();
    const out = [];
    const streets = new Map(); // "name|city" -> { name, city, ids, best }
    let segs = [];
    try {
      segs = sdk.DataModel.Segments.getAll() || [];
    } catch (e) {
      segs = [];
    }
    const stCache = new Map();
    for (const s of segs) {
      if (!s.primaryStreetId) continue;
      let st = stCache.get(s.primaryStreetId);
      if (st === undefined) {
        try {
          st = sdk.DataModel.Streets.getById({ streetId: s.primaryStreetId }) || null;
        } catch (e) {
          st = null;
        }
        stCache.set(s.primaryStreetId, st);
      }
      if (!st || !st.name || !srFold(st.name).includes(fq)) continue;
      let city = '';
      if (st.cityId) {
        try {
          const c = sdk.DataModel.Cities.getById({ cityId: st.cityId });
          city = (c && c.name) || '';
        } catch (e) {
          city = '';
        }
      }
      const key = `${st.name}|${city}`;
      let g = streets.get(key);
      if (!g) {
        g = { name: st.name, city, ids: [], geoms: [], best: Infinity };
        streets.set(key, g);
      }
      g.ids.push(s.id);
      g.geoms.push(s.geometry);
      const c0 = center && srGeomCenter(s.geometry);
      if (c0) g.best = Math.min(g.best, plDistM(center, c0));
    }
    [...streets.values()]
      .sort((a, b) => a.best - b.best)
      .slice(0, 4)
      .forEach((g) => {
        const dist = Number.isFinite(g.best) ? ` · ${plFmtDist(g.best)}` : '';
        out.push(
          srAddItem(
            { kind: 'street', ids: g.ids, geoms: g.geoms, label: g.name, sub: g.city },
            `🗺 ${g.name}`,
            `${g.city ? `${g.city} · ` : ''}${L('pe hartă', 'on the map')} · ${g.ids.length} ${g.ids.length === 1 ? L('segment', 'segment') : L('segmente', 'segments')}${dist}`
          )
        );
      });
    let venues = [];
    try {
      venues = sdk.DataModel.Venues.getAll() || [];
    } catch (e) {
      venues = [];
    }
    venues
      .filter((v) => v.name && srFold(v.name).includes(fq))
      .map((v) => {
        const c0 = srGeomCenter(v.geometry);
        return { v, c0, d: center && c0 ? plDistM(center, c0) : Infinity };
      })
      .sort((a, b) => a.d - b.d)
      .slice(0, SR_LOCAL_MAX - Math.min(out.length, 4))
      .forEach(({ v, c0, d }) => {
        out.push(
          srAddItem(
            { kind: 'venue', id: String(v.id), lon: c0 && c0.lon, lat: c0 && c0.lat, label: v.name, sub: L('loc pe hartă', 'place on the map') },
            `📍 ${v.name}`,
            `${L('loc pe hartă', 'place on the map')}${Number.isFinite(d) ? ` · ${plFmtDist(d)}` : ''}`
          )
        );
      });
    return out;
  }

  // Segment / place IDs and links.
  function srSpecialItems(q) {
    const out = [];
    const t = q.trim();
    const center = srCenter();
    if (/^\d{4,12}$/.test(t)) {
      const id = Number(t);
      let seg = null;
      try {
        seg = sdk.DataModel.Segments.getById({ segmentId: id });
      } catch (e) {
        seg = null;
      }
      const c0 = seg && srGeomCenter(seg.geometry);
      out.push(
        srAddItem(
          { kind: 'segmentId', id, label: L(`Segment ${id}`, `Segment ${id}`) },
          L(`🔎 Segment ${id}`, `🔎 Segment ${id}`),
          seg ? `${L('încărcat', 'loaded')}${center && c0 ? ` · ${plFmtDist(plDistM(center, c0))}` : ''}` : L('caută locația în istoricul WME și îl selectează', 'finds its location in the WME history and selects it')
        )
      );
    }
    if (/^-?\d+\.\d+\.\d+$/.test(t) || /^\d+\.\d+\.\d+$/.test(t)) {
      let v = null;
      try {
        v = sdk.DataModel.Venues.getById({ venueId: t });
      } catch (e) {
        v = null;
      }
      out.push(
        srAddItem(
          { kind: 'venueId', id: t, label: L(`Loc ${t}`, `Place ${t}`) },
          L(`🔎 Loc ${t}${v && v.name ? ` - ${v.name}` : ''}`, `🔎 Place ${t}${v && v.name ? ` - ${v.name}` : ''}`),
          v ? L('încărcat', 'loaded') : L('caută locația în istoricul WME și îl selectează', 'finds its location in the WME history and selects it')
        )
      );
    }
    // Links and coordinates the native box doesn't understand (it only
    // takes "lat, lon" decimals).
    const nativeCoords = /^\s*-?\d+(?:\.\d+)?\s*[,\s]\s*-?\d+(?:\.\d+)?\s*$/.test(t);
    if (!nativeCoords && t.length > 6) {
      let p = null;
      try {
        p = plParse(t);
      } catch (e) {
        p = null;
      }
      if (p && (p.kind === 'wme' || p.kind === 'coords' || p.kind === 'short')) {
        const what = p.kind === 'wme' ? L('permalink WME', 'WME permalink') : p.kind === 'short' ? L('link scurt Google', 'short Google link') : p.source || '';
        // v0.64.2: plain coordinates are shown converted ("46,40980, 22,48302" -> "46.40980, 22.48302").
        const plain = p.kind === 'coords' && !/https?:|waze\.com/i.test(t);
        const shownTxt = plain ? `${p.lat}, ${p.lon}` : t;
        out.push(srAddItem({ kind: 'link', text: plain ? shownTxt : t, label: shownTxt.length > 60 ? `${shownTxt.slice(0, 57)}…` : shownTxt }, plain ? L(`📍 Mergi la ${shownTxt}`, `📍 Go to ${shownTxt}`) : L('🔗 Deschide linkul', '🔗 Open the link'), `${what}${p.lat != null && center ? ` · ${plFmtDist(plDistM(center, p))}` : ''}`));
      }
    }
    return out;
  }

  function srHistoryItems() {
    const list = srHistoryLoad();
    if (!list.length) return [];
    const items = list.map((h) => srAddItem({ ...h, kind: 'history', entry: h }, `🕘 ${h.label}`, `${h.sub ? `${h.sub} · ` : ''}${L('acum', '')} ${formatAgoRo(h.at)}${LANG === 'en' ? ' ago' : ''}`.replace(/\s+/g, ' ').trim()));
    items.push(srAddItem({ kind: 'clearHistory' }, L('🗑 Șterge istoricul căutărilor', '🗑 Clear the search history'), ''));
    return items;
  }

  // Wrapper around WME's getItems.
  function srMakeGetItems(orig) {
    const fn = async function srGetItems(query) {
      const q = String(query || '');
      srState.custom.clear();
      if (!q.trim()) {
        try {
          await orig.call(this, query); // lets WME clear its own cache
        } catch (e) {
          // ignore
        }
        return srHistoryItems();
      }
      const special = srSpecialItems(q);
      let local = [];
      try {
        local = srLocalItems(q);
      } catch (e) {
        local = [];
      }
      let items = [];
      try {
        items = (await orig.call(this, query)) || [];
      } catch (e) {
        items = [];
      }
      const map = srPlaceMap();
      const center = srCenter();
      items = items.map((it) => {
        const pl = map && map.get(it.id);
        if (!pl) return it;
        const c = pl.geometry && pl.geometry.coordinate && pl.geometry.coordinate[0];
        const parts = [];
        const src = pl.source === 1 || /^waze\./.test(pl.poiId || '') ? 'Waze' : pl.source === 2 || /^google/i.test(pl.poiId || '') ? 'Google' : '';
        if (src) parts.push(src);
        if (c && center) parts.push(plFmtDist(plDistM(center, { lat: c.y, lon: c.x })));
        const a = pl.address || {};
        // Street + house number when the line doesn't already start with it.
        let sec = it.secondaryText || '';
        const street = [a.street, a.houseNumber].filter(Boolean).join(' ');
        if (street && pl.displayName && !srFold(sec).startsWith(srFold(street))) sec = `${street}, ${sec}`;
        return { ...it, secondaryText: `${sec}${parts.length ? ` · ${parts.join(' · ')}` : ''}` };
      });
      return [...special, ...local, ...items];
    };
    fn.__roSr = true;
    return fn;
  }

  async function srSelectSegmentById(id, fallback) {
    const kind = PL_KINDS.find((k) => k.type === 'segment');
    let seg = null;
    try {
      seg = sdk.DataModel.Segments.getById({ segmentId: id });
    } catch (e) {
      seg = null;
    }
    if (!seg) {
      const g = fallback || (await srHistoryGeometry('segment', id));
      if (!g) {
        phShowToast(L(`Segmentul ${id} nu a fost găsit (nici în istoricul WME).`, `Segment ${id} was not found (not in the WME history either).`), true);
        return null;
      }
      plCenterOn(g.lat, g.lon, Math.max(sdk.Map.getZoomLevel(), 17));
    }
    const found = await plWaitObjects(kind, [id]);
    if (!found.length) {
      phShowToast(L(`Segmentul ${id} nu s-a încărcat (șters sau pe alt server?).`, `Segment ${id} did not load (deleted or on another server?).`), true);
      return null;
    }
    sdk.Editing.setSelection({ selection: { objectType: 'segment', ids: [id] } });
    plFit(found, 17);
    const c0 = srGeomCenter(found[0].geometry);
    return c0;
  }

  async function srSelectVenueById(id, fallback) {
    const kind = PL_KINDS.find((k) => k.type === 'venue');
    let v = null;
    try {
      v = sdk.DataModel.Venues.getById({ venueId: id });
    } catch (e) {
      v = null;
    }
    if (!v) {
      const g = fallback || (await srHistoryGeometry('venue', id));
      if (!g) {
        phShowToast(L(`Locul ${id} nu a fost găsit (nici în istoricul WME).`, `Place ${id} was not found (not in the WME history either).`), true);
        return null;
      }
      plCenterOn(g.lat, g.lon, Math.max(sdk.Map.getZoomLevel(), 17));
    }
    const found = await plWaitObjects(kind, [id]);
    if (!found.length) {
      phShowToast(L(`Locul ${id} nu s-a încărcat.`, `Place ${id} did not load.`), true);
      return null;
    }
    sdk.Editing.setSelection({ selection: { objectType: 'venue', ids: [id] } });
    plFit(found, 17);
    return srGeomCenter(found[0].geometry);
  }

  // Last known location of an object from WME's ElementHistory (newest
  // transaction carrying a geometry for it) -> { lon, lat } or null.
  async function srHistoryGeometry(objectType, id) {
    try {
      const r = await window.fetch(`${histBase()}/app/ElementHistory?objectID=${encodeURIComponent(id)}&objectType=${objectType}`, { credentials: 'include' });
      if (!r.ok) return null;
      const data = await r.json();
      const trs = ((data.transactions && data.transactions.objects) || []).slice().sort((a, b) => b.date - a.date);
      for (const tr of trs) {
        for (const o of tr.objects || []) {
          if (String(o.objectID) !== String(id)) continue;
          const g = (o.newValue && o.newValue.geometry) || (o.oldValue && o.oldValue.geometry);
          const c = g && srGeomCenter(g);
          if (c) return c;
        }
      }
    } catch (e) {
      // no history
    }
    return null;
  }

  function srClearBox() {
    const el = srState.el;
    if (!el) return;
    setTimeout(() => {
      try {
        if (el.query) el.setQuery('');
        if (el.value && el.value.id) el.value = null;
        el.hideMenu();
      } catch (e) {
        // ignore
      }
    }, 400);
  }

  async function srHandleCustom(payload) {
    const p = payload;
    if (p.kind === 'clearHistory') {
      srHistorySave([]);
      phShowToast(L('Istoricul căutărilor a fost șters.', 'The search history was cleared.'));
      return;
    }
    if (p.kind === 'history') {
      const h = p.entry;
      if (h.kind === 'segmentId') await srSelectSegmentById(h.ref, h.lat != null ? { lat: h.lat, lon: h.lon } : null);
      else if (h.kind === 'venueId' || h.kind === 'venue') await srSelectVenueById(h.ref, h.lat != null ? { lat: h.lat, lon: h.lon } : null);
      else if (h.kind === 'link') {
        await srOpenLink(h.ref);
      } else if (h.lat != null) {
        plCenterOn(h.lat, h.lon, Math.max(sdk.Map.getZoomLevel(), h.kind === 'street' ? 16 : 17));
        if (h.kind === 'street' && Array.isArray(h.ids)) {
          const kind = PL_KINDS.find((k) => k.type === 'segment');
          const found = await plWaitObjects(kind, h.ids.slice(0, 200));
          if (found.length) sdk.Editing.setSelection({ selection: { objectType: 'segment', ids: found.map((f) => f.id) } });
        }
      }
      srHistoryAdd(h);
      return;
    }
    if (p.kind === 'street') {
      const ids = p.ids.slice(0, 200);
      const found = ids.map((id, i) => ({ id, geometry: p.geoms[i] }));
      sdk.Editing.setSelection({ selection: { objectType: 'segment', ids } });
      plFit(found, 16);
      const c = srGeomCenter(found[0].geometry);
      srHistoryAdd({ kind: 'street', label: p.label, sub: p.sub, ids, lat: c && c.lat, lon: c && c.lon });
      return;
    }
    if (p.kind === 'venue') {
      const c = await srSelectVenueById(p.id, null);
      srHistoryAdd({ kind: 'venue', ref: p.id, label: p.label, sub: p.sub, lat: c ? c.lat : p.lat, lon: c ? c.lon : p.lon });
      return;
    }
    if (p.kind === 'segmentId') {
      const c = await srSelectSegmentById(p.id, null);
      if (c) srHistoryAdd({ kind: 'segmentId', ref: p.id, label: p.label, sub: '', lat: c.lat, lon: c.lon });
      return;
    }
    if (p.kind === 'venueId') {
      const c = await srSelectVenueById(p.id, null);
      if (c) srHistoryAdd({ kind: 'venueId', ref: p.id, label: p.label, sub: '', lat: c.lat, lon: c.lon });
      return;
    }
    if (p.kind === 'link') {
      await srOpenLink(p.text);
      srHistoryAdd({ kind: 'link', ref: p.text, label: p.label, sub: L('link', 'link') });
    }
  }

  // Same as the 🔗 window: permalink with objects -> "open everything",
  // otherwise the location.
  async function srOpenLink(text) {
    await plSetText(text);
    const p = plState.parsed;
    if (!p || p.kind === 'error') {
      phShowToast((p && p.msg) || L('Link nerecunoscut.', 'Link not recognised.'), true);
      return;
    }
    if (plHasObjects(p)) await plRun(() => plOpenAll(p));
    else if (p.kind === 'wme') await plRun(async () => plJump(p, p.zoom || 17));
    else await plRun(async () => plJump(p, plCoordZoom(p)));
  }

  // Native selection: remember it in the history, then empty the box.
  function srOnNativeSelected(item) {
    if (!item || !item.id) return;
    const map = srPlaceMap();
    const pl = map && map.get(item.id);
    let lat = null;
    let lon = null;
    if (pl && pl.geometry && pl.geometry.coordinate && pl.geometry.coordinate[0]) {
      lat = pl.geometry.coordinate[0].y;
      lon = pl.geometry.coordinate[0].x;
    } else {
      const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(String(item.id));
      if (m) {
        lon = Number(m[1]);
        lat = Number(m[2]);
      }
    }
    const label = item.text || (item.secondaryText || '').split(' · ')[0] || '';
    const sub = item.text ? (item.secondaryText || '').split(' · ')[0] : '';
    if (label && lat != null) srHistoryAdd({ kind: 'place', label, sub, lat, lon });
    srClearBox();
  }

  function srBind() {
    if (srState.bound) return;
    srState.bound = true;
    // Capture on the document runs before WME's listener on the element.
    document.addEventListener(
      'itemSelected',
      (ev) => {
        if (!settings.searchHelper || !srState.el) return;
        const path = ev.composedPath ? ev.composedPath() : [];
        if (!path.includes(srState.el)) return;
        const item = ev.detail;
        if (item && typeof item.id === 'string' && item.id.startsWith(SR_PREFIX)) {
          ev.stopImmediatePropagation();
          ev.stopPropagation();
          const payload = srState.custom.get(item.id);
          srClearBox();
          if (payload) srHandleCustom(payload).catch((e) => console.warn(`${SCRIPT_NAME}: căutare - acțiune eșuată.`, e));
          return;
        }
        srOnNativeSelected(item);
      },
      true
    );
  }

  function srInstall(el) {
    srState.el = el;
    srState.placeMap = null;
    if (!el.__roSrPatched) {
      el.__roSrPatched = true;
      // Blur: neither select a result nor bring the previous one back.
      // Enter keeps WME's behaviour.
      const origSet = el.setValueAccordingToCurrentQuery;
      const origEnter = el.handleEnterKey;
      el.__roSrOrig = { origSet, origEnter };
      el.setValueAccordingToCurrentQuery = function srSetValue() {
        if (!settings.searchHelper || srState.enter) return origSet.apply(this, arguments);
        return undefined;
      };
      el.handleEnterKey = function srEnter() {
        srState.enter = true;
        try {
          return origEnter.apply(this, arguments);
        } finally {
          srState.enter = false;
        }
      };
    }
    srBind();
  }

  function srPoll() {
    const el = document.getElementById('search-autocomplete');
    if (!el) return;
    if (!settings.searchHelper) {
      if (el.getItems && el.getItems.__roSr && srState.origGetItems) el.getItems = srState.origGetItems;
      return;
    }
    if (el !== srState.el || !el.__roSrPatched) srInstall(el);
    // WME's React code may set getItems again on a re-render.
    if (typeof el.getItems === 'function' && !el.getItems.__roSr) {
      srState.origGetItems = el.getItems;
      el.getItems = srMakeGetItems(el.getItems);
    }
  }

  // ---------------------------------------------------------------------
  // Suggestion badge in the segment history (v0.57). Paul: in the history
  // entry of an approved edit, "Included Sugestie de sebivagyok(2)…" is cut
  // off with an ellipsis, so the native chat button (and the profile link's
  // icon) can't be reached - "eventual punem pe două rânduri, dacă nu
  // încape [...] ca să pot apăsa butonul de chat către editorul căruia i-am
  // aprobat această modificare". DOM (checked live): `.tx-item-suggetion-
  // history > wz-badge` (light DOM: text, `wz-button` Sugestie, `wz-a` to
  // /user/editor/<name>, `span.waze-chat-with-user` with a native React
  // onClick); the wz-badge shadow root has `.wz-badge` (max-width 230px,
  // fixed height) and `span.text` (nowrap, overflow hidden, ellipsis). A
  // style element inside the shadow root lets it wrap; the chat icon gets
  // the accent color and a tooltip. Nothing is added to the WME data.
  // ---------------------------------------------------------------------
  const SUGG_BADGE_STYLE_ID = 'wme-ro-tools-sugg-wrap';
  const SUGG_BADGE_CSS =
    '.wz-badge{height:auto!important;max-width:none!important;width:auto!important;padding-top:3px!important;padding-bottom:3px!important;align-items:flex-start!important}' +
    '.text{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;width:auto!important;line-height:1.6!important}';

  function suggBadgeWrap() {
    if (!settings.suggestionBadgeWrap) return;
    const badges = document.querySelectorAll('#edit-panel .tx-item-suggetion-history wz-badge');
    for (const b of badges) {
      const sr = b.shadowRoot;
      if (!sr || sr.getElementById(SUGG_BADGE_STYLE_ID)) continue;
      const st = document.createElement('style');
      st.id = SUGG_BADGE_STYLE_ID;
      st.textContent = SUGG_BADGE_CSS;
      sr.appendChild(st);
      b.style.height = 'auto';
      b.style.maxWidth = '100%';
      const chat = b.querySelector('.waze-chat-with-user');
      if (chat) {
        chat.title = L('Deschide chatul cu acest editor', 'Open the chat with this editor');
        const ic = chat.querySelector('i');
        if (ic) {
          // The icon font sets its own color - override it.
          ic.style.setProperty('color', 'var(--primary, #33ccff)', 'important');
          ic.style.setProperty('font-size', '17px', 'important');
        }
      }
      const prof = b.querySelector('wz-a');
      if (prof && !prof.title) prof.title = L('Deschide profilul editorului', "Open the editor's profile");
    }
  }

  // ---------------------------------------------------------------------
  // Lane voice badges (v0.64.0). Paul: an icon next to the green turn arrow
  // when the turn's lanes have "Voce" other than "Implicit Waze" - otherwise
  // it is only visible in the segment's "Lanes" tab.
  // Checked live (WME v2.382): the arrows of the selected segment / node are
  // markers of the OpenLayers layer `segment-turns-markers`; each marker
  // element is `div.turn-arrow` (11x11, absolute) with a rotated child
  // `div.arrow` whose `data-id` is "<fromSeg><f|r><toSeg><f|r>" (f = the
  // segment's A→B direction, so the node is the "to" node of the first
  // segment for "f", the "from" node for "r"). The voice setting is
  // `getLaneData().guidanceMode` of the turn in WME's turn graph (not in the
  // SDK): 0 Waze default, 1 display only ("Fără voce"), 2 display and voice
  // ("Cu voce"). The icons are WME's own, as in the lanes editor:
  // `i.w-icon.w-icon-sound-off` / `w-icon-sound-on`.
  // The badge is a child of `div.turn-arrow` (not of the rotated arrow), so
  // it follows the marker on pan / zoom by itself; it does not take clicks.
  // ---------------------------------------------------------------------
  const LVB_CLASS = 'wme-ro-tools-lvb';
  const LVB_POLL_MS = 500;
  const lvbState = { layer: null };

  function lvbLayer() {
    const st = lvbState;
    if (st.layer && st.layer.map) return st.layer;
    try {
      st.layer = window.W.map.getOLMap().layers.find((l) => l.name === 'segment-turns-markers' && Array.isArray(l.markers)) || null;
    } catch (e) {
      st.layer = null;
    }
    return st.layer;
  }

  // guidanceMode of the turn behind an arrow's data-id (0 when unknown).
  function lvbGuidanceMode(dataId) {
    const m = /^(\d+)([fr])(\d+)([fr])$/.exec(dataId || '');
    if (!m) return 0;
    try {
      const Wm = window.W.model;
      const a = Wm.segments.getObjectById(Number(m[1]));
      const b = Wm.segments.getObjectById(Number(m[3]));
      if (!a || !b) return 0;
      const nodeId = m[2] === 'f' ? a.attributes.toNodeID : a.attributes.fromNodeID;
      const n = Wm.nodes.getObjectById(nodeId);
      const turn = n ? Wm.getTurnGraph().getTurnThroughNode(n, a, b) : null;
      const td = turn && turn.getTurnData();
      if (!td || typeof td.hasLanes !== 'function' || !td.hasLanes()) return 0;
      const ld = td.getLaneData();
      const gm = ld ? Number(ld.guidanceMode) : 0;
      return gm === 1 || gm === 2 ? gm : 0;
    } catch (e) {
      return 0;
    }
  }

  function lvbClear() {
    document.querySelectorAll(`.${LVB_CLASS}`).forEach((b) => b.remove());
  }

  function lvbPoll() {
    if (!settings.laneVoiceBadge) {
      lvbClear();
      return;
    }
    const layer = lvbLayer();
    if (!layer || !layer.markers.length) return;
    layer.markers.forEach((mk) => {
      const host = mk && mk.element;
      if (!host || !host.isConnected) return;
      const arrow = host.querySelector('.arrow[data-id]');
      const gm = arrow ? lvbGuidanceMode(arrow.dataset.id) : 0;
      let badge = host.querySelector(`:scope > .${LVB_CLASS}`);
      if (!gm) {
        if (badge) badge.remove();
        return;
      }
      if (badge && Number(badge.dataset.gm) === gm) return;
      if (!badge) {
        badge = document.createElement('span');
        badge.className = LVB_CLASS;
        badge.style.cssText = 'position:absolute; left:17px; top:-8px; width:18px; height:18px; display:flex; align-items:center; justify-content:center; box-sizing:border-box; border-radius:50%; background:#202124; border:1px solid rgba(255,255,255,0.35); box-shadow:0 1px 3px rgba(0,0,0,0.5); color:#fff; pointer-events:none; z-index:1;';
        const icon = document.createElement('i');
        icon.style.cssText = 'font-size:12px; line-height:1; color:#fff;';
        badge.appendChild(icon);
        host.appendChild(badge);
      }
      badge.dataset.gm = String(gm);
      badge.firstChild.className = `w-icon ${gm === 1 ? 'w-icon-sound-off' : 'w-icon-sound-on'}`;
    });
  }

  // v0.64.1 - the same icons for the whole visible area, without selecting
  // anything (Paul: "să afișăm ce este în zona pe care o vizualizez ...
  // dacă informația o încarcă automat WME"). Checked live: WME already has
  // the lane data of every loaded turn in its turn graph
  // (`getTurnGraph().getAllTurns()`: 686 turns, 56 with lanes, 4 with a
  // voice setting at zoom 18 in Brașov; the scan takes < 1 ms), so nothing
  // extra is requested. One icon per approach (segment + direction) with a
  // voice setting, ~40 px before the node and 16 px to the right of the
  // approach segment (on the line it hid under the traffic-light icons -
  // checked live), drawn in an SDK vector layer (dark circle + the WME
  // icon-font glyph as label, no outline, no pointer events), so pan / zoom
  // move it with the map. Redrawn only when the list or a position changes
  // (zoom, edited segment). Approaches whose arrows are shown (the selected
  // segment / node) are left out - the arrows have their own icon.
  const LVA_LAYER = 'wme-ro-tools-lane-voice';
  const LVA_MIN_ZOOM = 16;
  const LVA_POLL_MS = 700;
  // along the segment back from the node / to the right of the travel
  // direction (clear of the traffic lights and other hazards on the line)
  const LVA_OFFSET_PX = 40;
  const LVA_SIDE_PX = 16;
  const lvaState = { layer: false, sig: '', glyphs: null };

  // The glyphs of WME's icon font (read from its CSS, fallback = v2.382).
  function lvaGlyphs() {
    if (lvaState.glyphs) return lvaState.glyphs;
    const read = (cls, fb) => {
      try {
        const i = document.createElement('i');
        i.className = `w-icon ${cls}`;
        i.style.cssText = 'position:absolute; visibility:hidden;';
        document.body.appendChild(i);
        const c = getComputedStyle(i, '::before').content.replace(/^["']|["']$/g, '');
        i.remove();
        return c && c !== 'none' && c.length <= 2 ? c : fb;
      } catch (e) {
        return fb;
      }
    };
    lvaState.glyphs = { 1: read('w-icon-sound-off', ''), 2: read('w-icon-sound-on', '') };
    return lvaState.glyphs;
  }

  function lvaLayer() {
    if (lvaState.layer) return true;
    const g = lvaGlyphs();
    const base = {
      pointRadius: 10,
      fillColor: '#202124',
      fillOpacity: 0.95,
      strokeColor: '#ffffff',
      strokeOpacity: 0.6,
      strokeWidth: 1,
      fontFamily: 'waze-web-icons',
      fontSize: '13px',
      fontColor: '#ffffff',
      labelOutlineWidth: 0,
      labelAlign: 'cm',
      pointerEvents: 'none',
    };
    try {
      sdk.Map.addLayer({
        layerName: LVA_LAYER,
        styleRules: [
          { predicate: (p) => p.gm === 1, style: { ...base, label: g[1] } },
          { predicate: (p) => p.gm === 2, style: { ...base, label: g[2] } },
        ],
      });
      lvaState.layer = true;
    } catch (e) {
      console.warn(`${SCRIPT_NAME}: stratul pentru vocea benzilor nu a putut fi creat.`, e);
    }
    return lvaState.layer;
  }

  function lvaClear() {
    if (!lvaState.layer || !lvaState.sig) return;
    lvaState.sig = '';
    try {
      sdk.Map.removeAllFeaturesFromLayer({ layerName: LVA_LAYER });
    } catch (e) {
      // ignore
    }
  }

  // Approaches (from segment + direction) whose arrows WME shows now.
  function lvaShownApproaches() {
    const out = new Set();
    const layer = lvbLayer();
    if (!layer) return out;
    layer.markers.forEach((mk) => {
      const a = mk && mk.element && mk.element.querySelector('.arrow[data-id]');
      const m = a && /^(\d+[fr])/.exec(a.dataset.id || '');
      if (m) out.add(m[1]);
    });
    return out;
  }

  // Point ~LVA_OFFSET_PX before the node on the approach segment, LVA_SIDE_PX
  // to its right (lon/lat).
  function lvaPoint(seg, fwd, res) {
    const cs = seg && seg.geometry && seg.geometry.coordinates;
    if (!Array.isArray(cs) || cs.length < 2) return null;
    const end = fwd ? cs[cs.length - 1] : cs[0];
    const prev = fwd ? cs[cs.length - 2] : cs[1];
    const ex = mercX(end[0]);
    const ey = mercY(end[1]);
    const px = mercX(prev[0]);
    const py = mercY(prev[1]);
    const len = Math.hypot(px - ex, py - ey);
    if (!len) return null;
    const d = Math.min(LVA_OFFSET_PX * res, len * 0.45);
    const sd = LVA_SIDE_PX * res;
    // unit travel direction (towards the node); its right normal = (ty, -tx)
    const tx = (ex - px) / len;
    const ty = (ey - py) / len;
    const x = ex - tx * d + ty * sd;
    const y = ey - ty * d - tx * sd;
    return [(x * 180) / (Math.PI * MERC_R), ((2 * Math.atan(Math.exp(y / MERC_R)) - Math.PI / 2) * 180) / Math.PI];
  }

  function lvaPoll() {
    if (!settings.laneVoiceBadge) {
      lvaClear();
      return;
    }
    let zoom;
    let res;
    let turns;
    try {
      zoom = Math.round(sdk.Map.getZoomLevel());
      res = window.W.map.getOLMap().getResolution();
      turns = zoom >= LVA_MIN_ZOOM ? window.W.model.getTurnGraph().getAllTurns() : [];
    } catch (e) {
      return;
    }
    if (!turns.length || !res) {
      lvaClear();
      return;
    }
    // approach "<seg><f|r>" -> highest voice mode (2 wins over 1)
    const ap = new Map();
    for (const t of turns) {
      let gm = 0;
      try {
        const td = t.getTurnData();
        if (!td || typeof td.hasLanes !== 'function' || !td.hasLanes()) continue;
        const ld = td.getLaneData();
        gm = ld ? Number(ld.guidanceMode) : 0;
      } catch (e) {
        continue;
      }
      if (gm !== 1 && gm !== 2) continue;
      const v = t.fromVertex;
      if (!v || !v.segmentID) continue;
      const key = `${v.segmentID}${v.direction === 'fwd' ? 'f' : 'r'}`;
      if ((ap.get(key) || 0) < gm) ap.set(key, gm);
    }
    const shown = ap.size ? lvaShownApproaches() : new Set();
    const keys = [...ap.keys()].filter((k) => !shown.has(k)).sort();
    const feats = [];
    keys.forEach((k) => {
      let seg = null;
      try {
        seg = sdk.DataModel.Segments.getById({ segmentId: Number(k.slice(0, -1)) });
      } catch (e) {
        seg = null;
      }
      const p = lvaPoint(seg, k.endsWith('f'), res);
      if (p) feats.push({ type: 'Feature', id: `lva-${k}`, geometry: { type: 'Point', coordinates: p }, properties: { gm: ap.get(k) } });
    });
    // positions in the signature: an edited approach segment moves its icon
    const sig = feats.map((x) => `${x.id}:${x.properties.gm}:${x.geometry.coordinates[0].toFixed(6)},${x.geometry.coordinates[1].toFixed(6)}`).join('|');
    if (sig === lvaState.sig) return;
    if (!feats.length) {
      lvaClear();
      return;
    }
    if (!lvaLayer()) return;
    try {
      sdk.Map.removeAllFeaturesFromLayer({ layerName: LVA_LAYER });
      if (feats.length) sdk.Map.addFeaturesToLayer({ layerName: LVA_LAYER, features: feats });
      lvaState.sig = sig;
    } catch (e) {
      // try again on the next poll
    }
  }


  // ---------------------------------------------------------------------
  // External maps bar (v0.63.0). Paul: icons for OSM and other maps "fix
  // deasupra lui Google" at the bottom right, even when the window is
  // resized - replaces the private userscript "WME Open in External Maps"
  // (Honkson 0.0.7: a dropdown next to the Google logo with OpenStreetMap,
  // Yandex, HERE WeGo and Mapillary).
  // The bar is a child of WME's `.wz-map-ol-control-google-map-permalink`
  // (absolute, bottom/right 20px in the map footer) placed at
  // `bottom: 100%`, so it follows the logo by itself on any resize. Checked
  // live (WME v2.382): the zoom "-" button ends 30px above the logo, so a
  // row of 22px icons fits between them. Links are built from the SDK map
  // centre / zoom when the pointer reaches an icon and on click (middle
  // click / "open in new tab" use the same href).
  // WME styles every `a` in that container as the logo (width 74px), so
  // the icons set width:auto / flex:none; the Google-traffic click handler
  // ignores them (their host is not google.*).
  // v0.63.1 (Paul: logos instead of text, dark background): each service
  // has an inline SVG logo drawn on a dark tile. OSM, HERE and Mapillary
  // paths come from Simple Icons 16.38.1 (CC0), in their brand colours;
  // Simple Icons has no Yandex Maps logo, so Yandex uses the current Yandex
  // mark (white "Я" on a red circle). Built with createElementNS only.
  // ---------------------------------------------------------------------
  const EM_BAR_ID = 'wme-ro-tools-ext-maps';
  const EM_POLL_MS = 1000;
  const EM_SERVICES = [
    {
      key: 'osm',
      name: 'OpenStreetMap',
      logo: [{ tag: 'path', fill: '#7ebc6f', d: 'M2.672 23.969c-.352-.089-.534-.234-1.471-1.168C.085 21.688.014 21.579.018 20.999c0-.645-.196-.414 3.368-3.986 3.6-3.608 3.415-3.451 4.064-3.449.302 0 .378.016.62.14l.277.14 1.744-1.744-.218-.343c-.425-.662-.825-1.629-1.006-2.429a7.657 7.657 0 0 1 1.479-6.44c2.49-3.12 6.959-3.812 10.26-1.588 1.812 1.218 2.99 3.099 3.328 5.314.07.467.07 1.579 0 2.074a7.554 7.554 0 0 1-2.205 4.402 6.712 6.712 0 0 1-1.943 1.401c-.959.483-1.775.71-2.881.803-1.573.131-3.32-.305-4.656-1.163l-.343-.218-1.744 1.744.14.28c.125.241.14.316.14.617.003.651.156.467-3.426 4.049-2.761 2.756-3.186 3.164-3.398 3.261-.271.125-.69.171-.945.106zM17.485 13.95a6.425 6.425 0 0 0 4.603-3.51c1.391-2.899.455-6.306-2.227-8.108-.638-.43-1.529-.794-2.367-.962-.581-.117-1.809-.104-2.414.025a6.593 6.593 0 0 0-2.452 1.064c-.444.315-1.177 1.048-1.487 1.487a6.384 6.384 0 0 0 .38 7.907 6.406 6.406 0 0 0 3.901 2.136c.509.078 1.542.058 2.065-.037zm-3.738 7.376a80.97 80.97 0 0 1-2.196-.651c-.025-.028 1.207-4.396 1.257-4.449.023-.026 4.242 1.152 4.414 1.236.062.026-.003.288-.525 2.102a398.513 398.513 0 0 0-.635 2.236c-.025.087-.069.156-.097.156-.028-.003-1.028-.287-2.219-.631zm2.912.524c0-.053 1.227-4.333 1.246-4.347.047-.034 4.324-1.23 4.341-1.211.019.019-1.199 4.337-1.23 4.36-.02.019-4.126 1.191-4.259 1.218-.054.011-.098 0-.098-.019zm-7.105-1.911c.846-.852 1.599-1.627 1.674-1.728.171-.218.405-.732.472-1.015.026-.118.053-.352.058-.522l.011-.307.182-.051c.103-.028.193-.044.202-.034.023.025-1.207 4.321-1.246 4.36-.02.016-.677.213-1.464.436l-1.425.405 1.537-1.542zm8.289-3.06a1.371 1.371 0 0 1-.059-.187l-.044-.156.156-.028c1.339-.227 2.776-.856 3.908-1.713.16-.125.252-.171.265-.134.054.165.272.95.265.959-.034.034-4.48 1.282-4.492 1.261zm-15.083-1.3c-.05-.039-1.179-3.866-1.264-4.29-.016-.084.146-.044 2.174.536 2.121.604 2.192.629 2.222.74.028.098.011.129-.125.223-.084.059-.769.724-1.523 1.479a63.877 63.877 0 0 1-1.39 1.367c-.016 0-.056-.025-.093-.054zm.821-4.378c-1.188-.343-2.164-.623-2.167-.626-.016-.012 1.261-4.433 1.285-4.46.022-.022 4.422 1.211 4.469 1.252.009.009-.269 1.017-.618 2.239-.576 2.02-.643 2.224-.723 2.22-.05-.003-1.059-.285-2.247-.626zm2.959.538c.012-.031.212-.723.444-1.534l.42-1.476.056.321c.093.556.265 1.188.464 1.741.106.296.187.539.181.545-.008.006-.332.101-.719.212-.389.109-.741.21-.786.224-.058.016-.075.006-.059-.034zM4.905 6.112c-1.187-.339-2.167-.635-2.18-.654-.04-.062-1.246-4.321-1.23-4.338.026-.025 4.31 1.204 4.351 1.246.047.051 1.28 4.379 1.246 4.376L4.91 6.113zm2.148-1.713l-.519-1.806-.078-.28 1.693-.483c.934-.265 1.724-.495 1.76-.508.034-.016-.083.14-.26.336A8.729 8.729 0 0 0 7.69 5.23a4.348 4.348 0 0 0-.132.561c0 .293-.115-.025-.505-1.39z' }],
      maxZ: 19,
      url: (lat, lon, z) => `https://www.openstreetmap.org/#map=${z}/${lat}/${lon}`,
    },
    {
      key: 'yandex',
      name: 'Yandex Maps',
      logo: [
        { tag: 'circle', fill: '#fc3f1d', cx: 12, cy: 12, r: 12 },
        { tag: 'text', fill: '#fff', x: 12.4, y: 17.6, text: 'Я' },
      ],
      maxZ: 21,
      url: (lat, lon, z) => `https://yandex.com/maps/?ll=${lon}%2C${lat}&z=${z}`,
    },
    {
      key: 'here',
      name: 'HERE WeGo',
      logo: [{ tag: 'path', fill: '#00afaa', d: 'M19.29 1.007c-.697.036-1.367.384-2.008 1.036-.97.987-1.104 2.206-.679 3.316l-1.091-1.312c-.106.041-.306.203-.506.406-.572.596-.705 1.516-.558 2.125l-.734-.635-1.45 1.475 1.996 2.03c-1.583-1.326-3.007-1.259-4.323.082-1.331 1.353-1.252 3.006-.147 4.385l-.186-.189c-1.184-1.205-2.328-1.463-3.46-.298-.666.663-.772 1.314-.706 1.897l-2.794-2.83-1.625 1.651 5.372 5.48H0l3.312 3.37 3.282-3.34h3.128l-2.275-2.314c-.798-.8-1.039-1.354-.547-1.855.36-.379.773-.367 1.278.148l2.741 2.803 1.65-1.679-2.049-2.084c1.623 1.368 3.393 1.03 4.738-.351.706-.704 1.09-1.355 1.278-1.801l-1.452-.825a6.544 6.544 0 0 1-.878 1.218c-.799.812-1.543.812-2.048.392l2.94-2.992L17 12.25l1.65-1.678-1.782-1.815c-1.45-1.476-1.025-2.26-.691-2.599.212-.217.425-.378.572-.46a4.183 4.183 0 0 0 .797 1.096c1.728 1.774 3.62 1.53 5.07.042.865-.88 1.279-1.692 1.384-2.099l-1.424-.799a5.902 5.902 0 0 1-1.023 1.489c-.786.812-1.532.813-2.037.394l2.97-3.007-.374-.379C21.13 1.43 20.188.961 19.291 1.007zm-.055 1.918c.273-.002.558.113.838.35l-1.596 1.623c-.452-.527-.465-1.136 0-1.623.226-.23.485-.349.758-.35zm-7.357 7.486c.275-.002.564.113.85.35l-1.61 1.626c-.452-.528-.466-1.151 0-1.626.227-.23.486-.349.76-.35z' }],
      maxZ: 20,
      url: (lat, lon, z) => `https://wego.here.com/?map=${lat},${lon},${z},normal`,
    },
    {
      key: 'mapillary',
      name: 'Mapillary',
      logo: [{ tag: 'path', fill: '#05cb63', d: 'M.362 11.812c-.564-.305-.46-1.099.25-1.302.602-.17 5.495-1.81 6.975-2.308a.897.897 0 0 0 .565-.558L10.528.671C10.75.02 11.555.017 11.884.65c.117.224 4.546 8.25 4.7 8.591.154.341.055.718-.295.935-.35.218-.918.544-1.117.667-.36.223-.704.068-.869-.277-.163-.346-1.427-2.577-1.942-3.525-.258-.472-1.033-.654-1.295.111-.187.553-.627 1.842-.857 2.514a.93.93 0 0 1-.567.564l-2.582.855c-.509.168-.756.948-.069 1.277.144.07 3.24 1.73 3.56 1.882.32.152.497.59.31.9-.255.425-.582.962-.7 1.138a.728.728 0 0 1-.948.224c-.34-.179-8.651-4.584-8.853-4.692zm22.528 11.91c-.334-.18-10.918-5.78-11.355-6.003-.436-.222-.542-.606-.308-1.021.118-.211.376-.633.586-.972.288-.467.709-.468.946-.33.238.138 3.598 1.906 3.816 2.025.512.284 1.27-.363.93-.93-.163-.27-1.579-2.853-2.03-3.705-.203-.387-.147-.736.31-.968a17.5 17.5 0 0 0 .98-.568c.357-.216.834-.052 1.028.27.193.325 5.926 10.887 6.109 11.215.362.651-.343 1.348-1.011.988' }],
      maxZ: 21,
      url: (lat, lon, z) => `https://www.mapillary.com/app/?lat=${lat}&lng=${lon}&z=${z}`,
    },
  ];

  function emUrl(svc) {
    let c;
    let z;
    try {
      c = sdk.Map.getMapCenter();
      z = Math.round(sdk.Map.getZoomLevel());
    } catch (e) {
      return null;
    }
    if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lon)) return null;
    if (!Number.isFinite(z)) z = 17;
    z = Math.min(svc.maxZ, Math.max(3, z));
    return svc.url(c.lat.toFixed(6), c.lon.toFixed(6), z);
  }

  const EM_SVG_NS = 'http://www.w3.org/2000/svg';

  function emLogo(svc) {
    const svg = document.createElementNS(EM_SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'display:block; flex:none; pointer-events:none;';
    svc.logo.forEach((part) => {
      const el = document.createElementNS(EM_SVG_NS, part.tag);
      el.setAttribute('fill', part.fill);
      if (part.tag === 'path') {
        el.setAttribute('d', part.d);
      } else if (part.tag === 'circle') {
        el.setAttribute('cx', String(part.cx));
        el.setAttribute('cy', String(part.cy));
        el.setAttribute('r', String(part.r));
      } else if (part.tag === 'text') {
        el.setAttribute('x', String(part.x));
        el.setAttribute('y', String(part.y));
        el.setAttribute('text-anchor', 'middle');
        el.setAttribute('font-family', 'Arial, Helvetica, sans-serif');
        el.setAttribute('font-size', '16');
        el.setAttribute('font-weight', '700');
        el.textContent = part.text;
      }
      svg.appendChild(el);
    });
    return svg;
  }

  function emBuild() {
    const bar = document.createElement('div');
    bar.id = EM_BAR_ID;
    bar.style.cssText = 'position:absolute; right:0; bottom:calc(100% + 4px); display:flex; gap:4px; z-index:1; pointer-events:auto;';
    EM_SERVICES.forEach((svc) => {
      const a = document.createElement('a');
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', svc.name);
      a.appendChild(emLogo(svc));
      a.title = L(`Deschide ${svc.name} la centrul hărții`, `Open ${svc.name} at the map centre`);
      a.dataset.emKey = svc.key;
      a.style.cssText = `display:flex; flex:none; align-items:center; justify-content:center; width:24px; min-width:24px; height:24px; padding:0; box-sizing:border-box; border-radius:6px; background:#202124; border:1px solid rgba(255,255,255,0.16); text-decoration:none; box-shadow:0 1px 3px rgba(0,0,0,0.45); cursor:pointer; user-select:none;`;
      const refresh = () => {
        const u = emUrl(svc);
        if (u) a.href = u;
      };
      a.addEventListener('pointerenter', refresh);
      a.addEventListener('focus', refresh);
      a.addEventListener('mousedown', refresh);
      a.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const u = emUrl(svc);
        if (!u) {
          ev.preventDefault();
          return;
        }
        a.href = u;
        if (ev.button === 0 && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
          ev.preventDefault();
          window.open(u, '_blank', 'noopener');
        }
      });
      bar.appendChild(a);
    });
    return bar;
  }

  function emPoll() {
    const existing = document.getElementById(EM_BAR_ID);
    if (!settings.externalMapsBar) {
      if (existing) existing.remove();
      return;
    }
    const host = document.querySelector('.wz-map-ol-control-google-map-permalink');
    if (!host) return;
    if (existing && existing.parentElement === host) return;
    if (existing) existing.remove();
    host.appendChild(emBuild());
  }

  // ---------------------------------------------------------------------
  // Google Maps with traffic (v0.53.1). Paul: the Google logo at the bottom
  // right of the map should open Google Maps "cu stratul de trafic activ".
  // The logo is `.wz-map-ol-control-google-map-permalink a`, href
  // `https://maps.google.com/?q=<lat>,<lon>` (kept up to date by WME).
  // `&layer=t` turns the traffic layer on (checked: Google keeps the pin and
  // opens with traffic, URL ends in `!5m1!1e1`); `&z=` keeps the WME zoom.
  // ---------------------------------------------------------------------
  let gTrafficBound = false;

  function gTrafficInit() {
    if (gTrafficBound) return;
    gTrafficBound = true;
    document.addEventListener(
      'click',
      (ev) => {
        if (!settings.googleTrafficLink || ev.button !== 0) return;
        const a = ev.target && ev.target.closest ? ev.target.closest('.wz-map-ol-control-google-map-permalink a, a[class*="google-map-permalink"]') : null;
        if (!a || !a.href) return;
        let url;
        try {
          url = new URL(a.href);
        } catch (e) {
          return;
        }
        if (!/google\./.test(url.hostname)) return;
        url.searchParams.set('layer', 't');
        try {
          const z = Math.round(sdk.Map.getZoomLevel());
          if (Number.isFinite(z)) url.searchParams.set('z', String(Math.min(21, Math.max(3, z))));
        } catch (e) {
          // keep Google's default zoom
        }
        ev.preventDefault();
        ev.stopPropagation();
        window.open(url.toString(), '_blank', 'noopener');
      },
      true
    );
  }

  // ---------------------------------------------------------------------
  // Road shield from the street name (v0.54). Paul: for a selected segment
  // whose street has no road shield, "un buton în partea de stânga sus"
  // that sets it automatically - "DC300" → Drum Comunal with the text only
  // "300"; DJ / DN → number only; A1… → Autostradă; E60… → European; DEX →
  // Drum Expres. The name code is parsed by `tiParseShieldCode` (same
  // conventions as the existing RO data: A / E / DEx keep the prefix).
  // The SDK's `Streets.updateStreet` only applies `direction` (checked in the
  // WME bundle), so the edit goes through WME's own action: the native
  // shield dialog adds `UpdateStreetRoadShield`, a plain subclass of
  // `Waze/Action/UpdateObject` (only the log description differs). Tested in
  // the sandbox: the street gets signType / signText, 1 unsaved change,
  // Undo restores it. A street is shared by every segment that carries it,
  // exactly as with the native dialog.
  // ---------------------------------------------------------------------
  const RS_POLL_MS = 600;
  const RS_BTN_ID = 'wme-ro-tools-rs-btn';
  const RS_SIGN_NAMES = {
    1050: L('Autostradă', 'Motorway'),
    1051: L('Drum European', 'European road'),
    1071: L('Drum Expres', 'Expressway'),
    1076: L('Drum Comunal', 'Communal road'),
    1078: L('Drum Județean', 'County road'),
    1079: L('Drum Național', 'National road'),
  };

  // "DC300", "DN1 - Calea X", "DJ 105B" → shield; anything else → null.
  function rsShieldFromName(name) {
    const head = String(name || '').split(/\s+[-–]\s+/)[0].trim();
    if (!head || head.length > 8) return null;
    return tiParseShieldCode(head);
  }

  // Streets (primary + alternate) of the selected segments that have no
  // shield and whose name gives one.
  function rsCandidates() {
    let sel = null;
    try {
      sel = sdk.Editing.getSelection();
    } catch (e) {
      return [];
    }
    if (!sel || sel.objectType !== 'segment' || !sel.ids || !sel.ids.length || sel.ids.length > 200) return [];
    const ids = new Set();
    for (const id of sel.ids) {
      let seg = null;
      try {
        seg = sdk.DataModel.Segments.getById({ segmentId: id });
      } catch (e) {
        seg = null;
      }
      if (!seg) continue;
      if (seg.primaryStreetId) ids.add(seg.primaryStreetId);
      for (const a of seg.alternateStreetIds || []) ids.add(a);
    }
    const out = [];
    for (const streetId of ids) {
      let st = null;
      try {
        st = sdk.DataModel.Streets.getById({ streetId });
      } catch (e) {
        st = null;
      }
      if (!st || st.isEmpty || st.signType != null) continue;
      const sh = rsShieldFromName(st.name);
      if (sh) out.push({ streetId, name: st.name, signType: sh.signType, signText: sh.signText });
    }
    return out;
  }

  function rsApply(cands) {
    const Wm = window.W && window.W.model;
    const req = window.require;
    if (!Wm || typeof req !== 'function') return 0;
    const UpdateObject = req('Waze/Action/UpdateObject');
    let n = 0;
    for (const c of cands) {
      const street = Wm.streets.getObjectById(c.streetId);
      if (!street || street.getAttribute('signType') != null) continue;
      // Like WME's UpdateStreetRoadShield: only the change-log text differs
      // (UpdateObject regenerates `_description` lazily, so override it).
      const desc = L(`Insignă de drum pentru ${c.name}: ${RS_SIGN_NAMES[c.signType]} „${c.signText}”`, `Road shield for ${c.name}: ${RS_SIGN_NAMES[c.signType]} "${c.signText}"`);
      class RsShieldAction extends UpdateObject {
        generateDescription() {
          this._description = desc;
        }
      }
      if (Wm.actionManager.add(new RsShieldAction(street, { signType: c.signType, signText: c.signText })) !== false) n++;
    }
    return n;
  }

  function rsBadge(c) {
    const b = document.createElement('span');
    b.textContent = c.signText;
    b.style.cssText = `${TI_SIGN_STYLE[c.signType] || ''} display:inline-block; padding:0 4px; font-size:11px; font-weight:700; line-height:15px; border-radius:3px; margin-left:4px;`;
    return b;
  }

  function rsPoll() {
    const old = document.getElementById(RS_BTN_ID);
    const cands = settings.roadShieldButton ? rsCandidates() : [];
    const host = cands.length ? document.querySelector('#edit-panel .address-edit-view') : null;
    if (!host) {
      if (old) old.remove();
      return;
    }
    const key = cands.map((c) => `${c.streetId}:${c.signType}:${c.signText}`).join('|');
    if (old && old.dataset.key === key && old.parentElement === host && host.firstElementChild === old) return;
    if (old) old.remove();
    const btn = document.createElement('button');
    btn.id = RS_BTN_ID;
    btn.type = 'button';
    btn.dataset.key = key;
    btn.style.cssText = 'display:inline-flex; align-items:center; flex-wrap:wrap; gap:2px; width:auto; margin:0 0 6px 0; padding:3px 10px; font-size:12px; font-weight:600; border:1px solid rgba(128,128,128,.6); border-radius:14px; background:transparent; color:inherit; cursor:pointer;';
    btn.appendChild(document.createTextNode(cands.length === 1 ? L('🛡 Setează insigna', '🛡 Set the shield') : L(`🛡 Setează insignele (${cands.length})`, `🛡 Set the shields (${cands.length})`)));
    for (const c of cands.slice(0, 4)) btn.appendChild(rsBadge(c));
    btn.title = cands.map((c) => `${c.name} → ${RS_SIGN_NAMES[c.signType]} „${c.signText}”`).join('\n') + '\n' + L('Se aplică tuturor segmentelor cu această stradă (ca la dialogul WME). Se poate anula cu Undo.', 'Applies to every segment with this street (as with the WME dialog). Can be undone with Undo.');
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      let n = 0;
      try {
        n = rsApply(rsCandidates());
      } catch (e) {
        console.warn(`${SCRIPT_NAME}: road shield`, e);
      }
      if (!n) btn.textContent = L('Insigna nu a putut fi setată.', 'The shield could not be set.');
      else btn.remove();
    });
    host.insertBefore(btn, host.firstChild);
  }

  // ---------------------------------------------------------------------
  // Road closure quick actions (v0.51). Paul: "când mă duc cu mouse hover
  // peste un drum închis [...] să apară un buton de a mă duce direct în
  // editarea drumului închis [...] butonul de editare și eventual ștergere".
  // Findings: every closure is an HTML marker in the OpenLayers markers
  // layer named 'closures' (`div.roadClosure--<hash>.map-marker`, one per
  // closure / direction, child `arrow--<hash> forward|backward`); the
  // layer's `markers[i].element` is the div and `.lonlat` its position (map
  // projection). There is no closure id on the DOM, so the closure is found
  // by position (nearest closed segment) + direction (arrow class).
  // Edit = select the segment, open the segment's "Closures" tab (2nd tab
  // of `#edit-panel wz-tabs`, clicked through its shadow-DOM label) and
  // click the matching card (WME's own edit form opens). Delete =
  // `sdk.DataModel.RoadClosures.deleteClosure` for the closures of the
  // same card (same segment, start, end, description - like WME's own
  // "Delete" on the card, usually both directions), 2-step confirm,
  // unsaved and undoable.
  // ---------------------------------------------------------------------
  const RC_POPUP_CLASS = 'wme-ro-tools-rc-popup';
  const rcState = { popup: null, el: null, hideT: null, bound: false, raf: null, dwellEl: null, dwellT: null, popupBottom: NaN };
  // v0.52.1: how long the pointer must rest on a closure symbol before the
  // popup opens.
  const RC_HOVER_DELAY_MS = 450;

  function rcLayer() {
    try {
      return window.W.map.getOLMap().layers.find((l) => l.name === 'closures' && l.markers) || null;
    } catch (e) {
      return null;
    }
  }

  // Closure marker div -> the closures of its card ([] if not found).
  function rcClosuresForMarker(el) {
    const layer = rcLayer();
    if (!layer) return [];
    const mk = layer.markers.find((m) => m.element === el || (m.icon && m.icon.imageDiv === el));
    if (!mk || !mk.lonlat) return [];
    let lon;
    let lat;
    try {
      const om = window.W.map.getOLMap();
      const ll = new window.OpenLayers.LonLat(mk.lonlat.lon, mk.lonlat.lat).transform(om.getProjectionObject(), 'EPSG:4326');
      lon = ll.lon;
      lat = ll.lat;
    } catch (e) {
      return [];
    }
    const arrow = el.querySelector('[class*="arrow--"]');
    const dir = arrow ? (/\bforward\b/.test(arrow.className) ? true : /\bbackward\b/.test(arrow.className) ? false : null) : null;
    const all = rcAllClosures();
    // Marker status class (statusActive / statusFinished / …) - used to
    // tell apart several closures on the same segment and direction.
    const mStatus = (/status([A-Z][a-zA-Z]+)--/.exec(String(el.className)) || [])[1] || '';
    // Nearest closed segment to the marker (distance in metres, local
    // equirectangular approximation - enough at this scale).
    const kx = 111320 * Math.cos((lat * Math.PI) / 180);
    const ky = 110540;
    const distTo = (coords) => {
      let best = Infinity;
      for (let i = 1; i < coords.length; i++) {
        const ax = (coords[i - 1][0] - lon) * kx;
        const ay = (coords[i - 1][1] - lat) * ky;
        const bx = (coords[i][0] - lon) * kx;
        const by = (coords[i][1] - lat) * ky;
        const dx = bx - ax;
        const dy = by - ay;
        const l2 = dx * dx + dy * dy;
        const t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
        best = Math.min(best, Math.hypot(ax + dx * t, ay + dy * t));
      }
      return best;
    };
    const bySeg = new Map();
    all.forEach((c) => {
      if (!bySeg.has(c.segmentId)) bySeg.set(c.segmentId, []);
      bySeg.get(c.segmentId).push(c);
    });
    let bestSeg = null;
    let bestD = Infinity;
    bySeg.forEach((list, segId) => {
      let seg = null;
      try {
        seg = sdk.DataModel.Segments.getById({ segmentId: segId });
      } catch (e) {
        seg = null;
      }
      const c = seg && seg.geometry && seg.geometry.coordinates;
      if (!c || c.length < 2) return;
      const d = distTo(c);
      if (d < bestD) {
        bestD = d;
        bestSeg = segId;
      }
    });
    if (bestSeg === null || bestD > 60) return [];
    const list = bySeg.get(bestSeg);
    const sameDir = list.filter((c) => dir === null || c.isForward === dir);
    const statusOk = (c) => {
      const st = String(c.status || '').toUpperCase();
      if (/^Active$/i.test(mStatus)) return st === 'ACTIVE';
      if (/^Finished/i.test(mStatus)) return /FINISH/.test(st);
      return !!mStatus && st !== 'ACTIVE' && !/FINISH/.test(st);
    };
    const main = sameDir.find(statusOk) || sameDir[0] || list[0];
    // Same card = same segment + start + end + description.
    return list.filter((c) => c.startDate === main.startDate && c.endDate === main.endDate && (c.description || '') === (main.description || ''));
  }

  // All loaded segment closures, normalised. v0.51.1: `sdk.DataModel.
  // RoadClosures.getAll()` (and getById) THROWS when a closure has
  // `attributions: null` (finished closures of other users - "Cannot read
  // properties of null (reading 'map')" inside the SDK), which broke the
  // popup for the whole area. v0.51.2: read W.model.roadClosures directly
  // (it also has what the SDK object lacks: `permanent` = "Disable traffic
  // detection", `fromNodeClosed`, numeric createdBy / updatedBy); the SDK
  // is only a fallback.
  function rcAllClosures() {
    let objs = null;
    try {
      objs = window.W.model.roadClosures.getObjectArray();
    } catch (e) {
      objs = null;
    }
    if (objs) {
      return objs
        .map((o) => {
          const a = o.attributes || {};
          if (a.closureType && a.closureType !== 'SEGMENT') return null;
          return {
            id: o.getID ? o.getID() : a.id,
            segmentId: a.segID,
            isForward: !!a.forward,
            startDate: a.startDate,
            endDate: a.endDate,
            description: a.reason || '',
            eventId: a.eventId || '',
            status: a.closureStatus || '',
            // v0.51.3: when the current status started (last entry of the
            // status history), e.g. the moment it was ended early.
            statusSince: (() => {
              const h = Array.isArray(a.closureStatusHistory) ? a.closureStatusHistory : [];
              const last = h.length ? h[h.length - 1] : null;
              return last && last.changeDate ? last.changeDate : '';
            })(),
            permanent: !!a.permanent,
            fromNodeClosed: !!a.fromNodeClosed,
            createdBy: a.createdBy,
            createdOn: a.createdOn,
            updatedBy: a.updatedBy,
            updatedOn: a.updatedOn,
          };
        })
        .filter((c) => c && c.segmentId != null);
    }
    try {
      return (sdk.DataModel.RoadClosures.getAll() || []).map((c) => ({
        ...c,
        eventId: c.eventId || '',
        permanent: !!c.isPermanent,
        fromNodeClosed: null,
        createdBy: c.modificationData && c.modificationData.createdBy,
        createdOn: c.modificationData && c.modificationData.createdOn,
        updatedBy: c.modificationData && c.modificationData.updatedBy,
        updatedOn: c.modificationData && c.modificationData.updatedOn,
      }));
    } catch (e) {
      return [];
    }
  }

  // User id (W.model) or name (SDK) -> "name(level)".
  function rcUser(u) {
    if (u === null || u === undefined || u === '') return '';
    if (typeof u === 'string' && !/^\d+$/.test(u)) return u;
    try {
      const o = window.W.model.users.getObjectById(Number(u));
      const a = o && o.attributes;
      if (a && a.userName) return Number.isFinite(a.rank) ? `${a.userName}(${a.rank + 1})` : a.userName;
    } catch (e) {
      // unknown user
    }
    return `#${u}`;
  }

  // ms timestamp -> "Mie 11-11-2026, 22:09" (as in the WME closure form).
  function rcFmtTs(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    const days = LANG === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['Dum', 'Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm'];
    return `${days[d.getDay()]} ${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  // Closure duration "5 z 18 h" / "45 min".
  function rcDuration(c) {
    const parse = (x) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(x || ''));
      return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime() : NaN;
    };
    const ms = parse(c.endDate) - parse(c.startDate);
    if (!Number.isFinite(ms) || ms <= 0) return '';
    const min = Math.round(ms / 60000);
    const dd = Math.floor(min / 1440);
    const hh = Math.floor((min % 1440) / 60);
    const mm = min % 60;
    const parts = [];
    if (dd) parts.push(`${dd} ${L('z', 'd')}`);
    if (hh) parts.push(`${hh} h`);
    if (!dd && mm) parts.push(`${mm} min`);
    return parts.join(' ');
  }

  // The node a closure starts from (A for A→B, B for B→A) and its name as
  // WME shows it in "Closed nodes": the street names of the OTHER segments
  // at that node (e.g. "A6").
  function rcStartNode(c) {
    let seg = null;
    try {
      seg = sdk.DataModel.Segments.getById({ segmentId: c.segmentId });
    } catch (e) {
      seg = null;
    }
    if (!seg) return null;
    const letter = c.isForward ? 'A' : 'B';
    const nodeId = c.isForward ? seg.fromNodeId : seg.toNodeId;
    const names = new Set();
    try {
      const node = sdk.DataModel.Nodes.getById({ nodeId });
      (node && node.connectedSegmentIds ? node.connectedSegmentIds : []).forEach((sid) => {
        if (sid === c.segmentId) return;
        try {
          const o = sdk.DataModel.Segments.getById({ segmentId: sid });
          const st = o && o.primaryStreetId ? sdk.DataModel.Streets.getById({ streetId: o.primaryStreetId }) : null;
          if (st && st.name) names.add(st.name);
        } catch (e) {
          // skip
        }
      });
    } catch (e) {
      // no node data
    }
    return { letter, nodeId, name: [...names].join(' / ') };
  }

  // "2026-08-28 19:26" -> "28-08-2026 19:26" (as on the WME card).
  function rcFmtDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(String(s || ''));
    return m ? `${m[3]}-${m[2]}-${m[1]}${m[4] ? ` ${m[4]}` : ''}` : String(s || '');
  }

  function rcSleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  // v0.60.0 - where an action applies (Paul: "doar închiderea de pe
  // segmentul selectat sau de pe toate segmentele unde există aceeași
  // închidere" + "doar de pe strada respectivă" + the whole event).
  // Confirmed live (CONTEXT.md, 2026-11-25): closures put on several
  // segments at once share reason / start / end (and `eventId` when they
  // belong to an event, `W.model.eventsForClosures` has its name); WME
  // groups them the same way in the "Closures" tab of a multi-selection,
  // and the grouped card's form holds all their ids. Only the loaded
  // closures (the area on screen) can be found.
  function rcStreetName(segId) {
    try {
      const o = sdk.DataModel.Segments.getById({ segmentId: segId });
      const st = o && o.primaryStreetId ? sdk.DataModel.Streets.getById({ streetId: o.primaryStreetId }) : null;
      return st && st.name ? st.name : '';
    } catch (e) {
      return '';
    }
  }

  function rcEventName(eventId) {
    try {
      const m = window.W.model.eventsForClosures;
      const o = m && (m.getObjectById ? m.getObjectById(eventId) : m.objects && m.objects[eventId]);
      const names = (o && o.attributes && o.attributes.names) || [];
      const pick = names.find((n) => n.locale === LANG) || names.find((n) => n.locale === 'ro') || names[0];
      return pick && pick.value ? String(pick.value) : '';
    } catch (e) {
      return '';
    }
  }

  const rcStatusBucket = (c) => {
    const st = String(c.status || '').toUpperCase();
    return /FINISH/.test(st) ? 'F' : st === 'ACTIVE' ? 'A' : 'S';
  };
  const rcSameKey = (c) => [c.eventId || '', c.description || '', c.startDate, c.endDate, c.permanent ? 1 : 0, rcStatusBucket(c)].join('\u0001');
  const rcSegCount = (list) => new Set(list.map((x) => x.segmentId)).size;

  // [{ id, list, label, title }] - 'seg' first; a scope with exactly the
  // same closures as an earlier one is left out (e.g. a street that has
  // the whole closure).
  function rcScopes(closures) {
    const c = closures[0];
    // Closures can point at segments that are not loaded (edge of the
    // area): those can't be selected (setSelection throws), so they are
    // left out.
    const loaded = new Map();
    const isLoaded = (segId) => {
      if (!loaded.has(segId)) {
        let o = null;
        try {
          o = sdk.DataModel.Segments.getById({ segmentId: segId });
        } catch (e) {
          o = null;
        }
        loaded.set(segId, !!o);
      }
      return loaded.get(segId);
    };
    const all = rcAllClosures().filter((x) => isLoaded(x.segmentId));
    const key = rcSameKey(c);
    const same = all.filter((x) => rcSameKey(x) === key);
    closures.forEach((x) => {
      if (!same.some((y) => y.id === x.id)) same.push(x);
    });
    const names = new Map();
    const nameOf = (segId) => {
      if (!names.has(segId)) names.set(segId, rcStreetName(segId));
      return names.get(segId);
    };
    const street = nameOf(c.segmentId);
    const streetsOf = (list) => [...new Set(list.map((x) => nameOf(x.segmentId) || L('fără nume', 'no name')))];
    const segTxt = (n) => (n === 1 ? '1 segment' : L(`${n} segmente`, `${n} segments`));
    const opts = [];
    const add = (id, list, label, title) => {
      if (!list.length) return;
      const sig = list
        .map((x) => String(x.id))
        .sort()
        .join(',');
      if (opts.some((o) => o.sig === sig)) return;
      opts.push({ id, list, sig, label, title });
    };
    add('seg', closures, L('Doar segmentul acesta', 'This segment only'), '');
    if (street) {
      const onStreet = same.filter((x) => nameOf(x.segmentId) === street);
      add('street', onStreet, L(`Pe toată ${street} (${segTxt(rcSegCount(onStreet))})`, `All of ${street} (${segTxt(rcSegCount(onStreet))})`), L('Aceeași închidere, doar pe segmentele cu același nume de stradă.', 'The same closure, only on the segments with the same street name.'));
    }
    const sts = streetsOf(same);
    add(
      'same',
      same,
      L(`Toate cu aceeași închidere (${segTxt(rcSegCount(same))}${sts.length > 1 ? `, ${sts.length} străzi` : ''})`, `All with the same closure (${segTxt(rcSegCount(same))}${sts.length > 1 ? `, ${sts.length} streets` : ''})`),
      `${L('Aceeași descriere, același interval', 'Same description, same period')}${c.eventId ? L(' și același eveniment', ' and the same event') : ''}: ${sts.join(', ')}`
    );
    if (c.eventId) {
      const bucket = rcStatusBucket(c);
      const ev = all.filter((x) => x.eventId === c.eventId && rcStatusBucket(x) === bucket);
      const evName = rcEventName(c.eventId);
      const evSts = streetsOf(ev);
      add(
        'event',
        ev,
        L(`Tot evenimentul${evName ? ` „${evName}”` : ''} (${segTxt(rcSegCount(ev))})`, `The whole event${evName ? ` "${evName}"` : ''} (${segTxt(rcSegCount(ev))})`),
        `${L('Toate închiderile evenimentului încărcate pe hartă, chiar cu descriere sau interval diferit', 'All the loaded closures of the event, even with a different description or period')}: ${evSts.join(', ')}`
      );
    }
    return opts;
  }

  // Select the segments and open their "Closures" tab. The panel is
  // re-rendered after the selection (and WME may switch back to "General"
  // a moment later), so the 2nd tab is clicked until it has stayed active
  // for two checks in a row.
  async function rcOpenClosuresTab(ids) {
    try {
      sdk.Editing.setSelection({ selection: { objectType: 'segment', ids } });
    } catch (e) {
      phShowToast(L('Segmentul închis nu a putut fi selectat.', 'The closed segment could not be selected.'), true);
      return false;
    }
    let stable = 0;
    for (let i = 0; i < 40 && stable < 2; i++) {
      await rcSleep(150);
      const tabs = document.querySelector('#edit-panel wz-tabs');
      if (!tabs || !tabs.children[1]) {
        stable = 0;
        continue;
      }
      if (tabs.children[1].hasAttribute('is-active')) {
        stable++;
        continue;
      }
      stable = 0;
      const labels = tabs.shadowRoot ? tabs.shadowRoot.querySelectorAll('.wz-tab-label') : null;
      if (labels && labels.length >= 2) labels[1].click();
    }
    if (stable < 2) {
      phShowToast(L('Tabul „Drumuri închise” nu s-a deschis - încearcă din nou.', 'The "Closures" tab did not open - try again.'), true);
      return false;
    }
    return true;
  }

  // Several segments: the WME cards (of the multi-selection) that hold
  // these closures - one card when WME groups them all, several when
  // their periods or direction patterns differ. null = tab not opened.
  async function rcOpenGroupCards(list) {
    const ids = [...new Set(list.map((x) => x.segmentId))];
    if (!(await rcOpenClosuresTab(ids))) return null;
    const pairs = [...new Set(list.map((x) => `${rcFmtDate(x.startDate)}\u0001${rcFmtDate(x.endDate)}`))].map((p) => p.split('\u0001'));
    const descs = [...new Set(list.map((x) => x.description || ''))];
    for (let i = 0; i < 20; i++) {
      const cards = [...document.querySelectorAll('#edit-panel wz-card[class*="closureCard"]')];
      if (cards.length) {
        return cards.filter((k) => {
          const t = k.innerText;
          return pairs.some((w) => w.every((x) => t.includes(x))) && descs.some((d) => !d || t.includes(d));
        });
      }
      await rcSleep(150);
    }
    return [];
  }

  // Select the segment, open its "Closures" tab and return the card of
  // these closures (or null). The panel is re-rendered after the selection
  // (and WME may switch back to "General" a moment later), so the 2nd tab
  // is clicked until it has stayed active for two checks in a row.
  async function rcOpenCard(c) {
    if (!(await rcOpenClosuresTab([c.segmentId]))) return null;
    const want = [rcFmtDate(c.startDate), rcFmtDate(c.endDate)];
    for (let i = 0; i < 20; i++) {
      const cards = [...document.querySelectorAll('#edit-panel wz-card[class*="closureCard"]')];
      if (cards.length) return cards.find((k) => want.every((w) => k.innerText.includes(w))) || (cards.length === 1 ? cards[0] : null);
      await rcSleep(150);
    }
    return null;
  }

  // kind: 'edit' (click the card = WME's edit form), 'duplicate',
  // 'repeat' or 'delete' (WME's own items of the card's ⋮ menu -
  // "Duplicat", "Repetă ziua următoare", "Șterge"; matched by text RO / EN,
  // else by position - never by position for "Șterge").
  // v0.63.2 (Paul: a deleted closure showed up as an unsaved change
  // "Acțiune"): delete used `sdk.DataModel.RoadClosures.deleteClosure`,
  // which queues a normal action until Save. WME's own Delete (checked in
  // the v2.382 bundle: `onDelete` -> window.confirm -> the delete action
  // run on the data model and `W.controller.save({ actions: [it] })`,
  // outside the action manager) saves just that closure at once. The
  // button now clicks WME's own "Șterge" item, so WME confirms and saves it
  // exactly as in the closures tab; the script never saves by itself.
  // `scope` (v0.60.0): the closures chosen in the "where" question; on
  // several segments the action runs on WME's grouped card of the
  // multi-selection (its form edits / duplicates all of them).
  async function rcCardAction(closures, kind, scope) {
    rcHide();
    const list = scope && scope.length ? scope : closures;
    const segN = rcSegCount(list);
    let card;
    let reopen;
    if (segN > 1) {
      const cards = await rcOpenGroupCards(list);
      if (!cards) return;
      if (cards.length !== 1) {
        // WME splits them by direction pattern (both / A→B / B→A) or period:
        // the matching cards are outlined so they can be done one by one.
        cards.forEach((k) => {
          k.style.outline = `2px solid ${IC_ACCENT}`;
          k.style.outlineOffset = '1px';
        });
        phShowToast(
          cards.length
            ? L(`WME arată aceste închideri în ${cards.length} fișe (sensuri sau intervale diferite), marcate cu albastru în tabul „Drumuri închise”: am selectat cele ${segN} segmente, ia fișele pe rând.`, `WME shows these closures in ${cards.length} cards (different directions or periods), outlined in blue in the "Closures" tab: the ${segN} segments are selected, do the cards one by one.`)
            : L(`Nu am găsit fișa comună a închiderilor. Am selectat cele ${segN} segmente - alege fișa din tabul „Drumuri închise”.`, `The shared card of the closures was not found. The ${segN} segments are selected - pick the card in the "Closures" tab.`),
          !cards.length
        );
        return;
      }
      card = cards[0];
      reopen = async () => {
        const again = await rcOpenGroupCards(list);
        return again && again.length === 1 ? again[0] : null;
      };
    } else {
      card = await rcOpenCard(list[0]);
      reopen = () => rcOpenCard(list[0]);
    }
    if (!card) return;
    if (kind === 'edit') {
      card.click();
      // Form not open (e.g. the card was re-rendered) - one more try.
      await rcSleep(500);
      if (!document.querySelector('#edit-panel #closure_reason')) {
        const again = await reopen();
        if (again) again.click();
      }
      return;
    }
    const items = [...card.querySelectorAll('wz-menu-item')];
    let item;
    if (kind === 'delete') {
      let want = '';
      try {
        want = String(window.I18n.t('closures.delete') || '').trim().toLowerCase();
      } catch (e) {
        want = '';
      }
      item = items.find((m) => {
        const t = (m.textContent || '').trim().toLowerCase();
        return (want && t === want) || /^(șterge|sterge|delete)$/.test(t);
      });
      if (!item) {
        phShowToast(L('Nu am găsit „Șterge” în meniul închiderii - șterge-o din tabul „Drumuri închise”.', '"Delete" was not found in the closure menu - delete it from the "Closures" tab.'), true);
        return;
      }
      item.click();
      return;
    }
    const re = kind === 'duplicate' ? /dupli/i : /repet|repeat|next day|ziua/i;
    item = items.find((m) => re.test(m.textContent || ''));
    if (!item && kind === 'duplicate') item = items.length >= 4 ? items[2] : items[items.length - 1];
    if (!item && kind === 'repeat' && items.length >= 4) item = items[3];
    if (!item) {
      phShowToast(L('WME nu oferă această acțiune pentru închidere.', 'WME does not offer this action for the closure.'), true);
      return;
    }
    item.click();
    if (kind === 'duplicate') await rcDuplicateDates(list[0]);
  }

  // v0.52.1 - Duplicate starting NOW (Paul: start = the moment of the
  // click; end = the same end time, the same number of days after the
  // start day as in the original - "until 23:59 today", "until 16:00
  // tomorrow" -, never in the past). WME's own Duplicate copies the old
  // dates; the form's date fields are jQuery `daterangepicker`s on the
  // `wz-text-input`s (#closure_startDate / #closure_endDate, DD.MM.YYYY)
  // and the times are bootstrap `timepicker`s (the next
  // `wz-text-input.timePickerInput--*`). They are set like a user would:
  // `setStartDate` + `apply.daterangepicker`, `timepicker.setTime`
  // (fires `changeTime`). If the end would already be past, it moves by
  // whole days until it is in the future. Nothing is saved - the form stays
  // open for review (WME saves it on its own Save).
  function rcParseDate(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(str || ''));
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
  }

  function rcDuplicateTimes(c, now) {
    const s0 = rcParseDate(c.startDate);
    const e0 = rcParseDate(c.endDate);
    if (!s0 || !e0) return null;
    const dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const dayDiff = Math.round((dayOf(e0) - dayOf(s0)) / 86400000);
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayDiff, e0.getHours(), e0.getMinutes());
    while (end.getTime() <= start.getTime()) end.setDate(end.getDate() + 1);
    return { start, end };
  }

  async function rcDuplicateDates(c) {
    const $ = window.jQuery;
    const times = rcDuplicateTimes(c, new Date());
    if (!$ || !times) return;
    let form = null;
    for (let i = 0; i < 20 && !form; i++) {
      await rcSleep(150);
      const sd = document.querySelector('#edit-panel #closure_startDate');
      const ed = document.querySelector('#edit-panel #closure_endDate');
      // A new (duplicate) form: no "Created" info / ids yet.
      if (sd && ed && $(sd).data('daterangepicker') && $(ed).data('daterangepicker')) form = { sd, ed };
    }
    if (!form) return;
    const p2 = (n) => String(n).padStart(2, '0');
    const dStr = (d) => `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`;
    const tStr = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
    // The time input that belongs to a date input (next timePicker after it).
    const timeFor = (dateEl) => {
      const all = [...document.querySelectorAll('#edit-panel wz-text-input[class*="timePickerInput"]')];
      return all.find((t) => dateEl.compareDocumentPosition(t) & 4 /* FOLLOWING */) || null;
    };
    const setDate = (el, d) => {
      const drp = $(el).data('daterangepicker');
      drp.setStartDate(dStr(d));
      drp.setEndDate(dStr(d));
      $(el).trigger('apply.daterangepicker', [drp]);
    };
    const setTime = (el, d) => {
      const tp = el && $(el).data('timepicker');
      if (tp) tp.setTime(tStr(d));
    };
    try {
      setDate(form.sd, times.start);
      setTime(timeFor(form.sd), times.start);
      setDate(form.ed, times.end);
      setTime(timeFor(form.ed), times.end);
      phShowToast(L(`Duplicat: ${dStr(times.start)} ${tStr(times.start)} → ${dStr(times.end)} ${tStr(times.end)}. Verifică și apasă Salvează în formular.`, `Duplicate: ${dStr(times.start)} ${tStr(times.start)} → ${dStr(times.end)} ${tStr(times.end)}. Check it and press Save in the form.`));
    } catch (e) {
      console.warn(`${SCRIPT_NAME}: datele duplicatului nu au putut fi setate.`, e);
      phShowToast(L('Nu am putut seta datele duplicatului - setează-le manual.', 'Could not set the duplicate dates - set them by hand.'), true);
    }
  }

  function rcHide() {
    clearTimeout(rcState.hideT);
    rcState.hideT = null;
    if (rcState.popup) rcState.popup.remove();
    rcState.popup = null;
    rcState.el = null;
  }

  function rcScheduleHide() {
    clearTimeout(rcState.hideT);
    rcState.hideT = setTimeout(rcHide, 350);
  }

  function rcShow(el) {
    if (rcState.el === el && rcState.popup) {
      clearTimeout(rcState.hideT);
      rcState.hideT = null;
      return;
    }
    const closures = rcClosuresForMarker(el);
    if (!closures.length) return;
    rcHide();
    const c = closures[0];
    const st = String(c.status || '').toUpperCase();
    const finished = /FINISH/.test(st);
    const active = st === 'ACTIVE';
    const pc = finished ? '#8a8f98' : active ? '#e5484d' : '#f0a020';
    // v0.51.3: same wording as the WME closure card (FINISHED_EARLY_* =
    // "Încheiate mai devreme", e.g. deleted before its end).
    const early = /FINISH\w*EARLY|EARLY\w*FINISH/.test(st);
    const statusText = early ? L('Încheiată mai devreme', 'Finished early') : finished ? L('Încheiată', 'Finished') : active ? L('Activă', 'Active') : /NOT_STARTED|SCHEDULED/.test(st) ? L('Neîncepută', 'Not started') : st ? st.toLowerCase().replace(/_/g, ' ') : L('Programată', 'Scheduled');
    const card = icCard({
      width: 340,
      interactive: true,
      className: RC_POPUP_CLASS,
      accent: pc,
      tint: active ? pc : '',
      title: L('⛔ Drum închis', '⛔ Road closure'),
      chips: [{ text: statusText, color: pc, dark: !finished && !active }],
    });
    const box = card.box;
    box.addEventListener('mouseenter', () => {
      clearTimeout(rcState.hideT);
      rcState.hideT = null;
    });
    box.addEventListener('mouseleave', rcScheduleHide);
    ['mousedown', 'mouseup', 'click', 'dblclick'].forEach((n) => box.addEventListener(n, (ev) => ev.stopPropagation()));

    card.row('📝', L('Descriere', 'Description'), c.description || L('fără descriere', 'no description'), !c.description);
    const dur = rcDuration(c);
    card.row('🕒', L('Interval', 'Period'), `${rcFmtDate(c.startDate)} → ${c.endDate ? rcFmtDate(c.endDate) : L('fără sfârșit', 'no end')}${dur ? ` (${dur})` : ''}`);
    if (early && c.statusSince) card.row('🏁', L('Încheiată la', 'Ended on'), `${L('Încheiată la', 'Ended on')}: ${rcFmtDate(c.statusSince)}`);
    const both = closures.some((x) => x.isForward) && closures.some((x) => !x.isForward);
    card.row('↔️', L('Sens', 'Direction'), `${L('Sens', 'Direction')}: ${both ? L('ambele sensuri (A ⇆ B)', 'both directions (A ⇆ B)') : c.isForward ? 'A → B' : 'B → A'}`);
    // Closed nodes: the start node of each closure of the card.
    const nodeTxt = closures
      .slice()
      .sort((x, y) => (x.isForward === y.isForward ? 0 : x.isForward ? -1 : 1))
      .map((x) => {
        const n = rcStartNode(x);
        if (!n) return null;
        const closed = x.fromNodeClosed === null ? '?' : x.fromNodeClosed ? L('închis', 'closed') : L('deschis', 'open');
        return `${L('nod', 'node')} ${n.letter}${n.name ? ` (${n.name})` : ''}: ${closed}`;
      })
      .filter(Boolean)
      .join(' · ');
    if (nodeTxt) card.row('📍', L('Noduri', 'Nodes'), `${L('Noduri', 'Nodes')}: ${nodeTxt}`);
    card.row('📡', L('Detectare trafic', 'Traffic detection'), `${L('Detectare trafic', 'Traffic detection')}: ${c.permanent ? L('dezactivată (închidere fixă)', 'disabled (fixed closure)') : L('activă', 'enabled')}`);
    const cr = rcFmtTs(c.createdOn);
    card.row('👤', L('Creat', 'Created'), `${L('Creat', 'Created')}: ${cr ? `${cr}${c.createdBy != null ? ` ${L('de', 'by')} ${rcUser(c.createdBy)}` : ''}` : '—'}`, !cr);
    const up = rcFmtTs(c.updatedOn);
    card.row('✏️', L('Actualizat', 'Updated'), `${L('Actualizat', 'Updated')}: ${up ? `${up}${c.updatedBy != null ? ` ${L('de', 'by')} ${rcUser(c.updatedBy)}` : ''}` : L('niciodată', 'never')}`, !up);

    // v0.60.0: same closure on other segments -> the action buttons first
    // ask where it applies (this segment / street / all / event).
    const scopes = rcScopes(closures);
    if (scopes.length > 1) {
      const sameScope = scopes.find((o) => o.id === 'same') || scopes[scopes.length - 1];
      const evName = c.eventId ? rcEventName(c.eventId) : '';
      card.row('🔗', L('Și pe alte segmente', 'Also on other segments'), `${L('Aceeași închidere e și pe alte segmente', 'The same closure is also on other segments')}: ${rcSegCount(sameScope.list)} ${L('seg.', 'seg.')}${evName ? ` · ${L('eveniment', 'event')} „${evName}”` : ''}`);
    }
    const row = card.footer();
    const mk = (label, title2, onClick, kind) => icButton(label, title2, onClick, kind);
    // The question replaces the buttons inside the card; the card keeps its
    // bottom edge (it opens above the symbol).
    const keepBottom = () => {
      const bottom = rcState.popupBottom;
      if (!Number.isFinite(bottom)) return;
      const { vy0 } = getCardViewportBounds();
      box.style.top = `${Math.round(Math.max(vy0 + 4, bottom - box.getBoundingClientRect().height))}px`;
    };
    const ask = (kind, actionLabel) => {
      if (scopes.length < 2) return false;
      row.style.display = 'none';
      const sec = card.section('display:flex; flex-direction:column; gap:6px;');
      sec.appendChild(icEl('div', 'font-weight:600;', `${actionLabel} - ${L('unde se aplică?', 'where does it apply?')}`));
      scopes.forEach((o, i) => {
        const b = icButton(
          o.label,
          o.title,
          () => rcCardAction(closures, kind, o.list),
          kind === 'delete' ? 'danger' : i ? 'secondary' : 'primary'
        );
        b.style.whiteSpace = 'normal';
        b.style.textAlign = 'left';
        sec.appendChild(b);
      });
      const back = icButton(L('← Înapoi', '← Back'), '', () => {
        sec.remove();
        row.style.display = '';
        keepBottom();
      });
      back.style.alignSelf = 'flex-start';
      back.style.border = 'none';
      sec.appendChild(back);
      keepBottom();
      return true;
    };
    row.appendChild(mk(L('✏️ Editează', '✏️ Edit'), L('Selectează segmentul și deschide închiderea în tabul „Drumuri închise”.', 'Selects the segment and opens the closure in the "Closures" tab.'), () => ask('edit', L('✏️ Editează', '✏️ Edit')) || rcCardAction(closures, 'edit'), 'primary'));
    row.appendChild(mk(L('⧉ Duplicat', '⧉ Duplicate'), L('Copie a închiderii începând de acum: același sfârșit (ora și câte zile după început), niciodată în trecut. Formularul rămâne deschis - verifici și apeși Salvează.', 'Copy of the closure starting now: the same end (time and how many days after the start), never in the past. The form stays open - check it and press Save.'), () => ask('duplicate', L('⧉ Duplicat', '⧉ Duplicate')) || rcCardAction(closures, 'duplicate')));
    if (!finished) {
      row.appendChild(mk(L('↻ Ziua următoare', '↻ Next day'), L('„Repetă ziua următoare” din meniul închiderii (acțiunea WME).', '"Repeat next day" from the closure menu (the WME action).'), () => ask('repeat', L('↻ Ziua următoare', '↻ Next day')) || rcCardAction(closures, 'repeat')));
      // A finished closure can't be deleted any more (WME keeps it as
      // history).
      row.appendChild(
        mk(
          L('🗑 Șterge', '🗑 Delete'),
          L('„Șterge” din meniul închiderii (acțiunea WME): WME cere confirmarea și o salvează imediat, ca în tabul „Drumuri închise”; apoi o arată „Încheiată mai devreme”.', '"Delete" from the closure menu (the WME action): WME asks for confirmation and saves it at once, as in the "Closures" tab; then it shows it as "Finished early".'),
          () => ask('delete', L('🗑 Șterge', '🗑 Delete')) || rcCardAction(closures, 'delete'),
          'danger'
        )
      );
    }
    getMapOverlayContainer().appendChild(box);
    const r = el.getBoundingClientRect();
    const br = box.getBoundingClientRect();
    const { vw, vx0, vy0 } = getCardViewportBounds();
    let left = r.left + r.width / 2 - br.width / 2;
    left = Math.max(vx0 + 4, Math.min(vx0 + vw - br.width - 4, left));
    let top = r.top - br.height - 6;
    if (top < vy0 + 4) top = r.bottom + 6;
    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(top)}px`;
    // above the symbol: keep the bottom edge when the card grows (question)
    rcState.popupBottom = top < r.top ? top + br.height : NaN;
    rcState.popup = box;
    rcState.el = el;
  }

  // Closure markers have `pointer-events: none` (WME hit-tests the map
  // itself), so they never get mouse events: one throttled `mousemove`
  // checks whether the pointer is over a closure marker's box (+4px).
  // The markers are re-created by WME on every pan / zoom - read live.
  // v0.56.1: Paul's monitor showed the closure hover at 32 ms/s with many
  // closures loaded - one getBoundingClientRect per marker on every mouse
  // move (the first one forcing a layout). Now each marker's position is
  // projected from its lonlat (map projection meters, no layout) and only
  // the markers within RC_NEAR_PX of the pointer get measured.
  const RC_NEAR_PX = 48;
  function rcMarkerAt(x, y) {
    const layer = rcLayer();
    if (!layer || !layer.div || layer.div.style.display === 'none' || !layer.getVisibility || !layer.getVisibility()) return null;
    fastPx(0, 0); // refresh the projection coefficients (pxCal)
    const cal = pxCal;
    for (const mk of layer.markers) {
      const el = mk.element;
      if (!el || !el.isConnected) continue;
      if (cal && mk.lonlat && Number.isFinite(mk.lonlat.lon)) {
        const px = cal.ax * mk.lonlat.lon + cal.bx;
        const py = cal.ay * mk.lonlat.lat + cal.by;
        if (Math.abs(px - x) > RC_NEAR_PX || Math.abs(py - y) > RC_NEAR_PX) continue;
      }
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      if (x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4) return el;
    }
    return null;
  }

  function rcInit() {
    if (rcState.bound) return;
    rcState.bound = true;
    let pending = null;
    document.addEventListener(
      'mousemove',
      (ev) => {
        if (!settings.closureQuickActions) return;
        pending = ev;
        if (rcState.raf) return;
        rcState.raf = requestAnimationFrame(perfFn('rcHover', () => {
          rcState.raf = null;
          const e = pending;
          if (!e) return;
          if (rcState.popup && rcState.popup.contains(e.target)) {
            clearTimeout(rcState.hideT);
            rcState.hideT = null;
            return;
          }
          if (e.buttons) {
            if (rcState.popup) rcScheduleHide();
            return;
          }
          let el = null;
          try {
            el = rcMarkerAt(e.clientX, e.clientY);
          } catch (err) {
            el = null;
          }
          if (el) {
            // v0.52.1 (Paul: passing over the symbol must not open the
            // popup): open only after the pointer has rested on the same
            // marker for RC_HOVER_DELAY_MS. The popup of this marker, once
            // open, just stays.
            if (rcState.popup && rcState.el === el) {
              clearTimeout(rcState.hideT);
              rcState.hideT = null;
              return;
            }
            if (rcState.dwellEl !== el) {
              clearTimeout(rcState.dwellT);
              rcState.dwellEl = el;
              rcState.dwellT = setTimeout(() => {
                rcState.dwellT = null;
                const target = rcState.dwellEl;
                rcState.dwellEl = null;
                if (!target || !target.isConnected || !settings.closureQuickActions) return;
                try {
                  rcShow(target);
                } catch (err) {
                  // ignore
                }
              }, RC_HOVER_DELAY_MS);
            }
          } else {
            if (rcState.dwellEl) {
              clearTimeout(rcState.dwellT);
              rcState.dwellT = null;
              rcState.dwellEl = null;
            }
            if (rcState.popup && !rcState.hideT) rcScheduleHide();
          }
        }));
      },
      { passive: true, capture: true }
    );
  }


  // ---------------------------------------------------------------------
  // Compact map icons + traffic lights in the background (v0.48).
  // Findings (Bucharest, zoom 14):
  //  - Map problems are SVG <image> elements (store-default.svg, 48x52)
  //    inside the vector RootContainer, group `#<mapProblems layer id>_root`,
  //    anchored at the bottom tip -> scale 0.5 around 50% 100%.
  //  - The visible permanent hazards are HTML markers
  //    (`.marker-layer .map-marker > [class*="permanentHazardMarker"]`,
  //    CSS-module class hash may change), background-image + inline
  //    width/height, centred by a translate(-50%,-50%) transform. Camera /
  //    railroad pins (`map-pin-*.svg`) are 41.5x46 with margin-top -23px
  //    (bottom anchor). We override width/height (!important beats the
  //    inline style) so the native transform keeps the anchoring.
  //  - The marker layers (z-index 6135+) sit above the whole SVG
  //    RootContainer (z ~3125), so a traffic light covers segments. The
  //    "traffic lights and signs" marker layer is moved just below the
  //    RootContainer and made click-through; Alt held restores it.
  // Layer ids are resolved at runtime; the <style> is rewritten only when
  // they change.
  // ---------------------------------------------------------------------
  const MAP_ICONS_STYLE_ID = 'wme-ro-tools-map-icons';
  const MAP_ICONS_POLL_MS = 3000;
  const MAP_ICONS_ALT_CLASS = 'wme-ro-tools-tl-front';
  const mapIconsState = { css: null, altBound: false };
  // Scale factors: hazards x0.9; camera / railroad pins (41.5x46) x0.65
  // (~27x30 - a bit above the other hazards, since the pin's tail takes
  // part of its height; 0.52 was too small - Paul, v0.48.2); traffic
  // lights x0.8.
  const MAP_ICONS_HZ = 0.9;
  const MAP_ICONS_PIN = 0.65;
  const MAP_ICONS_TL = 0.8;

  function mapIconsLayers() {
    const out = { mp: [], hz: [], tl: null, rootZ: null };
    try {
      const om = window.W.map.getOLMap();
      for (const l of om.layers) {
        if (l.name === 'mapProblems') out.mp.push(l.id);
        else if (/^permanent_hazard_/.test(l.name) && !/_markers$/.test(l.name)) out.hz.push(l.id);
        else if (l.name === 'permanent_hazard_traffic_lights_and_signs_markers' && l.div) out.tl = l.div.id;
      }
      const root = document.querySelector('svg[id^="OpenLayers_Layer_Vector_RootContainer_"]');
      const rdiv = root && root.closest('.olLayerDiv');
      const z = rdiv ? parseInt(rdiv.style.zIndex, 10) : NaN;
      if (Number.isFinite(z)) out.rootZ = z;
    } catch (e) {
      // map not ready - next poll
    }
    return out;
  }

  function mapIconsBuildCss() {
    const parts = [];
    const lay = mapIconsLayers();
    if (settings.compactMapIcons) {
      // HTML markers: the whole `.map-marker` is scaled around its origin
      // (= the hazard's map point), so the icon, its direction arrow
      // (`arrow--*`, a sibling sized by --arrow-base) and the bigger
      // selected state all shrink together and stay anchored.
      const M = '.marker-layer .map-marker:has(> [class*="permanentHazardMarker"]';
      parts.push(
        `${M}){scale:${MAP_ICONS_HZ};transform-origin:0 0}`,
        `${M}[style*="/map-pin-"]){scale:${MAP_ICONS_PIN}}`,
        `${M}[style*="traffic-light"]){scale:${MAP_ICONS_TL}}`
      );
      // SVG copies of the hazards (faded, opacity 0.5, in the vector
      // layers) - same factors, otherwise they show as a big "shadow".
      if (lay.hz.length) {
        const img = (extra) => lay.hz.map((id) => `#${id}_root image${extra}`).join(',');
        parts.push(
          `${img('')}{transform-box:fill-box;transform-origin:50% 50%;transform:scale(${MAP_ICONS_HZ})}`,
          `${img('[*|href*="/map-pin-"]')}{transform-origin:50% 100%;transform:scale(${MAP_ICONS_PIN})}`,
          `${img('[*|href*="traffic-light"]')}{transform:scale(${MAP_ICONS_TL})}`
        );
      }
      if (lay.mp.length) {
        parts.push(`${lay.mp.map((id) => `#${id}_root image`).join(',')}{transform-box:fill-box;transform-origin:50% 100%;transform:scale(0.5)}`);
      }
    }
    if (settings.trafficLightsBehind && lay.tl && lay.rootZ !== null) {
      const sel = `html:not(.${MAP_ICONS_ALT_CLASS}) #${lay.tl}`;
      parts.push(`${sel}{z-index:${lay.rootZ - 1}!important}`, `${sel} *{pointer-events:none!important}`);
    }
    return parts.join('\n');
  }

  function mapIconsBindAlt() {
    if (mapIconsState.altBound) return;
    mapIconsState.altBound = true;
    const set = (on) => document.documentElement.classList.toggle(MAP_ICONS_ALT_CLASS, on);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Alt' && settings.trafficLightsBehind) set(true);
    }, true);
    window.addEventListener('keyup', (e) => {
      if (e.key === 'Alt') set(false);
    }, true);
    window.addEventListener('blur', () => set(false));
  }

  // ---------------------------------------------------------------------
  // v0.61: hour and minute on the WME "long" dates. The UR conversation
  // renders each message date with I18n date.formats.long ("%d %B %Y" in
  // ro, confirmed live 2026-11-25); appending ", %H:%M" makes it
  // "25 Noiembrie 2026, 20:17". Left alone when the format already has an
  // hour (e.g. set by WME Fix UI). The original is kept to undo it.
  // ---------------------------------------------------------------------
  const dateTimeOrig = {};

  function dateTimeApply() {
    try {
      const I = window.I18n;
      const loc = I && typeof I.currentLocale === 'function' ? I.currentLocale() : null;
      const tr = loc && I.translations && I.translations[loc];
      const fm = tr && tr.date && tr.date.formats;
      if (!fm || typeof fm.long !== 'string') return;
      if (settings.dateWithTime) {
        if (/%[HIkl]/.test(fm.long)) return;
        dateTimeOrig[loc] = fm.long;
        fm.long = `${fm.long}, %H:%M`;
      } else if (dateTimeOrig[loc] != null && fm.long === `${dateTimeOrig[loc]}, %H:%M`) {
        fm.long = dateTimeOrig[loc];
        delete dateTimeOrig[loc];
      }
    } catch (e) {
      // I18n missing or changed shape - leave the WME format untouched.
    }
  }

  function mapIconsApply(force) {
    const css = mapIconsBuildCss();
    if (!force && css === mapIconsState.css) return;
    mapIconsState.css = css;
    let st = document.getElementById(MAP_ICONS_STYLE_ID);
    if (!css) {
      if (st) st.remove();
      return;
    }
    if (!st) {
      st = document.createElement('style');
      st.id = MAP_ICONS_STYLE_ID;
      document.head.appendChild(st);
    }
    st.textContent = css;
    if (settings.trafficLightsBehind) mapIconsBindAlt();
  }


  // ---------------------------------------------------------------------
  // Live length while drawing a new segment (v0.47.5, Paul: "când desenez
  // un nou segment să îmi arate într-o pilulă lungimea segmentului în timp
  // real ca atunci când mut nodul unui segment").
  // WME draws roads with an OpenLayers DrawFeature control (Path handler):
  // while it is active, `handler.line.geometry` is the sketch including the
  // point under the cursor; `getGeodesicLength(mapProjection)` gives metres.
  // Same pill as the node / segment length, next to the cursor point.
  // ---------------------------------------------------------------------
  const DRAW_LEN_WATCH_MS = 250;
  const drawLenState = { badge: null, rafId: null };

  function drawLenHandler() {
    const om = window.W && window.W.map && (window.W.map.getOLMap ? window.W.map.getOLMap() : window.W.map.olMap);
    if (!om || !om.controls) return null;
    const c = om.controls.find((x) => x && x.active && x.CLASS_NAME === 'OpenLayers.Control.DrawFeature' && x.handler && x.handler.CLASS_NAME === 'OpenLayers.Handler.Path');
    return c ? { om, h: c.handler } : null;
  }

  function drawLenHide() {
    if (drawLenState.badge) {
      drawLenState.badge.remove();
      drawLenState.badge = null;
    }
    if (drawLenState.rafId) cancelAnimationFrame(drawLenState.rafId);
    drawLenState.rafId = null;
  }

  function drawLenFrame() {
    drawLenState.rafId = null;
    const d = settings.drawLengthBadge ? drawLenHandler() : null;
    const g = d && d.h.line && d.h.line.geometry;
    const pts = g && g.components;
    if (!pts || pts.length < 2) {
      if (drawLenState.badge) drawLenState.badge.style.display = 'none';
      if (!d) {
        drawLenHide();
        return;
      }
      drawLenState.rafId = perfRaf('drawLenFrame', drawLenFrame);
      return;
    }
    let m = 0;
    try {
      m = g.getGeodesicLength(d.om.getProjectionObject());
    } catch (e) {
      m = g.getLength();
    }
    if (!drawLenState.badge) drawLenState.badge = createLengthBadge();
    const b = drawLenState.badge;
    const last = pts[pts.length - 1];
    const px = d.om.getPixelFromLonLat({ lon: last.x, lat: last.y });
    const vp = d.om.viewPortDiv ? d.om.viewPortDiv.getBoundingClientRect() : { left: 0, top: 0 };
    b.style.display = 'flex';
    b.textContent = formatLength(m);
    b.title = L('Lungimea segmentului desenat', 'Length of the segment being drawn');
    b.style.left = `${Math.round(vp.left + px.x + 34)}px`;
    b.style.top = `${Math.round(vp.top + px.y - 22)}px`;
    drawLenState.rafId = perfRaf('drawLenFrame', drawLenFrame);
  }

  function drawLenWatch() {
    if (!settings.drawLengthBadge) {
      if (drawLenState.badge || drawLenState.rafId) drawLenHide();
      return;
    }
    if (drawLenState.rafId) return; // loop already running
    if (drawLenHandler()) drawLenState.rafId = perfRaf('drawLenFrame', drawLenFrame);
  }

  // ---------------------------------------------------------------------
  // Quick action bar next to the segment length badge. 8 icons: Unpaved,
  // Headlights, HOV/Bus, Lock level (dropdown), Direction (dropdown),
  // quick HN, Toll, Restrictions.
  //
  // v0.64.3 (Paul: the same icons as the left panel): unpaved, headlights,
  // HOV/bus, direction and lock use WME's own icon font (`w-icon-*`, the
  // icons of "Road details" / direction chips). Checked live (WME v2.38x):
  // the font is global (`waze-web-icons`), so the icons render anywhere
  // when the element has both `w-icon` and `w-icon-<name>` (the old note
  // here said otherwise). Each name is checked once (its ::before glyph);
  // if WME drops it, the button falls back to the hand-drawn SVG below.
  // ---------------------------------------------------------------------
  const quickBarNativeIconOk = new Map();
  function quickBarIcon(name, fallbackSvg) {
    if (!quickBarNativeIconOk.has(name)) {
      let ok = false;
      try {
        const probe = document.createElement('i');
        probe.className = `w-icon w-icon-${name}`;
        probe.style.cssText = 'position:absolute; visibility:hidden;';
        document.body.appendChild(probe);
        const c = getComputedStyle(probe, '::before').content;
        probe.remove();
        ok = !!c && c !== 'none' && c !== 'normal' && c !== '""';
      } catch (e) {
        ok = false;
      }
      quickBarNativeIconOk.set(name, ok);
    }
    if (!quickBarNativeIconOk.get(name)) return fallbackSvg;
    return `<i class="w-icon w-icon-${name}" style="display:inline-block; font-size:16px; line-height:1; color:inherit;"></i>`;
  }

  // Self-contained SVGs (24x24 viewBox, `currentColor`) - no external
  // font/asset dependency, so they render identically wherever inserted.
  const QUICK_BAR_ICON_UNPAVED_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 18c2.5-5 4-1 6.5-6S12 17 14.5 12 18.5 6 21 11"/><circle cx="6" cy="16" r="1" fill="currentColor" stroke="none"/><circle cx="16" cy="10" r="1" fill="currentColor" stroke="none"/></svg>';
  const QUICK_BAR_ICON_HEADLIGHTS_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8" cy="12" r="3.5"/><path d="M14 8h7M14 12h8M14 16h7"/></svg>';
  const QUICK_BAR_ICON_HOV_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="10" rx="2.5"/><path d="M3 11h18"/><circle cx="7.5" cy="18.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="16.5" cy="18.5" r="1.4" fill="currentColor" stroke="none"/></svg>';
  const QUICK_BAR_ICON_DIR_TWOWAY_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12h20M7 7l-5 5 5 5M17 7l5 5-5 5"/></svg>';
  const QUICK_BAR_ICON_DIR_ONEWAY_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12h18M13 5l7 7-7 7"/></svg>';
  const QUICK_BAR_ICON_LOCK_SVG =
    '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  const QUICK_BAR_ICON_TOLL_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 6v12M9 9.3c0-1.1 1.2-2 3-2s3 .8 3 2c0 1.2-1.2 1.6-3 2s-3 .8-3 2c0 1.1 1.2 2 3 2s3-.8 3-2"/></svg>';
  // "Move nodes" icon: unicode "✥" (4-direction move symbol), more legible
  // at small size than a custom SVG. Font-size matched to the other 14px
  // SVG icons for visual consistency with the rest of the bar.
  const QUICK_BAR_ICON_MOVE_NODES_SVG = '<span style="font-size: 15px; line-height: 1;">✥</span>';

  function setQuickBarActive(btn, active) {
    if (btn) btn.style.background = active ? currentTheme().activeBg : 'transparent';
  }

  function makeQuickBarButton(innerHTML, title) {
    const btn = document.createElement('div');
    btn.className = 'wme-nal-quickbar-btn';
    btn.title = title;
    btn.innerHTML = innerHTML;
    btn.style.cssText = `
      min-width: 24px;
      height: 24px;
      padding: 0 3px;
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      background: transparent;
    `;
    btn.style.color = currentTheme().barText;
    return btn;
  }

  // Drag handle to manually reposition the selected segment's toolbar.
  // The automatic position (`computeQuickBarPosition`) stays active by
  // default; the handle only adds a manual offset on top
  // (`segmentState.manualOffset`), applied each frame in `segmentRafLoop`,
  // so the toolbar still tracks the segment on pan/zoom while allowing a
  // manual adjustment when the automatic position doesn't work (e.g.
  // overlapping native angle/direction arrows near a node).
  function createDragHandle() {
    const el = document.createElement('span');
    el.className = 'wme-nal-quickbar-drag-handle';
    el.title = L('Trage pentru a muta acest toolbar', 'Drag to move this toolbar');
    el.textContent = '⋮';
    el.style.cssText = `
      display: flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      margin-right: 4px;
      font: 700 14px/1 Arial, sans-serif;
      cursor: grab;
      pointer-events: auto;
      user-select: none;
      touch-action: none;
    `;
    return el;
  }

  // Same drag behavior is wired to both the "⋮" handle and the length
  // badge text (`segmentState.lengthTextEl`); both get explicit
  // `pointer-events: auto` (otherwise inherit `none` from the badge
  // container, which needs to stay click-through outside its buttons/handle).
  function wireQuickBarDrag(el) {
    if (!el) return;
    el.style.pointerEvents = 'auto';
    el.addEventListener('pointerdown', (ev) => {
      if (ev.button !== undefined && ev.button !== 0) return;
      ev.preventDefault();
      ev.stopPropagation();

      const startX = ev.clientX;
      const startY = ev.clientY;
      const startOffset = { ...segmentState.manualOffset };
      el.style.cursor = 'grabbing';

      const onMove = (moveEv) => {
        segmentState.manualOffset = {
          dx: startOffset.dx + (moveEv.clientX - startX),
          dy: startOffset.dy + (moveEv.clientY - startY),
        };
      };
      const onUp = () => {
        el.style.cursor = 'grab';
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        segmentState.dragCleanup = null;
      };
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
      segmentState.dragCleanup = onUp;
    });
  }

  function closeQuickBarDropdown() {
    if (segmentState.openDropdown) {
      segmentState.openDropdown.remove();
      segmentState.openDropdown = null;
    }
    document.removeEventListener('click', handleQuickBarOutsideClick, true);
  }

  function handleQuickBarOutsideClick(ev) {
    if (segmentState.openDropdown && !segmentState.openDropdown.contains(ev.target)) {
      closeQuickBarDropdown();
    }
  }

  // Generic vertical dropdown menu. Opens above the whole toolbar/badge
  // (anchored to the top of `segmentState.badge`, not just the triggering
  // button) with a small gap and square bottom corners where it meets the
  // bar, so it reads as one continuous block rather than a floating
  // element. Falls back to opening below (with corners flipped) if it
  // doesn't fit above. Closes on selection or outside click.
  function openQuickBarDropdown(anchorEl, items) {
    closeQuickBarDropdown();
    const t = currentTheme();
    const menu = document.createElement('div');
    menu.className = 'wme-nal-quickbar-dropdown';
    menu.style.cssText = `
      position: fixed;
      display: flex;
      flex-direction: column;
      box-shadow: 0 2px 8px rgba(0,0,0,0.4);
      z-index: ${OWN_UI_MENU_Z_INDEX};
      overflow: hidden;
      font: 700 11px/1 Arial, sans-serif;
      min-width: 90px;
      border: 1px solid ${t.menuBorder};
      background: ${t.menuBg};
    `;
    items.forEach((item) => {
      const row = document.createElement('div');
      // Disabled entries (hazard types not yet available for Romania) are
      // rendered dimmed with a normal cursor rather than removed from the
      // menu, so they're visibly present but clearly unavailable. Hover
      // highlight only applies to active entries.
      const cursorStyle = item.disabled ? 'default' : 'pointer';
      const opacityStyle = item.disabled ? 'opacity: 0.45;' : '';
      row.style.cssText = `display: flex; align-items: center; gap: 6px; padding: 6px 10px; cursor: ${cursorStyle}; white-space: nowrap; color: ${t.menuText}; ${opacityStyle}`;
      if (item.iconHtml) {
        const iconWrap = document.createElement('span');
        iconWrap.style.cssText = 'display: flex; align-items: center; flex: 0 0 auto;';
        iconWrap.innerHTML = item.iconHtml;
        row.appendChild(iconWrap);
      }
      const labelEl = document.createElement('span');
      labelEl.textContent = item.label;
      row.appendChild(labelEl);
      if (!item.disabled) {
        row.addEventListener('mouseenter', () => {
          row.style.background = t.menuHoverBg;
        });
        row.addEventListener('mouseleave', () => {
          row.style.background = 'transparent';
        });
      }
      // Click stays wired even on disabled entries: `item.onSelect` for a
      // disabled entry is just an informational toast (see
      // `quickBarOpenPhMenu`), not a real action.
      row.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeQuickBarDropdown();
        item.onSelect();
      });
      menu.appendChild(row);
    });
    document.body.appendChild(menu);

    // Vertical position anchors to the whole toolbar/badge
    // (`segmentState.badge`), not just the triggering button; horizontal
    // alignment stays centered on `anchorEl`.
    //
    // Native <wz-icon> elements (used for PH menu icons) render their
    // shadow DOM content asynchronously, a tick after appendChild - so an
    // immediate `menu.getBoundingClientRect().height` read can measure the
    // menu before icons render, throwing off the above-toolbar positioning.
    // `reposition()` runs once immediately, then again after a short delay
    // if the menu has icons, to correct the position once they've rendered.
    const anchorRect = anchorEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const hasIcons = items.some((item) => item.iconHtml);

    function reposition() {
      const toolbarRect = (segmentState.badge || anchorEl).getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      let top = toolbarRect.top - menuRect.height - QUICK_BAR_DROPDOWN_GAP_PX;
      if (top < 8) {
        // Doesn't fit above - open below instead, with corners flipped.
        top = toolbarRect.bottom + QUICK_BAR_DROPDOWN_GAP_PX;
        menu.style.borderRadius = '0 0 6px 6px';
      } else {
        menu.style.borderRadius = '6px 6px 0 0';
      }
      let left = anchorRect.left + anchorRect.width / 2 - menuRect.width / 2;
      left = Math.min(vw - menuRect.width - 8, Math.max(8, left));
      menu.style.left = `${Math.round(left)}px`;
      menu.style.top = `${Math.round(top)}px`;
    }

    reposition();
    if (hasIcons) {
      setTimeout(reposition, 120);
    }

    segmentState.openDropdown = menu;
    // Delayed by a tick so the outside-click listener doesn't fire on the
    // click that's currently still propagating.
    setTimeout(() => document.addEventListener('click', handleQuickBarOutsideClick, true), 0);
  }

  function quickBarToggleUnpaved(segmentId) {
    let segment;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId });
    } catch (e) {
      return;
    }
    if (!segment) return;
    const wasUnpaved = !!segment.flagAttributes.unpaved;
    const roadTypeAtClick = segment.roadType;
    updateSegmentSafe(segmentId, { flagAttributes: { unpaved: !wasUnpaved } });
    // Same automation as the native "Unpaved" chip, applied directly since
    // `handleAutomationClickCapture` only listens for clicks on native
    // panel chips.
    if (settings.segmentAutomation) {
      applyUnpavedAutomation(segmentId, !wasUnpaved, roadTypeAtClick);
    }
    checkAndAlertUturn(segmentId);
    refreshQuickActionBar(segmentId);
  }

  function quickBarToggleFlag(segmentId, flagName) {
    let segment;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId });
    } catch (e) {
      return;
    }
    if (!segment) return;
    updateSegmentSafe(segmentId, { flagAttributes: { [flagName]: !segment.flagAttributes[flagName] } });
    refreshQuickActionBar(segmentId);
  }

  function quickBarOpenLockMenu(ev, segmentId, anchorEl) {
    ev.stopPropagation();
    const items = [1, 2, 3, 4, 5, 6].map((level) => ({
      label: `Lock ${level}`,
      onSelect: () => {
        updateSegmentSafe(segmentId, { lockRank: levelToRank(level) });
        refreshQuickActionBar(segmentId);
      },
    }));
    openQuickBarDropdown(anchorEl, items);
  }

  // Direction menu - shows only the other 2 options relative to the
  // current state, read from the isAtoB/isBtoA/isTwoWay booleans (there's
  // no single `direction` field to read).
  function quickBarOpenDirectionMenu(ev, segmentId, anchorEl) {
    ev.stopPropagation();
    let segment;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId });
    } catch (e) {
      segment = null;
    }
    if (!segment) return;
    const all = [
      { value: 'A_TO_B', label: 'A → B' },
      { value: 'B_TO_A', label: 'B → A' },
      { value: 'TWO_WAY', label: L('Ambele sensuri', 'Two way') },
    ];
    const currentValue = segment.isTwoWay ? 'TWO_WAY' : segment.isAtoB ? 'A_TO_B' : 'B_TO_A';
    const items = all
      .filter((opt) => opt.value !== currentValue)
      .map((opt) => ({
        label: opt.label,
        onSelect: () => {
          updateSegmentSafe(segmentId, { direction: opt.value });
          refreshQuickActionBar(segmentId);
        },
      }));
    openQuickBarDropdown(anchorEl, items);
  }

  // Buttons 6-8 have no write logic of their own - they just trigger the
  // native controls in the segment detail panel. The "$" (Toll) button
  // does not toggle `hasToll` directly; it only highlights the current
  // state (see `refreshQuickActionBar`) and opens the same native
  // restrictions modal as the TBR button (toll is actually set from that
  // modal, not via a simple toggle).

  // ---------------------------------------------------------------------
  // Permanent Hazard ("⚠️ PH") button on the segment quick bar.
  //
  // v0.65.0 - the menu is a live copy of WME's own "+" > "Pericol" menu
  // (Paul: the whole hazard menu as it is, quickly reachable, also for the
  // types without a keyboard shortcut, and no simulated clicks as before).
  // Checked live (WME v2.382): the native menu is always rendered in the
  // page, also while "+" is closed, and every entry's React props carry
  // WME's own handler - an `onClick` with no argument, one fiber above the
  // `WithReactEvents(wz-menu-item)` wrapper (whose `onClick(e)` only
  // forwards to it). Calling it arms the placement exactly like the native
  // menu (tested with "Pod îngust", no shortcut; real Esc cancels). The
  // SDK still has no way to create a hazard.
  //
  // The copy is read each time the menu opens: order, sub-menus
  // ("Semafoare", "Camere"), dividers, labels, icons (`wz-icon` name or the
  // camera image), disabled entries, and the WME shortcut of the entry's
  // `keyboardAction` (user changes included). Nothing is clicked in the
  // native menu. If it cannot be read (WME changed), a toast says so - no
  // fallback to simulated clicks. Before v0.65.0: a fixed list (14 types)
  // armed by simulated shortcuts or by opening "+" > "Pericol" with
  // synthetic hover + clicks.
  // ---------------------------------------------------------------------

  // Icons that only appear in the "Pericol" sub-menu (language-independent).
  const PH_KNOWN_ICONS = ['speed-bumps', 'railway-crossing', 'sharp-curve-ahead', 'toll-booth', 'school-zone', 'merge-ahead'];
  const PH_ARM_CHECK_DELAY_MS = 200;
  const PH_TOAST_AUTOHIDE_MS = 6000;
  const PH_MENU_CLASS = 'wme-ro-tools-ph-menu';

  function phSleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function phNativeMenu() {
    return (
      Array.from(document.querySelectorAll('wz-menu-sub-menu')).find((s) =>
        Array.from(s.querySelectorAll(':scope > wz-menu-item wz-icon')).some((i) => PH_KNOWN_ICONS.includes(i.getAttribute('name')))
      ) || null
    );
  }

  // First descendant of a native entry / sub-menu that belongs to it (not
  // to a nested entry).
  function phOwn(el, sel) {
    return Array.from(el.querySelectorAll(sel)).find((x) => x.closest('wz-menu-item, wz-menu-sub-menu') === el) || null;
  }

  // WME's handler of a native entry (see above) and its keyboard action.
  function phNativeHandler(el) {
    const key = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
    let f = key ? el[key] : null;
    for (let d = 0; d < 8 && f; d++) {
      const p = f.memoizedProps;
      if (p && typeof f.type !== 'string' && typeof p.onClick === 'function' && p.onClick.length === 0) {
        return { run: p.onClick, action: typeof p.keyboardAction === 'string' ? p.keyboardAction : '' };
      }
      f = f.return;
    }
    return null;
  }

  function phIconOf(el) {
    const ic = phOwn(el, 'wz-icon');
    if (ic && ic.getAttribute('name')) return { name: ic.getAttribute('name') };
    const img = phOwn(el, 'img');
    if (img && img.getAttribute('src')) return { src: img.getAttribute('src') };
    return null;
  }

  // Label without the shortcut hint this script adds to native menus.
  function phLabelOf(el) {
    const src = phOwn(el, '[class*="itemLabel"]') || el;
    const c = src.cloneNode(true);
    c.querySelectorAll(`.${KB_HINT_CLASS}`).forEach((x) => x.remove());
    return (c.textContent || '').replace(/\s+/g, ' ').trim();
  }

  // Native sub-menu -> [{ kind: 'item' | 'group' | 'divider', ... }]
  function phReadNative(el) {
    const out = [];
    Array.from(el.children).forEach((c) => {
      if (c.tagName === 'WZ-MENU-DIVIDER') {
        if (out.length && out[out.length - 1].kind !== 'divider') out.push({ kind: 'divider' });
      } else if (c.tagName === 'WZ-MENU-SUB-MENU') {
        const children = phReadNative(c);
        if (children.some((x) => x.kind === 'item')) {
          out.push({ kind: 'group', label: c.getAttribute('sub-menu-title') || '', icon: phIconOf(c), disabled: c.hasAttribute('disabled'), children });
        }
      } else if (c.tagName === 'WZ-MENU-ITEM') {
        const h = phNativeHandler(c);
        out.push({ kind: 'item', label: phLabelOf(c), icon: phIconOf(c), disabled: c.hasAttribute('disabled') || !h, run: h ? h.run : null, action: h ? h.action : '', key: phNativeKey(c) });
      }
    });
    while (out.length && out[out.length - 1].kind === 'divider') out.pop();
    return out;
  }

  function phShortcutLabel(action) {
    if (!action) return '';
    try {
      const a = kbActions()[action];
      return a ? kbKeyLabel(a.shortcut) : '';
    } catch (e) {
      return '';
    }
  }

  // Minimal visual toast (not console.log/window.alert), styled to match
  // the rest of the custom UI - auto-hides after `PH_TOAST_AUTOHIDE_MS`,
  // click anywhere on it closes it early.
  let phToastEl = null;
  let phToastTimeoutId = null;
  // Optional `anchorRect` (DOMRect): if given, the toast appears right
  // below that rect (e.g. the "Mutare noduri" panel) instead of the
  // default bottom-right corner, so panel-related warnings show up near
  // where the user is working.
  function phShowToast(message, isError, anchorRect) {
    if (phToastTimeoutId) clearTimeout(phToastTimeoutId);
    if (phToastEl) phToastEl.remove();

    const t = currentTheme();
    const accent = isError ? '#e8590c' : '#2aa9c4';
    const toast = document.createElement('div');
    toast.style.cssText = `
      position: fixed;
      ${anchorRect ? '' : 'bottom: 20px; right: 20px;'}
      max-width: 320px;
      z-index: ${OWN_UI_Z_INDEX + 50};
      background: ${t.barBg};
      border: 1px solid ${accent};
      border-left: 4px solid ${accent};
      border-radius: 6px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.4);
      padding: 8px 12px;
      font: 400 12px/1.4 Arial, sans-serif;
      color: ${t.badgeText};
      cursor: pointer;
    `;
    toast.textContent = message;
    toast.addEventListener('click', () => {
      toast.remove();
      if (phToastEl === toast) phToastEl = null;
    });
    document.body.appendChild(toast);
    if (anchorRect) {
      const toastRect = toast.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = Math.min(vw - toastRect.width - 8, Math.max(8, anchorRect.left));
      let top = anchorRect.bottom + 8;
      if (top + toastRect.height + 8 > vh) top = Math.max(8, anchorRect.top - toastRect.height - 8);
      toast.style.left = `${Math.round(left)}px`;
      toast.style.top = `${Math.round(top)}px`;
    }
    phToastEl = toast;
    phToastTimeoutId = setTimeout(() => {
      if (phToastEl === toast) {
        toast.remove();
        phToastEl = null;
      }
    }, PH_TOAST_AUTOHIDE_MS);
  }

  // Shortcuts of the script in WME's Keyboard Shortcuts (group "WME RO
  // Tools"). v0.68.0: own shortcuts for the hazard entries WME has no
  // keyboard action for; v0.69.0 (Paul: "să le găsim într-un grup dedicat
  // în Scurtături Taste", like Toolbox / Place Interface Enhancements):
  // every such hazard is listed there from the start ("None" until it gets
  // a key), and the keys are kept by the script for all its shortcuts
  // (also "Taie segmentul", X by default).
  //  - stable key of a native entry: `permanentHazardType` (+ the
  //    `cameraSubType` of cameras, e.g. "10-RED_LIGHT") from the entry's
  //    React props; school zone has none -> its icon name.
  //  - `sdk.Shortcuts.createShortcut({ shortcutId, shortcutKeys,
  //    description, callback })`; keys "[A][C][S]+<char or keyCode>";
  //    without keys the action is listed with "None" (checked live: WME
  //    Route Preview, Place Interface Enhancements, ClickSaver have such
  //    actions, keyCode -1).
  //  - WME does NOT persist script shortcuts (`W.accelerators.serialize`
  //    skips `forUserscript`): `scSyncPoll` copies the live keys of our
  //    actions (changed in the dialog or in the "⚠️PH" menu) to
  //    localStorage (`SC_STORAGE_KEY`, { shortcutId: keys | '' }) and they
  //    are registered again at start-up.
  //  - In the "⚠️PH" menu: "⌨" (or the shortcut) next to a hazard without a
  //    WME action opens a small field that takes the next combination (Esc
  //    = cancel, Del / Backspace = no key). Hazards with a WME action but no
  //    key (e.g. "Pod îngust") open WME's dialog on that action (WME keeps
  //    those itself).
  const SC_STORAGE_KEY = `${SCRIPT_ID}-shortcuts`;
  const SC_OLD_PH_STORAGE_KEY = `${SCRIPT_ID}-ph-shortcuts`; // v0.68.0
  const SC_SYNC_MS = 2000;
  const PH_SC_WAIT_MS = 15000;
  // `blocked`: id -> saved keys that were taken at registration (the action
  // is listed with "None"; the saved keys are kept for the next start).
  const scState = { ids: new Set(), blocked: new Map(), stopCapture: null, timer: null };

  function scLoad() {
    let map = {};
    try {
      const o = JSON.parse(window.localStorage.getItem(SC_STORAGE_KEY) || '{}');
      if (o && typeof o === 'object') map = o;
    } catch (e) {
      map = {};
    }
    // v0.68.0 kept the hazard keys apart: { key: { keys, label } }
    try {
      const old = JSON.parse(window.localStorage.getItem(SC_OLD_PH_STORAGE_KEY) || 'null');
      if (old && typeof old === 'object') {
        Object.keys(old).forEach((k) => {
          if (old[k] && old[k].keys && !(phScId(k) in map)) map[phScId(k)] = old[k].keys;
        });
        window.localStorage.setItem(SC_STORAGE_KEY, JSON.stringify(map));
        window.localStorage.removeItem(SC_OLD_PH_STORAGE_KEY);
      }
    } catch (e) {
      // ignore
    }
    return map;
  }

  function scSave(map) {
    try {
      window.localStorage.setItem(SC_STORAGE_KEY, JSON.stringify(map));
    } catch (e) {
      // ignore - the keys still work until the page reloads
    }
  }

  // Saved keys of a shortcut ('' = deliberately none), or `def`.
  function scSavedKeys(id, def) {
    const map = scLoad();
    return Object.prototype.hasOwnProperty.call(map, id) ? map[id] : def;
  }

  // WME KeyStroke { altKey, ctrlKey, metaKey, shiftKey, keyCode } -> SDK keys
  function scKeysFromStroke(sc) {
    if (!sc || kbIsEmpty(sc)) return '';
    const code = Number(sc.keyCode);
    const mods = `${sc.altKey ? 'A' : ''}${sc.ctrlKey || sc.metaKey ? 'C' : ''}${sc.shiftKey ? 'S' : ''}`;
    const key = (code >= 48 && code <= 57) || (code >= 65 && code <= 90) ? String.fromCharCode(code) : String(code);
    return mods ? `${mods}+${key}` : key;
  }

  // Creates a shortcut of the script; without keys (or if its keys are
  // taken) it is listed with "None". Returns the keys actually used.
  function scCreate(id, keys, description, callback) {
    const tryCreate = (k) => sdk.Shortcuts.createShortcut({ shortcutId: id, shortcutKeys: k, description, callback });
    if (keys) {
      try {
        tryCreate(keys);
        scState.ids.add(id);
        return keys;
      } catch (e) {
        scState.blocked.set(id, keys);
        console.warn(`${SCRIPT_NAME}: scurtătura ${keys} („${description}”) nu a putut fi înregistrată - ${e.message}`);
      }
    }
    try {
      tryCreate(null);
    } catch (e) {
      try {
        tryCreate('');
      } catch (e2) {
        console.warn(`${SCRIPT_NAME}: „${description}” nu a putut fi adăugat în Scurtături Tastatură - ${e2.message}`);
        return null;
      }
    }
    scState.ids.add(id);
    return '';
  }

  function scDelete(id) {
    try {
      if (sdk.Shortcuts.isShortcutRegistered({ shortcutId: id })) sdk.Shortcuts.deleteShortcut({ shortcutId: id });
    } catch (e) {
      // ignore
    }
    scState.ids.delete(id);
  }

  // Live keys of our actions -> localStorage (WME does not keep them).
  function scSyncPoll() {
    if (!scState.ids.size) return;
    const acts = kbActions();
    const map = scLoad();
    let changed = false;
    scState.ids.forEach((id) => {
      const a = acts[id];
      if (!a) return;
      const keys = scKeysFromStroke(a.shortcut);
      if (!keys && scState.blocked.has(id)) return; // keep the taken keys for next time
      if (keys) scState.blocked.delete(id);
      if (map[id] !== keys) {
        map[id] = keys;
        changed = true;
      }
    });
    if (changed) scSave(map);
  }

  function scStartSync() {
    if (scState.timer) return;
    scState.timer = setInterval(perfFn('scSyncPoll', scSyncPoll), SC_SYNC_MS);
    window.addEventListener('beforeunload', () => scSyncPoll());
  }

  function phScId(key) {
    return `${SCRIPT_ID}-ph-${String(key).replace(/[^\w-]/g, '_')}`;
  }

  // "AS+9" -> "Alt+Shift+9", "C+113" -> "Ctrl+F2"
  function phKeysLabel(keys) {
    const m = /^(?:([ACS]{1,3})\+)?(.+)$/.exec(keys || '');
    if (!m) return '';
    const mods = m[1] || '';
    let key = m[2];
    if (/^\d{2,}$/.test(key)) key = kbKeyLabel({ keyCode: Number(key) }) || key;
    return `${mods.includes('C') ? 'Ctrl+' : ''}${mods.includes('A') ? 'Alt+' : ''}${mods.includes('S') ? 'Shift+' : ''}${key}`;
  }

  // Current keys of one of our hazard shortcuts, as text ('' = none).
  function phOwnKeysLabel(key) {
    const a = kbActions()[phScId(key)];
    return a ? kbKeyLabel(a.shortcut) : phKeysLabel(scSavedKeys(phScId(key), ''));
  }

  // Stable key of a native entry (see above).
  function phNativeKey(el) {
    const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
    let f = fk ? el[fk] : null;
    for (let d = 0; d < 10 && f; d++) {
      const p = f.memoizedProps;
      if (p && typeof f.type !== 'string' && typeof p.permanentHazardType === 'number') {
        return p.cameraSubType ? `${p.permanentHazardType}-${p.cameraSubType}` : String(p.permanentHazardType);
      }
      f = f.return;
    }
    const ic = phIconOf(el);
    if (ic && ic.name) return ic.name;
    if (ic && ic.src) return ic.src.split('/').pop().split('?')[0].replace(/\.\w+$/, '');
    return '';
  }

  function phFindEntry(entries, key) {
    for (const e of entries) {
      if (e.kind === 'item' && e.key === key) return e;
      if (e.kind === 'group') {
        const hit = phFindEntry(e.children, key);
        if (hit) return hit;
      }
    }
    return null;
  }

  function phRunByKey(key, label) {
    const native = phNativeMenu();
    const entry = native ? phFindEntry(phReadNative(native), key) : null;
    if (!entry) {
      phShowToast(L(`Nu am găsit „${label}” în meniul WME „+” > Pericol.`, `"${label}" was not found in WME's "+" > Hazard menu.`), true);
      return;
    }
    phArm(entry);
  }

  // Hazards that get a shortcut of ours: active, no WME keyboard action.
  function phShortcutEntries(entries, out) {
    entries.forEach((e) => {
      if (e.kind === 'group') phShortcutEntries(e.children, out);
      else if (e.kind === 'item' && e.key && !e.action && !e.disabled) out.push(e);
    });
    return out;
  }

  function phScRegister(entry, keys) {
    return scCreate(phScId(entry.key), keys, L(`Pericol: ${entry.label}`, `Hazard: ${entry.label}`), () => phRunByKey(entry.key, entry.label));
  }

  // At start-up (the native menu may render a bit after "wme-ready").
  async function phRegisterShortcuts() {
    const start = Date.now();
    let native = phNativeMenu();
    while (!native && Date.now() - start < PH_SC_WAIT_MS) {
      await phSleep(500);
      native = phNativeMenu();
    }
    if (!native) {
      console.warn(`${SCRIPT_NAME}: meniul „+” > Pericol nu a apărut - scurtăturile pentru pericole nu au fost adăugate.`);
      return;
    }
    phShortcutEntries(phReadNative(native), []).forEach((entry) => {
      const id = phScId(entry.key);
      if (!scState.ids.has(id)) phScRegister(entry, scSavedKeys(id, ''));
    });
  }

  // SDK keys "AS+C" / "C+113" -> WME KeyStroke string "<bits>,<keyCode>"
  // (Ctrl=1, Shift=2, Alt=4), or '' if not parsable.
  function scKeysToKbString(keys) {
    const m = /^(?:([ACS]{1,3})\+)?(.+)$/.exec(keys || '');
    if (!m) return '';
    const mods = m[1] || '';
    const k = m[2];
    const code = /^[A-Za-z0-9]$/.test(k) ? k.toUpperCase().charCodeAt(0) : Number(k);
    if (!Number.isFinite(code) || code <= 0) return '';
    const bits = (mods.includes('C') ? 1 : 0) | (mods.includes('S') ? 2 : 0) | (mods.includes('A') ? 4 : 0);
    return `${bits},${code}`;
  }

  // v0.69.1: keys taken by another command -> same confirmation as in
  // WME's Keyboard Shortcuts dialog (`kbConfirmReplace`). "Înlocuiește"
  // goes through WME's own `registerShortcut`, which clears the keys of the
  // other command (as the native dialog does), then `persist()` keeps that
  // for the native commands; ours are kept by `scSyncPoll`.
  function phScReplace(entry, keys, str) {
    const id = phScId(entry.key);
    const A = window.W && window.W.accelerators;
    if (!A || typeof A.registerShortcut !== 'function') return L(`Nu am putut înregistra ${phKeysLabel(keys)}.`, `Could not register ${phKeysLabel(keys)}.`);
    if (!scState.ids.has(id)) phScRegister(entry, '');
    try {
      A.registerShortcut(str, id, true);
      A.persist();
    } catch (e) {
      return L(`Nu am putut înregistra ${phKeysLabel(keys)}: ${e.message}`, `Could not register ${phKeysLabel(keys)}: ${e.message}`);
    }
    const a = kbActions()[id];
    if (!a || kbIsEmpty(a.shortcut) || kbKeyString(a.shortcut) !== str) return L(`Nu am putut înregistra ${phKeysLabel(keys)}.`, `Could not register ${phKeysLabel(keys)}.`);
    scState.blocked.delete(id);
    const map = scLoad();
    map[id] = keys;
    scSave(map);
    scSyncPoll(); // a cleared command of ours is saved without keys at once
    return true;
  }

  // Sets (keys) or clears ('') the shortcut of a hazard. Returns true, an
  // error text, or { conflict: kbString, others } when another command
  // already has the keys.
  function phScSet(entry, keys) {
    const id = phScId(entry.key);
    const current = scKeysFromStroke((kbActions()[id] || {}).shortcut);
    if (keys && keys !== current) {
      let used = false;
      try {
        used = sdk.Shortcuts.areShortcutKeysInUse({ shortcutKeys: keys });
      } catch (e) {
        return L(`Combinația ${phKeysLabel(keys)} nu e acceptată de WME.`, `WME does not accept ${phKeysLabel(keys)}.`);
      }
      if (used) {
        const str = scKeysToKbString(keys);
        const others = str ? kbActionsByKey(str, id) : [];
        if (others.length) return { conflict: str, others };
        return L(`${phKeysLabel(keys)} e deja folosită de altă comandă - alege alta.`, `${phKeysLabel(keys)} is already used by another command - pick another one.`);
      }
    }
    scDelete(id);
    scState.blocked.delete(id);
    const got = phScRegister(entry, keys);
    if (got === null || (keys && got !== keys)) {
      if (current && got !== current) {
        scDelete(id);
        phScRegister(entry, current);
      }
      return L(`Nu am putut înregistra ${phKeysLabel(keys)}.`, `Could not register ${phKeysLabel(keys)}.`);
    }
    const map = scLoad();
    map[id] = keys;
    scSave(map);
    return true;
  }

  // Small field that takes the next key combination for `entry`.
  function phScCapture(entry, holder, t) {
    if (scState.stopCapture) scState.stopCapture();
    const shown = holder.textContent;
    holder.textContent = '';
    const input = document.createElement('input');
    input.type = 'text';
    input.readOnly = true;
    input.placeholder = L('apasă tastele…', 'press keys…');
    input.title = L('Apasă combinația (ex. Alt+Shift+C). Esc = renunță, Del / Backspace = fără tastă.', 'Press the combination (e.g. Alt+Shift+C). Esc = cancel, Del / Backspace = no key.');
    input.style.cssText = `width: 110px; font: 12px Arial, sans-serif; padding: 1px 4px; color: ${t.menuText}; background: transparent; border: 1px solid ${t.menuBorder}; border-radius: 3px;`;
    holder.appendChild(input);
    const restore = (text) => {
      if (scState.stopCapture) scState.stopCapture();
      holder.textContent = text;
    };
    const onKey = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (KB_MODIFIER_KEYCODES.includes(ev.keyCode)) return;
      if (ev.key === 'Escape') {
        restore(shown);
        return;
      }
      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        phScSet(entry, '');
        restore('⌨');
        return;
      }
      const mods = `${ev.altKey ? 'A' : ''}${ev.ctrlKey || ev.metaKey ? 'C' : ''}${ev.shiftKey ? 'S' : ''}`;
      const k = /^[a-z0-9]$/i.test(ev.key) ? ev.key.toUpperCase() : String(ev.keyCode);
      const keys = mods ? `${mods}+${k}` : k;
      const done = () => {
        if (holder.isConnected) restore(phKeysLabel(keys));
        phShowToast(L(`„${entry.label}”: ${phKeysLabel(keys)} - e și în Scurtături Tastatură, la ${SCRIPT_NAME}.`, `"${entry.label}": ${phKeysLabel(keys)} - also in Keyboard Shortcuts, under ${SCRIPT_NAME}.`), false);
      };
      const res = phScSet(entry, keys);
      if (res && typeof res === 'object' && res.conflict) {
        restore(shown);
        kbConfirmReplace(res.conflict, phScId(entry.key), res.others, () => {
          const r = phScReplace(entry, keys, res.conflict);
          if (r !== true) {
            phShowToast(r, true);
            return;
          }
          done();
        });
        return;
      }
      if (res !== true) {
        phShowToast(res, true);
        return;
      }
      done();
    };
    const onBlur = () => restore(shown);
    input.addEventListener('keydown', onKey);
    input.addEventListener('blur', onBlur);
    input.addEventListener('click', (ev) => ev.stopPropagation());
    scState.stopCapture = () => {
      input.removeEventListener('keydown', onKey);
      input.removeEventListener('blur', onBlur);
      scState.stopCapture = null;
    };
    input.focus();
  }

  // Right side of a menu row: "›" (sub-menu), the shortcut, or "⌨".
  function phRightEl(entry, t) {
    const right = document.createElement('span');
    right.style.cssText = 'flex: none; margin-left: 14px; opacity: 0.6; font-size: 12px;';
    if (entry.kind === 'group') {
      right.textContent = '›';
      return right;
    }
    const native = phShortcutLabel(entry.action);
    if (native) {
      right.textContent = native;
      return right;
    }
    if (entry.disabled) return right;
    const own = entry.key && !entry.action ? phOwnKeysLabel(entry.key) : '';
    right.textContent = own || '⌨';
    right.style.cursor = 'pointer';
    right.style.padding = '0 2px';
    right.title = entry.action
      ? L('Comandă WME fără tastă - click deschide Scurtături Tastatură la ea.', 'WME command without a key - click opens Keyboard Shortcuts on it.')
      : own
        ? L('Click = schimbă scurtătura (Del o șterge).', 'Click = change the shortcut (Del removes it).')
        : L('Click = alege o scurtătură de tastatură pentru acest pericol.', 'Click = pick a keyboard shortcut for this hazard.');
    right.addEventListener('mouseenter', () => {
      right.style.opacity = '1';
    });
    right.addEventListener('mouseleave', () => {
      right.style.opacity = '0.6';
    });
    right.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (entry.action) {
        closeQuickBarDropdown();
        kbOpenDialogFor(entry.action);
        return;
      }
      if (entry.key) phScCapture(entry, right, t);
    });
    return right;
  }

  // Runs WME's own handler of the entry: placement is ARMED, the user
  // clicks the road. The selection is left as it is (the native menu
  // works with a segment selected too).
  async function phArm(entry) {
    if (entry.disabled || typeof entry.run !== 'function') {
      phShowToast(
        L(`„${entry.label}” nu este disponibil acum în WME (e dezactivat și în meniul „+” > Pericol).`, `"${entry.label}" is not available in WME now (it is disabled in the "+" > Hazard menu too).`),
        true
      );
      return;
    }
    try {
      entry.run();
    } catch (e) {
      console.warn(`${SCRIPT_NAME}: pericol - handler-ul WME a dat eroare.`, e);
    }
    await phSleep(PH_ARM_CHECK_DELAY_MS);
    let armed = false;
    try {
      armed = !!sdk.Editing.isDrawingInProgress();
    } catch (e) {
      armed = false;
    }
    if (armed) {
      phShowToast(L(`„${entry.label}”: dă click pe drum ca să plasezi pericolul (Esc anulează).`, `"${entry.label}": click the road to place the hazard (Esc cancels).`), false);
    } else {
      phShowToast(L(`WME nu a pornit plasarea pentru „${entry.label}”. Încearcă din „+” > Pericol.`, `WME did not start placing "${entry.label}". Try "+" > Hazard.`), true);
    }
  }

  function phIconEl(icon) {
    const box = document.createElement('span');
    box.style.cssText = 'width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; flex: none;';
    if (icon && icon.name) {
      const w = document.createElement('wz-icon');
      w.setAttribute('name', icon.name);
      w.setAttribute('type', 'color');
      w.setAttribute('size', '18');
      box.appendChild(w);
    } else if (icon && icon.src) {
      const img = document.createElement('img');
      img.src = icon.src;
      img.alt = '';
      img.style.cssText = 'width: 20px; height: 20px; object-fit: contain;';
      box.appendChild(img);
    }
    return box;
  }

  function phPanel(t) {
    const p = document.createElement('div');
    p.style.cssText = `
      position: fixed;
      display: flex;
      flex-direction: column;
      min-width: 230px;
      max-height: calc(100vh - 16px);
      overflow-y: auto;
      padding: 4px 0;
      border-radius: 6px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.4);
      border: 1px solid ${t.menuBorder};
      background: ${t.menuBg};
      color: ${t.menuText};
      font: 400 13px/18px Arial, sans-serif;
    `;
    return p;
  }

  // One row: icon, label, then the shortcut (item) or "›" (sub-menu).
  function phRow(entry, t) {
    const row = document.createElement('div');
    const off = !!entry.disabled;
    row.style.cssText = `display: flex; align-items: center; gap: 8px; padding: 5px 10px; white-space: nowrap; cursor: ${off ? 'default' : 'pointer'}; ${off ? 'opacity: 0.45;' : ''}`;
    row.appendChild(phIconEl(entry.icon));
    const lab = document.createElement('span');
    lab.style.cssText = 'flex: 1; min-width: 0;';
    lab.textContent = entry.label;
    row.appendChild(lab);
    const right = phRightEl(entry, t);
    if (right.textContent) row.appendChild(right);
    if (off) row.title = L('Nu e disponibil acum în WME (dezactivat și în meniul nativ).', 'Not available in WME now (disabled in the native menu too).');
    if (!off) {
      row.addEventListener('mouseenter', () => {
        row.style.background = t.menuHoverBg;
      });
      row.addEventListener('mouseleave', () => {
        row.style.background = 'transparent';
      });
    }
    return row;
  }

  function phDivider(t) {
    const d = document.createElement('div');
    d.style.cssText = `height: 1px; margin: 4px 0; background: ${t.menuBorder}; flex: none;`;
    return d;
  }

  function phFillPanel(panel, entries, t, onGroup, onItemHover) {
    entries.forEach((entry) => {
      if (entry.kind === 'divider') {
        panel.appendChild(phDivider(t));
        return;
      }
      const row = phRow(entry, t);
      if (entry.kind === 'group') {
        row.addEventListener('mouseenter', () => onGroup(entry, row));
        row.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onGroup(entry, row);
        });
      } else {
        if (onItemHover) row.addEventListener('mouseenter', onItemHover);
        row.addEventListener('click', (ev) => {
          ev.stopPropagation();
          closeQuickBarDropdown();
          phArm(entry);
        });
      }
      panel.appendChild(row);
    });
  }

  function quickBarOpenPhMenu(ev, anchorEl) {
    ev.stopPropagation();
    const native = phNativeMenu();
    const tree = native ? phReadNative(native) : [];
    if (!tree.some((x) => x.kind !== 'divider')) {
      phShowToast(L('Nu am găsit meniul WME „+” > Pericol (s-a schimbat WME?). Folosește-l direct din „+”.', 'WME\'s "+" > Hazard menu was not found (did WME change?). Use it directly from "+".'), true);
      return;
    }
    closeQuickBarDropdown();
    const t = currentTheme();
    const wrap = document.createElement('div');
    wrap.className = `wme-nal-quickbar-dropdown ${PH_MENU_CLASS}`;
    wrap.style.cssText = `position: fixed; left: 0; top: 0; width: 0; height: 0; z-index: ${OWN_UI_MENU_Z_INDEX};`;
    const main = phPanel(t);
    let sub = null;
    let subOf = null;
    const closeSub = () => {
      if (sub) sub.remove();
      sub = null;
      subOf = null;
    };
    const openSub = (group, row) => {
      if (subOf === group) return;
      closeSub();
      if (group.disabled) return;
      sub = phPanel(t);
      subOf = group;
      phFillPanel(sub, group.children, t, () => {}, null);
      wrap.appendChild(sub);
      const rr = row.getBoundingClientRect();
      const sr = sub.getBoundingClientRect();
      let left = rr.right + 2;
      if (left + sr.width > window.innerWidth - 8) left = Math.max(8, rr.left - sr.width - 2);
      const top = Math.min(window.innerHeight - sr.height - 8, Math.max(8, rr.top - 5));
      sub.style.left = `${Math.round(left)}px`;
      sub.style.top = `${Math.round(top)}px`;
    };
    phFillPanel(main, tree, t, openSub, closeSub);
    wrap.appendChild(main);
    document.body.appendChild(wrap);

    // Above the toolbar when it fits, else below, else as high as needed.
    const bar = (segmentState.badge || anchorEl).getBoundingClientRect();
    const ar = anchorEl.getBoundingClientRect();
    const mr = main.getBoundingClientRect();
    const vh = window.innerHeight;
    let top = bar.top - mr.height - QUICK_BAR_DROPDOWN_GAP_PX;
    if (top < 8) {
      top = bar.bottom + QUICK_BAR_DROPDOWN_GAP_PX;
      if (top + mr.height > vh - 8) top = Math.max(8, vh - 8 - mr.height);
    }
    const left = Math.min(window.innerWidth - mr.width - 8, Math.max(8, ar.left + ar.width / 2 - mr.width / 2));
    main.style.left = `${Math.round(left)}px`;
    main.style.top = `${Math.round(top)}px`;

    segmentState.openDropdown = wrap;
    // a tick later, so the click that opened the menu does not close it
    setTimeout(() => document.addEventListener('click', handleQuickBarOutsideClick, true), 0);
  }

  // Historical note: before v0.14.4, the "+HN" quick bar button used
  // `findHnButton()`/`quickBarClickNativeHn()` below to trigger the
  // native house-number add flow (found the WME button via the
  // `w-icon-home` icon, a stable anchor independent of UI language).
  // Removed in v0.14.4: the "HN rapid" ("#HN") button fully replaces the
  // old "+HN" in the same position (see `createQuickActionBar`).

  function quickBarClickNativeRestrictions() {
    const btn = document.querySelector('wz-button.edit-restrictions');
    if (btn) btn.click();
  }

  // Re-reads current segment state via the SDK and updates the bar
  // buttons' highlight/text (highlight = light blue background, adapted
  // for light/dark, on "active" states: unpaved/headlights/HOV/toll,
  // existing restrictions) and reapplies the current theme to badge and
  // bar, so it follows any live theme change. Runs on creation + on an
  // interval, not in rAF - these states don't need per-frame refresh.
  function refreshQuickActionBar(segmentId) {
    if (!segmentState.quickBar || !segmentState.quickBarEls || segmentId == null) return;
    let segment;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId });
    } catch (e) {
      segment = null;
    }
    if (!segment) {
      removeQuickActionBar();
      return;
    }

    const t = currentTheme();
    applyBadgeTheme(segmentState.badge);
    // The bar has no background/border of its own (inherits the badge
    // container) - only the vertical separator (border-left) follows the
    // theme.
    segmentState.quickBar.style.borderLeftColor = t.barBorder;

    const els = segmentState.quickBarEls;
    Object.values(els).forEach((btn) => {
      btn.style.color = t.barText;
    });

    const flags = segment.flagAttributes || {};
    setQuickBarActive(els.btnUnpaved, !!flags.unpaved);
    setQuickBarActive(els.btnHeadlights, !!flags.headlights);
    setQuickBarActive(els.btnHov, !!flags.nearbyHOV);

    const lockNumEl = els.btnLock.querySelector('.wme-nal-quickbar-locknum');
    if (lockNumEl) lockNumEl.textContent = String((segment.lockRank || 0) + 1);

    const dirWrap = els.btnDirection;
    const wantsTwoWay = !!segment.isTwoWay;
    if (dirWrap.dataset.dir !== (wantsTwoWay ? 'two' : 'one')) {
      dirWrap.innerHTML = wantsTwoWay ? quickBarIcon('arrow-two-way', QUICK_BAR_ICON_DIR_TWOWAY_SVG) : quickBarIcon('arrow-right', QUICK_BAR_ICON_DIR_ONEWAY_SVG);
      dirWrap.dataset.dir = wantsTwoWay ? 'two' : 'one';
    }
    if (!wantsTwoWay) {
      const iconEl = dirWrap.querySelector('i, svg');
      const flip = segment.isBtoA ? 'scaleX(-1)' : '';
      if (iconEl && iconEl.style.transform !== flip) iconEl.style.transform = flip;
    }

    let tollActive = false;
    try {
      tollActive = !!sdk.DataModel.Segments.isTollSegment({ segmentId });
    } catch (e) {
      tollActive = false;
    }
    setQuickBarActive(els.btnToll, tollActive);
    setQuickBarActive(els.btnRestrictions, !!segment.hasRestrictions);
  }

  // The bar is not a separate `position: fixed` element; it's a flex row
  // appended as a child inside the same pill (`segmentState.badge`), right
  // after the length text - visually a single continuous element (badge +
  // bar). Only the badge container has its own position/z-index; the bar
  // inherits the badge's background/theme and just adds a thin vertical
  // separator.
  function createQuickActionBar(segmentId) {
    const t = currentTheme();
    const bar = document.createElement('div');
    bar.className = 'wme-nal-quickbar';
    bar.style.cssText = `
      display: flex;
      align-items: center;
      gap: 2px;
      padding-left: 6px;
      margin-left: 2px;
      border-left: 1px solid ${t.barBorder};
      pointer-events: auto;
    `;
    segmentState.badge.appendChild(bar);

    const btnUnpaved = makeQuickBarButton(quickBarIcon('unpaved-fill', QUICK_BAR_ICON_UNPAVED_SVG), L('Neasfaltat', 'Unpaved'));
    const btnHeadlights = makeQuickBarButton(quickBarIcon('headlights-fill', QUICK_BAR_ICON_HEADLIGHTS_SVG), L('Faruri obligatorii', 'Headlights required'));
    const btnHov = makeQuickBarButton(quickBarIcon('bus', QUICK_BAR_ICON_HOV_SVG), L('Lângă bandă HOV / autobuz', 'Near HOV / bus lane'));
    const btnLock = makeQuickBarButton(
      `${quickBarIcon('lock', QUICK_BAR_ICON_LOCK_SVG)}<span class="wme-nal-quickbar-locknum" style="margin-left:2px;">-</span>`,
      L('Nivel de blocare (Lock level)', 'Lock level')
    );
    const btnDirection = makeQuickBarButton(quickBarIcon('arrow-two-way', QUICK_BAR_ICON_DIR_TWOWAY_SVG), L('Direcție', 'Direction'));
    btnDirection.dataset.dir = 'two';
    // The old "+HN" button (native add flow, `quickBarClickNativeHn`/
    // `findHnButton`, removed with it) is fully replaced by "HN rapid"
    // (sequential add via SDK, see v0.14.0+), in the same bar position
    // (after Direction, before Toll).
    const btnHnRapid = settings.hnRapidTool
      ? makeQuickBarButton('<span>#HN</span>', L('HN rapid - adaugă rapid mai multe numere de imobil secvențiale', 'Quick HN - quickly add several sequential house numbers'))
      : null;
    const btnToll = makeQuickBarButton(QUICK_BAR_ICON_TOLL_SVG, L('Drum cu taxă (Toll) - click deschide fereastra de restricții', 'Toll road - click opens the restrictions window'));
    const btnRestrictions = makeQuickBarButton('<span>TBR</span>', L('Restricții (Time Based Restrictions)', 'Time Based Restrictions'));
    // "⚠️ PH" (Permanent Hazard) button - opens a copy of WME's "+" >
    // "Pericol" menu (see `quickBarOpenPhMenu`).
    const btnPh = makeQuickBarButton('<span>⚠️PH</span>', L('Adaugă Pericol Permanent', 'Add Permanent Hazard'));
    const btnMoveNodes = settings.moveNodesTool
      ? makeQuickBarButton(QUICK_BAR_ICON_MOVE_NODES_SVG, L('Mutare noduri (de-a lungul geometriei existente)', 'Move nodes (along the existing geometry)'))
      : null;
    // "Taie segmentul" (✂️, split segment) button - see the "Taie
    // segmentul" section below for full details (arm/disarm, visual
    // indicator, `splitSegment`).
    const btnCut = settings.cutSegmentTool
      ? makeQuickBarButton('<span>✂️</span>', L('Taie orice segment (X) - click apoi click pe hartă, lângă orice segment, ca să-l tai (adaugă un nod nou)', 'Cut any segment (X) - click, then click on the map next to any segment to cut it (adds a new node)'))
      : null;

    [btnUnpaved, btnHeadlights, btnHov, btnLock, btnDirection, btnHnRapid, btnToll, btnRestrictions, btnPh, btnMoveNodes, btnCut]
      .filter(Boolean)
      .forEach((b) => bar.appendChild(b));

    btnUnpaved.addEventListener('click', () => quickBarToggleUnpaved(segmentId));
    btnHeadlights.addEventListener('click', () => quickBarToggleFlag(segmentId, 'headlights'));
    btnHov.addEventListener('click', () => quickBarToggleFlag(segmentId, 'nearbyHOV'));
    btnLock.addEventListener('click', (ev) => quickBarOpenLockMenu(ev, segmentId, btnLock));
    btnDirection.addEventListener('click', (ev) => quickBarOpenDirectionMenu(ev, segmentId, btnDirection));
    // "$" (Toll) doesn't toggle hasToll directly - only highlights the
    // state (see refreshQuickActionBar) and opens the same native modal as
    // TBR.
    btnToll.addEventListener('click', () => quickBarClickNativeRestrictions());
    btnRestrictions.addEventListener('click', () => quickBarClickNativeRestrictions());
    btnPh.addEventListener('click', (ev) => quickBarOpenPhMenu(ev, btnPh));
    if (btnMoveNodes) {
      btnMoveNodes.addEventListener('click', (ev) => quickBarToggleMoveNodesPanel(ev, segmentId, btnMoveNodes));
    }
    if (btnHnRapid) {
      btnHnRapid.addEventListener('click', (ev) => quickBarToggleHnPanel(ev, segmentId, btnHnRapid));
    }
    if (btnCut) {
      btnCut.addEventListener('click', (ev) => quickBarToggleCut(ev, btnCut));
    }

    segmentState.quickBar = bar;
    segmentState.quickBarEls = {
      btnUnpaved,
      btnHeadlights,
      btnHov,
      btnLock,
      btnDirection,
      btnToll,
      btnRestrictions,
      btnPh,
      btnMoveNodes,
      btnHnRapid,
      btnCut,
    };

    refreshQuickActionBar(segmentId);
    segmentState.quickBarRefreshId = setInterval(perfFn('quickBarRefresh', () => refreshQuickActionBar(segmentState.segmentId)), 400);

    return bar;
  }

  function removeQuickActionBar() {
    if (segmentState.quickBarRefreshId) clearInterval(segmentState.quickBarRefreshId);
    segmentState.quickBarRefreshId = null;
    closeQuickBarDropdown();
    closeMoveNodesPanel();
    // Don't close the "HN rapid" panel while a sequence is ACTIVE (after
    // Start). `removeQuickActionBar` runs on every segment deselection
    // (including the periodic selection recheck, `checkSelection`), and a
    // map click near a road to place a house number almost always
    // changes/clears the native segment selection - closing the panel
    // would stop the sequence after exactly 1 placement.
    // `hnState.segmentId` is fixed at Start regardless of current
    // selection, so the panel can safely stay open while the sequence
    // runs; it only closes explicitly (X, Stop then X, or unchecking the
    // setting).
    if (!hnState.active) closeHnPanel();
    // Unlike "HN rapid", "Taie segmentul" is single-shot (see its own
    // section) - it doesn't need the same "don't close while active"
    // exception. Instead, a selection changed before the cutting click
    // must cleanly disarm the tool (remove the global viewport/document
    // listeners), otherwise it would stay stuck on the old segment.
    if (cutState.active) cutDisarm();
    if (segmentState.quickBar) segmentState.quickBar.remove();
    segmentState.quickBar = null;
    segmentState.quickBarEls = null;
  }

  // ---------------------------------------------------------------------
  // "Mutare noduri" (move nodes): select a segment, click the move-nodes
  // button, and a toolbar appears to move node A or node B inward or
  // outward by X meters, with X editable in that toolbar. Visually
  // inspired by the "WME RA Util" script (Move Nodes, at roundabouts) but
  // generalized to any segment, moving exactly the requested distance
  // (meters) instead of jumping to the next existing vertex (see
  // `walkAlongFromStart`).
  //
  // Behavior modeled on "WME RA Util" (greasyfork.org/scripts/23616-wme-ra-util):
  // "in"/"out" at a roundabout node moves the vertex shared by the 2
  // segments meeting at that node (transfers geometry from one to the
  // other, invents nothing). Generalization applied here:
  //   - "in" = shortens the SELECTED segment from that end, walking
  //     exactly `distanceMeters` along its own geometry; the "consumed"
  //     points (former node position + any intermediate vertex passed)
  //     are transferred intact to the segment connected on the other side
  //     of the node (if any) - so that segment gains exactly the shape the
  //     selected one lost, with no geometry loss.
  //   - "out" = the same operation applied to the OTHER segment connected
  //     at that node (the node moves into its territory, and the selected
  //     segment gains the geometry the other one loses). If the node is a
  //     real dead end (no other segment connected), there is no geometry
  //     to borrow, so it's linearly extrapolated (direction of the last 2
  //     points, continued) with a clear warning, since this is new,
  //     invented geometry rather than shape-preserving.
  //   - intersections / forks (3+ roads at the node): see
  //     `mnPickContinuation` (v0.66.0; up to v0.65 a fork with angles
  //     closer than 15° was refused).
  // ---------------------------------------------------------------------

  // Default move distance, 5 meters (increased from 2m).
  const MOVE_NODES_DEFAULT_DISTANCE_M = 5;

  const moveNodesState = {
    panel: null,
    segmentId: null,
    distanceInput: null,
    cleanupDrag: null,
    suppressNextOutsideClick: false,
    lengthBadges: [],
    lengthBadgesRafId: null,
    choiceEl: null, // v0.66.0: candidates when the continuation is unclear
    continuationChoice: null, // { segmentId, nodeId, contId } picked in the panel
    simplify: true, // v0.67.0: remove unneeded geometry points near the node
  };

  function closeMoveNodesPanel() {
    if (moveNodesState.cleanupDrag) moveNodesState.cleanupDrag();
    if (moveNodesState.panel) moveNodesState.panel.remove();
    moveNodesState.panel = null;
    moveNodesState.segmentId = null;
    moveNodesState.distanceInput = null;
    moveNodesState.cleanupDrag = null;
    moveNodesState.choiceEl = null;
    moveNodesState.continuationChoice = null;
    clearMoveNodesLengthBadges();
    document.removeEventListener('click', handleMoveNodesPanelOutsideClick, true);
  }

  // Avoids closing the panel right when the user releases the mouse
  // outside it after dragging the title bar.
  function handleMoveNodesPanelOutsideClick(ev) {
    if (moveNodesState.suppressNextOutsideClick) {
      moveNodesState.suppressNextOutsideClick = false;
      return;
    }
    if (
      moveNodesState.panel &&
      !moveNodesState.panel.contains(ev.target) &&
      !(segmentState.quickBarEls && segmentState.quickBarEls.btnMoveNodes && segmentState.quickBarEls.btnMoveNodes.contains(ev.target))
    ) {
      closeMoveNodesPanel();
    }
  }

  // Reuses the same length badges (`createSegmentLengthBadge`/`formatLength`)
  // and positioning as direct node selection (`activateForNode`/
  // `buildSegmentInfo`), but kept independent of `state` so it doesn't
  // conflict with a segment selected while the panel is open.
  function clearMoveNodesLengthBadges() {
    if (moveNodesState.lengthBadgesRafId) cancelAnimationFrame(moveNodesState.lengthBadgesRafId);
    moveNodesState.lengthBadgesRafId = null;
    moveNodesState.lengthBadges.forEach((info) => info.badge.remove());
    moveNodesState.lengthBadges = [];
  }

  // Rebuilds the badge set: for each end of the selected segment (Node A,
  // Node B) with 2+ connected roads, one badge per connected road at that
  // node (same as selecting that node directly). A dead end gets no badge.
  // Called on panel open and after each successful move.
  function rebuildMoveNodesLengthBadges() {
    clearMoveNodesLengthBadges();
    if (!moveNodesState.panel || !moveNodesState.segmentId) return;
    let segment = null;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId: moveNodesState.segmentId });
    } catch (e) {
      segment = null;
    }
    if (!segment) return;

    [segment.fromNodeId, segment.toNodeId].forEach((nodeId) => {
      let node = null;
      try {
        node = sdk.DataModel.Nodes.getById({ nodeId });
      } catch (e) {
        node = null;
      }
      if (!node || !node.connectedSegmentIds || node.connectedSegmentIds.length < 2) return;

      node.connectedSegmentIds.forEach((segId) => {
        let seg2 = null;
        try {
          seg2 = sdk.DataModel.Segments.getById({ segmentId: segId });
        } catch (e) {
          seg2 = null;
        }
        if (!seg2) return;
        const info = buildSegmentInfo(node, seg2);
        if (!info) return;
        info.nodeId = node.id;
        info.badge = createSegmentLengthBadge();
        moveNodesState.lengthBadges.push(info);
      });
    });

    if (moveNodesState.lengthBadges.length) {
      moveNodesState.lengthBadgesRafId = perfRaf('moveNodesLengthBadgesRafLoop', moveNodesLengthBadgesRafLoop);
    }
  }

  // Lightweight loop: repositions existing badges on pan/zoom and refreshes
  // their text, without recomputing anchors (that only happens in
  // `rebuildMoveNodesLengthBadges`).
  function moveNodesLengthBadgesRafLoop() {
    if (!moveNodesState.panel || moveNodesState.lengthBadges.length === 0) {
      moveNodesState.lengthBadgesRafId = null;
      return;
    }
    moveNodesState.lengthBadges.forEach((info) => {
      let node = null;
      try {
        node = sdk.DataModel.Nodes.getById({ nodeId: info.nodeId });
      } catch (e) {
        node = null;
      }
      let seg2 = null;
      try {
        seg2 = sdk.DataModel.Segments.getById({ segmentId: info.segmentId });
      } catch (e) {
        seg2 = null;
      }
      if (!node || !seg2) {
        info.badge.style.display = 'none';
        return;
      }
      const nodePix = sdk.Map.getPixelFromLonLat({
        lonLat: { lon: node.geometry.coordinates[0], lat: node.geometry.coordinates[1] },
      });
      const anchorPix = sdk.Map.getPixelFromLonLat({
        lonLat: { lon: info.anchorLonLat[0], lat: info.anchorLonLat[1] },
      });
      const dx = anchorPix.x - nodePix.x;
      const dy = anchorPix.y - nodePix.y;
      const dist = Math.hypot(dx, dy) || 1;
      info.badge.style.display = 'flex';
      info.badge.style.left = `${nodePix.x + (dx / dist) * LENGTH_BADGE_OFFSET_PX}px`;
      info.badge.style.top = `${nodePix.y + (dy / dist) * LENGTH_BADGE_OFFSET_PX}px`;
      info.badge.textContent = formatLength(pathLengthMeters(seg2.geometry.coordinates));
    });
    moveNodesState.lengthBadgesRafId = perfRaf('moveNodesLengthBadgesRafLoop', moveNodesLengthBadgesRafLoop);
  }

  function quickBarToggleMoveNodesPanel(ev, segmentId, anchorEl) {
    ev.stopPropagation();
    if (moveNodesState.panel && moveNodesState.segmentId === segmentId) {
      closeMoveNodesPanel();
      return;
    }
    openMoveNodesPanel(segmentId, anchorEl);
  }

  function makeMoveNodesActionButton(label, title) {
    const btn = document.createElement('div');
    btn.textContent = label;
    btn.title = title;
    btn.style.cssText = `
      flex: 1;
      text-align: center;
      padding: 4px 0;
      border-radius: 4px;
      cursor: pointer;
      font-weight: 700;
      font-size: 11px;
    `;
    return btn;
  }

  function openMoveNodesPanel(segmentId, anchorEl) {
    closeMoveNodesPanel();
    closeQuickBarDropdown();
    const t = currentTheme();

    const panel = document.createElement('div');
    panel.style.cssText = `
      position: fixed;
      z-index: ${OWN_UI_MENU_Z_INDEX};
      background: ${t.menuBg};
      border: 1px solid ${t.menuBorder};
      color: ${t.menuText};
      border-radius: 6px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.4);
      font: 400 11px/1.3 Arial, sans-serif;
      min-width: 210px;
      overflow: hidden;
    `;

    // Title bar with close button and drag handle. Panel position is not
    // persisted between openings - it always resets next to the button
    // that opened it.
    const titleBar = document.createElement('div');
    titleBar.style.cssText = `
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 6px 5px 8px;
      background: ${t.barBg};
      border-bottom: 1px solid ${t.menuBorder};
      cursor: move;
      user-select: none;
      font-weight: 700;
    `;
    const titleText = document.createElement('span');
    titleText.textContent = L('Mutare noduri', 'Move nodes');
    const closeBtn = document.createElement('span');
    closeBtn.textContent = '✕';
    closeBtn.title = L('Închide', 'Close');
    closeBtn.style.cssText = 'cursor: pointer; padding: 0 3px; font-weight: 700;';
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeMoveNodesPanel();
    });
    titleBar.appendChild(titleText);
    titleBar.appendChild(closeBtn);
    panel.appendChild(titleBar);

    const body = document.createElement('div');
    body.style.cssText = 'padding: 10px;';
    panel.appendChild(body);

    const distRow = document.createElement('div');
    distRow.style.cssText = 'display: flex; align-items: center; gap: 6px; margin-bottom: 8px;';
    const distLabel = document.createElement('span');
    distLabel.textContent = L('Distanță:', 'Distance:');
    distLabel.style.cssText = 'font-weight: 700;';
    const distInput = document.createElement('input');
    distInput.type = 'number';
    distInput.min = '0.1';
    distInput.step = '0.5';
    distInput.value = String(MOVE_NODES_DEFAULT_DISTANCE_M);
    distInput.style.cssText = `
      width: 50px;
      font: inherit;
      color: ${t.menuText};
      background: transparent;
      border: 1px solid ${t.menuBorder};
      border-radius: 3px;
      padding: 2px 4px;
    `;
    const distUnit = document.createElement('span');
    distUnit.textContent = L('metri', 'meters');
    distRow.appendChild(distLabel);
    distRow.appendChild(distInput);
    distRow.appendChild(distUnit);
    body.appendChild(distRow);
    moveNodesState.distanceInput = distInput;

    const simpRow = document.createElement('label');
    simpRow.style.cssText = 'display: flex; align-items: center; gap: 6px; margin-bottom: 8px; cursor: pointer;';
    simpRow.title = L('După fiecare mutare, pe drumurile modificate, până la ~25 m de nod: scoate punctele de geometrie aflate practic în linie (cot ≤ 2° și abatere ≤ 0,5 m) sau dublate. Restul drumului și formele intenționate rămân.', 'After each move, on the changed roads, up to ~25 m from the node: removes geometry points that are practically in line (bend ≤ 2° and offset ≤ 0.5 m) or duplicated. The rest of the road and deliberate shapes stay.');
    const simpBox = document.createElement('input');
    simpBox.type = 'checkbox';
    simpBox.checked = moveNodesState.simplify !== false;
    simpBox.addEventListener('change', () => {
      moveNodesState.simplify = simpBox.checked;
    });
    const simpText = document.createElement('span');
    simpText.textContent = L('Curăță punctele inutile de lângă nod', 'Clean up unneeded points near the node');
    simpRow.appendChild(simpBox);
    simpRow.appendChild(simpText);
    body.appendChild(simpRow);

    function buildNodeRow(labelText, whichEnd) {
      const row = document.createElement('div');
      row.style.cssText = 'display: flex; align-items: center; gap: 6px; margin-bottom: 6px;';
      const label = document.createElement('span');
      label.textContent = labelText;
      label.style.cssText = 'font-weight: 700; width: 46px; flex: 0 0 auto;';
      const btnIn = makeMoveNodesActionButton('In', L(`Mută Nod ${whichEnd} spre interiorul segmentului`, `Move node ${whichEnd} inward along the segment`));
      const btnOut = makeMoveNodesActionButton('Out', L(`Mută Nod ${whichEnd} spre exteriorul segmentului`, `Move node ${whichEnd} outward from the segment`));
      [btnIn, btnOut].forEach((b) => {
        b.style.background = t.barBg;
        b.style.border = `1px solid ${t.barBorder}`;
        b.addEventListener('mouseenter', () => {
          b.style.background = t.menuHoverBg;
        });
        b.addEventListener('mouseleave', () => {
          b.style.background = t.barBg;
        });
      });
      btnIn.addEventListener('click', () => runMoveNode(segmentId, whichEnd, 'in'));
      btnOut.addEventListener('click', () => runMoveNode(segmentId, whichEnd, 'out'));
      row.appendChild(label);
      row.appendChild(btnIn);
      row.appendChild(btnOut);
      return row;
    }

    body.appendChild(buildNodeRow(L('Nod A', 'Node A'), 'A'));
    body.appendChild(buildNodeRow(L('Nod B', 'Node B'), 'B'));
    const choiceEl = document.createElement('div');
    body.appendChild(choiceEl);
    moveNodesState.choiceEl = choiceEl;

    // Neighboring segment lengths are shown as map badges, not in the
    // panel - see `rebuildMoveNodesLengthBadges`.

    document.body.appendChild(panel);

    // Default position is to the side of the quick bar (right, or left if
    // there's no room) so it doesn't cover the selected segment. Still
    // fully repositionable by dragging the title bar.
    const anchorRect = anchorEl.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = anchorRect.right + QUICK_BAR_DROPDOWN_GAP_PX;
    if (left + panelRect.width + 8 > vw) {
      left = anchorRect.left - panelRect.width - QUICK_BAR_DROPDOWN_GAP_PX;
    }
    left = Math.min(vw - panelRect.width - 8, Math.max(8, left));
    let top = anchorRect.top;
    top = Math.min(vh - panelRect.height - 8, Math.max(8, top));
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(top)}px`;

    // Free dragging via the title bar - position is not persisted between
    // openings.
    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let panelStartLeft = 0;
    let panelStartTop = 0;
    function onDragMove(ev) {
      if (!dragging) return;
      const dx = ev.clientX - dragStartX;
      const dy = ev.clientY - dragStartY;
      panel.style.left = `${Math.round(panelStartLeft + dx)}px`;
      panel.style.top = `${Math.round(panelStartTop + dy)}px`;
    }
    function onDragEnd() {
      dragging = false;
      moveNodesState.suppressNextOutsideClick = true;
      document.removeEventListener('mousemove', onDragMove);
      document.removeEventListener('mouseup', onDragEnd);
    }
    titleBar.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      dragging = true;
      dragStartX = ev.clientX;
      dragStartY = ev.clientY;
      const rect = panel.getBoundingClientRect();
      panelStartLeft = rect.left;
      panelStartTop = rect.top;
      document.addEventListener('mousemove', onDragMove);
      document.addEventListener('mouseup', onDragEnd);
    });
    moveNodesState.cleanupDrag = () => {
      document.removeEventListener('mousemove', onDragMove);
      document.removeEventListener('mouseup', onDragEnd);
    };

    moveNodesState.panel = panel;
    moveNodesState.segmentId = segmentId;
    rebuildMoveNodesLengthBadges();
    setTimeout(() => document.addEventListener('click', handleMoveNodesPanelOutsideClick, true), 0);
  }

  function getMoveNodesDistance() {
    const raw = moveNodesState.distanceInput ? parseFloat(moveNodesState.distanceInput.value) : NaN;
    if (!isFinite(raw) || raw <= 0) return MOVE_NODES_DEFAULT_DISTANCE_M;
    return raw;
  }

  // Orients a coordinate clone so the working end (Node A or B) is at
  // index 0, letting `walkAlongFromStart` be reused for either end.
  // `reversed` tells the caller to reverse the result back before saving
  // it as segment geometry.
  function orientCoordsForEnd(coords, whichEnd) {
    if (whichEnd === 'A') return { working: coords.map((c) => c.slice()), reversed: false };
    return { working: coords.slice().reverse().map((c) => c.slice()), reversed: true };
  }

  function restoreOrientation(coords, wasReversed) {
    return wasReversed ? coords.slice().reverse() : coords;
  }

  // Applies `removedCoords` (ordered from the old node to the new point,
  // including the old node) to `otherSegment`, which touches the same
  // node at either its A (fromNodeId) or B (toNodeId) end. Returns the
  // full new geometry for `otherSegment`.
  function spliceIntoOtherSegment(otherSegment, nodeId, removedCoords, newPoint) {
    const rest = removedCoords.slice(1); // excludes the old node itself (already the last/first point of otherSegment)
    if (otherSegment.toNodeId === nodeId) {
      return [...otherSegment.geometry.coordinates.map((c) => c.slice()), ...rest, newPoint.slice()];
    }
    // otherSegment.fromNodeId === nodeId
    return [newPoint.slice(), ...rest.slice().reverse(), ...otherSegment.geometry.coordinates.map((c) => c.slice())];
  }

  // Continuation at a node with 2+ other roads (v0.66.0, Paul: a motorway
  // exit - A1 + ramp at 14° - was refused after one move, "fără o
  // continuare clară"). Each other road gets its angle to the straight-on
  // direction (opposite of the selected segment's own bearing from the
  // node). Roads within `NODE_CONTINUITY_MAX_DEG` are "in the cone".
  //  - "in" never needs a choice: the node walks along the SELECTED
  //    segment; the vacated path goes to the continuation when it is
  //    clear (else to nobody), every other road keeps its angle (v0.67.0;
  //    in v0.66.0 every road in the cone took the path and they
  //    overlapped).
  //  - "out" walks along ONE road: the clear winner by angle (best in the
  //    cone and `NODE_CONTINUITY_MARGIN_DEG` better than the runner-up),
  //    else among the cone the one with the same named street, then the
  //    same road type, then the only non-ramp; still tied -> the panel
  //    lists the candidates and the user picks (remembered for this node
  //    while the panel is open). Nothing in the cone -> a clear message.
  //  - Before any write every connected road must be loaded (else WME
  //    would keep a stale end). The other roads: `mnKeepAngleGeometry`.
  const NODE_CONTINUITY_MAX_DEG = 45;
  const NODE_CONTINUITY_MARGIN_DEG = 15;
  const MOVE_NODES_RAMP_TYPE = 4;

  function bearingFromNode(seg, nodeId) {
    const coords = seg.geometry.coordinates;
    if (!coords || coords.length < 2) return null;
    const fromStart = seg.fromNodeId === nodeId;
    const p0 = fromStart ? coords[0] : coords[coords.length - 1];
    const p1 = fromStart ? coords[1] : coords[coords.length - 2];
    return bearingDeg(p0[0], p0[1], p1[0], p1[1]);
  }

  function angularDiffDeg(a, b) {
    let d = Math.abs(a - b) % 360;
    if (d > 180) d = 360 - d;
    return d;
  }

  function mnStreetName(seg) {
    try {
      const st = seg.primaryStreetId != null ? sdk.DataModel.Streets.getById({ streetId: seg.primaryStreetId }) : null;
      return (st && st.name) || '';
    } catch (e) {
      return '';
    }
  }

  // Other roads at the node: [{ id, seg, diff, side }] (sorted by diff),
  // or null if one of them is not loaded.
  function mnCandidates(segment, nodeId, otherIds) {
    const own = bearingFromNode(segment, nodeId);
    const expected = own === null ? null : (own + 180) % 360;
    const out = [];
    for (const id of otherIds) {
      let seg = null;
      try {
        seg = sdk.DataModel.Segments.getById({ segmentId: id });
      } catch (e) {
        seg = null;
      }
      if (!seg || !seg.geometry || !Array.isArray(seg.geometry.coordinates)) return null;
      const b = bearingFromNode(seg, nodeId);
      const diff = b === null || expected === null ? Infinity : angularDiffDeg(b, expected);
      const signed = b === null || expected === null ? 0 : ((b - expected + 540) % 360) - 180;
      out.push({ id, seg, diff, side: signed });
    }
    return out.sort((a, b) => a.diff - b.diff);
  }

  // { id } | { ambiguous: [cands] } | { none: true } - see above.
  function mnPickContinuation(segment, cands) {
    if (cands.length === 1) return { id: cands[0].id };
    if (cands[0].diff < NODE_CONTINUITY_MAX_DEG && cands[1].diff - cands[0].diff >= NODE_CONTINUITY_MARGIN_DEG) return { id: cands[0].id };
    let pool = cands.filter((c) => c.diff < NODE_CONTINUITY_MAX_DEG);
    if (!pool.length) return { none: true };
    const narrow = (test) => {
      const hit = pool.filter(test);
      if (hit.length) pool = hit;
      return pool.length === 1;
    };
    const name = mnStreetName(segment);
    if (name && narrow((c) => mnStreetName(c.seg) === name)) return { id: pool[0].id };
    if (narrow((c) => c.seg.roadType === segment.roadType)) return { id: pool[0].id };
    if (narrow((c) => c.seg.roadType !== MOVE_NODES_RAMP_TYPE)) return { id: pool[0].id };
    return { ambiguous: cands.filter((c) => c.diff < NODE_CONTINUITY_MAX_DEG) };
  }

  function mnCandidateLabel(c) {
    const name = mnStreetName(c.seg) || roadTypeLabel(c.seg);
    const a = Math.round(Math.abs(c.side));
    const dir = a < 5 ? L('drept înainte', 'straight on') : c.side > 0 ? L(`${a}° dreapta`, `${a}° right`) : L(`${a}° stânga`, `${a}° left`);
    return `${name} · ${dir}`;
  }

  // Shows the candidates in the panel; a click remembers the choice for
  // this node and repeats the move.
  function mnShowChoice(segmentId, whichEnd, nodeId, cands) {
    const box = moveNodesState.choiceEl;
    if (!box) return;
    box.textContent = '';
    const t = currentTheme();
    const head = document.createElement('div');
    head.style.cssText = 'font-weight: 700; margin: 2px 0 4px;';
    head.textContent = L(`Nod ${whichEnd} - pe ce drum mut nodul?`, `Node ${whichEnd} - along which road?`);
    box.appendChild(head);
    cands.forEach((c) => {
      const b = makeMoveNodesActionButton(mnCandidateLabel(c), L(`Mută nodul de-a lungul segmentului ${c.id}`, `Move the node along segment ${c.id}`));
      b.style.cssText += `display: block; margin-bottom: 4px; padding: 4px 6px; text-align: left; background: ${t.barBg}; border: 1px solid ${t.barBorder}; white-space: nowrap;`;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        moveNodesState.continuationChoice = { segmentId, nodeId, contId: c.id };
        box.textContent = '';
        runMoveNode(segmentId, whichEnd, 'out');
      });
      box.appendChild(b);
    });
  }

  // v0.67.0 (Paul: after moving node B of the A1 exit, both A1 and the
  // ramp got extra geometry points and the ramp left the node at a
  // different angle; keep the angle each road leaves the node with, and
  // remove the unneeded points automatically, like WME Toolbox's simplify).
  //  - Angle kept: a road that is not the one the node walks along keeps
  //    its first edge parallel - its first geometry point is moved by the
  //    same offset as the node (a straight 2-point road gets one new point
  //    on its old direction, at most `MOVE_NODES_FIRST_EDGE_MAX_M` from the
  //    node, only when going straight would turn it by more than
  //    `MOVE_NODES_KEEP_ANGLE_MIN_DEG`). Points the moved one would leave
  //    behind (a hairpin) are dropped.
  //  - The continuation (the road the node walks along, or that takes the
  //    vacated path on "in") keeps the exact path of the road.
  //  - Clean-up near the node (inspired by "WME E85 Simplify Street
  //    Geometry": angle + short-fragment rules; Toolbox is said to protect
  //    segment ends): on the rewritten roads, up to
  //    `MOVE_NODES_SIMPLIFY_RADIUS_M` (or 3 x the distance) from the node,
  //    a point is removed when the road turns there by at most
  //    `MOVE_NODES_SIMPLIFY_TURN_DEG` AND it is at most
  //    `MOVE_NODES_SIMPLIFY_LATERAL_M` off the line between its neighbours
  //    (or it duplicates the previous point). Deliberate shapes (curves,
  //    micro-doglegs) stay; the points placed to keep an angle are
  //    protected; the rest of the road is not touched.
  const MOVE_NODES_FIRST_EDGE_MAX_M = 15;
  const MOVE_NODES_KEEP_ANGLE_MIN_DEG = 1;
  const MOVE_NODES_SIMPLIFY_RADIUS_M = 25;
  const MOVE_NODES_SIMPLIFY_TURN_DEG = 2;
  const MOVE_NODES_SIMPLIFY_LATERAL_M = 0.5;

  // lon/lat -> local meters around `ref`
  function mnLocal(ref) {
    const kx = Math.cos((ref[1] * Math.PI) / 180) * 111320;
    return (p) => [(p[0] - ref[0]) * kx, (p[1] - ref[1]) * 111320];
  }

  // coordinates of `seg` (or `coords` in its order) starting at the node
  function mnNodeFirst(seg, nodeId, coords) {
    const c = (coords || seg.geometry.coordinates).map((p) => p.slice());
    return seg.fromNodeId === nodeId ? c : c.reverse();
  }

  function mnSegmentOrder(seg, nodeId, w) {
    return seg.fromNodeId === nodeId ? w : w.slice().reverse();
  }

  // Node-first geometry of a road that keeps its first edge parallel when
  // its node moves to `newP` (see above): { w, protect }; null = straight
  // line is fine (`moveNode` alone).
  function mnKeepAngleGeometry(seg, nodeId, newP) {
    const w = mnNodeFirst(seg, nodeId);
    if (w.length < 2 || seg.fromNodeId === seg.toNodeId) return null;
    const oldP = w[0];
    const xy = mnLocal(newP);
    if (w.length === 2) {
      const e = xy(w[1]);
      const o = xy(oldP);
      const before = Math.atan2(e[1] - o[1], e[0] - o[0]);
      const after = Math.atan2(e[1], e[0]);
      let turn = Math.abs(before - after) * (180 / Math.PI);
      if (turn > 180) turn = 360 - turn;
      if (turn <= MOVE_NODES_KEEP_ANGLE_MIN_DEG) return null;
      const len = Math.hypot(e[0] - o[0], e[1] - o[1]);
      if (!len) return null;
      const t = Math.min(len / 2, MOVE_NODES_FIRST_EDGE_MAX_M) / len;
      const q = [newP[0] + (w[1][0] - oldP[0]) * t, newP[1] + (w[1][1] - oldP[1]) * t];
      return { w: [newP.slice(), q, w[1].slice()], protect: new Set([1]) };
    }
    const shift = [newP[0] - oldP[0], newP[1] - oldP[1]];
    const v1 = [w[1][0] + shift[0], w[1][1] + shift[1]];
    const pv = xy(v1);
    const reach = 2 * Math.hypot(...xy(oldP)) + 1;
    const ahead = (p) => {
      const r = xy(p);
      return (r[0] - pv[0]) * pv[0] + (r[1] - pv[1]) * pv[1] > 0 || Math.hypot(r[0] - pv[0], r[1] - pv[1]) > reach;
    };
    const rest = w.slice(2);
    while (rest.length > 1 && !ahead(rest[0])) rest.shift();
    if (!ahead(rest[rest.length - 1])) return { w: [newP.slice(), ...rest], protect: new Set() };
    return { w: [newP.slice(), v1, ...rest], protect: new Set([1]) };
  }

  // Removes unneeded points near the node from a node-first geometry (see
  // above). Returns { w, removed }.
  function mnSimplifyNear(w, protect, radiusM) {
    if (w.length < 3) return { w, removed: 0 };
    const xy = mnLocal(w[0]);
    const p = w.map(xy);
    const keep = [0];
    let along = 0;
    let removed = 0;
    for (let i = 1; i < w.length - 1; i++) {
      along += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      if (protect.has(i) || along > radiusM) {
        keep.push(i);
        continue;
      }
      const a = p[keep[keep.length - 1]];
      const v = p[i];
      const b = p[i + 1];
      const ax = v[0] - a[0];
      const ay = v[1] - a[1];
      const bx = b[0] - v[0];
      const by = b[1] - v[1];
      const la = Math.hypot(ax, ay);
      const lb = Math.hypot(bx, by);
      if (la < 0.05) {
        removed++;
        continue;
      }
      if (lb < 0.05) {
        keep.push(i);
        continue;
      }
      const turn = (Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)))) * 180) / Math.PI;
      const cx = b[0] - a[0];
      const cy = b[1] - a[1];
      const lc = Math.hypot(cx, cy);
      const off = lc ? Math.abs(cx * ay - cy * ax) / lc : la;
      if (turn <= MOVE_NODES_SIMPLIFY_TURN_DEG && off <= MOVE_NODES_SIMPLIFY_LATERAL_M) {
        removed++;
        continue;
      }
      keep.push(i);
    }
    keep.push(w.length - 1);
    return { w: keep.map((i) => w[i]), removed };
  }

  function moveNodesToastAnchor() {
    return moveNodesState.panel ? moveNodesState.panel.getBoundingClientRect() : null;
  }

  // Applies a move: `moveNode` first, then every rewritten geometry (each
  // ending exactly at `point`) - see the IMPORTANT note in `runMoveNode`.
  // `parts`: [{ seg, w (node-first), protect }] - cleaned near the node
  // when the panel option is on. Returns the number of removed points, or
  // -1 if moveNode failed.
  function mnApply(nodeId, point, parts, distanceMeters) {
    const radius = Math.max(MOVE_NODES_SIMPLIFY_RADIUS_M, 3 * distanceMeters);
    let removed = 0;
    const updates = parts.map((pt) => {
      let w = pt.w;
      if (moveNodesState.simplify !== false) {
        const r = mnSimplifyNear(w, pt.protect || new Set(), radius);
        w = r.w;
        removed += r.removed;
      }
      w[0] = point.slice();
      return { id: pt.seg.id, coords: mnSegmentOrder(pt.seg, nodeId, w) };
    });
    try {
      sdk.DataModel.Nodes.moveNode({ id: nodeId, geometry: { type: 'Point', coordinates: point } });
    } catch (e) {
      console.error(`${SCRIPT_NAME}: mutare noduri - eșec la moveNode.`, e);
      return -1;
    }
    updates.forEach((u) => updateSegmentSafe(u.id, { geometry: { type: 'LineString', coordinates: u.coords } }));
    return removed;
  }

  // The roads that keep their angle (all except `skip`), as parts.
  function mnKeepAngleParts(cands, skip, nodeId, point) {
    const parts = [];
    cands.forEach((c) => {
      if (skip.includes(c)) return;
      const g = mnKeepAngleGeometry(c.seg, nodeId, point);
      if (g) parts.push({ seg: c.seg, w: g.w, protect: g.protect });
    });
    return parts;
  }

  function runMoveNode(segmentId, whichEnd, direction) {
    const distanceMeters = getMoveNodesDistance();
    const anchor = moveNodesToastAnchor();
    if (moveNodesState.choiceEl) moveNodesState.choiceEl.textContent = '';
    let segment;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId });
    } catch (e) {
      segment = null;
    }
    if (!segment) return;

    const nodeId = whichEnd === 'A' ? segment.fromNodeId : segment.toNodeId;
    let node;
    try {
      node = sdk.DataModel.Nodes.getById({ nodeId });
    } catch (e) {
      node = null;
    }
    if (!node) {
      phShowToast(L('Nu am putut citi nodul selectat.', 'Could not read the selected node.'), true, anchor);
      return;
    }

    const otherSegmentIds = (node.connectedSegmentIds || []).filter((id) => id !== segmentId);
    const cands = mnCandidates(segment, nodeId, otherSegmentIds);
    if (!cands) {
      phShowToast(
        L(`Nu toate drumurile conectate la Nod ${whichEnd} sunt încărcate - mută / micșorează harta ca WME să le încarce, apoi încearcă din nou.`, `Not all roads connected to node ${whichEnd} are loaded - pan / zoom out so WME loads them, then try again.`),
        true,
        anchor
      );
      return;
    }

    // IMPORTANT: sdk.DataModel.Nodes.moveNode(...) must be called BEFORE any
    // updateSegment that rewrites the coordinate array of a segment
    // touching that node. If updateSegment runs first with an end
    // coordinate different from the node's current position, WME treats it
    // as the segment detaching from the node and creates a new temporary
    // node (negative ID) at that point instead - the original shared node
    // ends up orphaned (empty connectedSegmentIds) while each segment gets
    // its own phantom node, silently corrupting the topology with no error.
    // moveNode alone moves the shared vertex of every connected segment
    // (keeping fromNodeId/toNodeId) but does not walk along the geometry,
    // so: (1) moveNode to the final position, (2) updateSegment on each
    // rewritten segment with an end that already matches it. All
    // geometries are read and computed before (1) (`mnApply`).
    const done = (removed) => {
      if (removed > 0) {
        phShowToast(
          L(`Nod ${whichEnd} mutat; am scos ${removed} ${removed === 1 ? 'punct de geometrie inutil' : 'puncte de geometrie inutile'} de lângă nod.`, `Node ${whichEnd} moved; removed ${removed} unneeded geometry ${removed === 1 ? 'point' : 'points'} near the node.`),
          false,
          anchor
        );
      }
      rebuildMoveNodesLengthBadges();
    };

    if (direction === 'in') {
      const { working, reversed } = orientCoordsForEnd(segment.geometry.coordinates, whichEnd);
      const result = walkAlongFromStart(working, distanceMeters);
      if (!result) {
        phShowToast(L(`Segmentul selectat e prea scurt pentru a muta Nod ${whichEnd} cu ${distanceMeters} m spre interior.`, `The selected segment is too short to move node ${whichEnd} ${distanceMeters} m inward.`), true, anchor);
        return;
      }
      // the continuation (if clear) takes the vacated path; every other
      // road keeps its angle
      let cont = null;
      if (cands.length === 1) cont = cands[0];
      else if (cands.length > 1) {
        const pick = mnPickContinuation(segment, cands);
        if (pick.id != null) cont = cands.find((c) => c.id === pick.id) || null;
      }
      const parts = [{ seg: segment, w: mnNodeFirst(segment, nodeId, restoreOrientation(result.keptCoords, reversed)) }];
      if (cont) parts.push({ seg: cont.seg, w: mnNodeFirst(cont.seg, nodeId, spliceIntoOtherSegment(cont.seg, nodeId, result.removedCoords, result.point)) });
      parts.push(...mnKeepAngleParts(cands, cont ? [cont] : [], nodeId, result.point));
      const removed = mnApply(nodeId, result.point, parts, distanceMeters);
      if (removed >= 0) done(removed);
      return;
    }

    // direction === 'out'
    if (!cands.length) {
      const { working, reversed } = orientCoordsForEnd(segment.geometry.coordinates, whichEnd);
      if (working.length < 2) return;
      const bearing = bearingDeg(working[1][0], working[1][1], working[0][0], working[0][1]);
      const newPoint = destinationPoint(working[0][0], working[0][1], bearing, distanceMeters);
      const removed = mnApply(nodeId, newPoint, [{ seg: segment, w: mnNodeFirst(segment, nodeId, restoreOrientation([newPoint, ...working], reversed)) }], distanceMeters);
      if (removed < 0) return;
      phShowToast(
        L(`Nod ${whichEnd} extins ${distanceMeters} m dincolo de capătul drumului (extrapolare liniară - nu exista geometrie acolo).`, `Node ${whichEnd} extended ${distanceMeters} m beyond the end of the road (linear extrapolation - there was no geometry there).`),
        false,
        anchor
      );
      rebuildMoveNodesLengthBadges();
      return;
    }

    const ch = moveNodesState.continuationChoice;
    let contId = null;
    if (ch && ch.segmentId === segmentId && ch.nodeId === nodeId && cands.some((c) => c.id === ch.contId)) {
      contId = ch.contId;
    } else {
      const pick = mnPickContinuation(segment, cands);
      if (pick.ambiguous) {
        mnShowChoice(segmentId, whichEnd, nodeId, pick.ambiguous);
        phShowToast(L(`Nod ${whichEnd}: alege în panou drumul pe care se mută nodul.`, `Node ${whichEnd}: pick in the panel the road to move the node along.`), false, anchor);
        return;
      }
      if (pick.none) {
        phShowToast(
          L(`Nod ${whichEnd}: niciun drum nu continuă în linie (toate sunt la peste ${NODE_CONTINUITY_MAX_DEG}°) - nu am de-a lungul cărui drum să mut nodul spre exterior.`, `Node ${whichEnd}: no road continues straight on (all are over ${NODE_CONTINUITY_MAX_DEG}°) - there is no road to move the node along.`),
          true,
          anchor
        );
        return;
      }
      contId = pick.id;
    }
    const cont = cands.find((c) => c.id === contId);
    const otherWhichEnd = cont.seg.fromNodeId === nodeId ? 'A' : 'B';
    const { working: otherWorking, reversed: otherReversed } = orientCoordsForEnd(cont.seg.geometry.coordinates, otherWhichEnd);
    const result = walkAlongFromStart(otherWorking, distanceMeters);
    if (!result) {
      phShowToast(
        L(`Nu există suficientă geometrie pe segmentul conectat pentru a muta Nod ${whichEnd} cu ${distanceMeters} m spre exterior.`, `Not enough geometry on the connected segment to move node ${whichEnd} ${distanceMeters} m outward.`),
        true,
        anchor
      );
      return;
    }
    const parts = [
      { seg: cont.seg, w: mnNodeFirst(cont.seg, nodeId, restoreOrientation(result.keptCoords, otherReversed)) },
      { seg: segment, w: mnNodeFirst(segment, nodeId, spliceIntoOtherSegment(segment, nodeId, result.removedCoords, result.point)) },
      ...mnKeepAngleParts(cands, [cont], nodeId, result.point),
    ];
    const removed = mnApply(nodeId, result.point, parts, distanceMeters);
    if (removed >= 0) done(removed);
  }

  // ---------------------------------------------------------------------
  // "HN rapid" - quick sequential house-number placement. Free-form prefix
  // (can include "-" or "/") plus an incrementing/decrementing suffix
  // (letter A-Z, no diacritics, always uppercase, or a number), starting
  // by default from "A"/"1" (editable).
  //
  // Design notes:
  //  1. Placement goes directly through the SDK
  //     (sdk.DataModel.HouseNumbers.addHouseNumber) rather than the native
  //     UI flow - the native editable chip lives in Shadow DOM (Stencil
  //     `wz-*` components) and could not be reliably found/read/written
  //     via `document.querySelector` from the injected script.
  //     Note: unlike `moveNode`/`updateSegment`, `addHouseNumber` is not a
  //     direct server write - it goes through the same local "unsaved
  //     changes" buffer as native edits (each call increments the "Save"
  //     button counter and highlights the segment magenta; native Undo
  //     fully reverts it, counter back to 0, with nothing sent to the
  //     server until Save is pressed).
  //  2. Added numbers attach only to the segment selected at Start time
  //     (not the segment nearest to the click).
  //  3. Duplicate checking covers the whole street (all segments sharing
  //     `primaryStreetId`, or listing it in `alternateStreetIds`), not just
  //     the selected segment, since WME rejects a duplicate on save
  //     regardless of segment as long as it's the same street.
  //
  // The flow is "Start -> click on map -> current number is added directly,
  // one at a time", with no interaction with the native HN-add UI. The
  // separate "+HN" button (which opened that native flow) was removed;
  // "HN rapid" replaces it in the quick bar.
  // ---------------------------------------------------------------------

  const hnState = {
    panel: null,
    body: null,
    t: null,
    cleanupDrag: null,
    suppressNextOutsideClick: false,
    segmentId: null, // segment selected at Start, fixed for the whole sequence
    mode: 'number', // 'number' | 'letter'
    direction: 'inc', // 'inc' | 'dec'
    prefix: '',
    current: null, // current suffix value (string)
    existingNumbers: null, // Set<string> (uppercase) - numbers already on the street, snapshotted at Start
    active: false, // true after Start, until Stop
    mapClickHandler: null,
    mouseMoveHandler: null,
    mouseDownHandler: null,
    // Stack of HNs placed by the sequence, in placement order - each
    // element `{ id, suffix, key }`, used to detect native Undo (see
    // `hnHandleHouseNumbersRemoved`). `id` is the (negative, local) ID from
    // the `wme-house-number-added` event, `suffix` is the suffix value
    // current in `hnState.current` at placement time (what we revert to if
    // this HN is undone), `key` is the form stored in
    // `hnState.existingNumbers` (prefix+suffix, uppercase).
    placedStack: [],
    // Handler registered on `wme-data-model-objects-removed` while the
    // sequence is active - see Start/Stop below.
    removedHandler: null,
    // Position/time of the last `mousedown` on the map while the sequence
    // is active - used by `hnHandleMapClick` to distinguish a short click
    // (valid placement) from a click-and-drag (map pan) or a held press -
    // see `HN_CLICK_MAX_DRAG_PX`/`HN_CLICK_MAX_HOLD_MS` below.
    mouseDownX: null,
    mouseDownY: null,
    mouseDownAt: null,
    segmentCoords: null, // lon/lat geometry of the segment fixed at Start - for snap anchoring
    streetId: null, // primary street of the Start segment - HNs go to any segment of this street
    scopeCache: null, // { at, segments: [{ id, coords }] } - see `hnScopeSegments`
    scopeFetchedKey: null, // sorted segment ids the existing-number set was fetched for
    indicatorEl: null, // SVG overlay with the anchor point + dotted line
    indicatorDot: null,
    indicatorLine: null,
    prefixInput: null,
    startValueInput: null,
    modeButtons: null,
    dirButtons: null,
    nextValueEl: null,
    alertEl: null,
  };

  function hnToastAnchor() {
    return hnState.panel ? hnState.panel.getBoundingClientRect() : null;
  }

  function closeHnPanel() {
    hnStopSequence();
    if (hnState.cleanupDrag) hnState.cleanupDrag();
    if (hnState.panel) hnState.panel.remove();
    hnState.panel = null;
    hnState.body = null;
    hnState.cleanupDrag = null;
    hnState.prefixInput = null;
    hnState.startValueInput = null;
    hnState.modeButtons = null;
    hnState.dirButtons = null;
    hnState.nextValueEl = null;
    hnDismissDuplicateAlert();
    document.removeEventListener('click', handleHnPanelOutsideClick, true);
  }

  // While a sequence is active, map clicks are part of the placement flow
  // and fall "outside" the panel, so only Stop/X close it. In the setup
  // form state an outside click closes it, like "Move nodes".
  function handleHnPanelOutsideClick(ev) {
    if (hnState.suppressNextOutsideClick) {
      hnState.suppressNextOutsideClick = false;
      return;
    }
    if (hnState.active) return;
    if (
      hnState.panel &&
      !hnState.panel.contains(ev.target) &&
      !(segmentState.quickBarEls && segmentState.quickBarEls.btnHnRapid && segmentState.quickBarEls.btnHnRapid.contains(ev.target))
    ) {
      closeHnPanel();
    }
  }

  function quickBarToggleHnPanel(ev, segmentId, anchorEl) {
    ev.stopPropagation();
    if (hnState.panel) {
      closeHnPanel();
      return;
    }
    openHnPanel(segmentId, anchorEl);
  }

  function hnMakeToggleButton(label, title) {
    const btn = document.createElement('div');
    btn.textContent = label;
    btn.title = title || '';
    btn.style.cssText = `
      flex: 1;
      text-align: center;
      padding: 4px 0;
      border-radius: 4px;
      cursor: pointer;
      font-weight: 700;
      font-size: 11px;
    `;
    return btn;
  }

  function hnStyleToggleGroup(buttons, activeIndex, t) {
    buttons.forEach((b, i) => {
      b.style.background = i === activeIndex ? t.menuHoverBg : t.barBg;
      b.style.border = `1px solid ${t.barBorder}`;
    });
  }

  // Valid letter suffix: A-Z only, no diacritics. Sanitized on every
  // keystroke, not just on Start: strips anything outside A-Z, uppercases
  // lowercase letters, keeps only the first remaining character.
  function hnSanitizeLetterInput(raw) {
    return (raw || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
  }

  // Next suffix value, or `null` when the sequence ends naturally (letter
  // past "Z"/before "A", or number below 1). We don't wrap (e.g. Z -> AA);
  // the sequence just stops.
  function hnNextSuffix(current, mode, direction) {
    if (mode === 'letter') {
      const code = current.charCodeAt(0);
      const nextCode = direction === 'inc' ? code + 1 : code - 1;
      if (nextCode < 65 || nextCode > 90) return null;
      return String.fromCharCode(nextCode);
    }
    const n = parseInt(current, 10);
    if (!isFinite(n)) return null;
    const next = direction === 'inc' ? n + 1 : n - 1;
    if (next < 1) return null;
    return String(next);
  }

  function hnCandidateNumber() {
    return `${hnState.prefix}${hnState.current}`;
  }

  // All segment IDs on the same street as the given segment: matching
  // `primaryStreetId`, or having it in `alternateStreetIds`. Duplicate
  // checks run against the whole street, not just this segment. There's
  // no dedicated SDK method for this, so we filter
  // `DataModel.Segments.getAll()` (currently loaded segments). A segment
  // with no `primaryStreetId` (unnamed road) is scoped to itself only.
  function hnStreetScopeSegmentIds(segment) {
    if (!segment.primaryStreetId) return [segment.id];
    let all;
    try {
      all = sdk.DataModel.Segments.getAll();
    } catch (e) {
      return [segment.id];
    }
    return all
      .filter(
        (s) =>
          s.primaryStreetId === segment.primaryStreetId ||
          (s.alternateStreetIds || []).includes(segment.primaryStreetId)
      )
      .map((s) => s.id);
  }

  async function hnRefreshExistingNumbers(segment) {
    const segmentIds = hnStreetScopeSegmentIds(segment);
    let list = [];
    try {
      // Takes `{ segmentIds }` as an object, not a positional array (same
      // gotcha as `addHouseNumber` below) - the public SDK docs are wrong here.
      list = await sdk.DataModel.HouseNumbers.fetchHouseNumbers({ segmentIds });
    } catch (e) {
      console.error(`${SCRIPT_NAME}: HN rapid - eșec la fetchHouseNumbers.`, e);
      list = [];
    }
    hnState.existingNumbers = new Set((list || []).map((hn) => String(hn.number).toUpperCase().trim()));
    hnState.scopeFetchedKey = segmentIds.slice().sort().join(',');
  }

  // So the "house numbers" map layer is already on when the HN rapid panel
  // opens - existing numbers on the street are visible right away, no need
  // to also open the layers panel manually. Best-effort: never blocks
  // opening the panel itself.
  function hnEnableHouseNumbersLayer() {
    try {
      if (!sdk.LayerSwitcher.getWMELayerVisibility({ layerName: 'houseNumbers' })) {
        sdk.LayerSwitcher.setWMELayerVisibility({ layerName: 'houseNumbers', isVisible: true });
      }
    } catch (e) {
      // ignore - layer toggle is a convenience, not a requirement
    }
  }

  function openHnPanel(segmentId, anchorEl) {
    closeHnPanel();
    closeQuickBarDropdown();
    closeMoveNodesPanel();
    hnEnableHouseNumbersLayer();
    const t = currentTheme();

    const panel = document.createElement('div');
    panel.style.cssText = `
      position: fixed;
      z-index: ${OWN_UI_MENU_Z_INDEX};
      background: ${t.menuBg};
      border: 1px solid ${t.menuBorder};
      color: ${t.menuText};
      border-radius: 6px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.4);
      font: 400 11px/1.3 Arial, sans-serif;
      min-width: 230px;
      overflow: hidden;
    `;

    const titleBar = document.createElement('div');
    titleBar.style.cssText = `
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 6px 5px 8px;
      background: ${t.barBg};
      border-bottom: 1px solid ${t.menuBorder};
      cursor: move;
      user-select: none;
      font-weight: 700;
    `;
    const titleText = document.createElement('span');
    titleText.textContent = L('HN rapid', 'Quick HN');
    const closeBtn = document.createElement('span');
    closeBtn.textContent = '✕';
    closeBtn.title = L('Închide', 'Close');
    closeBtn.style.cssText = 'cursor: pointer; padding: 0 3px; font-weight: 700;';
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeHnPanel();
    });
    titleBar.appendChild(titleText);
    titleBar.appendChild(closeBtn);
    panel.appendChild(titleBar);

    const body = document.createElement('div');
    body.style.cssText = 'padding: 10px;';
    panel.appendChild(body);

    hnState.panel = panel;
    hnState.body = body;
    hnState.t = t;
    hnState.segmentId = segmentId;

    hnRenderSetupForm();

    document.body.appendChild(panel);

    const anchorRect = anchorEl.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = anchorRect.right + QUICK_BAR_DROPDOWN_GAP_PX;
    if (left + panelRect.width + 8 > vw) {
      left = anchorRect.left - panelRect.width - QUICK_BAR_DROPDOWN_GAP_PX;
    }
    left = Math.min(vw - panelRect.width - 8, Math.max(8, left));
    let top = anchorRect.top;
    top = Math.min(vh - panelRect.height - 8, Math.max(8, top));
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(top)}px`;

    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let panelStartLeft = 0;
    let panelStartTop = 0;
    function onDragMove(ev) {
      if (!dragging) return;
      const dx = ev.clientX - dragStartX;
      const dy = ev.clientY - dragStartY;
      panel.style.left = `${Math.round(panelStartLeft + dx)}px`;
      panel.style.top = `${Math.round(panelStartTop + dy)}px`;
    }
    function onDragEnd() {
      dragging = false;
      hnState.suppressNextOutsideClick = true;
      document.removeEventListener('mousemove', onDragMove);
      document.removeEventListener('mouseup', onDragEnd);
    }
    titleBar.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      dragging = true;
      dragStartX = ev.clientX;
      dragStartY = ev.clientY;
      const rect = panel.getBoundingClientRect();
      panelStartLeft = rect.left;
      panelStartTop = rect.top;
      document.addEventListener('mousemove', onDragMove);
      document.addEventListener('mouseup', onDragEnd);
    });
    hnState.cleanupDrag = () => {
      document.removeEventListener('mousemove', onDragMove);
      document.removeEventListener('mouseup', onDragEnd);
    };

    setTimeout(() => document.addEventListener('click', handleHnPanelOutsideClick, true), 0);
  }

  function hnRenderSetupForm() {
    const t = hnState.t;
    const body = hnState.body;
    if (!body) return;
    body.innerHTML = '';

    const prefixRow = document.createElement('div');
    prefixRow.style.cssText = 'display: flex; align-items: center; gap: 6px; margin-bottom: 8px;';
    const prefixLabel = document.createElement('span');
    prefixLabel.textContent = 'Prefix:';
    prefixLabel.style.cssText = 'font-weight: 700; width: 58px; flex: 0 0 auto;';
    const prefixInput = document.createElement('input');
    prefixInput.type = 'text';
    prefixInput.value = hnState.prefix;
    prefixInput.placeholder = L('ex: 24A-', 'e.g. 24A-');
    prefixInput.style.cssText = `
      flex: 1;
      font: inherit;
      color: ${t.menuText};
      background: transparent;
      border: 1px solid ${t.menuBorder};
      border-radius: 3px;
      padding: 2px 4px;
    `;
    prefixInput.addEventListener('input', () => {
      hnState.prefix = prefixInput.value;
    });
    prefixRow.appendChild(prefixLabel);
    prefixRow.appendChild(prefixInput);
    body.appendChild(prefixRow);
    hnState.prefixInput = prefixInput;

    const modeRow = document.createElement('div');
    modeRow.style.cssText = 'display: flex; align-items: center; gap: 6px; margin-bottom: 8px;';
    const modeLabel = document.createElement('span');
    modeLabel.textContent = L('Tip:', 'Type:');
    modeLabel.style.cssText = 'font-weight: 700; width: 58px; flex: 0 0 auto;';
    const btnModeNum = hnMakeToggleButton(L('Număr', 'Number'), L('Sufix numeric (1, 2, 3, ...) - implicit', 'Numeric suffix (1, 2, 3, ...) - default'));
    const btnModeLetter = hnMakeToggleButton(L('Literă', 'Letter'), L('Sufix literă (A, B, C, ... - fără diacritice)', 'Letter suffix (A, B, C, ... - no diacritics)'));
    modeRow.appendChild(modeLabel);
    modeRow.appendChild(btnModeNum);
    modeRow.appendChild(btnModeLetter);
    body.appendChild(modeRow);
    hnState.modeButtons = { num: btnModeNum, letter: btnModeLetter };

    const dirRow = document.createElement('div');
    dirRow.style.cssText = 'display: flex; align-items: center; gap: 6px; margin-bottom: 8px;';
    const dirLabel = document.createElement('span');
    dirLabel.textContent = L('Direcție:', 'Direction:');
    dirLabel.style.cssText = 'font-weight: 700; width: 58px; flex: 0 0 auto;';
    const btnInc = hnMakeToggleButton(L('Crescător', 'Ascending'), L('Incrementare - implicit', 'Increment - default'));
    const btnDec = hnMakeToggleButton(L('Descresc.', 'Descending'), L('Decrementare', 'Decrement'));
    dirRow.appendChild(dirLabel);
    dirRow.appendChild(btnInc);
    dirRow.appendChild(btnDec);
    body.appendChild(dirRow);
    hnState.dirButtons = { inc: btnInc, dec: btnDec };

    const startRow = document.createElement('div');
    startRow.style.cssText = 'display: flex; align-items: center; gap: 6px; margin-bottom: 10px;';
    const startLabel = document.createElement('span');
    startLabel.textContent = L('Start la:', 'Start at:');
    startLabel.style.cssText = 'font-weight: 700; width: 58px; flex: 0 0 auto;';
    const startInput = document.createElement('input');
    startInput.type = 'text';
    startInput.style.cssText = `
      width: 60px;
      font: inherit;
      color: ${t.menuText};
      background: transparent;
      border: 1px solid ${t.menuBorder};
      border-radius: 3px;
      padding: 2px 4px;
    `;
    startRow.appendChild(startLabel);
    startRow.appendChild(startInput);
    body.appendChild(startRow);
    hnState.startValueInput = startInput;

    function applyModeDefaults() {
      // Default start value: 1 for number mode, A for letter mode. Editable.
      startInput.value = hnState.mode === 'letter' ? 'A' : '1';
    }

    function refreshToggleStyles() {
      hnStyleToggleGroup([btnModeNum, btnModeLetter], hnState.mode === 'letter' ? 1 : 0, t);
      hnStyleToggleGroup([btnInc, btnDec], hnState.direction === 'dec' ? 1 : 0, t);
      if (hnState.mode === 'letter') {
        startInput.maxLength = 1;
        startInput.title = L('O singură literă, A-Z, fără diacritice', 'A single letter, A-Z, no diacritics');
      } else {
        startInput.removeAttribute('maxLength');
        startInput.title = L('Un număr întreg', 'A whole number');
      }
    }

    btnModeNum.addEventListener('click', () => {
      if (hnState.mode === 'number') return;
      hnState.mode = 'number';
      applyModeDefaults();
      refreshToggleStyles();
    });
    btnModeLetter.addEventListener('click', () => {
      if (hnState.mode === 'letter') return;
      hnState.mode = 'letter';
      applyModeDefaults();
      refreshToggleStyles();
    });
    btnInc.addEventListener('click', () => {
      hnState.direction = 'inc';
      refreshToggleStyles();
    });
    btnDec.addEventListener('click', () => {
      hnState.direction = 'dec';
      refreshToggleStyles();
    });

    startInput.addEventListener('input', () => {
      if (hnState.mode === 'letter') {
        const clean = hnSanitizeLetterInput(startInput.value);
        if (clean !== startInput.value) startInput.value = clean;
      }
    });

    applyModeDefaults();
    refreshToggleStyles();

    const startBtn = document.createElement('div');
    startBtn.textContent = 'Start';
    startBtn.style.cssText = `
      text-align: center;
      padding: 6px 0;
      border-radius: 4px;
      cursor: pointer;
      font-weight: 700;
      background: ${t.menuHoverBg};
      border: 1px solid ${t.barBorder};
    `;
    startBtn.addEventListener('click', () => hnStartSequence());
    body.appendChild(startBtn);
  }

  async function hnStartSequence() {
    const segmentId = hnState.segmentId;
    let segment;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId });
    } catch (e) {
      segment = null;
    }
    if (!segment) {
      phShowToast(L('Nu am putut citi segmentul selectat.', 'Could not read the selected segment.'), true, hnToastAnchor());
      return;
    }

    const mode = hnState.mode;
    let startValue = (hnState.startValueInput.value || '').trim();
    if (mode === 'letter') {
      startValue = hnSanitizeLetterInput(startValue);
      if (!startValue) {
        phShowToast(L('Introdu o literă validă (A-Z) pentru pornire.', 'Enter a valid start letter (A-Z).'), true, hnToastAnchor());
        return;
      }
    } else {
      const n = parseInt(startValue, 10);
      if (!isFinite(n)) {
        phShowToast(L('Introdu un număr valid pentru pornire.', 'Enter a valid start number.'), true, hnToastAnchor());
        return;
      }
      startValue = String(n);
    }

    hnState.prefix = hnState.prefixInput.value || '';
    hnState.current = startValue;
    hnState.active = true;
    // Segment geometry captured at Start, used for the snap indicator (see
    // `hnComputeSnapPixel`/`hnHandleMapMouseMove`).
    hnState.segmentCoords = segment.geometry.coordinates;
    // Like native HN editing: every segment of the same street (same
    // primary street = same name + city) is a target, not only the Start
    // segment. Unnamed segment -> that segment only.
    hnState.streetId = segment.primaryStreetId || null;
    hnState.scopeCache = null;
    hnState.scopeFetchedKey = null;

    hnRenderActiveView();
    hnBuildIndicator();
    // Fetching existing numbers happens after showing the active view (non-
    // blocking). Until it resolves, the existing-numbers set is empty, so
    // duplicate detection briefly no-ops instead of blocking Start.
    hnRefreshExistingNumbers(segment);

    hnState.mapClickHandler = (ev) => hnHandleMapClick(ev);
    hnState.mouseMoveHandler = (ev) => hnHandleMapMouseMove(ev);
    // Separate `mousedown` tracking - see `hnHandleMouseDown` and
    // `hnIsClickTooLongOrDragged`.
    hnState.mouseDownHandler = (ev) => hnHandleMouseDown(ev);
    let viewport = null;
    try {
      viewport = sdk.Map.getMapViewportElement();
    } catch (e) {
      viewport = null;
    }
    if (viewport) {
      viewport.addEventListener('click', hnState.mapClickHandler, true);
      viewport.addEventListener('mousemove', hnState.mouseMoveHandler, true);
      viewport.addEventListener('mousedown', hnState.mouseDownHandler, true);
    } else {
      phShowToast(L('Nu am găsit elementul hărții - secvența e pornită, dar plasarea prin click nu va funcționa.', 'Map element not found - the sequence is started, but click placement will not work.'), true, hnToastAnchor());
    }

    // Detects native Undo removing a HN placed by this sequence, so the
    // sequence can roll back to the previous suffix. The high-level
    // `wme-house-number-deleted` event does NOT fire on Undo (only on
    // explicit delete from the UI). The working signal is the low-level
    // `sdk.Events.trackDataModelEvents({ dataModelName: 'segmentHouseNumbers' })`,
    // undocumented but discovered by inspecting the WME bundle, which fires
    // `wme-data-model-objects-removed` with `{ dataModelName, objectIds }`
    // on any removal from the collection, including Undo.
    hnState.placedStack = [];
    try {
      sdk.Events.trackDataModelEvents({ dataModelName: 'segmentHouseNumbers' });
    } catch (e) {
      // Ignored - likely already tracked (call is idempotent) or the API
      // is unavailable on an older SDK version; Undo detection just won't
      // work, but Start still proceeds.
      console.error(`${SCRIPT_NAME}: HN rapid - eșec la trackDataModelEvents.`, e);
    }
    hnState.removedHandler = (payload) => hnHandleHouseNumbersRemoved(payload);
    sdk.Events.on({ eventName: 'wme-data-model-objects-removed', eventHandler: hnState.removedHandler });

    phShowToast(L(`Secvență pornită: ${hnCandidateNumber()} - dă click pe hartă pentru a plasa (Stop oricând din panou).`, `Sequence started: ${hnCandidateNumber()} - click on the map to place (Stop anytime from the panel).`), false, hnToastAnchor());
  }

  // Waits for `wme-house-number-added`, fired right after `addHouseNumber`
  // - the only way to learn the new HN's ID, since `addHouseNumber` doesn't
  // return it. Resolves to the ID, or `null` if nothing arrives within
  // `timeoutMs`.
  function hnWaitForAddedId(timeoutMs = 1500) {
    return new Promise((resolve) => {
      let done = false;
      const handler = (payload) => {
        if (done) return;
        done = true;
        try {
          sdk.Events.off({ eventName: 'wme-house-number-added', eventHandler: handler });
        } catch (e) {}
        resolve(payload && typeof payload.houseNumberId === 'number' ? payload.houseNumberId : null);
      };
      try {
        sdk.Events.on({ eventName: 'wme-house-number-added', eventHandler: handler });
      } catch (e) {
        resolve(null);
        return;
      }
      setTimeout(() => {
        if (done) return;
        done = true;
        try {
          sdk.Events.off({ eventName: 'wme-house-number-added', eventHandler: handler });
        } catch (e) {}
        resolve(null);
      }, timeoutMs);
    });
  }

  // Handler for `wme-data-model-objects-removed`, registered while the
  // sequence is active. If the removed ID matches the top of
  // `hnState.placedStack` (the last HN this sequence placed), it was
  // undone (or manually deleted, treated the same) - roll back to the
  // previous suffix. Unrelated removals are ignored.
  function hnHandleHouseNumbersRemoved(payload) {
    if (!hnState.active) return;
    if (!payload || payload.dataModelName !== 'segmentHouseNumbers' || !Array.isArray(payload.objectIds)) return;
    if (!hnState.placedStack || !hnState.placedStack.length) return;
    const top = hnState.placedStack[hnState.placedStack.length - 1];
    if (!payload.objectIds.includes(top.id)) return;
    hnState.placedStack.pop();
    hnState.current = top.suffix;
    if (hnState.existingNumbers) hnState.existingNumbers.delete(top.key);
    hnUpdateNextValueDisplay();
    phShowToast(L(`UNDO detectat - revin la ${hnCandidateNumber()}.`, `Undo detected - back to ${hnCandidateNumber()}.`), false, hnToastAnchor());
  }

  function hnRenderActiveView() {
    const t = hnState.t;
    const body = hnState.body;
    if (!body) return;
    body.innerHTML = '';

    const info = document.createElement('div');
    info.style.cssText = 'margin-bottom: 8px;';
    const streetLine = document.createElement('div');
    streetLine.textContent = L('Click pe hartă pentru a plasa următorul număr:', 'Click on the map to place the next number:');
    streetLine.style.cssText = 'margin-bottom: 4px;';
    info.appendChild(streetLine);
    const nextValueEl = document.createElement('div');
    nextValueEl.style.cssText = 'font-weight: 700; font-size: 14px;';
    info.appendChild(nextValueEl);
    body.appendChild(info);
    hnState.nextValueEl = nextValueEl;
    hnUpdateNextValueDisplay();

    const stopBtn = document.createElement('div');
    stopBtn.textContent = 'Stop';
    stopBtn.style.cssText = `
      text-align: center;
      padding: 6px 0;
      border-radius: 4px;
      cursor: pointer;
      font-weight: 700;
      background: #e8590c;
      color: #fff;
    `;
    stopBtn.addEventListener('click', () => hnStopSequence());
    body.appendChild(stopBtn);
  }

  function hnUpdateNextValueDisplay() {
    if (hnState.nextValueEl) hnState.nextValueEl.textContent = L(`Următorul: ${hnCandidateNumber()}`, `Next: ${hnCandidateNumber()}`);
  }

  function hnStopSequence() {
    if (!hnState.active) return;
    hnState.active = false;
    if (hnState.mapClickHandler || hnState.mouseMoveHandler || hnState.mouseDownHandler) {
      let viewport = null;
      try {
        viewport = sdk.Map.getMapViewportElement();
      } catch (e) {
        viewport = null;
      }
      if (viewport) {
        if (hnState.mapClickHandler) viewport.removeEventListener('click', hnState.mapClickHandler, true);
        if (hnState.mouseMoveHandler) viewport.removeEventListener('mousemove', hnState.mouseMoveHandler, true);
        if (hnState.mouseDownHandler) viewport.removeEventListener('mousedown', hnState.mouseDownHandler, true);
      }
    }
    hnState.mapClickHandler = null;
    hnState.mouseMoveHandler = null;
    hnState.mouseDownHandler = null;
    hnState.mouseDownX = null;
    hnState.mouseDownY = null;
    hnState.mouseDownAt = null;
    hnState.segmentCoords = null;
    hnState.streetId = null;
    hnState.scopeCache = null;
    hnState.scopeFetchedKey = null;
    // Stop Undo detection, symmetric with `hnStartSequence`.
    if (hnState.removedHandler) {
      try {
        sdk.Events.off({ eventName: 'wme-data-model-objects-removed', eventHandler: hnState.removedHandler });
      } catch (e) {}
      hnState.removedHandler = null;
    }
    try {
      sdk.Events.stopDataModelEventsTracking({ dataModelName: 'segmentHouseNumbers' });
    } catch (e) {}
    hnState.placedStack = [];
    hnRemoveIndicator();
    hnDismissDuplicateAlert();
    // Back to the setup form (panel stays open) - keeps prefix/mode/
    // direction so a new sequence can be started quickly.
    if (hnState.panel && hnState.body) hnRenderSetupForm();
  }

  function hnAdvanceSequence() {
    const next = hnNextSuffix(hnState.current, hnState.mode, hnState.direction);
    if (next === null) {
      phShowToast(
        hnState.mode === 'letter'
          ? L('Secvența de litere s-a terminat (A-Z epuizat) - oprită automat.', 'Letter sequence finished (A-Z exhausted) - stopped automatically.')
          : L('Secvența de numere a ajuns la limită (sub 1) - oprită automat.', 'Number sequence reached its limit (below 1) - stopped automatically.'),
        true,
        hnToastAnchor()
      );
      hnStopSequence();
      return;
    }
    hnState.current = next;
    hnUpdateNextValueDisplay();
  }

  // The native `click` event still fires after a click-and-drag map pan,
  // as long as `mousedown`/`mouseup` land on the same DOM element (the map
  // canvas, which doesn't change during a pan). Without filtering this, an
  // accidental pan while the sequence is active would place a HN at the
  // drag end point. We distinguish a real short click from a drag or a
  // held-down press using `mousedown` position/time
  // (`hnState.mouseDownX/Y/At`) vs. the click itself:
  // 1. Drag: distance since `mousedown` exceeds `HN_CLICK_MAX_DRAG_PX`.
  // 2. Held press (no drag): time since `mousedown` exceeds
  //    `HN_CLICK_MAX_HOLD_MS`.
  const HN_CLICK_MAX_DRAG_PX = 6;
  const HN_CLICK_MAX_HOLD_MS = 400;

  function hnHandleMouseDown(ev) {
    if (!hnState.active) return;
    hnState.mouseDownX = ev.clientX;
    hnState.mouseDownY = ev.clientY;
    hnState.mouseDownAt = performance.now();
  }

  // true if the current click does not qualify as a "short click" relative
  // to the last recorded `mousedown` - see `hnHandleMapClick`.
  function hnIsClickTooLongOrDragged(ev) {
    if (hnState.mouseDownX === null || hnState.mouseDownAt === null) return false; // no mousedown recorded - fail open
    const dist = Math.hypot(ev.clientX - hnState.mouseDownX, ev.clientY - hnState.mouseDownY);
    const duration = performance.now() - hnState.mouseDownAt;
    return dist > HN_CLICK_MAX_DRAG_PX || duration > HN_CLICK_MAX_HOLD_MS;
  }

  function hnHandleMapClick(ev) {
    if (!hnState.active) return;
    // Defensive: our panel is `position: fixed`, separate from the map
    // canvas, so this shouldn't normally trigger, but check anyway.
    if (hnState.panel && hnState.panel.contains(ev.target)) return;
    if (hnState.alertEl && hnState.alertEl.contains(ev.target)) return;

    if (hnIsClickTooLongOrDragged(ev)) {
      // Long press or drag (map pan) - place nothing, sequence unchanged.
      // No toast: drags are frequent during an active sequence and would
      // be noise.
      hnState.mouseDownX = null;
      hnState.mouseDownY = null;
      hnState.mouseDownAt = null;
      return;
    }
    hnState.mouseDownX = null;
    hnState.mouseDownY = null;
    hnState.mouseDownAt = null;

    const candidate = hnCandidateNumber();
    const key = candidate.toUpperCase().trim();
    if (hnState.existingNumbers && hnState.existingNumbers.has(key)) {
      hnShowDuplicateAlert(candidate);
      return;
    }

    // Target = the street's segment nearest to the click (like native HN
    // mode), falling back to the Start segment.
    const snap = hnComputeSnapPixel(ev.clientX, ev.clientY);
    const targetSegmentId = (snap && snap.segmentId) || hnState.segmentId;

    // The placement point is the raw click coordinate, not snapped/
    // projected onto the segment geometry - a HN normally sits beside the
    // road, not on it. The visual indicator (dot + dashed line,
    // `hnHandleMapMouseMove`) only shows the nearest point on the selected
    // street segment's geometry for reference; it does not affect the
    // saved point. Street association is guaranteed by choosing the target
    // only among segments of the Start segment's street (never a nearby
    // parallel street).
    let lonLat;
    try {
      lonLat = sdk.Map.getLonLatFromPixel({ x: ev.clientX, y: ev.clientY });
    } catch (e) {
      lonLat = null;
    }
    if (!lonLat) {
      phShowToast(L('Nu am putut determina poziția de pe hartă a click-ului.', 'Could not determine the map position of the click.'), true, hnToastAnchor());
      return;
    }

    try {
      // Takes a single object `{number, point, segmentId}`, not 3
      // positional arguments as the public SDK docs suggest - the
      // positional form throws "expected 1 argument, got 3".
      sdk.DataModel.HouseNumbers.addHouseNumber({
        number: candidate,
        point: { type: 'Point', coordinates: [lonLat.lon, lonLat.lat] },
        segmentId: targetSegmentId,
      });
    } catch (e) {
      console.error(`${SCRIPT_NAME}: HN rapid - eșec la addHouseNumber.`, e);
      phShowToast(L(`Eroare la adăugarea numărului "${candidate}" - vezi consola. Secvența continuă.`, `Error adding number "${candidate}" - see the console. The sequence continues.`), true, hnToastAnchor());
      return;
    }

    if (hnState.existingNumbers) hnState.existingNumbers.add(key);
    hnMaybeRefreshScopeNumbers();
    // Capture the current suffix before `hnAdvanceSequence()` changes it -
    // this is the value to roll back to if this HN is undone (see
    // `hnHandleHouseNumbersRemoved`). The real ID arrives asynchronously via
    // `wme-house-number-added`; we don't block placement/advance on it.
    const suffixAtPlacement = hnState.current;
    hnWaitForAddedId().then((id) => {
      if (id !== null && hnState.active) {
        hnState.placedStack.push({ id, suffix: suffixAtPlacement, key });
      }
    });
    hnAdvanceSequence();
  }

  // Projects (px,py) onto the given polyline (array of {x,y}) and returns
  // the nearest point on it, same coordinate space. Used only for the
  // visual indicator (`hnHandleMapMouseMove`), not for the actual saved
  // placement point (see `hnHandleMapClick` - the point stays exactly
  // where the user clicked, not snapped to the road).
  function hnNearestPointOnPolylinePixels(px, py, pixPoints) {
    let best = null;
    let bestDist = Infinity;
    for (let i = 1; i < pixPoints.length; i++) {
      const a = pixPoints[i - 1];
      const b = pixPoints[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      let t = lenSq > 0 ? ((px - a.x) * dx + (py - a.y) * dy) / lenSq : 0;
      t = Math.max(0, Math.min(1, t));
      const cx = a.x + t * dx;
      const cy = a.y + t * dy;
      const dist = Math.hypot(px - cx, py - cy);
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: cx, y: cy };
      }
    }
    return best;
  }

  const HN_SCOPE_CACHE_MS = 1000;

  // Segments HN rapid may place on: every currently loaded segment whose
  // primary street is the Start segment's street (same name + city), or
  // just the Start segment if it's unnamed. Cached ~1s (mousemove is
  // frequent); geometry re-read so edits/pan-loaded segments are picked up.
  function hnScopeSegments() {
    const now = performance.now();
    if (hnState.scopeCache && now - hnState.scopeCache.at < HN_SCOPE_CACHE_MS) return hnState.scopeCache.segments;
    let segments = [];
    if (hnState.streetId) {
      try {
        segments = sdk.DataModel.Segments.getAll()
          .filter((s) => s.primaryStreetId === hnState.streetId && s.geometry && s.geometry.coordinates.length >= 2)
          .map((s) => ({ id: s.id, coords: getLiveSegmentLonLatCoords(s.id) || s.geometry.coordinates }));
      } catch (e) {
        segments = [];
      }
    }
    if (!segments.length && hnState.segmentCoords) {
      segments = [{ id: hnState.segmentId, coords: hnState.segmentCoords }];
    }
    hnState.scopeCache = { at: now, segments };
    return segments;
  }

  // Re-fetches existing numbers when the street's loaded segments changed
  // (map panned onto more of the street), so duplicate checks cover them.
  function hnMaybeRefreshScopeNumbers() {
    const ids = hnScopeSegments().map((s) => s.id);
    const key = ids.slice().sort().join(',');
    if (!ids.length || key === hnState.scopeFetchedKey) return;
    hnState.scopeFetchedKey = key;
    sdk.DataModel.HouseNumbers.fetchHouseNumbers({ segmentIds: ids })
      .then((list) => {
        if (!hnState.active || !hnState.existingNumbers) return;
        (list || []).forEach((hn) => hnState.existingNumbers.add(String(hn.number).toUpperCase().trim()));
      })
      .catch(() => {});
  }

  // Nearest point (pixel space) on any segment of the street, plus that
  // segment's id - used for the indicator AND for choosing the segment a
  // click's HN is attached to. Pixel geometry recomputed every call to
  // stay correct across pan/zoom.
  function hnComputeSnapPixel(clientX, clientY) {
    let best = null;
    for (const seg of hnScopeSegments()) {
      if (!seg.coords || seg.coords.length < 2) continue;
      let pixPoints;
      try {
        pixPoints = seg.coords.map((c) => fastPx(c[0], c[1]));
      } catch (e) {
        continue;
      }
      const p = hnNearestPointOnPolylinePixels(clientX, clientY, pixPoints);
      if (!p) continue;
      const d = Math.hypot(clientX - p.x, clientY - p.y);
      if (!best || d < best.dist) best = { x: p.x, y: p.y, dist: d, segmentId: seg.id };
    }
    return best;
  }

  // Visual indicator (blue dot + dashed line to cursor), mimicking WME's
  // native HN-add indicator. A full-screen `position: fixed` SVG with
  // `pointer-events: none` so it never intercepts placement clicks.
  function hnBuildIndicator() {
    hnRemoveIndicator();
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.style.cssText = `
      position: fixed;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: ${OWN_UI_MENU_Z_INDEX - 1};
    `;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('stroke', '#1a73e8');
    line.setAttribute('stroke-width', '2');
    line.setAttribute('stroke-dasharray', '4 4');
    svg.appendChild(line);
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('r', '5');
    dot.setAttribute('fill', '#1a73e8');
    dot.setAttribute('stroke', '#fff');
    dot.setAttribute('stroke-width', '2');
    svg.appendChild(dot);
    document.body.appendChild(svg);
    hnState.indicatorEl = svg;
    hnState.indicatorLine = line;
    hnState.indicatorDot = dot;
  }

  function hnRemoveIndicator() {
    if (hnState.indicatorEl) hnState.indicatorEl.remove();
    hnState.indicatorEl = null;
    hnState.indicatorLine = null;
    hnState.indicatorDot = null;
  }

  function hnHandleMapMouseMove(ev) {
    if (!hnState.active || !hnState.indicatorLine || !hnState.indicatorDot) return;
    const snap = hnComputeSnapPixel(ev.clientX, ev.clientY);
    if (!snap) return;
    hnState.indicatorLine.setAttribute('x1', String(ev.clientX));
    hnState.indicatorLine.setAttribute('y1', String(ev.clientY));
    hnState.indicatorLine.setAttribute('x2', String(snap.x));
    hnState.indicatorLine.setAttribute('y2', String(snap.y));
    hnState.indicatorDot.setAttribute('cx', String(snap.x));
    hnState.indicatorDot.setAttribute('cy', String(snap.y));
  }

  function hnDismissDuplicateAlert() {
    if (hnState.alertEl) hnState.alertEl.remove();
    hnState.alertEl = null;
  }

  // Small alert shown when the candidate number already exists on the
  // street, with Skip (advance to next) and Stop actions.
  function hnShowDuplicateAlert(candidate) {
    hnDismissDuplicateAlert();
    const t = hnState.t;
    const alertEl = document.createElement('div');
    alertEl.style.cssText = `
      position: fixed;
      z-index: ${OWN_UI_MENU_Z_INDEX + 10};
      background: ${t.menuBg};
      border: 1px solid #e8590c;
      border-left: 4px solid #e8590c;
      color: ${t.menuText};
      border-radius: 6px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.4);
      font: 400 11px/1.4 Arial, sans-serif;
      padding: 8px 10px;
      min-width: 220px;
    `;
    const msg = document.createElement('div');
    msg.textContent = L(`Numărul "${candidate}" există deja pe această stradă.`, `Number "${candidate}" already exists on this street.`);
    msg.style.cssText = 'margin-bottom: 8px; font-weight: 700;';
    alertEl.appendChild(msg);

    const row = document.createElement('div');
    row.style.cssText = 'display: flex; gap: 6px;';
    const skipBtn = document.createElement('div');
    skipBtn.textContent = L('Omite', 'Skip');
    skipBtn.title = L('Trece la următorul număr din secvență (nu plasează acesta)', 'Go to the next number in the sequence (does not place this one)');
    skipBtn.style.cssText = `
      flex: 1;
      text-align: center;
      padding: 4px 0;
      border-radius: 4px;
      cursor: pointer;
      font-weight: 700;
      background: ${t.barBg};
      border: 1px solid ${t.barBorder};
    `;
    skipBtn.addEventListener('click', () => {
      hnDismissDuplicateAlert();
      hnAdvanceSequence();
    });
    const stopAlertBtn = document.createElement('div');
    stopAlertBtn.textContent = 'Stop';
    stopAlertBtn.style.cssText = `
      flex: 1;
      text-align: center;
      padding: 4px 0;
      border-radius: 4px;
      cursor: pointer;
      font-weight: 700;
      background: #e8590c;
      color: #fff;
    `;
    stopAlertBtn.addEventListener('click', () => {
      hnDismissDuplicateAlert();
      hnStopSequence();
    });
    row.appendChild(skipBtn);
    row.appendChild(stopAlertBtn);
    alertEl.appendChild(row);

    document.body.appendChild(alertEl);
    if (hnState.panel) {
      const panelRect = hnState.panel.getBoundingClientRect();
      const alertRect = alertEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = Math.min(vw - alertRect.width - 8, Math.max(8, panelRect.left));
      let top = panelRect.bottom + 6;
      if (top + alertRect.height + 8 > vh) top = Math.max(8, panelRect.top - alertRect.height - 6);
      alertEl.style.left = `${Math.round(left)}px`;
      alertEl.style.top = `${Math.round(top)}px`;
    } else {
      alertEl.style.bottom = '20px';
      alertEl.style.right = '20px';
    }
    hnState.alertEl = alertEl;
  }

  // ---------------------------------------------------------------------
  // "Cut segment" (scissors button). Uses
  // `sdk.DataModel.Segments.splitSegment({segmentId, splitPoint})`, which
  // splits a segment into 2 new segments (temporary negative IDs) plus 1
  // new node in a single call, as a normal unsaved edit (Undo enabled,
  // magenta highlight) - the original segment is untouched locally until
  // Save.
  //
  // Unlike "HN rapid" (where the point must stay exactly where the user
  // clicked), here the point must lie on the segment geometry - you can't
  // split a road "beside" it - so the visual indicator (dot + dashed line
  // to cursor, mimicking WME Toolbox) is also the actual point sent to
  // `splitSegment`, not just informational.
  //
  // Single-shot: one click arms cut mode, one map click cuts and disarms.
  // After a cut, the original segment stays in the data model (state
  // DELETE, still returned by `Segments.getAll()`) on top of its two new
  // pieces until Save. The nearest-segment search must skip it: picking it
  // made every second cut on the same road fail ("node null does not
  // exist" / "Failed to split specified segment") - Paul's bug, 0.35.2.
  // The pieces themselves (negative IDs) can be cut again normally
  // (live-tested in the sandbox).
  //
  // No segment needs to be pre-selected: on each mousemove/click we search
  // all loaded segments (`sdk.DataModel.Segments.getAll()`) for the one
  // nearest the cursor, using the same point-on-polyline projection as
  // `hnNearestPointOnPolylinePixels`. This is stateless and re-run on every
  // event (no geometry cache), since the target segment can change between
  // events. Negligible cost at typical viewport segment counts; a spatial
  // index would help at much larger counts but isn't needed here.
  //
  // `sdk.Map.getPixelFromLonLat`/`getLonLatFromPixel` are exact inverses
  // and operate in the same coordinate space as `ev.clientX`/`clientY` -
  // no `getBoundingClientRect()` offset correction is needed or applied
  // anywhere below (search, indicator, or the point sent to
  // `splitSegment`).
  // Fixed pixel radius, NOT recomputed per zoom level - same tolerance in
  // screen pixels everywhere, so its real-world (ground) size shrinks when
  // zoomed in and grows when zoomed out (real meters ~= px * mapResolution
  // * cos(latitude), since WME's resolution is in Web Mercator units).
  // Chosen so it's ~30m at zoom 20 in Romania (live-tested: 300px = ~30.6m
  // at zoom 20, lat ~46.9 - was 25px = ~2.5m before).
  const CUT_MAX_SNAP_DISTANCE_PX = 300;

  const cutState = {
    active: false,
    btnEl: null,
    mapClickHandler: null,
    mouseMoveHandler: null,
    keydownHandler: null,
    indicatorEl: null,
    indicatorDot: null,
    indicatorLine: null,
  };

  // Finds the closest point among all currently loaded segments to pixel
  // (clientX, clientY). Returns { segmentId, x, y, dist } or null if no
  // point is within CUT_MAX_SNAP_DISTANCE_PX px. Geometry is recomputed
  // in pixels on every call (no caching) so it stays correct across
  // pan/zoom.
  // Segments deleted locally (e.g. the original of an unsaved cut) are
  // still in `Segments.getAll()`; the SDK object has no state, so the
  // legacy model is asked.
  function cutIsDeletedLocally(segmentId) {
    try {
      const o = window.W && window.W.model && window.W.model.segments && window.W.model.segments.getObjectById(segmentId);
      return !!(o && (o.state === 'DELETE' || (typeof o.isDeleted === 'function' && o.isDeleted())));
    } catch (e) {
      return false;
    }
  }

  function cutFindNearestSegmentSnap(clientX, clientY) {
    let segments;
    try {
      segments = sdk.DataModel.Segments.getAll();
    } catch (e) {
      return null;
    }
    if (!segments || !segments.length) return null;

    let best = null;
    for (const segment of segments) {
      const coords = segment.geometry && segment.geometry.coordinates;
      if (!coords || coords.length < 2) continue;
      if (cutIsDeletedLocally(segment.id)) continue;
      let pixPoints;
      try {
        pixPoints = coords.map((c) => fastPx(c[0], c[1]));
      } catch (e) {
        continue;
      }
      const snap = hnNearestPointOnPolylinePixels(clientX, clientY, pixPoints);
      if (!snap) continue;
      const dist = Math.hypot(snap.x - clientX, snap.y - clientY);
      if (dist > CUT_MAX_SNAP_DISTANCE_PX) continue;
      if (!best || dist < best.dist) {
        best = { segmentId: segment.id, x: snap.x, y: snap.y, dist };
      }
    }
    return best;
  }

  // White dot + dashed line to cursor, mimicking WME Toolbox's cut preview.
  // Same construction as hnBuildIndicator (separate SVG, position: fixed,
  // no own event listeners), but white instead of blue to stay visually
  // distinct from the "quick HN" indicator.
  function cutBuildIndicator() {
    cutRemoveIndicator();
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.style.cssText = `
      position: fixed;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: ${OWN_UI_MENU_Z_INDEX - 1};
    `;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('stroke', '#fff');
    line.setAttribute('stroke-width', '2');
    line.setAttribute('stroke-dasharray', '4 4');
    svg.appendChild(line);
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('r', '5');
    dot.setAttribute('fill', '#fff');
    dot.setAttribute('stroke', '#333');
    dot.setAttribute('stroke-width', '2');
    svg.appendChild(dot);
    document.body.appendChild(svg);
    cutState.indicatorEl = svg;
    cutState.indicatorLine = line;
    cutState.indicatorDot = dot;
  }

  function cutRemoveIndicator() {
    if (cutState.indicatorEl) cutState.indicatorEl.remove();
    cutState.indicatorEl = null;
    cutState.indicatorLine = null;
    cutState.indicatorDot = null;
  }

  function cutHandleMapMouseMove(ev) {
    if (!cutState.active || !cutState.indicatorLine || !cutState.indicatorDot) return;
    const snap = cutFindNearestSegmentSnap(ev.clientX, ev.clientY);
    if (!snap) {
      // No segment close enough - hide the indicator to make clear a
      // click here would not cut anything.
      cutState.indicatorEl.style.display = 'none';
      return;
    }
    cutState.indicatorEl.style.display = '';
    cutState.indicatorLine.setAttribute('x1', String(ev.clientX));
    cutState.indicatorLine.setAttribute('y1', String(ev.clientY));
    cutState.indicatorLine.setAttribute('x2', String(snap.x));
    cutState.indicatorLine.setAttribute('y2', String(snap.y));
    cutState.indicatorDot.setAttribute('cx', String(snap.x));
    cutState.indicatorDot.setAttribute('cy', String(snap.y));
  }

  function cutToastAnchor() {
    return cutState.btnEl ? cutState.btnEl.getBoundingClientRect() : null;
  }

  function cutHandleKeydown(ev) {
    if (ev.key === 'Escape' && cutState.active) {
      ev.stopPropagation();
      cutDisarm();
    }
  }

  function cutHandleMapClick(ev) {
    if (!cutState.active) return;
    // Ignore clicks on our own UI (button, badge, toast).
    if (segmentState.badge && segmentState.badge.contains(ev.target)) return;
    if (phToastEl && phToastEl.contains(ev.target)) return;

    // Recompute on click rather than reusing the last mousemove result -
    // the nearest segment can differ slightly between the two events.
    const snap = cutFindNearestSegmentSnap(ev.clientX, ev.clientY);
    if (!snap) {
      phShowToast(L('Niciun segment suficient de aproape de click pentru tăiere.', 'No segment close enough to the click to cut.'), true, cutToastAnchor());
      return;
    }
    let lonLat;
    try {
      lonLat = sdk.Map.getLonLatFromPixel({ x: snap.x, y: snap.y });
    } catch (e) {
      lonLat = null;
    }
    if (!lonLat) {
      phShowToast(L('Nu am putut determina punctul de tăiere pe segment.', 'Could not determine the cut point on the segment.'), true, cutToastAnchor());
      return;
    }

    const segmentId = snap.segmentId;
    const unsavedBefore = sdk.Editing.getUnsavedChangesCount();
    try {
      sdk.DataModel.Segments.splitSegment({
        segmentId,
        splitPoint: { type: 'Point', coordinates: [lonLat.lon, lonLat.lat] },
      });
    } catch (e) {
      // A failed split can still leave a (broken) action in the undo
      // history - seen live with "node null does not exist". Roll it back.
      try {
        if (sdk.Editing.getUnsavedChangesCount() > unsavedBefore) sdk.Editing.undo();
      } catch (e2) {
        // ignore
      }
      console.error(`${SCRIPT_NAME}: Taie segmentul - eșec la splitSegment.`, e);
      phShowToast(L('Eroare la tăierea segmentului - vezi consola.', 'Error cutting the segment - see the console.'), true, cutToastAnchor());
      cutDisarm();
      return;
    }

    phShowToast(L('Segment tăiat (modificare nesalvată - Undo/Ctrl+Z anulează).', 'Segment cut (unsaved change - Undo/Ctrl+Z reverts it).'), false, cutToastAnchor());
    cutDisarm();
    // The original segment stays unchanged locally until save, so its
    // badge would otherwise show stale length/position. Force a clean
    // deselection; checkSelection() (350ms poll) then clears the badge/bar
    // like any other deselection.
    try {
      sdk.Editing.clearSelection();
    } catch (e) {
      // ignore - worst case the badge shows stale data until the next
      // manual selection
    }
  }

  // Arming does not depend on any particular segment - it just starts the
  // indicator and global listeners; the segment actually cut is
  // determined on each mousemove/click via cutFindNearestSegmentSnap.
  function cutArm(btnEl) {
    if (cutState.active) cutDisarm();

    cutState.active = true;
    cutState.btnEl = btnEl || null;
    setQuickBarActive(btnEl, true);

    cutBuildIndicator();
    cutState.mapClickHandler = cutHandleMapClick;
    cutState.mouseMoveHandler = cutHandleMapMouseMove;
    cutState.keydownHandler = cutHandleKeydown;
    const viewportEl = sdk.Map.getMapViewportElement ? sdk.Map.getMapViewportElement() : null;
    if (viewportEl) {
      viewportEl.addEventListener('click', cutState.mapClickHandler, true);
      viewportEl.addEventListener('mousemove', cutState.mouseMoveHandler, true);
    }
    document.addEventListener('keydown', cutState.keydownHandler, true);
  }

  function cutDisarm() {
    const viewportEl = sdk.Map.getMapViewportElement ? sdk.Map.getMapViewportElement() : null;
    if (viewportEl && cutState.mapClickHandler) viewportEl.removeEventListener('click', cutState.mapClickHandler, true);
    if (viewportEl && cutState.mouseMoveHandler) viewportEl.removeEventListener('mousemove', cutState.mouseMoveHandler, true);
    if (cutState.keydownHandler) document.removeEventListener('keydown', cutState.keydownHandler, true);
    cutRemoveIndicator();
    if (cutState.btnEl) setQuickBarActive(cutState.btnEl, false);
    cutState.active = false;
    cutState.btnEl = null;
    cutState.mapClickHandler = null;
    cutState.mouseMoveHandler = null;
    cutState.keydownHandler = null;
  }

  // The quick-bar cut button arms the same global tool as the X shortcut
  // (cutToggleGlobal below) rather than fixing the selected segment.
  function quickBarToggleCut(ev, btnEl) {
    ev.stopPropagation();
    if (cutState.active) {
      cutDisarm();
      return;
    }
    cutArm(btnEl);
  }

  // Registers a native shortcut (sdk.Shortcuts, shows up in the Keyboard
  // Shortcuts panel under the script's name - see registerCutShortcut).
  // Arms/disarms the global cut tool regardless of whether a segment is
  // selected.
  function cutToggleGlobal() {
    if (!settings.cutSegmentTool) return;
    if (cutState.active) {
      cutDisarm();
      return;
    }
    // Anchor for toast/button highlight, only if a selected segment's
    // quick bar happens to be visible - purely optional, the tool works
    // the same without any selection.
    const btnEl = segmentState.quickBarEls ? segmentState.quickBarEls.btnCut : null;
    cutArm(btnEl);
  }

  // The X shortcut may already be taken (e.g. by WME Toolbox's "Cut
  // Segment") when this registers - failure (InvalidStateError, key
  // already bound) is only logged, not fatal. Shortcuts register once at
  // script startup; there's no "key freed" event to retry on live.
  // v0.69.0: keys kept by the script (`scSavedKeys`, X by default); if
  // they are taken the action is still listed, with "None".
  function registerCutShortcut() {
    const id = `${SCRIPT_ID}-cut-segment`;
    if (scState.ids.has(id)) return;
    scCreate(id, scSavedKeys(id, 'X'), L('Taie orice segment (armează modul de tăiere ✂️, fără să fie nevoie de selecție)', 'Cut any segment (arms cut mode ✂️, no selection needed)'), cutToggleGlobal);
  }

  // ---------------------------------------------------------------------
  // Segment parameter automation
  //
  // Road type ids (confirmed via getRoadTypes()):
  //   1=STREET(St) 2=PRIMARY_STREET(PS) 3=FREEWAY(Fw) 4=RAMP(Rmp)
  //   6=MAJOR_HIGHWAY(MH) 7=MINOR_HIGHWAY(mH) 8=OFF_ROAD(4x4) 15=FERRY(Bac)
  //   17=PRIVATE_ROAD(PR) 18=RAILROAD(CF) 19=RUNWAY_TAXIWAY(PA)
  //   20=PARKING_LOT_ROAD(PLR) 22=ALLEY(NS)
  //
  // WME renders the segment details panel as Stencil components
  // (<wz-checkable-chip>) with no SDK event for "flag/road type changed",
  // so we listen to native clicks via DOM delegation on document, capture
  // phase (runs before WME's own handler so we can read the OLD state
  // before WME applies the change). After the click we poll briefly for
  // the SDK to reflect the new state (roadType or flagAttributes.unpaved),
  // then apply the automation via sdk.DataModel.Segments.updateSegment().
  const RT = {
    STREET: 1,
    PRIMARY_STREET: 2,
    FREEWAY: 3,
    RAMP: 4,
    MAJOR_HIGHWAY: 6,
    MINOR_HIGHWAY: 7,
    OFF_ROAD: 8,
    FERRY: 15,
    PRIVATE_ROAD: 17,
    RAILROAD: 18,
    RUNWAY_TAXIWAY: 19,
    PARKING_LOT_ROAD: 20,
    ALLEY: 22, // "NS" / Narrow Street în UI
  };

  // UI-displayed Lock Level (1-6) -> internal lockRank (0-indexed).
  function levelToRank(level) {
    return level - 1;
  }

  // Minimum Lock Level (UI level) enforced for these road types - applied
  // only if the current level is lower (never lowers an already-higher
  // lock). RAMP has no fixed minimum - computed separately from connected
  // segments (see below).
  const LOCK_LEVEL_MIN_BY_ROAD_TYPE = {
    [RT.PRIMARY_STREET]: 3,
    [RT.MINOR_HIGHWAY]: 3,
    [RT.MAJOR_HIGHWAY]: 4,
    [RT.FREEWAY]: 5,
  };

  function updateSegmentSafe(segmentId, fields) {
    try {
      sdk.DataModel.Segments.updateSegment({ segmentId, ...fields });
    } catch (e) {
      console.error(`${SCRIPT_NAME}: automatizare - eșec la actualizarea segmentului ${segmentId}.`, e, fields);
    }
  }

  // Max lock rank among segments connected to a RAMP (via both end nodes),
  // excluding the ramp itself (e.g. ramp between a Freeway lock 5 and a
  // Major Highway lock 4 -> ramp gets 5).
  function maxConnectedLockRank(segmentId) {
    let segment;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId });
    } catch (e) {
      return null;
    }
    if (!segment) return null;

    const neighborIds = new Set();
    [segment.fromNodeId, segment.toNodeId].forEach((nodeId) => {
      if (nodeId == null) return;
      let node;
      try {
        node = sdk.DataModel.Nodes.getById({ nodeId });
      } catch (e) {
        node = null;
      }
      if (!node || !node.connectedSegmentIds) return;
      node.connectedSegmentIds.forEach((id) => {
        if (id !== segmentId) neighborIds.add(id);
      });
    });

    let max = null;
    neighborIds.forEach((id) => {
      let neighbor;
      try {
        neighbor = sdk.DataModel.Segments.getById({ segmentId: id });
      } catch (e) {
        neighbor = null;
      }
      if (!neighbor || typeof neighbor.lockRank !== 'number') return;
      if (max === null || neighbor.lockRank > max) max = neighbor.lockRank;
    });
    return max;
  }

  // Toggling the "Unpaved" button. roadTypeAtClick = road type before the
  // click (unpaved doesn't change road type, so it's still valid after).
  function applyUnpavedAutomation(segmentId, turnedOn, roadTypeAtClick) {
    if (turnedOn) {
      // Unpaved OFF -> ON.
      updateSegmentSafe(segmentId, { fwdSpeedLimit: 20, revSpeedLimit: 20 });
      if (roadTypeAtClick === RT.OFF_ROAD) {
        updateSegmentSafe(segmentId, { roadType: RT.STREET });
      }
      updateSegmentSafe(segmentId, { lockRank: levelToRank(3) });
    } else {
      // Unpaved ON -> OFF.
      if (roadTypeAtClick === RT.STREET) {
        updateSegmentSafe(segmentId, { fwdSpeedLimit: 30, revSpeedLimit: 30 });
      }
      let segment;
      try {
        segment = sdk.DataModel.Segments.getById({ segmentId });
      } catch (e) {
        segment = null;
      }
      const minRank = levelToRank(3);
      if (segment && segment.lockRank < minRank) {
        updateSegmentSafe(segmentId, { lockRank: minRank });
      }
    }
  }

  // Applied on road type change. newRoadType = the new id (after click),
  // read via SDK.
  function applyRoadTypeAutomation(segmentId, newRoadType) {
    // v0.51.5 (Paul: "dacă în continuare bifa de neasfaltat/pietruit este
    // bifată, nu schimbăm limita de viteză și dacă nu e 20 o forțăm la 20"):
    // a segment that stays unpaved keeps the unpaved speed - the road
    // type's own speed is skipped and 20/20 is forced if it isn't already.
    // Not for 4x4, which clears the unpaved flag itself.
    let before = null;
    try {
      before = sdk.DataModel.Segments.getById({ segmentId });
    } catch (e) {
      before = null;
    }
    const keepUnpaved = !!(before && before.flagAttributes && before.flagAttributes.unpaved) && newRoadType !== RT.OFF_ROAD;
    if (keepUnpaved && (before.fwdSpeedLimit !== 20 || before.revSpeedLimit !== 20)) {
      updateSegmentSafe(segmentId, { fwdSpeedLimit: 20, revSpeedLimit: 20 });
    }
    const upd = (id, fields) => {
      if (keepUnpaved) {
        const { fwdSpeedLimit, revSpeedLimit, ...rest } = fields;
        if (Object.keys(rest).length) updateSegmentSafe(id, rest);
        return;
      }
      updateSegmentSafe(id, fields);
    };

    // Primary Street, Minor/Major Highway, Freeway, Ramp.
    const isMajorRoad =
      newRoadType === RT.PRIMARY_STREET ||
      newRoadType === RT.MINOR_HIGHWAY ||
      newRoadType === RT.MAJOR_HIGHWAY ||
      newRoadType === RT.FREEWAY ||
      newRoadType === RT.RAMP;

    if (isMajorRoad) {
      updateSegmentSafe(segmentId, { flagAttributes: { headlights: true } });

      if (newRoadType === RT.RAMP) {
        const maxLock = maxConnectedLockRank(segmentId);
        if (maxLock !== null) {
          updateSegmentSafe(segmentId, { lockRank: maxLock });
        }
      } else {
        const minLevel = LOCK_LEVEL_MIN_BY_ROAD_TYPE[newRoadType];
        if (minLevel) {
          const minRank = levelToRank(minLevel);
          let segment;
          try {
            segment = sdk.DataModel.Segments.getById({ segmentId });
          } catch (e) {
            segment = null;
          }
          if (segment && segment.lockRank < minRank) {
            updateSegmentSafe(segmentId, { lockRank: minRank });
          }
        }
      }
      return;
    }

    // Remaining road types with their own rules (Street, NS/Alley, 4x4,
    // PLR, PR, Ferry, Railway, Runway). Street: a direct click (e.g. 4x4
    // straight to Street) also sets speed 30/30, same as via Unpaved OFF
    // above.
    switch (newRoadType) {
      case RT.STREET: // St
        upd(segmentId, { fwdSpeedLimit: 30, revSpeedLimit: 30 });
        break;
      case RT.ALLEY: // NS - Narrow Street
        upd(segmentId, { lockRank: levelToRank(3), fwdSpeedLimit: 30, revSpeedLimit: 30 });
        break;
      case RT.PARKING_LOT_ROAD: // PLR
        upd(segmentId, { lockRank: levelToRank(3), fwdSpeedLimit: 30, revSpeedLimit: 30 });
        break;
      case RT.PRIVATE_ROAD: // PR
        upd(segmentId, { lockRank: levelToRank(3), fwdSpeedLimit: 10, revSpeedLimit: 10 });
        break;
      case RT.OFF_ROAD: // 4x4
        upd(segmentId, {
          lockRank: levelToRank(3),
          fwdSpeedLimit: 15,
          revSpeedLimit: 15,
          flagAttributes: { unpaved: false },
        });
        break;
      case RT.FERRY: // Bac
        upd(segmentId, { lockRank: levelToRank(5), fwdSpeedLimit: 5, revSpeedLimit: 5 });
        break;
      case RT.RAILROAD: // CF
        upd(segmentId, { lockRank: levelToRank(3) });
        break;
      case RT.RUNWAY_TAXIWAY: // PA
        upd(segmentId, { lockRank: levelToRank(5) });
        break;
      default:
        break;
    }
  }

  // Polls briefly (up to ~1.5s) until the segment state read via SDK
  // reflects the expected change (WME applies the native click's change
  // asynchronously), then calls the callback. Silently gives up on
  // timeout (e.g. click cancelled, segment deleted meanwhile).
  function watchSegmentUntil(segmentId, predicate, onMatch, timeoutMs = 1500) {
    const deadline = Date.now() + timeoutMs;
    function tick() {
      let segment;
      try {
        segment = sdk.DataModel.Segments.getById({ segmentId });
      } catch (e) {
        segment = null;
      }
      if (segment && predicate(segment)) {
        onMatch(segment);
        return;
      }
      if (Date.now() > deadline) return;
      setTimeout(tick, 60);
    }
    setTimeout(tick, 60);
  }

  // Currently selected segments. Automation supports multi-segment
  // selection: the details panel (Unpaved + road type buttons) stays
  // visible with multiple segments selected, and clicking a chip applies
  // the native change to all of them at once, so we apply the automation
  // per segment in the selection.
  function getSelectedSegmentIds() {
    let sel;
    try {
      sel = sdk.Editing.getSelection();
    } catch (e) {
      return [];
    }
    if (sel && sel.objectType === 'segment' && sel.ids && sel.ids.length >= 1) return sel.ids;
    return [];
  }

  // Delegated listener (capture phase, on document) for clicks on the
  // "Unpaved" button and road type buttons in the selected segment(s)
  // details panel. Capture phase runs before WME's own handler, so we can
  // read each segment's OLD state before WME applies the change.
  //
  // With a multi-segment selection, each segment may start from a
  // different state - we capture the BEFORE state per id, then wait
  // independently per segment before applying its own automation.
  function handleAutomationClickCapture(event) {
    // Runs if either feature is active - parameter automation and U-turn
    // detection are independent, though both start from the same click.
    if (!settings.segmentAutomation && !settings.uturnDetection) return;

    const chip = event.target.closest && event.target.closest('wz-checkable-chip');
    if (!chip) return;

    const segmentIds = getSelectedSegmentIds();
    if (!segmentIds.length) return;

    const isUnpavedChip = !!chip.querySelector('i.w-icon-unpaved-fill');
    const isRoadTypeChip = chip.classList.contains('cs-compact-button');
    if (!isUnpavedChip && !isRoadTypeChip) return;

    const beforeStates = new Map();
    segmentIds.forEach((id) => {
      let s;
      try {
        s = sdk.DataModel.Segments.getById({ segmentId: id });
      } catch (e) {
        s = null;
      }
      if (s) beforeStates.set(id, { unpaved: !!s.flagAttributes.unpaved, roadType: s.roadType });
    });
    if (!beforeStates.size) return;

    if (isUnpavedChip) {
      beforeStates.forEach((before, id) => {
        watchSegmentUntil(
          id,
          (seg) => !!seg.flagAttributes.unpaved !== before.unpaved,
          () => {
            if (settings.segmentAutomation) applyUnpavedAutomation(id, !before.unpaved, before.roadType);
            checkAndAlertUturn(id);
          }
        );
      });
      return;
    }

    // Road type button - capture the old type per segment and wait for it
    // to change (not every click changes it, e.g. clicking the already
    // active button), with a timeout.
    beforeStates.forEach((before, id) => {
      watchSegmentUntil(
        id,
        (seg) => seg.roadType !== before.roadType,
        (seg) => {
          if (settings.segmentAutomation) applyRoadTypeAutomation(id, seg.roadType);
          checkAndAlertUturn(id);
        }
      );
    });
  }

  function attachSegmentAutomation() {
    document.addEventListener('click', handleAutomationClickCapture, true);
  }

  // ---------------------------------------------------------------------
  // U-turn detection (warning only, no automatic activation) at a node.
  //
  // Detection only, not activation: a U-turn that was never manually
  // activated at least once via the native WME UI has no record in the
  // SDK data model - updateTurn() throws DataModelNotFoundError. There is
  // no public SDK method to create/activate such a U-turn from the
  // default state, so the script only warns; activation stays manual.
  //
  // Rules:
  // - Rule A: current segment (Y) is Unpaved, or is parking/private/4x4/NS
  //   type, with a neighbor at the same node that is NOT Unpaved.
  // - Rule B: current segment (Y) is parking/private/4x4 type, regardless
  //   of neighbors.
  // - Missing transition: direct paved -> 4x4/Offroad jump with no
  //   intermediate Unpaved segment (expected chain: Paved -> Unpaved ->
  //   4x4/Offroad).
  // - No public exit: at this node, no real neighbor is a public road
  //   type (Narrow Street, Street, Primary Street, Minor/Major Highway,
  //   Freeway, Ramp, Ferry, 4x4/Offroad) - Railroad/Runway-Taxiway are
  //   treated as non-drivable, excluded from the calculation entirely.
  // ---------------------------------------------------------------------

  const PUBLIC_ROAD_TYPES = new Set([
    RT.STREET,
    RT.PRIMARY_STREET,
    RT.MINOR_HIGHWAY,
    RT.MAJOR_HIGHWAY,
    RT.FREEWAY,
    RT.RAMP,
    RT.FERRY,
    RT.OFF_ROAD,
    RT.ALLEY, // NS - Narrow Street
  ]);

  const NON_DRIVABLE_ROAD_TYPES = new Set([RT.RAILROAD, RT.RUNWAY_TAXIWAY]);

  // Rule A - broad target category (generic unpaved handled separately via
  // flag, see evaluateNodeEndForUturn).
  const UTURN_TARGET_CATEGORY_A = new Set([RT.PARKING_LOT_ROAD, RT.PRIVATE_ROAD, RT.OFF_ROAD, RT.ALLEY]);
  // Rule B - narrower target category (no generic unpaved, no Narrow Street).
  const UTURN_TARGET_CATEGORY_B = new Set([RT.PARKING_LOT_ROAD, RT.PRIVATE_ROAD, RT.OFF_ROAD]);

  const ROAD_TYPE_LABEL = {
    [RT.STREET]: L('Stradă', 'Street'),
    [RT.PRIMARY_STREET]: 'Primary Street',
    [RT.FREEWAY]: 'Freeway',
    [RT.RAMP]: 'Ramp',
    [RT.MAJOR_HIGHWAY]: 'Major Highway',
    [RT.MINOR_HIGHWAY]: 'Minor Highway',
    [RT.OFF_ROAD]: '4x4/Offroad',
    [RT.FERRY]: L('Bac/Ferry', 'Ferry'),
    [RT.PRIVATE_ROAD]: L('drum privat', 'Private Road'),
    [RT.RAILROAD]: L('cale ferată', 'Railroad'),
    [RT.RUNWAY_TAXIWAY]: L('pistă rulare/decolare', 'Runway/Taxiway'),
    [RT.PARKING_LOT_ROAD]: L('drum parcare', 'Parking Lot Road'),
    [RT.ALLEY]: L('stradă îngustă (NS)', 'Narrow Street (NS)'),
  };
  function roadTypeLabel(segment) {
    return ROAD_TYPE_LABEL[segment.roadType] || L(`tip ${segment.roadType}`, `type ${segment.roadType}`);
  }

  // Real neighbor segments at a node (excludes the current segment and any
  // non-drivable segment) - shared base for the checks below.
  function getRealNeighborsAtNode(nodeId, excludeSegmentId) {
    let node;
    try {
      node = sdk.DataModel.Nodes.getById({ nodeId });
    } catch (e) {
      node = null;
    }
    if (!node || !node.connectedSegmentIds) return [];
    return node.connectedSegmentIds
      .filter((id) => id !== excludeSegmentId)
      .map((id) => {
        try {
          return sdk.DataModel.Segments.getById({ segmentId: id });
        } catch (e) {
          return null;
        }
      })
      .filter(Boolean)
      .filter((s) => !NON_DRIVABLE_ROAD_TYPES.has(s.roadType));
  }

  // Does `segment` actually continue past the end opposite `nearNodeId`
  // (i.e. is that far end not a dead end)? A segment whose far end is a dead
  // end shouldn't get a U-turn warning - a U-turn there is the only option
  // anyway, so flagging it is pointless.
  function segmentContinuesBeyond(segment, nearNodeId) {
    const farNodeId = segment.fromNodeId === nearNodeId ? segment.toNodeId : segment.fromNodeId;
    if (farNodeId == null) return false;
    return getRealNeighborsAtNode(farNodeId, segment.id).length > 0;
  }

  // Evaluates one end (nodeId) of the given segment - detection only, no
  // mutation. Returns a list of findings (may be empty).
  function evaluateNodeEndForUturn(segment, nodeId) {
    const others = getRealNeighborsAtNode(nodeId, segment.id);
    if (!others.length) return [];

    const findings = [];
    const segUnpaved = !!segment.flagAttributes.unpaved;
    const hasCleanNeighbor = others.some((x) => !x.flagAttributes.unpaved);
    // Rules A/B and the "missing transit segment" rule only recommend a
    // U-turn if the segment actually continues beyond this end (see
    // segmentContinuesBeyond above). The "no public exit" rule below doesn't
    // use this condition - it's about this node, not the segment's far end.
    const continuesBeyond = segmentContinuesBeyond(segment, nodeId);

    if ((segUnpaved || UTURN_TARGET_CATEGORY_A.has(segment.roadType)) && hasCleanNeighbor && continuesBeyond) {
      findings.push(
        L(
          `Tranziție de pe drum curat spre ${roadTypeLabel(segment)}${segUnpaved ? ' (neasfaltat)' : ''} - recomandat U-turn activat aici.`,
          `Transition from a paved road to ${roadTypeLabel(segment)}${segUnpaved ? ' (unpaved)' : ''} - U-turn recommended here.`
        )
      );
    }

    if (UTURN_TARGET_CATEGORY_B.has(segment.roadType) && continuesBeyond) {
      findings.push(
        L(
          `Segment de tip ${roadTypeLabel(segment)} - recomandat U-turn activat aici.`,
          `${roadTypeLabel(segment)} segment - U-turn recommended here.`
        )
      );
    }

    if (segment.roadType === RT.OFF_ROAD && continuesBeyond) {
      const directFromPaved = others.some((x) => !x.flagAttributes.unpaved && x.roadType !== RT.OFF_ROAD);
      if (directFromPaved) {
        findings.push(
          L(
            'Lipsește un segment Neasfaltat de tranzit (Asfaltat → Neasfaltat → 4x4/Offroad) - se trece direct din asfaltat în 4x4/Offroad.',
            'Missing an Unpaved transition segment (Paved → Unpaved → 4x4/Offroad) - goes straight from paved to 4x4/Offroad.'
          )
        );
      }
    }

    if (!others.some((x) => PUBLIC_ROAD_TYPES.has(x.roadType))) {
      findings.push(
        L(
          'Acest capăt nu are nicio ieșire spre alt drum public - recomandat U-turn activat aici.',
          'This end has no exit to any other public road - U-turn recommended here.'
        )
      );
    }

    // Dedupe (rules A and B can produce similar messages for the same
    // 4x4/parking-lot/private segment).
    return Array.from(new Set(findings));
  }

  function evaluateSegmentForUturn(segment) {
    const fromNode = segment.fromNodeId != null ? evaluateNodeEndForUturn(segment, segment.fromNodeId) : [];
    const toNode = segment.toNodeId != null ? evaluateNodeEndForUturn(segment, segment.toNodeId) : [];
    return { fromNode, toNode };
  }

  // ---------------------------------------------------------------------
  // Visual alert (not console.log, not window.alert) - fixed colored panel
  // with a findings list, close button, and auto-hide timeout.
  // ---------------------------------------------------------------------

  const UTURN_ALERT_AUTOHIDE_MS = 18000;
  const UTURN_ALERT_ACCENT = '#e8590c';
  const UTURN_ALERT_ICON_SVG =
    '<svg width="16" height="16" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M12 2.5L1.5 21.5h21L12 2.5z" fill="#e8590c"/><rect x="11" y="9" width="2" height="6.5" fill="#fff"/><rect x="11" y="17" width="2" height="2" fill="#fff"/></svg>';

  let uturnAlertEl = null;
  let uturnAlertTimeoutId = null;

  function removeUturnAlert() {
    if (uturnAlertTimeoutId) clearTimeout(uturnAlertTimeoutId);
    uturnAlertTimeoutId = null;
    if (uturnAlertEl) uturnAlertEl.remove();
    uturnAlertEl = null;
  }

  // `items` = array of already-formatted/prefixed message strings.
  function showUturnAlert(items) {
    if (!items.length) return;
    removeUturnAlert();

    const t = currentTheme();
    const panel = document.createElement('div');
    panel.className = 'wme-nal-uturn-alert';
    panel.style.cssText = `
      position: fixed;
      top: 70px;
      right: 20px;
      max-width: 340px;
      z-index: ${OWN_UI_Z_INDEX + 50};
      background: ${t.barBg};
      border: 1px solid ${UTURN_ALERT_ACCENT};
      border-left: 4px solid ${UTURN_ALERT_ACCENT};
      border-radius: 6px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.4);
      padding: 10px 12px;
      font: 400 12px/1.4 Arial, sans-serif;
      color: ${t.badgeText};
    `;

    const header = document.createElement('div');
    header.style.cssText = 'display:flex; align-items:center; gap:6px; font-weight:700; margin-bottom:6px;';
    header.innerHTML = `${UTURN_ALERT_ICON_SVG}<span>${L('Verificare Întoarcere U', 'U-turn check')}</span>`;
    panel.appendChild(header);

    const list = document.createElement('ul');
    list.style.cssText = 'margin: 0 0 6px 0; padding-left: 18px;';
    items.forEach((msg) => {
      const li = document.createElement('li');
      li.style.marginBottom = '4px';
      li.textContent = msg;
      list.appendChild(li);
    });
    panel.appendChild(list);

    const closeBtn = document.createElement('button');
    closeBtn.textContent = L('Închide', 'Close');
    closeBtn.style.cssText = `
      border: none;
      background: transparent;
      color: ${UTURN_ALERT_ACCENT};
      font-weight: 700;
      cursor: pointer;
      padding: 0;
      font-size: 11px;
    `;
    closeBtn.addEventListener('click', removeUturnAlert);
    panel.appendChild(closeBtn);

    document.body.appendChild(panel);
    uturnAlertEl = panel;
    uturnAlertTimeoutId = setTimeout(removeUturnAlert, UTURN_ALERT_AUTOHIDE_MS);
  }

  // Evaluates a segment (both ends) and shows the alert if needed. Called
  // on (1) selecting a single segment, (2) after an Unpaved/road-type
  // change on that segment (native click or quick bar).
  function checkAndAlertUturn(segmentId) {
    if (!settings.uturnDetection) return;
    let segment;
    try {
      segment = sdk.DataModel.Segments.getById({ segmentId });
    } catch (e) {
      return;
    }
    if (!segment) return;

    const result = evaluateSegmentForUturn(segment);
    const items = [
      ...result.fromNode.map((msg) => L(`[Capăt A] ${msg}`, `[End A] ${msg}`)),
      ...result.toNode.map((msg) => L(`[Capăt B] ${msg}`, `[End B] ${msg}`)),
    ];
    if (items.length) showUturnAlert(items);
  }

  // ---------------------------------------------------------------------
  // Activate / deactivate for a node
  // ---------------------------------------------------------------------

  function deactivate() {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = null;
    removeAllBadges();
    state.nodeId = null;
    state.segments = [];
    state.wasDragging = false;
  }

  function activateForNode(nodeId) {
    deactivate();

    let node;
    try {
      node = sdk.DataModel.Nodes.getById({ nodeId });
    } catch (e) {
      return;
    }
    // Like WME Junction Angle Info: any node with 2+ connected segments
    // (not just pass-through nodes with exactly 2 - real intersections too).
    if (!node || !node.connectedSegmentIds || node.connectedSegmentIds.length < 2) return;

    const segments = node.connectedSegmentIds
      .map((segId) => sdk.DataModel.Segments.getById({ segmentId: segId }))
      .filter(Boolean)
      .map((segment) => buildSegmentInfo(node, segment))
      .filter(Boolean);

    if (segments.length < 2) return;

    segments.forEach((segInfo) => {
      segInfo.lengthBadge = createLengthBadge();
      segInfo.angleBadge = createAngleBadge();
    });

    state.nodeId = nodeId;
    state.segments = segments;
    state.wasDragging = false;

    state.rafId = perfRaf('rafLoop', rafLoop);
  }

  // ---------------------------------------------------------------------
  // Selection detection (polling - no confirmed SDK event for "selection
  // changed")
  // ---------------------------------------------------------------------

  function checkSelection() {
    let sel = null;
    try {
      sel = sdk.Editing.getSelection();
    } catch (e) {
      sel = null;
    }

    const isSingleNode = sel && sel.objectType === 'node' && sel.ids && sel.ids.length === 1;
    const isSingleSegment = sel && sel.objectType === 'segment' && sel.ids && sel.ids.length === 1;
    const isMultiSegment = sel && sel.objectType === 'segment' && sel.ids && sel.ids.length > 1;

    if (isSingleNode) {
      if (segmentState.segmentId) deactivateSegment();
      if (multiSegmentState.badges.size) deactivateMultiSegment();
      if (!settings.nodeAngleLength) {
        if (state.nodeId) deactivate();
        return;
      }
      const nodeId = sel.ids[0];
      if (nodeId !== state.nodeId) activateForNode(nodeId);
      return;
    }

    if (isSingleSegment) {
      if (state.nodeId) deactivate();
      if (multiSegmentState.badges.size) deactivateMultiSegment();
      if (!settings.segmentLength) {
        if (segmentState.segmentId) deactivateSegment();
        return;
      }
      const segmentId = sel.ids[0];
      if (segmentId !== segmentState.segmentId) activateForSegment(segmentId);
      return;
    }

    if (isMultiSegment) {
      // Length badge per selected segment; no quick-action bar (that stays
      // single-segment only).
      if (state.nodeId) deactivate();
      if (segmentState.segmentId) deactivateSegment();
      if (!settings.segmentLength) {
        if (multiSegmentState.badges.size) deactivateMultiSegment();
        return;
      }
      if (!sameSegmentIdSet(sel.ids, multiSegmentState.segmentIds)) {
        activateForMultiSegments(sel.ids);
      }
      return;
    }

    // Empty selection, or another object type (e.g. a place) - deactivate
    // all tools.
    if (state.nodeId) deactivate();
    if (segmentState.segmentId) deactivateSegment();
    if (multiSegmentState.badges.size) deactivateMultiSegment();
  }

  // ---------------------------------------------------------------------
  // Bulk sender for UR comments over 2000 characters.
  //
  // The update request (UR/PUR/MP) conversation panel has a native comment
  // box limited to 2000 characters (`.new-comment-form` >
  // `wz-textarea.new-comment-text` with `maxlength="2000"`, char counter
  // `.length-text` in shadow DOM > `.send-button` = `wz-button` with a
  // native button in shadow DOM). For a longer message, a separate button
  // opens a large draft box; the text is split into chunks ≤ 2000 chars
  // (with an "(i/total)" marker), and the user sends each chunk manually
  // via a "Send chunk i/total" button - full control, can stop anytime.
  //
  // IMPORTANT: the native box (`wz-textarea`) is a WME web component with
  // internal sync logic - setting `.value` directly on the shadow-DOM
  // `<textarea>` (even with the native setter + a manually dispatched
  // "input" event) does not update the char counter or the component's
  // internal state correctly. The only reliable method is
  // `document.execCommand('insertText', false, text)` on the focused
  // textarea (with its content selected first, to replace it) - this
  // produces real native input events that the component recognizes.
  // ---------------------------------------------------------------------

  const UR_COMMENT_MAX_CHARS = 2000;
  // Reserved space for the "--- Message i/total ---" header and
  // "--- Next message i+1/total ---" / "--- End of messages ---" footer
  // added to each chunk - enough even for hundreds of chunks.
  const UR_CHUNK_MARKER_RESERVE = 100;
  const UR_FORM_POLL_MS = 500;
  const UR_DRAG_HANDLE_SELECTOR = '.wme-nal-ur-bulk-drag-handle';

  const urBulkState = {
    formEl: null, // currently tracked .new-comment-form
    triggerBtn: null, // our "Long message" button, injected next to Send
    panel: null, // floating panel (draft OR chunk list)
    chunks: null, // array of chunk strings (markers included), or null = draft mode
    currentIndex: 0, // index of the currently shown/sending chunk
    draftText: '', // original draft text - kept on "Cancel" so it isn't lost
    autoSend: false, // "auto-send" checkbox - off by default (insert-only until confirmed)
    liveEl: null, // live preview card (draft mode), or null
    updateLive: null, // refreshes live preview + counter (draft mode), or null
  };

  // Splits a long text into chunks of at most `maxLen` characters without
  // cutting words: prefers breaking at a newline, then a space, searching
  // backward from `maxLen`. Falls back to a hard cut at `maxLen` if no good
  // break point exists (a single "word" longer than `maxLen`). Each chunk is
  // trimmed.
  function urSplitIntoChunks(text, maxLen) {
    const trimmed = text.trim();
    if (!trimmed) return [];
    const chunks = [];
    let remaining = trimmed;

    while (remaining.length > maxLen) {
      let cut = -1;
      // Prefer a newline break within the [0, maxLen] window.
      const windowStr = remaining.slice(0, maxLen + 1);
      const lastNewline = windowStr.lastIndexOf('\n');
      const lastSpace = windowStr.lastIndexOf(' ');
      cut = lastNewline > 0 ? lastNewline : lastSpace;
      if (cut <= 0) {
        // No good break point (one huge word) - force the cut.
        cut = maxLen;
      }
      const piece = remaining.slice(0, cut).trim();
      if (piece) chunks.push(piece);
      remaining = remaining.slice(cut).trim();
    }
    if (remaining) chunks.push(remaining);
    return chunks;
  }

  // Builds the final chunks with header/footer markers, only when there are
  // 2+ chunks - a message that fits in one chunk needs no markers.
  function urBuildChunks(text) {
    // With "Înlocuiește rândurile noi" on, split the already transformed
    // text, so each chunk stays within the limit after the replacement
    // (separators are longer than the new lines they replace). Only the
    // markers' own new lines remain - replaced on Send, well within
    // UR_CHUNK_MARKER_RESERVE.
    if (settings.urReplaceNewlines) text = urNlTransform(text);
    const rawMax = UR_COMMENT_MAX_CHARS - UR_CHUNK_MARKER_RESERVE;
    const raw = urSplitIntoChunks(text, rawMax);
    const total = raw.length;
    if (total <= 1) return raw;
    return raw.map((piece, i) => {
      const fill = (t, n) => t.replace(/\{i\}/g, String(n)).replace(/\{n\}/g, String(total));
      const header = `${fill(CT('ur.msgHeader'), i + 1)}\n`;
      const footer = i + 1 < total ? `\n${fill(CT('ur.msgNext'), i + 2)}` : `\n${CT('ur.msgEnd')}`;
      const full = header + piece + footer;
      // Extra safety net: if markers + text still exceed the limit, hard-cut.
      return full.length > UR_COMMENT_MAX_CHARS ? full.slice(0, UR_COMMENT_MAX_CHARS) : full;
    });
  }

  // v0.58.0 (Paul): "Mesaj lung" and "Înlocuiește rândurile noi" only make
  // sense for UR conversations. The map note (map comment) panel has the
  // same `.new-comment-form`, but lives in the sidebar feature editor
  // (`#edit-panel`, live-checked in WME v2.378) - skip forms there, and pick
  // the first form that is not in it (a UR window may be open too).
  function urFindCommentForm() {
    const forms = document.querySelectorAll('.new-comment-form');
    for (const f of forms) {
      if (!f.closest('#edit-panel')) return f;
    }
    return null;
  }

  // Extracts the concrete DOM refs needed from the native comment form,
  // including the shadow DOM of the `wz-textarea`/`wz-button` components.
  function urGetFormParts(formEl) {
    const wzta = formEl.querySelector('.new-comment-text');
    const sendBtnHost = formEl.querySelector('.send-button');
    if (!wzta || !wzta.shadowRoot || !sendBtnHost || !sendBtnHost.shadowRoot) return null;
    const textarea = wzta.shadowRoot.querySelector('textarea');
    const innerSendBtn = sendBtnHost.shadowRoot.querySelector('button');
    if (!textarea || !innerSendBtn) return null;
    return { textarea, innerSendBtn };
  }

  // Replaces all text in the native box - see the note above on why `.value`
  // is not set directly.
  function urSetNativeCommentText(textarea, text) {
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('insertText', false, text);
    if (!ok) {
      // Unlikely fallback (execCommand unsupported) - text still shows
      // correctly even if WME's internal state isn't fully in sync.
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(textarea, text);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  // ---------------------------------------------------------------------
  // UR replies: replace new lines
  //
  // The Waze app shows UR/MP comments without line breaks (WME shows them,
  // the app drops them - any special "invisible" character is stripped
  // too), so a nicely laid out reply reaches the user as one block. With
  // the "Înlocuiește rândurile noi" checkbox (left of the native Send),
  // new lines are turned into visible separators on Send: 2+ new lines
  // (blank line, paragraph) -> UR_NL_PARAGRAPH, a single one -> UR_NL_LINE,
  // each wrapped in normal spaces so the app can still wrap lines there.
  //
  // How Send works natively (production code): the comment box is a React
  // `<form class="new-comment-form" onSubmit=...>` - `onSubmit` trims the
  // React-state text and calls `addComment`. The Send `wz-button` is
  // `type="submit"`. We listen for `submit` in the CAPTURE phase on the
  // form: React handles `submit` via delegation at its root, so stopping
  // the event there means the comment is not sent. If the text has new
  // lines, a preview (what the app user will see) opens instead; on
  // confirm, the transformed text is put in the native box
  // (`urSetNativeCommentText`, keeps React state in sync) and the native
  // Send button is clicked - the text no longer has new lines, so this
  // second submit passes straight through.
  // ---------------------------------------------------------------------

  // Customizable since v0.42 (CT): read at use time.
  const urNlParagraph = () => CT('ur.paragraph');
  const urNlLine = () => CT('ur.line');
  const UR_NL_LABEL_CLASS = 'wme-ro-tools-ur-nl';
  const UR_NL_MODAL_ID = 'wme-ro-tools-ur-nl-preview';

  function urNlTransform(text) {
    const norm = String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+\n/g, '\n') // trailing spaces / whitespace-only lines
      .replace(/\n[ \t]+/g, '\n')
      .trim();
    return norm.replace(/\n{2,}/g, ` ${urNlParagraph()} `).replace(/\n/g, ` ${urNlLine()} `);
  }

  function urNlTooltip() {
    return L(
      'Aplicația Waze nu afișează rândurile noi - mesajul ajunge la utilizator pe un singur rând.\n' +
      `Bifat: la Trimite, un rând gol (2 sau mai multe rânduri noi) se înlocuiește cu „${urNlParagraph()}”, ` +
      `iar un singur rând nou cu „${urNlLine()}”. Înainte de trimitere vezi o previzualizare.`,
      'The Waze app does not show line breaks - the user sees the message on a single line.\n' +
      `Checked: on Send, a blank line (2 or more line breaks) is replaced with "${urNlParagraph()}", ` +
      `and a single line break with "${urNlLine()}". You get a preview before sending.`
    );
  }

  function urNlSyncCheckboxes() {
    document.querySelectorAll(`.${UR_NL_LABEL_CLASS} input`).forEach((cb) => {
      cb.checked = !!settings.urReplaceNewlines;
    });
    const el = settingsToggleEls.urReplaceNewlines;
    if (el) el.checked = !!settings.urReplaceNewlines;
    if (urBulkState.panel && !urBulkState.chunks && urBulkState.updateLive) urBulkState.updateLive();
  }

  function urNlCloseModal() {
    const m = document.getElementById(UR_NL_MODAL_ID);
    if (m) m.remove();
    document.removeEventListener('keydown', urNlOnModalKey, true);
  }

  function urNlOnModalKey(ev) {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      urNlCloseModal();
    }
  }

  function urNlCurrentUserName() {
    try {
      const info = sdk.State.getUserInfo();
      if (info && info.userName) return info.userName;
    } catch (e) {
      // ignore
    }
    return L('Tu', 'You');
  }

  // Preview modal: the text as the app user sees it (no line breaks,
  // normal wrapping, app-like light card), length vs. the 2000 limit.
  // v0.50.3: "don't show the preview again in this session" (checkbox at
  // the bottom of the preview). Kept in sessionStorage, so it lasts until
  // the tab is closed (a reload keeps it); a too-long text still shows the
  // preview, as a warning.
  const UR_NL_SKIP_KEY = 'wme-ro-tools-urnl-skip-preview';

  function urNlSkipPreview() {
    try {
      return window.sessionStorage.getItem(UR_NL_SKIP_KEY) === '1';
    } catch (e) {
      return urNlSkipMem;
    }
  }

  let urNlSkipMem = false;
  function urNlSetSkipPreview(on) {
    urNlSkipMem = on;
    try {
      if (on) window.sessionStorage.setItem(UR_NL_SKIP_KEY, '1');
      else window.sessionStorage.removeItem(UR_NL_SKIP_KEY);
    } catch (e) {
      // memory only
    }
  }

  function urNlOpenPreview(formEl, transformed) {
    urNlCloseModal();
    const t = currentTheme();
    const tooLong = transformed.length > UR_COMMENT_MAX_CHARS;

    const overlay = document.createElement('div');
    overlay.id = UR_NL_MODAL_ID;
    overlay.style.cssText =
      'position:fixed; inset:0; z-index:100000; background:rgba(0,0,0,0.55); display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
    overlay.addEventListener('mousedown', (ev) => {
      if (ev.target === overlay) urNlCloseModal();
    });

    const box = document.createElement('div');
    box.style.cssText = `background:${t.menuBg}; color:${t.menuText}; border:1px solid ${t.menuBorder}; border-radius:8px; box-shadow:0 8px 28px rgba(0,0,0,0.45); width:440px; max-width:100%; max-height:100%; display:flex; flex-direction:column; padding:16px; box-sizing:border-box; font-family:Rubik, Arial, sans-serif;`;

    const title = document.createElement('div');
    title.textContent = L('Previzualizare - așa vede utilizatorul mesajul în aplicația Waze', 'Preview - how the user sees the message in the Waze app');
    title.style.cssText = 'font-weight:600; font-size:14px; margin-bottom:4px;';
    const sub = document.createElement('div');
    sub.textContent = L('Rândurile noi au fost înlocuite cu separatoare. Verifică textul, apoi trimite.', 'Line breaks were replaced with separators. Check the text, then send.');
    sub.style.cssText = 'font-size:12px; opacity:0.75; margin-bottom:12px;';

    // App-like card (the app shows comments on a light card, no line breaks).
    const phone = document.createElement('div');
    phone.style.cssText =
      'background:#fff; color:#1b1b1b; border:1px solid #d5d7db; border-radius:12px; padding:12px 16px; width:340px; max-width:100%; align-self:center; overflow:auto; min-height:0; flex:1 1 auto; box-sizing:border-box;';
    const author = document.createElement('div');
    author.textContent = urNlCurrentUserName();
    author.style.cssText = 'font-weight:700; font-size:14px; margin-bottom:4px;';
    const body = document.createElement('div');
    body.textContent = transformed;
    body.style.cssText =
      'font:16px/1.35 Roboto, "Segoe UI", Arial, sans-serif; white-space:normal; overflow-wrap:anywhere;';
    phone.appendChild(author);
    phone.appendChild(body);

    const count = document.createElement('div');
    count.textContent = tooLong
      ? L(`${transformed.length} / ${UR_COMMENT_MAX_CHARS} caractere - prea lung pentru un singur comentariu. Folosește "Mesaj lung" sau scurtează textul.`, `${transformed.length} / ${UR_COMMENT_MAX_CHARS} characters - too long for a single comment. Use "Long message" or shorten the text.`)
      : L(`${transformed.length} / ${UR_COMMENT_MAX_CHARS} caractere`, `${transformed.length} / ${UR_COMMENT_MAX_CHARS} characters`);
    count.style.cssText = `font-size:12px; margin-top:8px; text-align:right; ${tooLong ? 'color:#e5484d; font-weight:600;' : 'opacity:0.75;'}`;

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex; justify-content:flex-end; align-items:center; gap:8px; margin-top:12px;';
    const skipLabel = document.createElement('label');
    skipLabel.style.cssText = 'margin-right:auto; display:flex; align-items:center; gap:6px; font-size:12px; cursor:pointer; user-select:none;';
    skipLabel.title = L('Până închizi tabul, mesajele cu rânduri noi se trimit direct (cu separatoare), fără această fereastră. Dacă textul e prea lung, fereastra apare totuși.', 'Until you close the tab, messages with line breaks are sent directly (with separators), without this window. If the text is too long, the window still shows.');
    const skipBox = document.createElement('input');
    skipBox.type = 'checkbox';
    skipBox.style.cssText = 'margin:0;';
    const skipText = document.createElement('span');
    skipText.textContent = L('Nu mai arăta în această sesiune', "Don't show again this session");
    skipLabel.append(skipBox, skipText);
    actions.appendChild(skipLabel);
    const back = document.createElement('wz-button');
    back.setAttribute('color', 'secondary');
    back.setAttribute('size', 'sm');
    back.textContent = L('Înapoi la editare', 'Back to editing');
    back.addEventListener('click', urNlCloseModal);
    const send = document.createElement('wz-button');
    send.setAttribute('size', 'sm');
    send.textContent = L('Trimite', 'Send');
    if (tooLong) send.setAttribute('disabled', '');
    send.addEventListener('click', () => {
      if (tooLong) return;
      if (skipBox.checked) urNlSetSkipPreview(true);
      urNlCloseModal();
      urNlSendTransformed(formEl, transformed);
    });
    actions.appendChild(back);
    actions.appendChild(send);

    box.appendChild(title);
    box.appendChild(sub);
    box.appendChild(phone);
    box.appendChild(count);
    box.appendChild(actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    document.addEventListener('keydown', urNlOnModalKey, true);
  }

  function urNlSendTransformed(formEl, transformed) {
    if (!formEl || !document.body.contains(formEl)) {
      phShowToast(L('Fereastra UR s-a reîncărcat - mesajul nu a fost trimis. Încearcă din nou.', 'The UR window reloaded - the message was not sent. Try again.'), true);
      return;
    }
    const parts = urGetFormParts(formEl);
    if (!parts) return;
    urSetNativeCommentText(parts.textarea, transformed);
    // Let WME's React state catch up with the new text before Send.
    setTimeout(() => {
      if (parts.textarea.value !== transformed) {
        phShowToast(L('Textul nu a putut fi înlocuit în casetă - mesajul nu a fost trimis.', 'The text could not be replaced in the box - the message was not sent.'), true);
        return;
      }
      parts.innerSendBtn.click();
    }, 150);
  }

  function urNlOnSubmit(ev) {
    if (!settings.urReplaceNewlines) return;
    const formEl = ev.currentTarget;
    const parts = urGetFormParts(formEl);
    if (!parts) return;
    const text = parts.textarea.value;
    if (!/\n/.test(text.trim())) return; // nothing to replace - send as is
    ev.preventDefault();
    ev.stopImmediatePropagation();
    const transformed = urNlTransform(text);
    if (urNlSkipPreview() && transformed.length <= UR_COMMENT_MAX_CHARS) {
      urNlSendTransformed(formEl, transformed);
      return;
    }
    urNlOpenPreview(formEl, transformed);
  }

  // Checkbox left of the native Send button, once per (re-rendered) form.
  function urNlInject(formEl) {
    if (!formEl || formEl.querySelector(`.${UR_NL_LABEL_CLASS}`)) return;
    const sendBtnHost = formEl.querySelector('.send-button');
    if (!sendBtnHost) return;
    const label = document.createElement('label');
    label.className = UR_NL_LABEL_CLASS;
    label.title = urNlTooltip();
    label.style.cssText =
      'display:inline-flex; align-items:center; gap:4px; margin-right:8px; font-size:12px; cursor:pointer; user-select:none; white-space:nowrap;';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!settings.urReplaceNewlines;
    cb.style.cssText = 'margin:0; cursor:pointer;';
    cb.addEventListener('change', () => {
      settings.urReplaceNewlines = cb.checked;
      saveSettings();
      urNlSyncCheckboxes();
    });
    const text = document.createElement('span');
    text.textContent = L('Înlocuiește rândurile noi', 'Replace line breaks');
    label.appendChild(cb);
    label.appendChild(text);
    sendBtnHost.insertAdjacentElement('beforebegin', label);
    formEl.addEventListener('submit', urNlOnSubmit, true);
  }

  function urBulkClosePanel() {
    if (urBulkState.panel) {
      urBulkState.panel.remove();
      urBulkState.panel = null;
    }
    urBulkState.chunks = null;
    urBulkState.currentIndex = 0;
    urBulkState.draftText = '';
    urBulkState.liveEl = null;
    urBulkState.updateLive = null;
  }

  // Inserts the current chunk into the native box, and, only if "auto-send"
  // is checked, also clicks the native Send button (then advances to the
  // next chunk). If unchecked (default), only inserts the text - the user
  // sends manually or navigates with Next/Previous to check other chunks.
  function urBulkInsertOrSendCurrentChunk() {
    const formEl = urBulkState.formEl;
    if (!formEl || !document.body.contains(formEl)) {
      urBulkClosePanel();
      return;
    }
    const parts = urGetFormParts(formEl);
    if (!parts || !urBulkState.chunks) return;
    const idx = urBulkState.currentIndex;
    const chunk = urBulkState.chunks[idx];
    if (chunk == null) return;

    // Auto-send skips the preview, so the chunk goes in already transformed;
    // insert-only keeps the new lines and the preview shows on manual Send.
    const autoTransform = urBulkState.autoSend && settings.urReplaceNewlines;
    urSetNativeCommentText(parts.textarea, autoTransform ? urNlTransform(chunk) : chunk);
    if (!urBulkState.autoSend) return; // insert only - user handles the rest manually

    setTimeout(() => {
      parts.innerSendBtn.click();
      urBulkState.currentIndex += 1;
      if (urBulkState.chunks && urBulkState.currentIndex >= urBulkState.chunks.length) urDraftSave('long', '');
      urBulkRenderPanel();
    }, 150);
  }

  // Makes an element (usually the panel header) a drag handle - moves the
  // panel via `fixed` positioning (left/top), no external libraries.
  function urBulkMakeDraggable(panel, handleEl) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;

    function onMove(ev) {
      if (!dragging) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rect = panel.getBoundingClientRect();
      let left = startLeft + dx;
      let top = startTop + dy;
      left = Math.min(vw - rect.width - 4, Math.max(4, left));
      top = Math.min(vh - rect.height - 4, Math.max(4, top));
      panel.style.left = `${Math.round(left)}px`;
      panel.style.top = `${Math.round(top)}px`;
    }
    function onUp() {
      dragging = false;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }
    handleEl.addEventListener('mousedown', (ev) => {
      // Don't start dragging if the header close button was clicked.
      if (ev.target.closest('.wme-nal-ur-bulk-close')) return;
      dragging = true;
      startX = ev.clientX;
      startY = ev.clientY;
      const rect = panel.getBoundingClientRect();
      startLeft = rect.left;
      startTop = rect.top;
      ev.preventDefault();
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  // (Re)renders the panel body based on current state: "draft" mode (large
  // textarea + "Split into chunks" button) or "send" mode (current chunk
  // preview + navigation + insert/send button). The header (drag handle) is
  // never recreated on redraw, so the drag listener stays attached.
  const UR_BULK_WIDTH_PX = 380;
  const UR_BULK_WIDTH_WITH_PREVIEW_PX = 760;
  const UR_BULK_HEIGHT_PX = 520;

  // Shows/hides the live preview; with `resize`, also widens/narrows the
  // window so the draft box keeps its width (kept on screen).
  function urBulkApplyPreviewVisibility(resize) {
    const live = urBulkState.liveEl;
    if (live) live.style.display = settings.urLongLivePreview ? '' : 'none';
    const panel = urBulkState.panel;
    if (!resize || !panel) return;
    const rect = panel.getBoundingClientRect();
    let width = rect.width;
    if (settings.urLongLivePreview && width < UR_BULK_WIDTH_WITH_PREVIEW_PX - 120) width = UR_BULK_WIDTH_WITH_PREVIEW_PX;
    if (!settings.urLongLivePreview && width > UR_BULK_WIDTH_PX + 120) width = UR_BULK_WIDTH_PX;
    width = Math.min(width, window.innerWidth - 16);
    panel.style.width = `${Math.round(width)}px`;
    const left = Math.min(rect.left, window.innerWidth - width - 8);
    panel.style.left = `${Math.round(Math.max(8, left))}px`;
  }

  // The UR/MP window the comment form belongs to (for placing "Mesaj lung"
  // next to it).
  function urFindIssueWindow(formEl) {
    if (!formEl) return null;
    return formEl.closest('[id^="ISSUE_WINDOW"]') || formEl.closest('wz-card.problem-edit') || null;
  }

  // Native comment box: 12 visible lines instead of WME's ~6 (it stays
  // vertically resizable - native `resize: vertical`). Applied once per
  // textarea element, so a manual resize by the user is kept.
  const UR_NATIVE_BOX_LINES = 12;
  function urEnlargeNativeBox(formEl) {
    const parts = formEl && urGetFormParts(formEl);
    if (!parts || parts.textarea.dataset.roToolsEnlarged) return;
    const ta = parts.textarea;
    const cs = getComputedStyle(ta);
    const lineHeight = parseFloat(cs.lineHeight) || 16;
    let extra = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    if (cs.boxSizing === 'border-box') extra += (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    ta.style.height = `${Math.round(UR_NATIVE_BOX_LINES * lineHeight + extra)}px`;
    ta.dataset.roToolsEnlarged = '1';
  }

  function urBulkRenderPanel() {
    const panel = urBulkState.panel;
    if (!panel) return;
    const t = currentTheme();
    const body = panel.querySelector('.wme-nal-ur-bulk-body');
    if (!body) return;
    body.innerHTML = '';
    body.style.cssText = 'flex: 1 1 auto; display:flex; flex-direction:column; min-height:0; overflow:auto;';

    if (!urBulkState.chunks) {
      // --- Draft mode: options + large textarea (+ live preview on the
      // right, as the Waze app will show it) + split button ---
      const info = document.createElement('div');
      info.style.cssText = `font-size:11px; color:${t.menuText}; opacity:0.75; margin-bottom:6px; flex:0 0 auto;`;
      info.textContent = L('Lipește aici tot mesajul (oricât de lung) - îl împărțim automat în bucăți de maxim 2000 caractere.', 'Paste the whole message here (any length) - it is split automatically into chunks of max 2000 characters.');
      body.appendChild(info);

      const opts = document.createElement('div');
      opts.style.cssText = `display:flex; flex-wrap:wrap; gap:4px 14px; font-size:12px; color:${t.menuText}; margin-bottom:6px; flex:0 0 auto;`;
      const mkCheck = (labelText, checked, title, onChange, className) => {
        const label = document.createElement('label');
        if (className) label.className = className;
        label.title = title || '';
        label.style.cssText = 'display:inline-flex; align-items:center; gap:4px; cursor:pointer; user-select:none;';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = checked;
        cb.style.cssText = 'margin:0; cursor:pointer;';
        cb.addEventListener('change', () => onChange(cb.checked));
        const span = document.createElement('span');
        span.textContent = labelText;
        label.appendChild(cb);
        label.appendChild(span);
        return label;
      };
      // Same class as the checkbox next to native Send -> kept in sync by
      // `urNlSyncCheckboxes`.
      opts.appendChild(
        mkCheck(L('Înlocuiește rândurile noi', 'Replace line breaks'), !!settings.urReplaceNewlines, urNlTooltip(), (v) => {
          settings.urReplaceNewlines = v;
          saveSettings();
          urNlSyncCheckboxes();
        }, UR_NL_LABEL_CLASS)
      );
      opts.appendChild(
        mkCheck(L('Previzualizare live', 'Live preview'), !!settings.urLongLivePreview, L('Arată în dreapta, în timp real, textul așa cum îl vede utilizatorul în aplicația Waze', 'Shows on the right, in real time, the text as the user sees it in the Waze app'), (v) => {
          settings.urLongLivePreview = v;
          saveSettings();
          urBulkApplyPreviewVisibility(true);
        })
      );
      body.appendChild(opts);

      const row = document.createElement('div');
      row.style.cssText = 'display:flex; gap:8px; flex:1 1 auto; min-height:80px;';
      const draftArea = document.createElement('textarea');
      // `height: auto` + stretch: WME's CSS gives textareas a fixed height,
      // which beat the flex stretch (the box stayed 2 lines while the
      // preview filled the row). Now both columns are as tall as the row.
      draftArea.style.cssText = `
        flex: 1 1 0;
        min-width: 0;
        height: auto;
        min-height: 0;
        align-self: stretch;
        resize: none;
        box-sizing: border-box;
        font: 12px/1.4 Arial, sans-serif;
        padding: 6px;
        border-radius: 4px;
        border: 1px solid ${t.menuBorder};
        background: ${t.menuBg};
        color: ${t.menuText};
      `;
      draftArea.placeholder = L('Lipește textul lung aici...', 'Paste the long text here...');
      if (!urBulkState.draftText) urBulkState.draftText = urDraftGet('long');
      draftArea.value = urBulkState.draftText || '';
      // App-like card (light, no line breaks) - same look as the Send preview.
      const live = document.createElement('div');
      live.style.cssText =
        'flex: 1 1 0; min-width: 0; min-height: 0; align-self: stretch; overflow: auto; background:#fff; color:#1b1b1b; border:1px solid #d5d7db; border-radius:10px; padding:10px 12px; box-sizing:border-box; font:14px/1.35 Roboto, "Segoe UI", Arial, sans-serif; white-space:normal; overflow-wrap:anywhere;';
      row.appendChild(draftArea);
      row.appendChild(live);
      body.appendChild(row);
      urBulkState.liveEl = live;

      const counter = document.createElement('div');
      counter.style.cssText = `font-size:11px; color:${t.menuText}; opacity:0.75; margin: 4px 0 8px; flex:0 0 auto;`;
      const updateLive = () => {
        // Without replacement, the app joins the lines (shown as spaces).
        const shown = settings.urReplaceNewlines
          ? urNlTransform(draftArea.value)
          : draftArea.value.replace(/\s*\n\s*/g, ' ').trim();
        live.textContent = '';
        const author = document.createElement('div');
        author.textContent = urNlCurrentUserName();
        author.style.cssText = 'font-weight:700; font-size:13px; margin-bottom:4px;';
        const text = document.createElement('div');
        text.textContent = shown || '…';
        if (!shown) text.style.opacity = '0.4';
        live.appendChild(author);
        live.appendChild(text);
      };
      const updateCounter = () => {
        urBulkState.draftText = draftArea.value;
        urDraftSave('long', draftArea.value);
        const len = draftArea.value.length;
        const estimatedChunks = urBuildChunks(draftArea.value).length;
        const after =
          settings.urReplaceNewlines && /\n/.test(draftArea.value.trim())
            ? L(` (${urNlTransform(draftArea.value).length} după înlocuire)`, ` (${urNlTransform(draftArea.value).length} after replacing)`)
            : '';
        counter.textContent =
          len === 0
            ? L('0 caractere', '0 characters')
            : L(`${len} caractere${after} - va fi împărțit în ${estimatedChunks} ${estimatedChunks === 1 ? 'bucată' : 'bucăți'}.`, `${len} characters${after} - will be split into ${estimatedChunks} ${estimatedChunks === 1 ? 'chunk' : 'chunks'}.`);
      };
      urBulkState.updateLive = () => {
        updateLive();
        updateCounter();
      };
      draftArea.addEventListener('input', urBulkState.updateLive);
      urBulkState.updateLive();
      urBulkApplyPreviewVisibility(false);
      body.appendChild(counter);

      const splitBtn = document.createElement('button');
      splitBtn.textContent = L('Împarte în bucăți', 'Split into chunks');
      splitBtn.style.cssText = `
        padding: 6px 12px;
        border-radius: 4px;
        border: none;
        cursor: pointer;
        background: ${t.activeBg};
        color: ${t.menuText};
        font-weight: 700;
        flex: 0 0 auto;
        align-self: flex-start;
      `;
      splitBtn.addEventListener('click', () => {
        urBulkState.draftText = draftArea.value;
        const chunks = urBuildChunks(draftArea.value);
        if (!chunks.length) return;
        urBulkState.chunks = chunks;
        urBulkState.currentIndex = 0;
        urBulkRenderPanel();
      });
      body.appendChild(splitBtn);
      draftArea.focus();
      return;
    }

    urBulkState.liveEl = null;
    urBulkState.updateLive = null;
    const total = urBulkState.chunks.length;
    const idx = urBulkState.currentIndex;

    if (idx >= total) {
      // --- All chunks sent (only reachable with "auto-send" checked, once
      // the last chunk was sent and the index advanced past the end) ---
      const done = document.createElement('div');
      done.style.cssText = `font-size:13px; color:${t.menuText}; margin-bottom:8px; flex:0 0 auto;`;
      done.textContent = L(`Gata - toate cele ${total} ${total === 1 ? 'bucată a fost trimisă' : 'bucăți au fost trimise'}.`, `Done - ${total === 1 ? 'the chunk was sent' : `all ${total} chunks were sent`}.`);
      body.appendChild(done);

      const closeDoneBtn = document.createElement('button');
      closeDoneBtn.textContent = L('Închide', 'Close');
      closeDoneBtn.style.cssText = `
        padding: 6px 12px;
        border-radius: 4px;
        border: none;
        cursor: pointer;
        background: ${t.activeBg};
        color: ${t.menuText};
        font-weight: 700;
        flex: 0 0 auto;
        align-self: flex-start;
      `;
      closeDoneBtn.addEventListener('click', urBulkClosePanel);
      body.appendChild(closeDoneBtn);
      return;
    }

    // --- Send mode: current chunk preview + navigation ---
    const progress = document.createElement('div');
    progress.style.cssText = `font-size:12px; font-weight:700; color:${t.menuText}; margin-bottom:6px; flex:0 0 auto;`;
    progress.textContent = L(`Bucata ${idx + 1} din ${total}`, `Chunk ${idx + 1} of ${total}`);
    body.appendChild(progress);

    const preview = document.createElement('textarea');
    preview.readOnly = true;
    preview.value = urBulkState.chunks[idx];
    preview.style.cssText = `
      width: 100%;
      flex: 1 1 auto;
      min-height: 80px;
      resize: none;
      box-sizing: border-box;
      font: 12px/1.4 Arial, sans-serif;
      padding: 6px;
      border-radius: 4px;
      border: 1px solid ${t.menuBorder};
      background: ${t.menuBg};
      color: ${t.menuText};
      opacity: 0.9;
    `;
    body.appendChild(preview);

    const charCount = document.createElement('div');
    charCount.style.cssText = `font-size:11px; color:${t.menuText}; opacity:0.75; margin: 4px 0 8px; flex:0 0 auto;`;
    charCount.textContent = L(`${preview.value.length} / ${UR_COMMENT_MAX_CHARS} caractere`, `${preview.value.length} / ${UR_COMMENT_MAX_CHARS} characters`);
    body.appendChild(charCount);

    const autoSendRow = document.createElement('label');
    autoSendRow.style.cssText = `display:flex; align-items:center; gap:6px; font-size:11px; color:${t.menuText}; margin-bottom:8px; cursor:pointer; flex:0 0 auto;`;
    const autoSendCheckbox = document.createElement('input');
    autoSendCheckbox.type = 'checkbox';
    autoSendCheckbox.checked = urBulkState.autoSend;
    autoSendCheckbox.addEventListener('change', () => {
      urBulkState.autoSend = autoSendCheckbox.checked;
      urBulkRenderPanel();
    });
    const autoSendLabel = document.createElement('span');
    autoSendLabel.textContent = L('Trimite automat (apasă și butonul nativ Trimite după inserare)', 'Auto-send (also clicks the native Send button after inserting)');
    autoSendRow.appendChild(autoSendCheckbox);
    autoSendRow.appendChild(autoSendLabel);
    body.appendChild(autoSendRow);

    const navRow = document.createElement('div');
    navRow.style.cssText = 'display:flex; gap:8px; margin-bottom:8px; flex:0 0 auto;';
    const prevBtn = document.createElement('button');
    prevBtn.textContent = L('← Anterioara', '← Previous');
    prevBtn.disabled = idx <= 0;
    prevBtn.style.cssText = `
      padding: 6px 10px;
      border-radius: 4px;
      border: 1px solid ${t.menuBorder};
      cursor: ${prevBtn.disabled ? 'default' : 'pointer'};
      opacity: ${prevBtn.disabled ? 0.4 : 1};
      background: transparent;
      color: ${t.menuText};
    `;
    prevBtn.addEventListener('click', () => {
      if (urBulkState.currentIndex > 0) {
        urBulkState.currentIndex -= 1;
        urBulkRenderPanel();
      }
    });
    const nextBtn = document.createElement('button');
    nextBtn.textContent = L('Următoarea →', 'Next →');
    nextBtn.disabled = idx >= total - 1;
    nextBtn.style.cssText = `
      padding: 6px 10px;
      border-radius: 4px;
      border: 1px solid ${t.menuBorder};
      cursor: ${nextBtn.disabled ? 'default' : 'pointer'};
      opacity: ${nextBtn.disabled ? 0.4 : 1};
      background: transparent;
      color: ${t.menuText};
    `;
    nextBtn.addEventListener('click', () => {
      if (urBulkState.currentIndex < total - 1) {
        urBulkState.currentIndex += 1;
        urBulkRenderPanel();
      }
    });
    navRow.appendChild(prevBtn);
    navRow.appendChild(nextBtn);
    body.appendChild(navRow);

    const actionsRow = document.createElement('div');
    actionsRow.style.cssText = 'display:flex; gap:8px; flex:0 0 auto;';

    const sendBtn = document.createElement('button');
    sendBtn.textContent = urBulkState.autoSend ? L(`Trimite bucata ${idx + 1}/${total}`, `Send chunk ${idx + 1}/${total}`) : L(`Inserează bucata ${idx + 1}/${total}`, `Insert chunk ${idx + 1}/${total}`);
    sendBtn.style.cssText = `
      padding: 6px 12px;
      border-radius: 4px;
      border: none;
      cursor: pointer;
      background: ${t.activeBg};
      color: ${t.menuText};
      font-weight: 700;
    `;
    sendBtn.addEventListener('click', urBulkInsertOrSendCurrentChunk);
    actionsRow.appendChild(sendBtn);

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = L('Renunță (înapoi la editare)', 'Cancel (back to editing)');
    cancelBtn.style.cssText = `
      padding: 6px 12px;
      border-radius: 4px;
      border: 1px solid ${t.menuBorder};
      cursor: pointer;
      background: transparent;
      color: ${t.menuText};
    `;
    cancelBtn.addEventListener('click', () => {
      // Keep draftText intact so going back to edit mode doesn't lose it.
      urBulkState.chunks = null;
      urBulkState.currentIndex = 0;
      urBulkRenderPanel();
    });
    actionsRow.appendChild(cancelBtn);

    body.appendChild(actionsRow);
  }

  function urBulkOpenPanel(anchorEl) {
    if (urBulkState.panel) {
      urBulkClosePanel();
      return;
    }
    // Take over what was already typed in the native box: appended to the
    // long draft (unless already there), then the native box is emptied so
    // the same text isn't sent twice.
    const formEl = urBulkState.formEl;
    const parts = formEl && document.body.contains(formEl) ? urGetFormParts(formEl) : null;
    const nativeText = parts ? parts.textarea.value.trim() : '';
    if (nativeText) {
      const current = (urBulkState.draftText || urDraftGet('long') || '').trim();
      const merged = !current ? nativeText : current.includes(nativeText) ? current : `${current}\n\n${nativeText}`;
      urBulkState.draftText = merged;
      urDraftSave('long', merged);
      parts.textarea.focus();
      parts.textarea.select();
      document.execCommand('delete');
      parts.textarea.blur();
    }

    const t = currentTheme();
    const panel = document.createElement('div');
    panel.className = 'wme-nal-ur-bulk-panel';
    // Resizable panel (native bottom-right handle via CSS `resize`) +
    // draggable by its header (`urBulkMakeDraggable`).
    panel.style.cssText = `
      position: fixed;
      z-index: ${OWN_UI_MENU_Z_INDEX};
      border-radius: 6px;
      border: 1px solid ${t.menuBorder};
      background: ${t.menuBg};
      box-shadow: 0 2px 10px rgba(0,0,0,0.4);
      padding: 10px;
      font-family: Arial, sans-serif;
      width: ${settings.urLongLivePreview ? UR_BULK_WIDTH_WITH_PREVIEW_PX : UR_BULK_WIDTH_PX}px;
      max-width: calc(100vw - 16px);
      height: ${UR_BULK_HEIGHT_PX}px;
      max-height: calc(100vh - 16px);
      min-width: 260px;
      min-height: 260px;
      resize: both;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
    `;

    const header = document.createElement('div');
    header.className = 'wme-nal-ur-bulk-drag-handle';
    header.style.cssText = `display:flex; align-items:center; justify-content:space-between; margin-bottom:8px; font-weight:700; color:${t.menuText}; cursor:move; flex:0 0 auto;`;
    const title = document.createElement('div');
    title.textContent = L('Mesaj lung pentru UR', 'Long UR message');
    const closeBtn = document.createElement('div');
    closeBtn.className = 'wme-nal-ur-bulk-close';
    closeBtn.textContent = '✕';
    closeBtn.style.cssText = 'cursor:pointer; padding: 0 4px;';
    closeBtn.addEventListener('click', urBulkClosePanel);
    header.appendChild(title);
    header.appendChild(closeBtn);
    panel.appendChild(header);

    const body = document.createElement('div');
    body.className = 'wme-nal-ur-bulk-body';
    panel.appendChild(body);

    document.body.appendChild(panel);
    urBulkState.panel = panel;
    urBulkMakeDraggable(panel, header);
    urBulkRenderPanel();

    const panelRect = panel.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left;
    let top;
    const issueWindow = urFindIssueWindow(formEl);
    const winRect = issueWindow ? issueWindow.getBoundingClientRect() : null;
    if (winRect && winRect.width) {
      // To the right of the UR window; to its left if there's no room.
      left = winRect.right + 8;
      if (left + panelRect.width > vw - 8) left = winRect.left - panelRect.width - 8;
      top = winRect.top;
    } else {
      const anchorRect = anchorEl.getBoundingClientRect();
      left = anchorRect.right - panelRect.width;
      top = anchorRect.top - panelRect.height - 8;
      if (top < 8) top = anchorRect.bottom + 8;
    }
    left = Math.min(vw - panelRect.width - 8, Math.max(8, left));
    top = Math.min(vh - panelRect.height - 8, Math.max(8, top));
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(top)}px`;
  }

  // Injects the "Long message" button next to the native Send button, once
  // per form (WME re-renders the form when the selected UR changes, so we
  // poll to check whether our button still exists).
  function urInjectTriggerButton(formEl) {
    if (formEl.querySelector('.wme-nal-ur-bulk-trigger')) return;
    const sendBtnHost = formEl.querySelector('.send-button');
    if (!sendBtnHost) return;

    const btn = document.createElement('button');
    btn.className = 'wme-nal-ur-bulk-trigger';
    btn.type = 'button';
    btn.textContent = L('Mesaj lung', 'Long message');
    btn.title = L('Trimite un mesaj lung (peste 2000 caractere) ca mai multe comentarii', 'Send a long message (over 2000 characters) as several comments');
    btn.style.cssText = `
      margin-left: 6px;
      padding: 6px 10px;
      border-radius: 4px;
      border: 1px solid rgba(128,128,128,0.4);
      cursor: pointer;
      background: transparent;
      font-size: 12px;
    `;
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      urBulkOpenPanel(btn);
    });
    sendBtnHost.insertAdjacentElement('afterend', btn);
    urBulkState.triggerBtn = btn;
  }

  // Polls for an open UR/PUR/MP conversation panel - injects the button if
  // present; resets state if the tracked form disappeared (UR closed or
  // changed), so no orphaned panel is left floating over the map.
  function urBulkPoll() {
    // "Înlocuiește rândurile noi" checkbox - independent of "Mesaj lung".
    const nlForm = urFindCommentForm();
    if (nlForm) {
      urNlInject(nlForm);
      urEnlargeNativeBox(nlForm);
    }
    if (!settings.urBulkSender) {
      // Draft saver works without the "Mesaj lung" button too.
      const f = urFindCommentForm();
      if (f) urDraftPoll(f);
      else urDraftPoll(null);
      return;
    }
    const formEl = urFindCommentForm();
    if (!formEl) urDraftPoll(null);
    if (!formEl) {
      if (urBulkState.formEl) {
        urBulkState.formEl = null;
        urBulkClosePanel();
      }
      return;
    }
    if (formEl !== urBulkState.formEl) {
      urBulkState.formEl = formEl;
      urBulkClosePanel();
    }
    urInjectTriggerButton(formEl);
    urDraftPoll(formEl);
  }

  // ---------------------------------------------------------------------
  // UR reply draft saver
  //
  // WME re-renders the UR/MP conversation window after a save or other map
  // activity, which wipes the native comment box and our "Mesaj lung"
  // draft. Drafts are kept per issue in localStorage (also survives a page
  // reload): key = `<type>:<id>` of `W.problemsController.getCurrentProblem()`
  // (live-checked: type 'mapUpdateRequest', id = UR id). Native box: saved
  // on its `input` events, restored once per newly rendered form if empty
  // (via `urSetNativeCommentText`, then focus is given back). Cleared on
  // native Send, when the issue is no longer open (`attributes.open ===
  // false` - covers Rezolvat/Neidentificat), or after 7 days.
  // ---------------------------------------------------------------------

  const UR_DRAFT_STORAGE_KEY = 'wme-ro-tools-ur-drafts';
  const UR_DRAFT_MAX_AGE_MS = 7 * 24 * 3600 * 1000;

  const urDraftState = {
    formEl: null, // form the listeners/restore were applied to
    textarea: null, // its shadow-DOM textarea (re-checked each poll)
    key: null, // `<type>:<id>` of the issue that form belongs to
  };

  function urDraftLoadAll() {
    try {
      const all = JSON.parse(window.localStorage.getItem(UR_DRAFT_STORAGE_KEY) || '{}');
      const now = Date.now();
      let changed = false;
      for (const k of Object.keys(all)) {
        if (!all[k] || now - (all[k].ts || 0) > UR_DRAFT_MAX_AGE_MS) {
          delete all[k];
          changed = true;
        }
      }
      if (changed) urDraftStoreAll(all);
      return all;
    } catch (e) {
      return {};
    }
  }

  function urDraftStoreAll(all) {
    try {
      window.localStorage.setItem(UR_DRAFT_STORAGE_KEY, JSON.stringify(all));
    } catch (e) {
      // ignore - storage full/blocked
    }
  }

  function urDraftCurrentKey() {
    try {
      const p = window.W && window.W.problemsController && window.W.problemsController.getCurrentProblem();
      if (!p) return null;
      const id = p.attributes ? p.attributes.id : null;
      if (id == null) return null;
      return `${p.type || 'issue'}:${id}`;
    } catch (e) {
      return null;
    }
  }

  function urDraftGet(field, key = urDraftState.key || urDraftCurrentKey()) {
    if (!settings.urDraftSaver || !key) return '';
    const entry = urDraftLoadAll()[key];
    return (entry && entry[field]) || '';
  }

  // field: 'native' | 'long'. Empty text removes that field (and the entry
  // when both are empty).
  function urDraftSave(field, text, key = urDraftState.key || urDraftCurrentKey()) {
    if (!settings.urDraftSaver || !key) return;
    const all = urDraftLoadAll();
    const entry = all[key] || {};
    if (text && text.trim()) entry[field] = text;
    else delete entry[field];
    if (entry.native || entry.long) {
      entry.ts = Date.now();
      all[key] = entry;
    } else {
      delete all[key];
    }
    urDraftStoreAll(all);
    urDraftUpdateIndicator();
  }

  function urDraftClear(key) {
    if (!key) return;
    const all = urDraftLoadAll();
    if (all[key]) {
      delete all[key];
      urDraftStoreAll(all);
    }
    urDraftUpdateIndicator();
  }

  // "Mesaj lung •" when a long draft is saved for the current issue.
  function urDraftUpdateIndicator() {
    const btn = urBulkState.triggerBtn;
    if (!btn || !document.body.contains(btn)) return;
    const has = !!urDraftGet('long');
    btn.textContent = has ? L('Mesaj lung •', 'Long message •') : L('Mesaj lung', 'Long message');
    btn.title = has
      ? L('Ai o ciornă salvată pentru acest UR - deschide pentru a continua', 'You have a saved draft for this UR - open to continue')
      : L('Trimite un mesaj lung (peste 2000 caractere) ca mai multe comentarii', 'Send a long message (over 2000 characters) as several comments');
  }

  function urDraftOnInput() {
    if (urDraftState.textarea) urDraftSave('native', urDraftState.textarea.value);
  }

  // Capture-phase click on the form: native Send (host `.send-button`).
  function urDraftOnFormClick(ev) {
    const path = ev.composedPath ? ev.composedPath() : [];
    const isSend = path.some((n) => n && n.classList && n.classList.contains('send-button'));
    if (!isSend) return;
    const key = urDraftState.key;
    const ta = urDraftState.textarea;
    if (!key || !ta || !ta.value.trim()) return;
    // Long draft is done once its last chunk is the one being sent.
    const chunks = urBulkState.chunks;
    const lastChunk = chunks && urBulkState.currentIndex >= chunks.length - 1;
    // Clear only once the box actually empties (send accepted).
    setTimeout(() => {
      if (urDraftState.textarea && urDraftState.textarea.value.trim()) return;
      urDraftSave('native', '', key);
      if (lastChunk) urDraftSave('long', '', key);
    }, 1500);
  }

  function urDraftRestoreNative(textarea, text) {
    const prevActive = document.activeElement;
    urSetNativeCommentText(textarea, text);
    textarea.blur();
    if (prevActive && prevActive !== document.body && typeof prevActive.focus === 'function') {
      try {
        prevActive.focus();
      } catch (e) {
        // ignore
      }
    }
    phShowToast(L('Ciorna mesajului pentru acest UR a fost restaurată.', 'The message draft for this UR was restored.'), false, textarea.getBoundingClientRect());
  }

  function urDraftPoll(formEl) {
    if (!settings.urDraftSaver) return;
    const key = urDraftCurrentKey();

    // Issue closed (Rezolvat/Neidentificat) -> drop its draft.
    try {
      const p = window.W.problemsController.getCurrentProblem();
      if (key && p && p.attributes && p.attributes.open === false) urDraftClear(key);
    } catch (e) {
      // ignore
    }

    if (!formEl) {
      urDraftState.formEl = null;
      urDraftState.textarea = null;
      urDraftState.key = null;
      return;
    }
    const parts = urGetFormParts(formEl);
    if (!parts) return;

    const isNewForm = formEl !== urDraftState.formEl || key !== urDraftState.key;
    if (isNewForm) {
      urDraftState.formEl = formEl;
      urDraftState.key = key;
      formEl.addEventListener('click', urDraftOnFormClick, true);
      const saved = urDraftGet('native', key);
      if (saved && !parts.textarea.value.trim()) urDraftRestoreNative(parts.textarea, saved);
      urDraftUpdateIndicator();
    }
    if (parts.textarea !== urDraftState.textarea) {
      if (urDraftState.textarea) urDraftState.textarea.removeEventListener('input', urDraftOnInput);
      urDraftState.textarea = parts.textarea;
      parts.textarea.addEventListener('input', urDraftOnInput);
    }
  }

  // ---------------------------------------------------------------------
  // Location label fix ("Oraș, Județ" above the map)
  // ---------------------------------------------------------------------
  //
  // The `.location-info` label above the map shows "City, State" when
  // zoom >= segments zoom and `dataModel.store.topCityId` is set, else the
  // country. WME's `processTopCity(response)` resets `topCityId` to null on
  // EVERY data merge and recounts only segments inside that response - a
  // merge with no segments (e.g. after zoom in) leaves it null, so the
  // label falls back to the country (live-reproduced: zoom 16 -> 17).
  // Fix: when it's null, recompute the most frequent city of the visible
  // loaded segments (same rule as WME: primary street city, non-empty
  // city), set it via the store's own `setTopCityId`, and call the label's
  // own refresh handler so WME formats/zoom-checks it itself. The handler
  // is found as the one function registered on BOTH `W.map` 'zoomend' and
  // `W.model` 'mergeend' (live-checked: exactly one). No network, ~10ms.

  const LOCATION_LABEL_DEBOUNCE_MS = 300;
  let locationLabelTimer = null;

  function locationLabelSchedule() {
    if (locationLabelTimer) clearTimeout(locationLabelTimer);
    locationLabelTimer = setTimeout(() => {
      locationLabelTimer = null;
      locationLabelFixNow();
    }, LOCATION_LABEL_DEBOUNCE_MS);
  }

  function locationLabelFindRefreshHandler() {
    try {
      const zoomEnd = ((window.W.map.events.listeners || {}).zoomend || []).map((l) => l.func);
      const mergeEnd = ((window.W.model.events.listeners || {}).mergeend || []).map((l) => l.func);
      const both = zoomEnd.filter((f) => typeof f === 'function' && mergeEnd.includes(f));
      return both.length === 1 ? both[0] : null;
    } catch (e) {
      return null;
    }
  }

  function locationLabelComputeTopCityId() {
    const ext = sdk.Map.getMapExtent();
    const inExt = (c) => c[0] >= ext[0] && c[0] <= ext[2] && c[1] >= ext[1] && c[1] <= ext[3];
    const counts = new Map();
    let bestId = null;
    let bestCount = 0;
    for (const seg of sdk.DataModel.Segments.getAll()) {
      if (seg.primaryStreetId == null || !seg.geometry || !seg.geometry.coordinates.some(inExt)) continue;
      const street = sdk.DataModel.Streets.getById({ streetId: seg.primaryStreetId });
      if (!street || street.cityId == null) continue;
      const city = sdk.DataModel.Cities.getById({ cityId: street.cityId });
      if (!city || city.isEmpty) continue;
      const n = (counts.get(street.cityId) || 0) + 1;
      counts.set(street.cityId, n);
      if (n > bestCount) {
        bestCount = n;
        bestId = street.cityId;
      }
    }
    return bestId;
  }

  function locationLabelFixNow() {
    if (!settings.locationLabelFix) return;
    try {
      const store = window.W.model && window.W.model.store;
      const st = store && store.getState();
      if (!st || typeof st.setTopCityId !== 'function' || st.topCityId != null) return;
      // Segments not drawn at this zoom -> WME shows the country by design.
      const segLayer = window.W.map && window.W.map.segmentLayer;
      if (!segLayer || !segLayer.getVisibility() || !segLayer.features || !segLayer.features.length) return;
      const cityId = locationLabelComputeTopCityId();
      if (cityId == null) return;
      st.setTopCityId(cityId);
      const refresh = locationLabelFindRefreshHandler();
      if (refresh) refresh();
    } catch (e) {
      // ignore - WME internals changed; label stays native
    }
  }

  function initLocationLabelFix() {
    ['wme-map-data-loaded', 'wme-map-zoom-changed', 'wme-map-move-end'].forEach((eventName) => {
      try {
        sdk.Events.on({ eventName, eventHandler: locationLabelSchedule });
      } catch (e) {
        // ignore unknown event names
      }
    });
    locationLabelSchedule();
  }

  // ---------------------------------------------------------------------
  // Saved warnings - session list of warnings saved with "Salvează oricum"
  // ---------------------------------------------------------------------
  // On Save, WME validates server-side. Ignorable warnings come back as a
  // rejected `W.controller.save()` (a `SaveError` whose `errors` are
  // `{ code, details, geometry (GeoJSON, lon/lat), ignorable,
  // objects: [{ id, objectType }] }`), and the native popover's "Salvează"
  // retries with `save({ ignoreWarnings: true })`. We wrap `save`, copy the
  // errors on the first rejection - before WME's own popover collates them
  // (it groups by code and nulls the geometry of the first entry, mutating
  // the objects) - and, once the forced save resolves, add them to a list
  // kept in memory only: it survives the whole session but not a page
  // reload, as requested. Each warning keeps its own location, so the
  // list shows every one separately, even where WME collates them.

  const SAVED_WARN_ROOT_ID = 'wme-ro-tools-saved-warnings';
  const SAVED_WARN_BTN_ID = 'wme-ro-tools-saved-warnings-btn';
  const SAVED_WARN_POLL_MS = 1000;
  // Fallback for objects created in that save (temporary negative IDs that
  // change once saved): select the nearest segment to the warning point.
  const SAVED_WARN_NEAREST_MAX_M = 15;
  const SAVED_WARN_MIN_ZOOM = 18;

  const savedWarnState = {
    pending: null, // copies of the last validation warnings, until saved
    groups: [], // newest first: [{ id, ts, items: [item] }]
    nextId: 1,
    hooked: false,
    panel: null,
    open: false,
    collapsed: false,
    btn: null,
    badge: null,
  };

  function savedWarnTr(key, opts) {
    try {
      if (window.I18n && window.I18n.lookup(key) != null) return window.I18n.t(key, opts);
    } catch (e) {
      // ignore
    }
    return null;
  }

  function savedWarnObjectLabel(obj) {
    if (!obj) return '';
    const type = String(obj.objectType || '').toLowerCase();
    const isNew = Number(obj.id) < 0;
    let label = `${type === 'segment' ? 'Segment' : obj.objectType} ${isNew ? L('(nou)', '(new)') : obj.id}`;
    if (type === 'segment' && !isNew) {
      try {
        const seg = sdk.DataModel.Segments.getById({ segmentId: Number(obj.id) });
        const street = seg && seg.primaryStreetId != null ? sdk.DataModel.Streets.getById({ streetId: seg.primaryStreetId }) : null;
        if (street && street.name) label += ` · ${street.name}`;
      } catch (e) {
        // ignore - label stays without the name
      }
    }
    return label;
  }

  function savedWarnCopyErrors(errors) {
    return errors
      .filter((e) => e && e.ignorable)
      .map((e) => {
        const objects = Array.isArray(e.objects) ? e.objects.map((o) => ({ id: o.id, objectType: o.objectType })) : [];
        let geometry = null;
        try {
          geometry = e.geometry ? JSON.parse(JSON.stringify(e.geometry)) : null;
        } catch (x) {
          geometry = null;
        }
        return {
          code: e.code,
          details: e.details || null,
          geometry,
          objects,
          objectLabels: objects.map(savedWarnObjectLabel).filter(Boolean),
        };
      });
  }

  function savedWarnOnSaveError(err, force) {
    if (force) return; // forced save failed - keep the pending copy
    const errors = err && Array.isArray(err.errors) ? err.errors : null;
    savedWarnState.pending = errors && errors.some((e) => e && e.ignorable) ? savedWarnCopyErrors(errors) : null;
  }

  function savedWarnOnSaveOk(force) {
    const pending = savedWarnState.pending;
    savedWarnState.pending = null;
    if (!force || !pending || !pending.length || !settings.savedWarningsList) return;
    savedWarnState.groups.unshift({
      id: savedWarnState.nextId++,
      ts: Date.now(),
      items: pending.map((it) => ({ ...it, id: savedWarnState.nextId++ })),
    });
    savedWarnState.open = true;
    savedWarnState.collapsed = false;
    savedWarnRender();
  }

  function savedWarnHookSave() {
    if (savedWarnState.hooked) return true;
    const ctrl = window.W && window.W.controller;
    if (!ctrl || typeof ctrl.save !== 'function') return false;
    const orig = ctrl.save;
    ctrl.save = function (opts) {
      const force = !!(opts && opts.ignoreWarnings);
      try {
        jbBeforeSave();
      } catch (e) {
        // never break WME's save
      }
      const result = orig.apply(this, arguments);
      if (!result || typeof result.then !== 'function') return result;
      return result.then(
        (res) => {
          try {
            savedWarnOnSaveOk(force);
          } catch (e) {
            // ignore - never break WME's save
          }
          try {
            jbAfterSave();
          } catch (e) {
            // ignore
          }
          return res;
        },
        (err) => {
          try {
            savedWarnOnSaveError(err, force);
          } catch (e) {
            // ignore
          }
          throw err;
        }
      );
    };
    savedWarnState.hooked = true;
    return true;
  }

  function savedWarnCount() {
    return savedWarnState.groups.reduce((n, g) => n + g.items.length, 0);
  }

  function savedWarnRemoveItem(itemId) {
    for (const g of savedWarnState.groups) g.items = g.items.filter((it) => it.id !== itemId);
    savedWarnState.groups = savedWarnState.groups.filter((g) => g.items.length);
    savedWarnRender();
  }

  function savedWarnRemoveGroup(groupId) {
    savedWarnState.groups = savedWarnState.groups.filter((g) => g.id !== groupId);
    savedWarnRender();
  }

  // Middle coordinate of any GeoJSON geometry (Point -> itself).
  function savedWarnGeometryPoint(geometry) {
    if (!geometry || !geometry.coordinates) return null;
    const flat = [];
    (function walk(c) {
      if (typeof c[0] === 'number') flat.push(c);
      else c.forEach(walk);
    })(geometry.coordinates);
    return flat.length ? flat[Math.floor(flat.length / 2)] : null;
  }

  function savedWarnPointToSegmentM(p, a, b) {
    const k = 111320;
    const cos = Math.cos((p[1] * Math.PI) / 180);
    const ax = (a[0] - p[0]) * k * cos;
    const ay = (a[1] - p[1]) * k;
    const bx = (b[0] - p[0]) * k * cos;
    const by = (b[1] - p[1]) * k;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const x = ax + t * dx;
    const y = ay + t * dy;
    return Math.sqrt(x * x + y * y);
  }

  function savedWarnNearestSegmentId(point) {
    let bestId = null;
    let best = SAVED_WARN_NEAREST_MAX_M;
    for (const seg of sdk.DataModel.Segments.getAll()) {
      const c = seg.geometry && seg.geometry.coordinates;
      if (!c || c.length < 2) continue;
      for (let i = 1; i < c.length; i++) {
        const d = savedWarnPointToSegmentM(point, c[i - 1], c[i]);
        if (d < best) {
          best = d;
          bestId = seg.id;
        }
      }
    }
    return bestId;
  }

  // Ids (per WME SDK object type) to select for this warning, among the
  // objects loaded right now.
  function savedWarnSelection(item, point) {
    const typeMap = { segment: 'segment', node: 'node', venue: 'venue' };
    const byType = {};
    for (const obj of item.objects || []) {
      const type = typeMap[String(obj.objectType || '').toLowerCase()];
      if (!type) continue;
      let id = Number(obj.id);
      let exists = false;
      try {
        if (type === 'segment') exists = id > 0 && !!sdk.DataModel.Segments.getById({ segmentId: id });
        else if (type === 'node') exists = id > 0 && !!sdk.DataModel.Nodes.getById({ nodeId: id });
        else exists = id > 0 && !!sdk.DataModel.Venues.getById({ venueId: String(id) });
      } catch (e) {
        exists = false;
      }
      if (!exists && type === 'segment' && point) {
        id = savedWarnNearestSegmentId(point);
        exists = id != null;
      }
      if (!exists) continue;
      (byType[type] = byType[type] || []).push(type === 'venue' ? String(id) : id);
    }
    const type = Object.keys(byType)[0];
    return type ? { objectType: type, ids: [...new Set(byType[type])] } : null;
  }

  function savedWarnGoTo(item) {
    const point = savedWarnGeometryPoint(item.geometry);
    if (point) {
      try {
        const zoomLevel = Math.max(sdk.Map.getZoomLevel(), SAVED_WARN_MIN_ZOOM);
        sdk.Map.setMapCenter({ lonLat: { lon: point[0], lat: point[1] }, zoomLevel });
      } catch (e) {
        // ignore
      }
    }
    // Objects may still be loading after the pan - retry for ~4s.
    let tries = 0;
    const trySelect = () => {
      tries++;
      const sel = savedWarnSelection(item, point);
      if (sel) {
        try {
          sdk.Editing.setSelection({ selection: sel });
          return;
        } catch (e) {
          // fall through to retry
        }
      }
      if (tries < 14) setTimeout(trySelect, 300);
      else if (!point) phShowToast(L('Obiectul acestei avertizări nu mai e încărcat pe hartă.', 'The object of this warning is no longer loaded on the map.'), true);
    };
    setTimeout(trySelect, point ? 250 : 0);
  }

  function savedWarnIconButton(iconClass, title, onClick) {
    const b = document.createElement('wz-button');
    b.setAttribute('color', 'clear-icon');
    b.setAttribute('size', 'sm');
    b.title = title;
    const i = document.createElement('i');
    i.className = `w-icon ${iconClass}`;
    b.appendChild(i);
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onClick();
    });
    return b;
  }

  function savedWarnTime(ts) {
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function savedWarnPositionPanel() {
    const panel = savedWarnState.panel;
    if (!panel) return;
    const toolbar = document.querySelector('.toolbar');
    const top = toolbar ? toolbar.getBoundingClientRect().bottom + 8 : 43;
    const btn = savedWarnState.btn && document.body.contains(savedWarnState.btn) ? savedWarnState.btn : null;
    const anchorRight = btn ? btn.getBoundingClientRect().right : window.innerWidth - 16;
    const right = Math.max(16, window.innerWidth - anchorRight - 8);
    panel.style.top = `${Math.round(top)}px`;
    panel.style.right = `${Math.round(right)}px`;
    panel.style.maxHeight = `calc(100vh - ${Math.round(top) + 24}px)`;
  }

  function savedWarnEnsureStyle() {
    if (document.getElementById(`${SAVED_WARN_ROOT_ID}-style`)) return;
    const style = document.createElement('style');
    style.id = `${SAVED_WARN_ROOT_ID}-style`;
    style.textContent = `
      #${SAVED_WARN_ROOT_ID} { position: fixed; z-index: 8; width: 440px; max-width: calc(100vw - 32px);
        box-sizing: border-box; display: flex; flex-direction: column; padding: 16px 24px 20px; }
      #${SAVED_WARN_ROOT_ID} .ro-sw-head { display: flex; align-items: center; gap: 4px; }
      #${SAVED_WARN_ROOT_ID} .ro-sw-head wz-alert { flex: 1; min-width: 0; }
      #${SAVED_WARN_ROOT_ID} .ro-sw-scroll { overflow-y: auto; min-height: 0; flex: 1; margin-top: 8px; }
      #${SAVED_WARN_ROOT_ID}.ro-sw-collapsed .ro-sw-scroll,
      #${SAVED_WARN_ROOT_ID}.ro-sw-collapsed .ro-sw-foot { display: none; }
      #${SAVED_WARN_ROOT_ID} .ro-sw-group { display: flex; align-items: center; justify-content: space-between;
        margin: 12px 16px 0; opacity: 0.8; }
      #${SAVED_WARN_ROOT_ID} .error-item .actions { display: flex; align-items: flex-start; padding-top: 10px; }
      #${SAVED_WARN_ROOT_ID} .ro-sw-obj { display: block; opacity: 0.75; margin-top: 2px; }
      #${SAVED_WARN_ROOT_ID} .ro-sw-foot { display: flex; justify-content: flex-end; margin-top: 12px; }
      #${SAVED_WARN_BTN_ID} { position: relative; display: inline-flex; align-items: center; }
      #${SAVED_WARN_BTN_ID} .ro-sw-badge { position: absolute; top: -3px; right: -4px; min-width: 15px; height: 15px;
        padding: 0 3px; box-sizing: border-box; border-radius: 8px; background: #ff9800; color: #000;
        font: 600 10px/15px Rubik, sans-serif; text-align: center; pointer-events: none; }
      #${SAVED_WARN_BTN_ID} i.w-icon { color: #ff9800; }
    `;
    document.head.appendChild(style);
  }

  function savedWarnEnsurePanel() {
    if (savedWarnState.panel && document.body.contains(savedWarnState.panel)) return savedWarnState.panel;
    savedWarnEnsureStyle();
    const panel = document.createElement('div');
    panel.id = SAVED_WARN_ROOT_ID;
    // Native save-popover classes -> same look, dark/light mode included.
    panel.className = 'save-popover';
    document.body.appendChild(panel);
    savedWarnState.panel = panel;
    return panel;
  }

  function savedWarnRenderPanel() {
    const count = savedWarnCount();
    if (!savedWarnState.open || !count || !settings.savedWarningsList) {
      if (savedWarnState.panel) savedWarnState.panel.style.display = 'none';
      return;
    }
    const panel = savedWarnEnsurePanel();
    panel.style.display = '';
    panel.classList.toggle('ro-sw-collapsed', savedWarnState.collapsed);
    panel.textContent = '';

    const head = document.createElement('div');
    head.className = 'ro-sw-head';
    const alert = document.createElement('wz-alert');
    alert.setAttribute('level', 'page');
    alert.setAttribute('variant', 'warning');
    const alertTitle = document.createElement('span');
    alertTitle.setAttribute('slot', 'header');
    alertTitle.textContent = L(`Avertizări salvate (${count}) - de verificat`, `Saved warnings (${count}) - to check`);
    alert.appendChild(alertTitle);
    alert.style.cursor = 'pointer';
    alert.title = savedWarnState.collapsed ? L('Extinde lista', 'Expand list') : L('Restrânge lista', 'Collapse list');
    alert.addEventListener('click', () => {
      savedWarnState.collapsed = !savedWarnState.collapsed;
      savedWarnRender();
    });
    head.appendChild(alert);
    head.appendChild(
      savedWarnIconButton(
        savedWarnState.collapsed ? 'w-icon-chevron-down' : 'w-icon-chevron-up',
        savedWarnState.collapsed ? L('Extinde lista', 'Expand list') : L('Restrânge lista', 'Collapse list'),
        () => {
          savedWarnState.collapsed = !savedWarnState.collapsed;
          savedWarnRender();
        }
      )
    );
    head.appendChild(
      savedWarnIconButton('w-icon-x', L('Ascunde fereastra (lista rămâne - butonul ⚠ de lângă Salvează o redeschide)', 'Hide window (the list is kept - the ⚠ button next to Save reopens it)'), () => {
        savedWarnState.open = false;
        savedWarnRender();
      })
    );
    panel.appendChild(head);

    const scroll = document.createElement('div');
    scroll.className = 'ro-sw-scroll';
    const list = document.createElement('div');
    list.className = 'body';
    list.setAttribute('role', 'list');
    for (const group of savedWarnState.groups) {
      const gh = document.createElement('div');
      gh.className = 'ro-sw-group';
      const gt = document.createElement('wz-caption');
      gt.textContent = L(`Salvare de la ${savedWarnTime(group.ts)} · ${group.items.length} ${group.items.length === 1 ? 'avertizare' : 'avertizări'}`, `Save at ${savedWarnTime(group.ts)} · ${group.items.length} ${group.items.length === 1 ? 'warning' : 'warnings'}`);
      gh.appendChild(gt);
      gh.appendChild(savedWarnIconButton('w-icon-trash', L('Șterge toate avertizările acestei salvări', 'Delete all warnings of this save'), () => savedWarnRemoveGroup(group.id)));
      list.appendChild(gh);

      for (const item of group.items) {
        const row = document.createElement('div');
        row.className = 'error-item';
        row.setAttribute('role', 'listitem');
        const content = document.createElement('div');
        content.className = 'content';
        const desc = document.createElement('wz-body2');
        desc.className = 'description';
        desc.textContent =
          savedWarnTr(`save.error_types.${item.code}.title`) || item.details || savedWarnTr('save.error_types.700.title') || L(`Avertizare ${item.code}`, `Warning ${item.code}`);
        const sugg = document.createElement('wz-caption');
        sugg.className = 'suggestion';
        const solution = savedWarnTr(`save.error_types.${item.code}.solution`) || savedWarnTr('save.default_solution') || '';
        sugg.textContent = savedWarnTr('save.error.suggestion_with_solution', { solution }) || solution;
        content.appendChild(desc);
        content.appendChild(sugg);
        if (item.objectLabels && item.objectLabels.length) {
          const obj = document.createElement('wz-caption');
          obj.className = 'ro-sw-obj';
          obj.textContent = item.objectLabels.join(', ');
          content.appendChild(obj);
        }
        const actions = document.createElement('div');
        actions.className = 'actions';
        const canGo = !!(item.geometry || (item.objects && item.objects.length));
        if (canGo) {
          actions.appendChild(savedWarnIconButton('w-icon-recenter', L('Du-mă la problemă (centrează harta și selectează obiectul)', 'Go to issue (center the map and select the object)'), () => savedWarnGoTo(item)));
          content.style.cursor = 'pointer';
          content.title = L('Du-mă la problemă', 'Go to issue');
          content.addEventListener('click', () => savedWarnGoTo(item));
        }
        actions.appendChild(savedWarnIconButton('w-icon-trash', L('Șterge această avertizare din listă', 'Remove this warning from the list'), () => savedWarnRemoveItem(item.id)));
        row.appendChild(content);
        row.appendChild(actions);
        list.appendChild(row);
      }
    }
    scroll.appendChild(list);
    panel.appendChild(scroll);

    const foot = document.createElement('div');
    foot.className = 'ro-sw-foot';
    const clearAll = document.createElement('wz-button');
    clearAll.setAttribute('color', 'secondary');
    clearAll.setAttribute('size', 'sm');
    clearAll.textContent = L('Șterge tot', 'Clear all');
    clearAll.addEventListener('click', () => {
      savedWarnState.groups = [];
      savedWarnRender();
    });
    foot.appendChild(clearAll);
    panel.appendChild(foot);

    savedWarnPositionPanel();
  }

  // Toolbar indicator (⚠ + count) right before the native Save button -
  // only while the list has entries. Toggles the window.
  function savedWarnRenderButton() {
    const count = savedWarnCount();
    const want = count > 0 && settings.savedWarningsList;
    let btn = savedWarnState.btn;
    if (!want) {
      if (btn) btn.remove();
      savedWarnState.btn = null;
      return;
    }
    const host = document.querySelector('.secondary-toolbar .secondary-toolbar-actions');
    if (!host) return;
    savedWarnEnsureStyle();
    if (!btn || !host.contains(btn)) {
      if (btn) btn.remove();
      btn = document.createElement('div');
      btn.id = SAVED_WARN_BTN_ID;
      const wb = savedWarnIconButton('w-icon-alert-warning', '', () => {
        savedWarnState.open = !savedWarnState.open;
        if (savedWarnState.open) savedWarnState.collapsed = false;
        savedWarnRender();
      });
      btn.appendChild(wb);
      const badge = document.createElement('span');
      badge.className = 'ro-sw-badge';
      btn.appendChild(badge);
      host.appendChild(btn);
      savedWarnState.btn = btn;
      savedWarnState.badge = badge;
    }
    savedWarnState.badge.textContent = String(count);
    btn.firstChild.title = L(`Avertizări salvate în această sesiune: ${count} - click pentru listă`, `Warnings saved this session: ${count} - click for the list`);
  }

  function savedWarnRender() {
    savedWarnRenderButton();
    savedWarnRenderPanel();
  }

  function initSavedWarnings() {
    // W.controller may not exist yet on very early init - retry in poll.
    savedWarnHookSave();
    setInterval(perfFn('savedWarnPoll', () => {
      savedWarnHookSave();
      // WME may re-render the toolbar (drops our button) - re-attach.
      if (savedWarnCount() && (!savedWarnState.btn || !document.body.contains(savedWarnState.btn))) savedWarnRender();
    }), SAVED_WARN_POLL_MS);
    window.addEventListener('resize', savedWarnPositionPanel);
  }

  // ---------------------------------------------------------------------
  // Keyboard shortcuts helper + quick layer buttons
  //
  // WME keeps shortcuts in `W.accelerators` (store-backed): `getActions()`
  // -> { id: { id, name, group, enabled, shortcut: KeyStroke { altKey,
  // ctrlKey, metaKey, shiftKey, keyCode } } }, `getGroups()`. A KeyStroke
  // string is "<bits>,<keyCode>" with bits Ctrl(/Meta)=1, Shift=2, Alt=4
  // (e.g. "0,73" = I, "2,72" = Shift+H). An empty shortcut has keyCode -1.
  //
  // Native dialog (`wz-dialog#shortcuts-dialog`, opened from the footer
  // link): one `section.shortcut-action-group` per group (`h2` = group
  // name), one `p.shortcut-action` per action (React key = action id; the
  // keys in `kbd`s, then `span.shortcut-action-name`). Clicking a row marks
  // it `.selected`; the next keydown calls
  // `W.accelerators.registerShortcut("<bits>,<keyCode>", actionId, true)` +
  // `persist()`. The store silently clears the shortcut of any other action
  // that had the same keys - the "bug" Paul hit. We wrap `registerShortcut`
  // (only while a dialog row is selected) and ask first.
  //
  // Layer toggles <-> actions (WME's own map, LayerSwitcherController):
  // the checkbox ids are `layer-switcher-<toggler id in lower case>`.
  // ---------------------------------------------------------------------

  const KB_KEY_NAMES = {
    8: 'Backspace',
    9: 'Tab',
    13: 'Enter',
    27: 'Esc',
    32: 'Space',
    33: 'PgUp',
    34: 'PgDn',
    35: 'End',
    36: 'Home',
    37: '←',
    38: '↑',
    39: '→',
    40: '↓',
    45: 'Ins',
    46: 'Del',
    106: '*',
    107: '+',
    109: '-',
    110: '.',
    111: '/',
    186: ';',
    187: '=',
    188: ',',
    189: '-',
    190: '.',
    191: '/',
    192: '`',
    219: '[',
    220: '\\',
    221: ']',
    222: "'",
  };
  const KB_MODIFIER_KEYCODES = [16, 17, 18, 91, 92, 93, 224];

  // action id -> layer switcher checkbox id (without the prefix)
  const KB_LAYER_ACTIONS = {
    toggleAreaManagers: 'item_area_managers',
    toggleEditableAreas: 'item_editable_areas',
    toggleGPSpoints: 'item_gps_points',
    toggleHouseNumbers: 'item_house_numbers',
    toggleJunctionboxes: 'item_junction_boxes',
    toggleMapProblems: 'item_map_problems',
    toggleMapcomments: 'item_map_comments',
    toggleOnlineEditors: 'item_online_editors',
    togglePlaces: 'group_places',
    toggleGooglePlaces: 'group_google_places',
    toggleRoadClosures: 'item_closures',
    toggleRoads: 'item_road',
    toggleSatelliteImagery: 'item_satellite_imagery',
    toggleShowAllArrows: 'item_disallowed_turns',
    toggleUpdateRequests: 'item_update_requests',
  };

  const KB_TOOLBAR_ID = 'wme-ro-tools-kb-toolbar';
  const KB_HINT_CLASS = 'wme-ro-tools-kbd';
  const KB_CONFIRM_ID = 'wme-ro-tools-kb-confirm';
  const KB_POLL_MS = 700;
  const KB_MENU_RESCAN_MS = 10000;

  const kbState = {
    query: '',
    onlyAssigned: false,
    capturing: false,
    capturedKey: null, // "<bits>,<keyCode>" picked with "Caută după tastă"
    capturedLabel: '',
    menuItems: [], // [{ el, actionId }] - "+" menu items with a native shortcut
    menuScanAt: 0,
  };

  function kbIsEmpty(sc) {
    return !sc || sc.keyCode == null || sc.keyCode === '' || String(sc.keyCode) === '-1';
  }

  function kbBits(sc) {
    return (sc.ctrlKey || sc.metaKey ? 1 : 0) | (sc.shiftKey ? 2 : 0) | (sc.altKey ? 4 : 0);
  }

  function kbKeyString(sc) {
    return `${kbBits(sc)},${sc.keyCode}`;
  }

  function kbKeyLabel(sc) {
    if (kbIsEmpty(sc)) return '';
    const code = Number(sc.keyCode);
    let key = KB_KEY_NAMES[code];
    if (!key) {
      if (code >= 48 && code <= 90) key = String.fromCharCode(code);
      else if (code >= 96 && code <= 105) key = `Num${code - 96}`;
      else if (code >= 112 && code <= 123) key = `F${code - 111}`;
      else key = Number.isNaN(code) ? String(sc.keyCode) : `#${code}`;
    }
    return `${sc.ctrlKey || sc.metaKey ? 'Ctrl+' : ''}${sc.altKey ? 'Alt+' : ''}${sc.shiftKey ? 'Shift+' : ''}${key}`;
  }

  function kbLabelFromString(str) {
    const [bits, keyCode] = String(str).split(',');
    const b = parseInt(bits, 10) || 0;
    return kbKeyLabel({ ctrlKey: !!(b & 1), shiftKey: !!(b & 2), altKey: !!(b & 4), keyCode });
  }

  function kbActions() {
    try {
      return (window.W && window.W.accelerators && window.W.accelerators.getActions()) || {};
    } catch (e) {
      return {};
    }
  }

  function kbTr(key) {
    try {
      if (window.I18n && window.I18n.lookup(key) != null) return window.I18n.t(key);
    } catch (e) {
      // ignore
    }
    return null;
  }

  function kbActionName(a) {
    return kbTr(`keyboard_shortcuts.groups.${a.group}.members.${a.name || a.id}`) || a.name || a.id;
  }

  function kbGroupName(group) {
    return kbTr(`keyboard_shortcuts.groups.${group}.description`) || group;
  }

  function kbActionsByKey(str, exceptId) {
    return Object.values(kbActions()).filter(
      (a) => a && a.id !== exceptId && !kbIsEmpty(a.shortcut) && kbKeyString(a.shortcut) === str
    );
  }

  function kbFold(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
  }

  // --- "already assigned" confirmation ---------------------------------

  function kbCloseConfirm() {
    const m = document.getElementById(KB_CONFIRM_ID);
    if (m) m.remove();
  }

  function kbConfirmReplace(keyStr, actionId, others, onReplace) {
    kbCloseConfirm();
    const t = currentTheme();
    const target = kbActions()[actionId];
    const overlay = document.createElement('div');
    overlay.id = KB_CONFIRM_ID;
    overlay.style.cssText =
      'position:fixed; inset:0; z-index:100001; background:rgba(0,0,0,0.45); display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
    const box = document.createElement('div');
    box.style.cssText = `background:${t.menuBg}; color:${t.menuText}; border:1px solid ${t.menuBorder}; border-radius:8px; box-shadow:0 8px 28px rgba(0,0,0,0.45); width:440px; max-width:100%; padding:16px; box-sizing:border-box; font:13px/1.45 Rubik, Arial, sans-serif;`;
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:600; font-size:14px; margin-bottom:8px;';
    title.textContent = L(`Tasta „${kbLabelFromString(keyStr)}” este deja alocată`, `Key "${kbLabelFromString(keyStr)}" is already assigned`);
    const msg = document.createElement('div');
    msg.style.cssText = 'margin-bottom:6px;';
    msg.textContent = L(`Este folosită de: ${others.map((a) => `„${kbActionName(a)}” (${kbGroupName(a.group)})`).join(', ')}.`, `Used by: ${others.map((a) => `"${kbActionName(a)}" (${kbGroupName(a.group)})`).join(', ')}.`);
    const msg2 = document.createElement('div');
    msg2.style.cssText = 'opacity:0.8; margin-bottom:14px;';
    msg2.textContent = L(`Dacă o aloci comenzii „${target ? kbActionName(target) : actionId}”, ${
      others.length === 1 ? 'comanda de mai sus rămâne' : 'comenzile de mai sus rămân'
    } fără scurtătură.`, `If you assign it to "${target ? kbActionName(target) : actionId}", ${
      others.length === 1 ? 'the action above is left' : 'the actions above are left'
    } without a shortcut.`);
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex; justify-content:flex-end; gap:8px;';
    const cancel = document.createElement('wz-button');
    cancel.setAttribute('color', 'secondary');
    cancel.setAttribute('size', 'sm');
    cancel.textContent = L('Anulează', 'Cancel');
    cancel.addEventListener('click', kbCloseConfirm);
    const ok = document.createElement('wz-button');
    ok.setAttribute('size', 'sm');
    ok.textContent = L('Înlocuiește', 'Replace');
    ok.addEventListener('click', () => {
      kbCloseConfirm();
      onReplace();
    });
    actions.appendChild(cancel);
    actions.appendChild(ok);
    box.appendChild(title);
    box.appendChild(msg);
    box.appendChild(msg2);
    box.appendChild(actions);
    overlay.appendChild(box);
    overlay.addEventListener('mousedown', (ev) => {
      if (ev.target === overlay) kbCloseConfirm();
    });
    document.body.appendChild(overlay);
  }

  function kbHookRegister() {
    const A = window.W && window.W.accelerators;
    if (!A || typeof A.registerShortcut !== 'function') return false;
    if (A.__roToolsKbHooked) return true;
    const orig = A.registerShortcut;
    A.registerShortcut = function (keys, actionId, isStringFormat) {
      try {
        // Only edits made from the native dialog (a row is selected there);
        // scripts registering their own shortcuts are left alone.
        if (
          settings.shortcutsHelper &&
          isStringFormat &&
          typeof keys === 'string' &&
          document.querySelector('#shortcuts-dialog p.shortcut-action.selected')
        ) {
          const others = kbActionsByKey(keys, actionId);
          if (others.length) {
            kbConfirmReplace(keys, actionId, others, () => {
              orig.call(A, keys, actionId, isStringFormat);
              try {
                A.persist();
              } catch (e) {
                // ignore
              }
            });
            return undefined;
          }
        }
      } catch (e) {
        // ignore - fall back to native behavior
      }
      return orig.apply(this, arguments);
    };
    A.__roToolsKbHooked = true;
    return true;
  }

  // --- search / filter in the native dialog ----------------------------

  function kbRowActionId(row) {
    const fk = Object.keys(row).find((k) => k.startsWith('__reactFiber'));
    const fiber = fk && row[fk];
    return fiber && fiber.key != null ? String(fiber.key) : null;
  }

  function kbApplyFilter(dlg) {
    const acts = kbActions();
    const q = kbFold(kbState.query.trim());
    let shown = 0;
    dlg.querySelectorAll('section.shortcut-action-group').forEach((section) => {
      const groupTitle = kbFold((section.querySelector('h2') || {}).textContent);
      let visibleInSection = 0;
      section.querySelectorAll('p.shortcut-action').forEach((row) => {
        const id = kbRowActionId(row);
        const action = id ? acts[id] : null;
        const sc = action ? action.shortcut : null;
        const assigned = !!action && !kbIsEmpty(sc);
        const nameEl = row.querySelector('.shortcut-action-name');
        const hay = kbFold(`${nameEl ? nameEl.textContent : ''} ${assigned ? kbKeyLabel(sc) : ''} ${groupTitle}`);
        let show = true;
        if (kbState.capturedKey) show = assigned && kbKeyString(sc) === kbState.capturedKey;
        else {
          if (q) show = q.split(/\s+/).every((w) => hay.includes(w));
          if (show && kbState.onlyAssigned) show = assigned;
        }
        row.style.display = show ? '' : 'none';
        row.style.opacity = assigned ? '' : '0.5';
        if (show) visibleInSection++;
      });
      section.style.display = visibleInSection ? '' : 'none';
      shown += visibleInSection;
    });
    const bar = dlg.querySelector(`#${KB_TOOLBAR_ID}`);
    if (!bar) return;
    const info = bar.querySelector('.ro-kb-info');
    let text;
    if (kbState.capturedKey) {
      text = shown
        ? L(`„${kbState.capturedLabel}” e alocată la: ${shown} ${shown === 1 ? 'comandă' : 'comenzi'} (afișate mai jos).`, `"${kbState.capturedLabel}" is assigned to: ${shown} ${shown === 1 ? 'action' : 'actions'} (shown below).`)
        : L(`„${kbState.capturedLabel}” nu e alocată niciunei comenzi - e liberă.`, `"${kbState.capturedLabel}" is not assigned to any action - it's free.`);
    } else {
      text = L(`${shown} ${shown === 1 ? 'comandă afișată' : 'comenzi afișate'}`, `${shown} ${shown === 1 ? 'action shown' : 'actions shown'}`);
    }
    // Only on change - the dialog's MutationObserver would loop otherwise.
    if (info.textContent !== text) info.textContent = text;
  }

  function kbStopCapture() {
    if (!kbState.capturing) return;
    kbState.capturing = false;
    window.removeEventListener('keydown', kbOnCaptureKey, true);
  }

  function kbOnCaptureKey(ev) {
    if (!kbState.capturing) return;
    if (KB_MODIFIER_KEYCODES.includes(ev.keyCode)) return; // wait for the real key
    ev.preventDefault();
    ev.stopImmediatePropagation();
    kbStopCapture();
    if (ev.keyCode === 27) {
      kbRenderToolbarState();
      return;
    }
    const str = `${(ev.ctrlKey || ev.metaKey ? 1 : 0) | (ev.shiftKey ? 2 : 0) | (ev.altKey ? 4 : 0)},${ev.keyCode}`;
    kbState.capturedKey = str;
    kbState.capturedLabel = kbLabelFromString(str);
    kbRenderToolbarState();
  }

  function kbRenderToolbarState() {
    const dlg = document.getElementById('shortcuts-dialog');
    const bar = dlg && dlg.querySelector(`#${KB_TOOLBAR_ID}`);
    if (!bar) return;
    const keyBtn = bar.querySelector('.ro-kb-keybtn');
    keyBtn.textContent = kbState.capturing
      ? L('Apasă combinația… (Esc = renunță)', 'Press the key combination… (Esc = cancel)')
      : kbState.capturedKey
        ? L(`Tasta: ${kbState.capturedLabel} ✕`, `Key: ${kbState.capturedLabel} ✕`)
        : L('⌨ Caută după tastă', '⌨ Search by key');
    keyBtn.style.borderColor = kbState.capturing || kbState.capturedKey ? 'var(--primary, #3cf)' : '';
    bar.querySelector('.ro-kb-search').disabled = !!kbState.capturedKey;
    kbApplyFilter(dlg);
  }

  function kbBuildToolbar() {
    const bar = document.createElement('div');
    bar.id = KB_TOOLBAR_ID;
    bar.style.cssText =
      'position:sticky; top:0; z-index:2; display:flex; flex-wrap:wrap; align-items:center; gap:8px 12px; padding:8px 10px; margin-bottom:8px; background:var(--background_default, #fff); border-bottom:1px solid var(--hairline, #ccc); font:12px Rubik, Arial, sans-serif; color:var(--content_default, #202124);';
    const ctrlStyle =
      'height:28px; box-sizing:border-box; padding:0 8px; border-radius:6px; border:1px solid var(--hairline, #ccc); background:var(--surface_default, #f2f2f2); color:inherit; font:inherit;';
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'ro-kb-search';
    search.placeholder = L('Caută comanda sau tasta (ex: imobil, Shift+H)…', 'Search action or key (e.g. place, Shift+H)…');
    search.style.cssText = `${ctrlStyle} flex:1 1 220px; min-width:160px;`;
    search.value = kbState.query;
    search.addEventListener('input', () => {
      kbState.query = search.value;
      kbRenderToolbarState();
    });
    // Typing here must not trigger WME shortcuts.
    search.addEventListener('keydown', (ev) => ev.stopPropagation());
    const keyBtn = document.createElement('button');
    keyBtn.type = 'button';
    keyBtn.className = 'ro-kb-keybtn';
    keyBtn.title = L('Apasă butonul, apoi combinația de taste: vezi ce comandă o folosește (sau că e liberă).', 'Click the button, then press the key combination: see which action uses it (or that it is free).');
    keyBtn.style.cssText = `${ctrlStyle} cursor:pointer; white-space:nowrap;`;
    keyBtn.addEventListener('click', () => {
      if (kbState.capturedKey || kbState.capturing) {
        kbState.capturedKey = null;
        kbStopCapture();
      } else {
        kbState.capturing = true;
        window.addEventListener('keydown', kbOnCaptureKey, true);
      }
      kbRenderToolbarState();
    });
    // v0.62: keyboard view.
    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'ro-kb-viewbtn';
    viewBtn.textContent = L('🎹 Tastatură', '🎹 Keyboard');
    viewBtn.title = L('Desenează tastatura cu tastele alocate și lista scurtăturilor ordonată după tastă.', 'Draws the keyboard with the assigned keys and the list of shortcuts sorted by key.');
    viewBtn.style.cssText = `${ctrlStyle} cursor:pointer; white-space:nowrap;`;
    viewBtn.addEventListener('click', () => {
      kbStopCapture();
      kbRenderToolbarState();
      kbvOpen();
    });
    const only = document.createElement('label');
    only.style.cssText = 'display:inline-flex; align-items:center; gap:4px; cursor:pointer; user-select:none;';
    const onlyCb = document.createElement('input');
    onlyCb.type = 'checkbox';
    onlyCb.checked = kbState.onlyAssigned;
    onlyCb.style.cssText = 'margin:0;';
    onlyCb.addEventListener('change', () => {
      kbState.onlyAssigned = onlyCb.checked;
      kbRenderToolbarState();
    });
    const onlyTxt = document.createElement('span');
    onlyTxt.textContent = L('Doar cu tastă alocată', 'Only with assigned key');
    only.appendChild(onlyCb);
    only.appendChild(onlyTxt);
    const info = document.createElement('div');
    info.className = 'ro-kb-info';
    info.style.cssText = 'flex:1 0 100%; opacity:0.75; font-size:11px;';
    bar.appendChild(search);
    bar.appendChild(keyBtn);
    bar.appendChild(viewBtn);
    bar.appendChild(only);
    bar.appendChild(info);
    return bar;
  }

  let kbFilterTimer = null;
  function kbPollDialog() {
    const dlg = document.getElementById('shortcuts-dialog');
    if (!dlg || !settings.shortcutsHelper) {
      kbStopCapture();
      if (!dlg) kbState.capturedKey = null;
      return;
    }
    const content = dlg.querySelector('wz-dialog-content');
    if (!content || !content.querySelector('section.shortcut-action-group')) return;
    if (!content.querySelector(`#${KB_TOOLBAR_ID}`)) {
      content.insertBefore(kbBuildToolbar(), content.firstChild);
      kbRenderToolbarState();
      // WME re-renders the rows after a change - re-apply the filter.
      new MutationObserver(() => {
        if (kbFilterTimer) return;
        kbFilterTimer = setTimeout(() => {
          kbFilterTimer = null;
          if (document.body.contains(dlg)) kbApplyFilter(dlg);
        }, 50);
      }).observe(content, { childList: true, subtree: true });
    }
  }

  // --- key hints in "Straturi hartă" and the "+" menu --------------------

  // label = the key ("Shift+Q"); with no label, `freeActionId` = an action
  // that exists in WME but has no key (v0.62): a small blue ring, click =
  // find it in "Keyboard shortcuts".
  function kbSetHint(host, label, freeActionId) {
    if (!host) return;
    let hint = host.querySelector(`:scope > .${KB_HINT_CLASS}`);
    const mode = label ? 'key' : freeActionId ? 'free' : '';
    if (!mode) {
      if (hint) hint.remove();
      return;
    }
    if (hint && hint.dataset.mode !== mode) {
      hint.remove();
      hint = null;
    }
    if (!hint) {
      hint = document.createElement('span');
      hint.className = KB_HINT_CLASS;
      hint.dataset.mode = mode;
      if (mode === 'key') {
        hint.style.cssText =
          'display:inline-block; margin-left:6px; padding:0 4px; border:1px solid var(--hairline, #bbb); border-radius:3px; font:600 10px/15px Rubik, Arial, sans-serif; opacity:0.7; white-space:nowrap; vertical-align:middle;';
      } else {
        hint.style.cssText = `display:inline-block; box-sizing:border-box; width:10px; height:10px; margin-left:7px; border:2px solid ${IC_ACCENT}; border-radius:50%; vertical-align:middle; cursor:pointer; flex:none;`;
        hint.title = L('Comandă fără tastă - o poți aloca din „Scurtături Taste” (click aici)', 'Action without a key - you can assign one in "Keyboard shortcuts" (click here)');
        // The ring sits inside a menu item / layer label: its click must
        // not start the drawing or toggle the layer.
        const stop = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
        };
        ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) => hint.addEventListener(t, stop));
        hint.addEventListener('click', (ev) => {
          stop(ev);
          if (hint.dataset.action) kbOpenDialogFor(hint.dataset.action);
        });
      }
      host.appendChild(hint);
    }
    if (mode === 'key' && hint.textContent !== label) hint.textContent = label;
    if (mode === 'free' && hint.dataset.action !== freeActionId) hint.dataset.action = freeActionId;
  }

  // The "+" menu caps its sub-menus at 288px (`--wz-menu-max-width`, set
  // by WME on the drawer menu) and cuts labels with an ellipsis, so long
  // hazard names hide our key hint. `max-content` lets each sub-menu grow
  // to its widest row (the inner `.wz-menu` reads the variable).
  const KB_MENU_STYLE_ID = 'wme-ro-tools-kbd-menu-style';

  function kbEnsureMenuStyle() {
    if (document.getElementById(KB_MENU_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = KB_MENU_STYLE_ID;
    style.textContent = 'wz-navigation-drawer wz-menu-sub-menu { --wz-menu-max-width: max-content; }';
    document.head.appendChild(style);
  }

  function kbRemoveAllHints() {
    const menuStyle = document.getElementById(KB_MENU_STYLE_ID);
    if (menuStyle) menuStyle.remove();
    document.querySelectorAll(`.${KB_HINT_CLASS}`).forEach((el) => el.remove());
    kbState.menuItems.forEach(({ el }) => {
      const h = el.querySelector(`.${KB_HINT_CLASS}`);
      if (h) h.remove();
    });
  }

  // v0.51.4: WME no longer passed `keyboardAction` to the "+" menu items
  // (checked 2026-11-13 - the hints had disappeared); on 2026-11-25 it
  // passes it again (e.g. drawNarrowBridge, drawHighwayCrosswalk), which
  // is read first, so a menu item WME wires to a new action shows up
  // without a script change. The action is now
  // derived from what the item creates: permanent hazard type / camera
  // sub-type and venue category (React props of the item), else from the
  // label (RO / EN) for the items without such props.
  const KB_HAZARD_ACTIONS = { 1: 'drawSpeedBump', 14: 'drawLaneEnding', 15: 'drawRaisedCrosswalk', 16: 'drawHighwayCrosswalk', 17: 'drawShoulderEnding', 18: 'drawNarrowBridge' };
  const KB_LABEL_ACTIONS = [
    [/^(drum|road)$/i, 'drawSegment'],
    [/mers pe jos|walking/i, 'drawWalkingTrail'],
    [/giratoriu|roundabout/i, 'drawRoundabout'],
    [/box[aă] de intersec|junction box/i, 'drawBigJunction'],
    [/semafor|traffic light/i, 'drawTrafficLight'],
    [/^(note|map notes?|map comments?|comentariu)/i, 'drawMapCommentPoint'],
    [/zon[aă] restric|restricted (driving )?area/i, 'drawRestrictedArea'],
  ];

  function kbMenuItemAction(el) {
    const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
    let f = fk && el[fk];
    for (let i = 0; i < 8 && f; i++) {
      const p = f.memoizedProps;
      if (p && typeof p === 'object') {
        if (typeof p.keyboardAction === 'string') return p.keyboardAction;
        if (p.permanentHazardType != null) {
          const t = Number(p.permanentHazardType);
          if (t === 10) return p.cameraSubType === 'SPEED' ? 'drawCameraSpeed' : null;
          return KB_HAZARD_ACTIONS[t] || null;
        }
        if (typeof p.venueCategory === 'string') return p.venueCategory === 'RESIDENCE_HOME' ? 'drawResidentialPlace' : null;
      }
      f = f.return;
    }
    const lab = el.querySelector('[class*="itemLabel"]');
    const text = String((lab || el).textContent || '').trim();
    const hit = KB_LABEL_ACTIONS.find(([re]) => re.test(text));
    return hit ? hit[1] : null;
  }

  function kbScanMenuItems() {
    const found = [];
    const visit = (root) => {
      root.querySelectorAll('wz-menu-item').forEach((el) => {
        // Only the "+" (drawing) menu.
        if (!el.closest('wz-navigation-drawer')) return;
        const actionId = kbMenuItemAction(el);
        if (actionId) found.push({ el, actionId });
      });
      root.querySelectorAll('*').forEach((el) => {
        if (el.shadowRoot) visit(el.shadowRoot);
      });
    };
    visit(document);
    kbState.menuItems = found;
    kbState.menuScanAt = Date.now();
  }

  function kbRefreshHints() {
    if (!settings.shortcutsHelper) return;
    kbEnsureMenuStyle();
    const acts = kbActions();
    for (const [actionId, toggler] of Object.entries(KB_LAYER_ACTIONS)) {
      const id = `layer-switcher-${toggler}`;
      // v0.51.4: the single-layer rows are now `wz-checkbox#<id>` with the
      // label in a `.container--<hash>` child (no more
      // `.layer-selector-container`).
      let host = null;
      if (toggler.startsWith('group_')) host = document.querySelector(`label[for="${id}"]`);
      else {
        const el = document.getElementById(id);
        host = el ? el.querySelector('.layer-selector-container, [class*="container--"]') || (el.tagName === 'WZ-CHECKBOX' ? el : null) : null;
      }
      const a = acts[actionId];
      kbSetHint(host, a ? kbKeyLabel(a.shortcut) : '', a ? actionId : null);
    }
    if (
      Date.now() - kbState.menuScanAt > KB_MENU_RESCAN_MS ||
      kbState.menuItems.some(({ el }) => !el.isConnected)
    ) {
      kbScanMenuItems();
    }
    for (const { el, actionId } of kbState.menuItems) {
      const labelHost = el.querySelector('[class*="itemLabel"]') || el;
      const a = acts[actionId];
      kbSetHint(labelHost, a ? kbKeyLabel(a.shortcut) : '', a ? actionId : null);
    }
  }

  // --- v0.62: keyboard view ("🎹 Tastatură") ------------------------------
  //
  // A QWERTY keyboard drawn from `W.accelerators` (keys by keyCode, so the
  // two "-" / "." keys stay apart): for the chosen Ctrl / Shift / Alt layer
  // every key with a shortcut is blue (red = several actions on the same
  // keys), hover shows the actions, and a column on the right lists the
  // layer's shortcuts by key (punctuation, digits, letters, rest) plus the
  // actions without a key ("None"). Read-only - nothing is assigned here;
  // a click on an action finds it in the native list.

  const KBV_ID = 'wme-ro-tools-kb-view';
  const KBV_POLL_MS = 1000;
  const KBV_MOD_BITS = { ctrl: 1, shift: 2, alt: 4 };
  const KBV_CONFLICT = '#e5484d';
  const KBV_MOD_ON = '#f5a623';

  const kbvChars = (s) => s.split('').map((c) => [c, c.charCodeAt(0)]);
  // Rows: { x, y, keys: [[label, keyCode | 'ctrl' | 'shift' | 'alt' | null, width, height] | gap] }
  // in key units; null = drawn but not used by WME (Caps, Win, NumLock).
  const KBV_LAYOUT = [
    { x: 0, y: 0, keys: [['Esc', 27], 1, ['F1', 112], ['F2', 113], ['F3', 114], ['F4', 115], 0.5, ['F5', 116], ['F6', 117], ['F7', 118], ['F8', 119], 0.5, ['F9', 120], ['F10', 121], ['F11', 122], ['F12', 123]] },
    { x: 0, y: 1.5, keys: [['`', 192], ...kbvChars('1234567890'), ['-', 189], ['=', 187], ['Backspace', 8, 2]] },
    { x: 0, y: 2.5, keys: [['Tab', 9, 1.5], ...kbvChars('QWERTYUIOP'), ['[', 219], [']', 221], ['\\', 220, 1.5]] },
    { x: 0, y: 3.5, keys: [['Caps', null, 1.75], ...kbvChars('ASDFGHJKL'), [';', 186], ["'", 222], ['Enter', 13, 2.25]] },
    { x: 0, y: 4.5, keys: [['Shift', 'shift', 2.25], ...kbvChars('ZXCVBNM'), [',', 188], ['.', 190], ['/', 191], ['Shift', 'shift', 2.75]] },
    { x: 0, y: 5.5, keys: [['Ctrl', 'ctrl', 1.25], ['Win', null, 1.25], ['Alt', 'alt', 1.25], ['Space', 32, 6.25], ['Alt', 'alt', 1.25], ['Win', null, 1.25], ['Menu', null, 1.25], ['Ctrl', 'ctrl', 1.25]] },
    { x: 15.5, y: 1.5, keys: [['Ins', 45], ['Home', 36], ['PgUp', 33]] },
    { x: 15.5, y: 2.5, keys: [['Del', 46], ['End', 35], ['PgDn', 34]] },
    { x: 16.5, y: 4.5, keys: [['↑', 38]] },
    { x: 15.5, y: 5.5, keys: [['←', 37], ['↓', 40], ['→', 39]] },
    { x: 19, y: 1.5, keys: [['Num', null], ['/', 111], ['*', 106], ['-', 109]] },
    { x: 19, y: 2.5, keys: [['7', 103], ['8', 104], ['9', 105], ['+', 107, 1, 2]] },
    { x: 19, y: 3.5, keys: [['4', 100], ['5', 101], ['6', 102]] },
    { x: 19, y: 4.5, keys: [['1', 97], ['2', 98], ['3', 99], ['Enter', 13, 1, 2]] },
    { x: 19, y: 5.5, keys: [['0', 96, 2], ['.', 110]] },
  ];
  const KBV_W = 23;
  const KBV_H = 6.5;

  const kbvState = { open: false, bits: 0, focusCode: null, sig: '', timer: null, tip: null };

  function kbvLayoutKeys() {
    const out = [];
    for (const row of KBV_LAYOUT) {
      let x = row.x;
      for (const k of row.keys) {
        if (typeof k === 'number') {
          x += k;
          continue;
        }
        const [label, code, w = 1, h = 1] = k;
        out.push({ label, code, x, y: row.y, w, h });
        x += w;
      }
    }
    return out;
  }

  function kbvComboLabel(bits) {
    const p = [];
    if (bits & 1) p.push('Ctrl');
    if (bits & 4) p.push('Alt');
    if (bits & 2) p.push('Shift');
    return p.length ? p.join('+') : L('fără Ctrl / Shift / Alt', 'no Ctrl / Shift / Alt');
  }

  // { byKey: Map("bits,code" -> [action]), free: [action], sig }
  function kbvIndex() {
    const byKey = new Map();
    const free = [];
    const sig = [];
    for (const a of Object.values(kbActions())) {
      if (!a || !a.id) continue;
      if (kbIsEmpty(a.shortcut)) {
        free.push(a);
        sig.push(`${a.id}=`);
        continue;
      }
      const k = `${kbBits(a.shortcut)},${Number(a.shortcut.keyCode)}`;
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(a);
      sig.push(`${a.id}=${k}`);
    }
    return { byKey, free, sig: sig.sort().join('|') };
  }

  // Column order: punctuation, digits, letters, F keys, the rest, numpad.
  function kbvRank(code) {
    if ((code >= 186 && code <= 192) || (code >= 219 && code <= 222)) return 0;
    if (code >= 48 && code <= 57) return 1;
    if (code >= 65 && code <= 90) return 2;
    if (code >= 112 && code <= 123) return 3;
    if (code >= 96 && code <= 111) return 5;
    return 4;
  }

  // Same look as the native `kbd` of the shortcuts dialog (theme-aware).
  function kbvKbdCss() {
    let bg = '#333';
    let border = '0.8px solid #808080';
    let color = '#fff';
    try {
      const k = document.querySelector('#shortcuts-dialog kbd');
      if (k) {
        const cs = getComputedStyle(k);
        bg = cs.backgroundColor;
        border = cs.border;
        color = cs.color;
      }
    } catch (e) {
      // keep the defaults
    }
    return `display:inline-block; flex:none; padding:0 5px; border-radius:3px; background:${bg}; border:${border}; color:${color}; font:11.5px/17px Menlo, Monaco, Consolas, "Courier New", monospace; white-space:nowrap;`;
  }

  function kbvClose() {
    kbvState.open = false;
    if (kbvState.timer) clearInterval(kbvState.timer);
    kbvState.timer = null;
    window.removeEventListener('keydown', kbvOnKey, true);
    window.removeEventListener('keyup', kbvOnKeyUp, true);
    const el = document.getElementById(KBV_ID);
    if (el) el.remove();
  }

  // Keys pressed while the view is open never reach WME (no accidental
  // shortcut or assignment in the dialog below). Ctrl / Shift / Alt toggle
  // the layer; another key shows its layer and highlights it.
  function kbvOnKey(ev) {
    if (!kbvState.open) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    if (ev.keyCode === 27) {
      kbvClose();
      return;
    }
    if (ev.repeat) return;
    const mod = { 16: 2, 17: 1, 18: 4, 91: 1, 92: 1, 224: 1 }[ev.keyCode];
    if (mod) {
      kbvState.bits ^= mod;
      kbvState.focusCode = null;
    } else {
      kbvState.bits = (ev.ctrlKey || ev.metaKey ? 1 : 0) | (ev.shiftKey ? 2 : 0) | (ev.altKey ? 4 : 0);
      kbvState.focusCode = ev.keyCode;
    }
    kbvRender();
  }

  function kbvOnKeyUp(ev) {
    if (!kbvState.open) return;
    // Alt alone would move the focus to the browser menu.
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }

  // Finds the action in the native list (search box), view closed.
  function kbvFindInDialog(a) {
    kbvClose();
    kbOpenDialogFor(a.id);
  }

  function kbvOpen() {
    if (kbvState.open) return;
    kbvState.open = true;
    kbvState.bits = 0;
    kbvState.focusCode = null;
    window.addEventListener('keydown', kbvOnKey, true);
    window.addEventListener('keyup', kbvOnKeyUp, true);
    kbvRender();
    kbvState.timer = setInterval(perfFn('kbViewPoll', () => {
      if (!kbvState.open || !settings.shortcutsHelper) {
        kbvClose();
        return;
      }
      if (kbvIndex().sig !== kbvState.sig) kbvRender();
    }), KBV_POLL_MS);
  }

  function kbvHideTip() {
    if (kbvState.tip) kbvState.tip.style.display = 'none';
  }

  function kbvShowTip(anchor, title, lines) {
    const tip = kbvState.tip;
    if (!tip) return;
    tip.textContent = '';
    tip.appendChild(icEl('div', 'font-weight:700; margin-bottom:3px;', title));
    lines.forEach(([text, dim]) => tip.appendChild(icEl('div', dim ? 'opacity:0.65;' : '', text)));
    tip.style.display = 'block';
    const r = anchor.getBoundingClientRect();
    const tr = tip.getBoundingClientRect();
    let left = r.left + r.width / 2 - tr.width / 2;
    left = Math.max(8, Math.min(window.innerWidth - tr.width - 8, left));
    let top = r.top - tr.height - 6;
    if (top < 8) top = r.bottom + 6;
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function kbvRender() {
    const old = document.getElementById(KBV_ID);
    const oldList = old && old.querySelector('.ro-kbv-list');
    const keepScroll = oldList ? oldList.scrollTop : 0;
    if (old) old.remove();
    if (!kbvState.open) return;
    const idx = kbvIndex();
    kbvState.sig = idx.sig;
    const bits = kbvState.bits;
    const kbdCss = kbvKbdCss();
    const nameOf = (a) => kbActionName(a);
    const layerOf = (b) => {
      const m = new Map(); // code -> [action]
      for (const [k, list] of idx.byKey) {
        const [kb, code] = k.split(',').map(Number);
        if (kb === b) m.set(code, list);
      }
      return m;
    };
    const layer = layerOf(bits);
    // code -> [{ bits, list }] in the other layers (for the dot + tooltip)
    const others = new Map();
    for (const [k, list] of idx.byKey) {
      const [kb, code] = k.split(',').map(Number);
      if (kb === bits) continue;
      if (!others.has(code)) others.set(code, []);
      others.get(code).push({ bits: kb, list });
    }

    const overlay = icEl('div', 'position:fixed; inset:0; z-index:100001; background:rgba(0,0,0,0.45); display:flex; align-items:center; justify-content:center; padding:12px; box-sizing:border-box;');
    overlay.id = KBV_ID;
    overlay.addEventListener('mousedown', (ev) => {
      if (ev.target === overlay) kbvClose();
    });
    const card = icCard({
      width: 'auto',
      interactive: true,
      z: 100001,
      title: L('Tastatura - scurtături alocate', 'Keyboard - assigned shortcuts'),
      sub: L('Ctrl / Shift / Alt: click pe ele (sau apasă-le) - rămân apăsate. Albastru = alocată, roșu = mai multe comenzi pe aceeași tastă, punct = are comenzi cu alt Ctrl / Shift / Alt. Esc închide.', 'Ctrl / Shift / Alt: click them (or press them) - they stay pressed. Blue = assigned, red = several actions on the same key, dot = has actions with another Ctrl / Shift / Alt. Esc closes.'),
      onClose: kbvClose,
    });
    const box = card.box;
    box.style.position = 'relative';
    box.style.left = 'auto';
    box.style.top = 'auto';
    box.style.maxHeight = 'calc(100vh - 24px)';
    box.style.display = 'flex';
    box.style.flexDirection = 'column';
    const body = card.section('display:flex; gap:14px; align-items:stretch; min-height:0; flex:1;');

    // --- layers (combination chips) ---
    const left = icEl('div', 'flex:none; display:flex; flex-direction:column; gap:10px;');
    const chips = icEl('div', 'display:flex; flex-wrap:wrap; gap:6px; align-items:center;');
    chips.appendChild(icEl('span', 'opacity:0.75;', L('Combinații:', 'Combinations:')));
    [0, 2, 1, 4, 3, 6, 5, 7].forEach((b) => {
      let n = 0;
      for (const [k, list] of idx.byKey) if (Number(k.split(',')[0]) === b) n += list.length;
      const on = b === bits;
      const c = icEl('button', `padding:2px 9px; border-radius:10px; cursor:pointer; font:600 11px/16px ${IC_FONT}; border:1px solid ${on ? IC_ACCENT : 'var(--hairline, #bbb)'}; background:${on ? IC_ACCENT : 'transparent'}; color:${on ? '#fff' : 'inherit'};${n ? '' : ' opacity:0.45;'}`, `${b ? kbvComboLabel(b) : L('Simplu', 'Plain')} · ${n}`);
      c.type = 'button';
      c.addEventListener('click', () => {
        kbvState.bits = b;
        kbvState.focusCode = null;
        kbvRender();
      });
      chips.appendChild(c);
    });
    left.appendChild(chips);

    // --- keyboard ---
    const avail = window.innerWidth - 24 - 24 - 380;
    const u = Math.max(26, Math.min(48, Math.floor(avail / KBV_W)));
    const kb = icEl('div', `position:relative; width:${Math.round(KBV_W * u)}px; height:${Math.round(KBV_H * u)}px; flex:none;`);
    const keyEls = new Map(); // code -> [el]
    const rowEls = new Map(); // code -> [el]
    const mark = (code, on) => {
      (keyEls.get(code) || []).forEach((el) => {
        el.style.boxShadow = on ? `0 0 0 2px ${KBV_MOD_ON}` : '';
      });
      (rowEls.get(code) || []).forEach((el) => {
        el.style.background = on ? `${IC_ACCENT}33` : '';
      });
    };
    const layoutCodes = new Set();
    const keyBox = (k, css) => {
      const isMod = typeof k.code === 'string';
      const modOn = isMod && (bits & KBV_MOD_BITS[k.code]);
      const list = typeof k.code === 'number' ? layer.get(k.code) || [] : [];
      const other = typeof k.code === 'number' ? others.get(k.code) || [] : [];
      let bg = 'var(--surface_default, #f2f2f2)';
      let fg = 'inherit';
      let bd = '1px solid var(--hairline, #bbb)';
      if (modOn) {
        bg = KBV_MOD_ON;
        fg = '#000';
        bd = `1px solid ${KBV_MOD_ON}`;
      } else if (list.length > 1) {
        bg = KBV_CONFLICT;
        fg = '#fff';
        bd = `1px solid ${KBV_CONFLICT}`;
      } else if (list.length) {
        bg = IC_ACCENT;
        fg = '#fff';
        bd = `1px solid ${IC_ACCENT}`;
      }
      const el = icEl('div', `${css} box-sizing:border-box; border-radius:5px; background:${bg}; color:${fg}; border:${bd}; padding:2px 4px; overflow:hidden; font:${u >= 38 ? 11 : 10}px/1.2 ${IC_FONT}; cursor:${isMod || list.length || other.length ? 'pointer' : 'default'}; user-select:none;${k.code === null ? ' opacity:0.35;' : ''}`);
      el.appendChild(icEl('div', 'font-weight:700; white-space:nowrap;', k.label));
      if (list.length && u >= 34) {
        el.appendChild(icEl('div', `font-size:${u >= 42 ? 9 : 8}px; line-height:1.15; opacity:0.92; overflow:hidden; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; word-break:break-word;`, list.map(nameOf).join(' / ')));
      }
      if (other.length && !isMod) {
        el.appendChild(icEl('span', `position:absolute; right:3px; bottom:3px; width:5px; height:5px; border-radius:50%; background:${list.length ? '#fff' : IC_ACCENT}; opacity:0.85;`));
      }
      if (isMod) {
        el.addEventListener('click', () => {
          kbvState.bits ^= KBV_MOD_BITS[k.code];
          kbvState.focusCode = null;
          kbvRender();
        });
        return el;
      }
      if (typeof k.code !== 'number') return el;
      layoutCodes.add(k.code);
      if (!keyEls.has(k.code)) keyEls.set(k.code, []);
      keyEls.get(k.code).push(el);
      el.addEventListener('mouseenter', () => {
        mark(k.code, true);
        const lines = list.length
          ? list.map((a) => [`${nameOf(a)} (${kbGroupName(a.group)})`])
          : [[L('Liberă - nicio comandă', 'Free - no action'), true]];
        if (list.length > 1) lines.push([L('Conflict: mai multe comenzi pe aceeași tastă.', 'Conflict: several actions on the same key.'), true]);
        other.forEach((o) => lines.push([`${kbLabelFromString(`${o.bits},${k.code}`)}: ${o.list.map(nameOf).join(' / ')}`, true]));
        kbvShowTip(el, kbLabelFromString(`${bits},${k.code}`), lines);
      });
      el.addEventListener('mouseleave', () => {
        mark(k.code, false);
        kbvHideTip();
      });
      return el;
    };
    for (const k of kbvLayoutKeys()) {
      kb.appendChild(keyBox(k, `position:absolute; left:${Math.round(k.x * u) + 1}px; top:${Math.round(k.y * u) + 1}px; width:${Math.round(k.w * u) - 3}px; height:${Math.round(k.h * u) - 3}px;`));
    }
    left.appendChild(kb);

    // Assigned keys that are not on the drawn keyboard (e.g. media keys).
    const extra = new Set();
    for (const k of idx.byKey.keys()) {
      const code = Number(k.split(',')[1]);
      if (!layoutCodes.has(code)) extra.add(code);
    }
    if (extra.size) {
      const ex = icEl('div', 'display:flex; flex-wrap:wrap; gap:4px; align-items:center;');
      ex.appendChild(icEl('span', 'opacity:0.75; margin-right:4px;', L('Alte taste:', 'Other keys:')));
      [...extra].sort((a, b) => a - b).forEach((code) => {
        ex.appendChild(keyBox({ label: kbLabelFromString(`0,${code}`), code }, `position:relative; min-width:${u}px; height:${u - 3}px;`));
      });
      left.appendChild(ex);
    }
    body.appendChild(left);

    // --- column: this layer's shortcuts by key, then the free actions ---
    const col = icEl('div', `width:360px; flex:none; display:flex; flex-direction:column; min-height:0; height:${Math.max(Math.round(KBV_H * u) + 80, 260)}px; max-height:calc(100vh - 150px); border-left:${IC_DIVIDER}; padding-left:12px;`);
    const list = icEl('div', 'overflow:auto; flex:1; min-height:0;');
    list.className = 'ro-kbv-list';
    const entries = [];
    for (const [code, acts] of layer) acts.forEach((a) => entries.push({ code, a }));
    entries.sort((p, q) => {
      const rp = kbvRank(p.code);
      const rq = kbvRank(q.code);
      if (rp !== rq) return rp - rq;
      if (rp === 0) {
        const c = kbLabelFromString(`0,${p.code}`).localeCompare(kbLabelFromString(`0,${q.code}`));
        if (c) return c;
      } else if (p.code !== q.code) return p.code - q.code;
      return nameOf(p.a).localeCompare(nameOf(q.a), LANG);
    });
    const head = (text) => icEl('div', 'font-weight:700; padding:2px 0 4px; position:sticky; top:0; background:var(--background_default, #fff); z-index:1;', text);
    const addRow = (a, keyText, code, dim) => {
      const r = icEl('div', `display:flex; align-items:center; gap:8px; padding:3px 4px; border-radius:4px; cursor:pointer;${dim ? ' opacity:0.5;' : ''}`);
      const k = icEl('kbd', kbdCss, keyText);
      const txt = icEl('div', 'flex:1; min-width:0;');
      txt.appendChild(icEl('div', 'overflow-wrap:anywhere;', nameOf(a)));
      txt.appendChild(icEl('div', 'font-size:10px; opacity:0.6;', kbGroupName(a.group)));
      r.append(k, txt);
      r.title = L('Click: o găsești în lista de scurtături, ca s-o schimbi', 'Click: find it in the shortcuts list, to change it');
      r.addEventListener('click', () => kbvFindInDialog(a));
      if (code != null) {
        if (!rowEls.has(code)) rowEls.set(code, []);
        rowEls.get(code).push(r);
        r.addEventListener('mouseenter', () => mark(code, true));
        r.addEventListener('mouseleave', () => mark(code, false));
      }
      list.appendChild(r);
    };
    list.appendChild(head(L(`${bits ? kbvComboLabel(bits) : 'Simplu (fără Ctrl / Shift / Alt)'} · ${entries.length}`, `${bits ? kbvComboLabel(bits) : 'Plain (no Ctrl / Shift / Alt)'} · ${entries.length}`)));
    if (!entries.length) list.appendChild(icEl('div', 'opacity:0.6; padding:2px 4px 8px;', L('Nicio scurtătură cu această combinație.', 'No shortcut with this combination.')));
    entries.forEach(({ code, a }) => addRow(a, kbLabelFromString(`${bits},${code}`), code, false));
    const free = idx.free.slice().sort((p, q) => nameOf(p).localeCompare(nameOf(q), LANG));
    list.appendChild(head(L(`Fără tastă (se pot aloca) · ${free.length}`, `No key (can be assigned) · ${free.length}`)));
    free.forEach((a) => addRow(a, 'None', null, true));
    col.appendChild(list);
    body.appendChild(col);

    const tip = icEl('div', `position:fixed; z-index:100002; display:none; max-width:340px; padding:6px 9px; border-radius:6px; background:var(--background_default, #fff); color:var(--content_default, #202124); box-shadow:0 3px 12px rgba(0,0,0,0.5); border:1px solid var(--hairline, #bbb); font:12px/16px ${IC_FONT}; pointer-events:none;`);
    kbvState.tip = tip;
    overlay.appendChild(box);
    overlay.appendChild(tip);
    document.body.appendChild(overlay);
    list.scrollTop = keepScroll;
    if (kbvState.focusCode != null) {
      mark(kbvState.focusCode, true);
      const first = (keyEls.get(kbvState.focusCode) || [])[0];
      if (first) first.dispatchEvent(new MouseEvent('mouseenter'));
      const row = (rowEls.get(kbvState.focusCode) || [])[0];
      if (row) row.scrollIntoView({ block: 'nearest' });
    }
  }

  // Opens the native "Keyboard shortcuts" dialog (or uses the open one)
  // with the search box set to the action's name.
  function kbOpenDialogFor(actionId) {
    const a = kbActions()[actionId];
    if (!a) return;
    kbState.capturedKey = null;
    kbStopCapture();
    kbState.onlyAssigned = false;
    kbState.query = kbActionName(a);
    const dlg = document.getElementById('shortcuts-dialog');
    const bar = dlg && dlg.querySelector(`#${KB_TOOLBAR_ID}`);
    if (bar) {
      const s = bar.querySelector('.ro-kb-search');
      if (s) s.value = kbState.query;
      const cb = bar.querySelector('input[type="checkbox"]');
      if (cb) cb.checked = false;
      kbRenderToolbarState();
      return;
    }
    const link = document.getElementById('keyboard-dialog-link');
    if (link) link.click();
  }

  // --- quick layer buttons under Layers / Reload / Permalink -------------

  const LAYER_BTN_CLASS = 'wme-ro-tools-layer-btn';
  const LAYER_BTN_SVG = {
    google:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><path d="M14.6 8.6A3.2 3.2 0 1 0 15 11h-3"/></svg>',
    imagery:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M3 7l4-4 4 4-4 4z"/><path d="M13 17l4-4 4 4-4 4z"/><path d="M19 3a4 4 0 0 1 2 2"/><path d="M19 1a6 6 0 0 1 4 4"/></svg>',
    houseNumbers:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><text x="12" y="18.5" text-anchor="middle" font-size="8" font-family="Arial" font-weight="700" fill="currentColor" stroke="none">12</text></svg>',
    hazards:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l10 18H2z"/><path d="M12 10v5"/><path d="M12 18h.01"/></svg>',
  };
  const LAYER_BTNS = [
    { key: 'google', toggler: 'group_google_places', title: L('Locuri Google', 'Google Places'), actionId: 'toggleGooglePlaces' },
    { key: 'imagery', toggler: 'group_imagery', title: L('Imagini din satelit suplimentare', 'Additional satellite imagery'), actionId: null },
    { key: 'houseNumbers', toggler: 'item_house_numbers', title: L('Numere de imobil', 'House numbers'), actionId: 'toggleHouseNumbers' },
    { key: 'hazards', toggler: 'group_permanent_hazards', title: L('Pericole', 'Hazards'), actionId: null },
  ];

  function layerBtnCheckbox(btn) {
    return document.getElementById(`layer-switcher-${btn.toggler}`);
  }

  // "Google Earth" button (same column): opens Google Earth for web at the
  // current WME view, top-down. Earth web shows the imagery date under
  // "Data attribution" (bottom-left) - WME itself has no imagery date.
  // URL: /web/@lat,lon,<altitude>a,<camera range>d,<fov>y,<heading>h,
  // <tilt>t,<roll>r. Range = visible map height / (2 * tan(fov / 2)), so
  // Earth shows about the same area.
  const EARTH_FOV_DEG = 35;
  const EARTH_BTN_SVG =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/></svg>';

  function earthUrlForCurrentView() {
    const c = sdk.Map.getMapCenter();
    const ext = sdk.Map.getMapExtent(); // [minLon, minLat, maxLon, maxLat]
    const heightM = Math.max(50, (ext[3] - ext[1]) * 111320);
    const range = Math.round(heightM / (2 * Math.tan((EARTH_FOV_DEG / 2) * (Math.PI / 180))));
    return `https://earth.google.com/web/@${c.lat.toFixed(6)},${c.lon.toFixed(6)},0a,${range}d,${EARTH_FOV_DEG}y,0h,0t,0r`;
  }

  function layerBtnsEnsureEarth(container) {
    if (container.querySelector(`.${LAYER_BTN_CLASS}[data-layer="earth"]`)) return;
    const el = document.createElement('button');
    el.type = 'button';
    el.className = LAYER_BTN_CLASS;
    el.dataset.layer = 'earth';
    el.innerHTML = EARTH_BTN_SVG;
    el.title = L('Deschide zona curentă în Google Earth (tab nou) - data imaginilor apare jos, la "Data attribution"', 'Open the current area in Google Earth (new tab) - the imagery date is shown at the bottom, under "Data attribution"');
    el.style.cssText =
      'width:33px; height:33px; padding:0; border:none; border-radius:50%; display:flex; align-items:center; justify-content:center; cursor:pointer; box-shadow:rgba(60,64,67,0.3) 0 1px 2px 0, rgba(60,64,67,0.15) 0 2px 6px 2px; background-color:var(--background_default, #fff); color:var(--content_default, #202124);';
    el.addEventListener('click', () => {
      try {
        window.open(earthUrlForCurrentView(), '_blank', 'noopener');
      } catch (e) {
        phShowToast(L('Nu am putut deschide Google Earth.', 'Could not open Google Earth.'), true);
      }
    });
    container.appendChild(el);
  }

  function layerBtnsRemove() {
    document.querySelectorAll(`.${LAYER_BTN_CLASS}`).forEach((el) => el.remove());
  }

  function layerBtnsRefresh() {
    if (!settings.layerQuickButtons) {
      layerBtnsRemove();
      return;
    }
    const container = document.querySelector('.overlay-buttons-container.top');
    if (!container) return;
    const acts = kbActions();
    layerBtnsEnsureEarth(container);
    for (const def of LAYER_BTNS) {
      let el = container.querySelector(`.${LAYER_BTN_CLASS}[data-layer="${def.key}"]`);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.className = LAYER_BTN_CLASS;
        el.dataset.layer = def.key;
        el.innerHTML = LAYER_BTN_SVG[def.key];
        el.style.cssText =
          'width:33px; height:33px; padding:0; border:none; border-radius:50%; display:flex; align-items:center; justify-content:center; cursor:pointer; box-shadow:rgba(60,64,67,0.3) 0 1px 2px 0, rgba(60,64,67,0.15) 0 2px 6px 2px; transition:background-color .15s, color .15s;';
        el.addEventListener('click', () => {
          const cb = layerBtnCheckbox(def);
          if (cb) cb.click();
          setTimeout(layerBtnsRefresh, 50);
        });
        container.appendChild(el);
      }
      const cb = layerBtnCheckbox(def);
      const exists = !!cb;
      const on = exists && !!cb.checked;
      const a = def.actionId ? acts[def.actionId] : null;
      const key = a ? kbKeyLabel(a.shortcut) : '';
      el.style.display = exists ? 'flex' : 'none';
      el.style.backgroundColor = on ? 'var(--primary, #33ccff)' : 'var(--background_default, #fff)';
      el.style.color = on ? 'var(--background_default, #202124)' : 'var(--content_default, #202124)';
      // Only when it changes: setAttribute with the same value still fires
      // a DOM mutation, and other scripts' MutationObservers (e.g. WME Fix
      // UI) re-scan the page on every mutation (v0.55.2).
      const pressed = on ? 'true' : 'false';
      if (el.getAttribute('aria-pressed') !== pressed) el.setAttribute('aria-pressed', pressed);
      const title = L(`${def.title}: ${on ? 'activ' : 'inactiv'} - click pentru a comuta${key ? ` (${key})` : ''}`, `${def.title}: ${on ? 'on' : 'off'} - click to toggle${key ? ` (${key})` : ''}`);
      if (el.title !== title) el.title = title;
    }
  }

  function initShortcutsAndLayerButtons() {
    kbHookRegister();
    setInterval(perfFn('kbLayerPoll', () => {
      try {
        kbHookRegister();
        kbPollDialog();
        kbRefreshHints();
        layerBtnsRefresh();
      } catch (e) {
        // ignore - WME DOM changed
      }
    }), KB_POLL_MS);
  }

  // ---------------------------------------------------------------------
  // Turn instructions helper ("Instrucțiuni viraje" window)
  //
  // Adds tools to WME's own turn instructions window (opened from the
  // pencil next to "Instrucțiuni" in a turn's menu). Everything only
  // changes the WINDOW's state - nothing reaches the map until the native
  // "Aplică", and closing with X discards it, as in WME.
  //
  // How the native window works (production code, WME v2.374):
  // - The panel component (React, props `lonlat, turn, onClose`) keeps a
  //   `useReducer` with { initialTurn, opcode, tts, turn } - actions
  //   SET_TTS / SET_OPCODE / PASTE_TURN / RESET / SET_ERROR - and three
  //   `useState` lists of "chips": exit signs, visual instruction ("main"),
  //   towards ("secondary"). A chip is { type: 'ROAD_SHIELD', signType,
  //   signText, direction, id } or { type: 'FREE_TEXT', text, id }.
  // - The chip lists are rendered by a component with props `items,
  //   onAddItem, ...`; we find its `items` array and the hook holding that
  //   same array, then call the hook's dispatch with a new array.
  // - Road shields are just sign type + text: the type ids are per country
  //   (1050 motorway, 1051 European, 1071 express road, 1076 communal, 1078
  //   county, 1079 national). The native menu only offers shields of streets
  //   loaded on the map (hence Paul's "helper" segments), but any type+text
  //   is accepted - verified in the sandbox: an A2 shield with no A2 street
  //   anywhere around was saved and came back after reload.
  // - The play button calls `sayTextInLocale(text, lonlat, locale)` on a
  //   TTSPlayer kept in a hook of the TTS component; we find it the same
  //   way and use it for the full voice simulation. `lonlat` (the panel's
  //   prop) is required: without it the server returns no audio.
  // ---------------------------------------------------------------------

  const TI_POLL_MS = 400;
  const TI_BAR_CLASS = 'wme-ro-tools-ti-bar';
  const TI_POP_ID = 'wme-ro-tools-ti-pop';
  const TI_CONFIRM_ID = 'wme-ro-tools-ti-confirm';
  const TI_LS_SHIELDS = 'wme-ro-tools.tiShields';
  const TI_SHIELDS_MAX = 400;
  const TI_SCAN_MS = 15000;
  const TI_SIGN = { MOTORWAY: 1050, EUROPEAN: 1051, EXPRESS: 1071, COMMUNAL: 1076, COUNTY: 1078, NATIONAL: 1079 };
  // Badge look in our own lists (approximates the RO shields).
  const TI_SIGN_STYLE = {
    1050: 'background:#1b7f3b; color:#fff; border:2px solid #fff; outline:1px solid #1b7f3b;',
    1051: 'background:#1b7f3b; color:#fff; border:2px solid #1b7f3b;',
    1071: 'background:#c62828; color:#fff; border:2px solid #c62828; border-radius:2px;',
    1076: 'background:#f9d71c; color:#111; border:2px solid #f9d71c;',
    1078: 'background:#1f5aa6; color:#fff; border:2px solid #1f5aa6;',
    1079: 'background:#c62828; color:#fff; border:2px solid #c62828; border-radius:3px 3px 8px 8px;',
  };
  // Warnings added to the secondary area; `tts` is appended to the TTS
  // ("..." = a short pause). `{v}` = the chosen value.
  const TI_WARNINGS = [
    {
      key: 'height',
      label: L('Gabarit înălțime', 'Height limit'),
      values: ['3.50', '3.00', '2.50', '2.00'],
      unit: 'm',
      get chip() {
        return CT('ti.height.chip');
      },
      get tts() {
        return CT('ti.height.tts');
      },
      re: /H\.max\.\s*=\s*([\d.,]+)\s*m/i,
    },
    {
      key: 'weight',
      label: L('Tonaj maxim', 'Max weight'),
      values: ['7.5', '3.5', '12'],
      unit: 't',
      get chip() {
        return CT('ti.weight.chip');
      },
      get tts() {
        return CT('ti.weight.tts');
      },
      re: /([\d.,]+)\s*t\s*max/i,
    },
    {
      key: 'busTaxi',
      label: L('Interzis, except Bus / Taxi', 'No entry, except Bus / Taxi'),
      values: null,
      get chip() {
        return CT('ti.busTaxi.chip');
      },
      get tts() {
        return CT('ti.busTaxi.tts');
      },
      re: /Except\..*Bus.*Taxi/i,
    },
  ];
  // Voice simulation phrases - customizable (CT 'voice.*').
  const tiVoice = (op) => CT(`voice.${op}`) || CT('voice.CONTINUE');

  const tiState = {
    shieldTarget: 'towards', // where the shields picker adds: 'visual' | 'towards'
    showMinorShields: false, // DJ / DC in the picker list
    lastScan: 0,
  };

  function tiUid() {
    try {
      return crypto.randomUUID();
    } catch (e) {
      return `ro-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }
  }

  function tiFiberOf(el) {
    if (!el) return null;
    const k = Object.keys(el).find((x) => x.startsWith('__reactFiber$'));
    return k ? el[k] : null;
  }

  function tiPanel() {
    // WME v2.382 moved the window from `#panel-container` to a floating
    // `#TURN_INSTRUCTIONS_WINDOW` over the map; any container is accepted.
    return document.querySelector('.turn-instructions-panel');
  }

  // Live handles into the native window (recomputed for every action -
  // React replaces the state objects on each render).
  function tiCtx() {
    const panel = tiPanel();
    if (!panel) return null;
    const content = panel.querySelector('.panel-content');
    let f = tiFiberOf(content || panel);
    let comp = null;
    while (f) {
      const p = f.memoizedProps;
      if (typeof f.type === 'function' && p && 'turn' in p && 'onClose' in p) {
        comp = f;
        break;
      }
      f = f.return;
    }
    if (!comp) return null;
    const hooks = [];
    for (let h = comp.memoizedState; h; h = h.next) hooks.push(h);
    const red = hooks.find(
      (h) => h.queue && typeof h.queue.lastRenderedReducer === 'function' && /PASTE_TURN/.test(String(h.queue.lastRenderedReducer))
    );
    if (!red || !red.memoizedState) return null;
    // Chip lists in render order: [visual, towards].
    const lists = [];
    const walk = (node, depth) => {
      if (!node || depth > 60 || lists.length >= 2) return;
      const p = node.memoizedProps;
      if (p && Array.isArray(p.items) && typeof p.onAddItem === 'function') lists.push(p.items);
      walk(node.child, depth + 1);
      walk(node.sibling, depth);
    };
    walk(comp.child, 0);
    if (lists.length < 2) return null;
    const hookFor = (arr) => hooks.find((h) => h.memoizedState === arr && h.queue && typeof h.queue.dispatch === 'function');
    const hv = hookFor(lists[0]);
    const ht = hookFor(lists[1]);
    if (!hv || !ht) return null;
    return {
      panel,
      lonlat: comp.memoizedProps.lonlat || null,
      state: red.memoizedState,
      dispatch: red.queue.dispatch,
      visual: lists[0],
      towards: lists[1],
      setVisual: (arr) => hv.queue.dispatch(arr),
      setTowards: (arr) => ht.queue.dispatch(arr),
    };
  }

  // Turn = { fromVertex: { segmentID, direction: 'fwd'|'rev' }, toVertex,
  // turnData }; 'fwd' = travelling A->B on that segment.
  function tiTurnIds(ctx) {
    const t = ctx.state.initialTurn || ctx.state.turn;
    const f = t && t.fromVertex;
    const to = t && t.toVertex;
    if (!f || !to) return null;
    return { fromSegId: f.segmentID, toSegId: to.segmentID, fromFwd: f.direction === 'fwd', toFwd: to.direction === 'fwd' };
  }

  function tiShieldItem(signType, signText, direction) {
    return { type: 'ROAD_SHIELD', signType, signText, direction: direction || null, id: tiUid() };
  }

  function tiTextItem(text) {
    return { type: 'FREE_TEXT', text, id: tiUid() };
  }

  // "DJ601 - Calea București" -> "Calea București". Split only after a
  // road number (or on a street with a shield): "Str. X - Y" stays whole.
  // No " - ": '' when the street has a shield (the name is just the road
  // number), else the whole name.
  function tiLocalName(name, hasShield) {
    const n = String(name || '').trim();
    const i = n.indexOf(' - ');
    if (i >= 0 && (hasShield || /^(A|E|DEx|DN|DJ|DC)\s?\w+$/i.test(n.slice(0, i).trim()))) return n.slice(i + 3).trim();
    if (i >= 0) return n;
    return hasShield ? '' : n;
  }

  // The street the turn leads to: the primary street if it has a shield,
  // else an alternate street with a shield (prefer "XX - local name"),
  // else the primary street.
  function tiTargetStreet(ctx) {
    const ids = tiTurnIds(ctx);
    if (!ids) return null;
    let seg;
    try {
      seg = sdk.DataModel.Segments.getById({ segmentId: ids.toSegId });
    } catch (e) {
      return null;
    }
    if (!seg) return null;
    const get = (id) => {
      try {
        return id ? sdk.DataModel.Streets.getById({ streetId: id }) : null;
      } catch (e) {
        return null;
      }
    };
    const primary = get(seg.primaryStreetId);
    const alts = (seg.alternateStreetIds || []).map(get).filter(Boolean);
    let chosen = primary && primary.signType ? primary : null;
    if (!chosen) chosen = alts.find((s) => s.signType && / - /.test(s.name || '')) || alts.find((s) => s.signType) || null;
    if (!chosen) chosen = primary;
    if (!chosen) return null;
    const hasShield = !!chosen.signType;
    let local = tiLocalName(chosen.name, hasShield);
    // Shield without a local part: take the local name from the primary.
    if (hasShield && !local && primary && primary !== chosen) local = tiLocalName(primary.name, !!primary.signType);
    return {
      name: chosen.name || '',
      local,
      signType: hasShield ? chosen.signType : null,
      signText: hasShield ? chosen.signText || '' : null,
    };
  }

  // ---- TTS text -------------------------------------------------------

  function tiShieldCode(it) {
    const t = String(it.signText || '').trim();
    switch (Number(it.signType)) {
      case TI_SIGN.NATIONAL:
        return /^CB$/i.test(t) ? CT('ti.ringRoad') : `DN${t}`;
      case TI_SIGN.COUNTY:
        return `DJ${t}`;
      case TI_SIGN.COMMUNAL:
        return `DC${t}`;
      default:
        return t; // A1, E60, DEx12 already carry their prefix
    }
  }

  // Regex for a (possibly customized) chip template: `{v}` = a number.
  function tiChipRe(w) {
    const parts = String(w.chip).split('{v}').map((p) => p.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(parts.join('\\s*([\\d.,]+)\\s*').replace(/\s+/g, '\\s*'), 'i');
  }

  // Built-in pattern (default texts, also older chips) or the current one.
  function tiWarningMatch(w, text) {
    return w.re.exec(text) || tiChipRe(w).exec(text);
  }

  function tiIsWarningText(text) {
    return TI_WARNINGS.some((w) => !!tiWarningMatch(w, text));
  }

  function tiWarningsTts(items) {
    const out = [];
    for (const it of items) {
      if (it.type !== 'FREE_TEXT') continue;
      for (const w of TI_WARNINGS) {
        const m = tiWarningMatch(w, it.text || '');
        if (!m) continue;
        out.push(w.tts.replace('{v}', m[1] ? m[1].replace(',', '.') : ''));
      }
    }
    return out;
  }

  function tiMainTts(items) {
    const parts = [];
    for (const it of items) {
      if (it.type === 'ROAD_SHIELD') {
        const code = tiShieldCode(it);
        const dir = String(it.direction || '').trim();
        if (!dir || code.toLowerCase().includes(dir.toLowerCase())) parts.push(code);
        else parts.push(`${code} - ${dir}`);
      } else {
        const t = String(it.text || '').trim();
        if (t && !tiIsWarningText(t)) parts.push(t);
      }
    }
    return parts.join(', ');
  }

  // Secondary area, in chip order: the first shield with its name, at
  // most 2 more shields (number only), free texts where they are. Names
  // already said in the main part are left out; "»" and warnings are not
  // read here.
  function tiTowardsTts(items, mainText) {
    const said = String(mainText || '').toLowerCase();
    const parts = [];
    const add = (s) => {
      const v = String(s || '').trim();
      if (!v) return;
      if (said.includes(v.toLowerCase())) return;
      if (parts.some((p) => p.toLowerCase() === v.toLowerCase())) return;
      parts.push(v);
    };
    let shields = 0;
    for (const it of items) {
      if (it.type === 'ROAD_SHIELD') {
        const code = tiShieldCode(it);
        const dir = String(it.direction || '').trim();
        if (shields === 0) {
          const d = dir && !said.includes(dir.toLowerCase()) && !code.toLowerCase().includes(dir.toLowerCase()) ? dir : '';
          add(d ? `${code} ${d}` : code);
        } else if (shields <= 2) {
          add(code);
        }
        shields++;
        continue;
      }
      const t = String(it.text || '').replace(/»/g, ' ').trim();
      if (!t || tiIsWarningText(t)) continue;
      t.split(/\s*[·/,]\s*/).forEach(add);
    }
    return parts.join(', ');
  }

  function tiBuildTts(visual, towards) {
    const main = tiMainTts(visual);
    const sec = tiTowardsTts(towards, main);
    let tts = main;
    if (sec) tts = tts ? `${tts} » ${sec}` : sec;
    const warn = tiWarningsTts([...visual, ...towards]);
    if (warn.length) tts = `${tts} ${warn.join(' ')}`.trim();
    return tts;
  }

  // ---- Text fields: insert at the cursor ------------------------------

  // The field currently focused inside the window: a chip input (free text
  // or a shield's direction) or the TTS textarea (inside wz-textarea's
  // shadow DOM). Our buttons keep the focus (mousedown preventDefault).
  function tiActiveField(ctx) {
    let el = document.activeElement;
    if (!el || !ctx.panel.contains(el)) return null;
    if (el.tagName === 'WZ-TEXTAREA' && el.shadowRoot) {
      const ta = el.shadowRoot.activeElement || el.shadowRoot.querySelector('textarea');
      return ta ? { kind: 'tts', el: ta } : null;
    }
    if (el.tagName === 'INPUT' && el.type !== 'checkbox') return { kind: 'input', el };
    return null;
  }

  function tiSpaced(value, start, end, text) {
    const before = value.slice(0, start);
    const after = value.slice(end);
    let ins = text;
    if (/^[»·]$/.test(text)) {
      if (before && !/\s$/.test(before)) ins = ` ${ins}`;
      if (!/^\s/.test(after)) ins = `${ins} `;
    }
    return { value: before + ins + after, caret: before.length + ins.length };
  }

  function tiInsertAtCursor(ctx, text, anchorEl) {
    const f = tiActiveField(ctx);
    if (!f) {
      phShowToast(L('Click întâi în câmpul de text unde vrei să inserezi (o casetă din Instrucțiuni vizuale / Înspre, sau TTS).', 'First click in the text field where you want to insert (a box in Visual instructions / Towards, or TTS).'), true, anchorEl && anchorEl.getBoundingClientRect());
      return false;
    }
    const el = f.el;
    const start = el.selectionStart != null ? el.selectionStart : el.value.length;
    const end = el.selectionEnd != null ? el.selectionEnd : start;
    const r = tiSpaced(el.value, start, end, text);
    if (f.kind === 'tts') {
      ctx.dispatch({ type: 'SET_TTS', tts: r.value });
    } else {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, r.value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    setTimeout(() => {
      try {
        el.focus();
        el.setSelectionRange(r.caret, r.caret);
      } catch (e) {
        // ignore
      }
    }, 30);
    return true;
  }

  // ---- Actions --------------------------------------------------------

  function tiHasContent(items) {
    return items.some((it) => (it.type === 'ROAD_SHIELD' ? true : String(it.text || '').trim() !== ''));
  }

  function tiFillDefault(anchorEl) {
    const ctx = tiCtx();
    if (!ctx) return;
    const target = tiTargetStreet(ctx);
    if (!target) {
      phShowToast(L('Nu am găsit strada segmentului spre care se face virajul.', 'Could not find the street of the segment the turn goes to.'), true, anchorEl.getBoundingClientRect());
      return;
    }
    const visual = target.signType
      ? [tiShieldItem(target.signType, target.signText, target.local)]
      : [tiTextItem(target.name || target.local)];
    const towards = [tiTextItem('»')];
    const apply = () => {
      const c = tiCtx();
      if (!c) return;
      c.setVisual(visual);
      c.setTowards(towards);
      c.dispatch({ type: 'SET_TTS', tts: tiBuildTts(visual, towards) });
    };
    const hasData = tiHasContent(ctx.visual) || tiHasContent(ctx.towards) || String(ctx.state.tts || '').trim() !== '';
    if (!hasData) {
      apply();
      return;
    }
    tiConfirm(
      L('Înlocuiești instrucțiunile?', 'Replace the instructions?'),
      L(`Instrucțiunile vizuale, „Înspre” și TTS vor fi înlocuite cu: ${target.signType ? `[${tiShieldCode({ signType: target.signType, signText: target.signText })}] ` : ''}${target.local || target.name} » (TTS: „${tiBuildTts(visual, towards)}”). Nimic nu se aplică pe hartă până nu apeși „Aplică”.`, `Visual instructions, "Towards" and TTS will be replaced with: ${target.signType ? `[${tiShieldCode({ signType: target.signType, signText: target.signText })}] ` : ''}${target.local || target.name} » (TTS: "${tiBuildTts(visual, towards)}"). Nothing changes on the map until you press "Apply".`),
      L('Înlocuiește', 'Replace'),
      apply
    );
  }

  function tiInsertLocalName(anchorEl) {
    const ctx = tiCtx();
    if (!ctx) return;
    const target = tiTargetStreet(ctx);
    const local = target && (target.local || target.name);
    if (!local) {
      phShowToast(L('Segmentul spre care se face virajul nu are nume.', 'The segment the turn goes to has no name.'), true, anchorEl.getBoundingClientRect());
      return;
    }
    if (tiActiveField(ctx)) {
      tiInsertAtCursor(ctx, local, anchorEl);
      return;
    }
    // No cursor: add it as a new text box in "Înspre".
    ctx.setTowards([...ctx.towards, tiTextItem(local)]);
  }

  // TTS after a change of the chips: rebuilt when it was empty or still the
  // automatic text of the old chips (not edited by hand); otherwise
  // `manual(tts)` patches it (or it stays as typed).
  function tiSyncTts(ctx, oldVisual, oldTowards, newVisual, newTowards, manual) {
    const cur = String(ctx.state.tts || '').trim();
    if (!cur || cur === tiBuildTts(oldVisual, oldTowards)) {
      ctx.dispatch({ type: 'SET_TTS', tts: tiBuildTts(newVisual, newTowards) });
      return;
    }
    if (!manual) return;
    const next = manual(cur);
    if (next && next !== cur) ctx.dispatch({ type: 'SET_TTS', tts: next });
  }

  // Hand-edited TTS + new shield in "Înspre": "… » DN1", or "…, DN1" when
  // there is already a "»"; kept before a "... Atenție!" warning.
  function tiTtsWithTowardsPart(cur, part) {
    if (!part || cur.toLowerCase().includes(part.toLowerCase())) return cur;
    // Earliest warning phrase (text before `{v}` of any warning TTS).
    const k = TI_WARNINGS.map((w) => cur.indexOf(String(w.tts).split('{v}')[0].trim()))
      .concat([cur.indexOf('... Atenție')])
      .filter((i) => i >= 0)
      .reduce((a, b) => Math.min(a, b), -1 >>> 0);
    if (k === -1 >>> 0) {
      const head0 = cur.trim();
      if (!head0) return part;
      return head0.includes('»') ? `${head0}, ${part}` : `${head0} » ${part}`;
    }
    const head = (k >= 0 ? cur.slice(0, k) : cur).trim();
    const tail = k >= 0 ? ` ${cur.slice(k).trim()}` : '';
    if (!head) return `${part}${tail}`;
    return `${head.includes('»') ? `${head}, ${part}` : `${head} » ${part}`}${tail}`;
  }

  function tiAddShield(signType, signText, direction, where) {
    const ctx = tiCtx();
    if (!ctx) return;
    const item = tiShieldItem(signType, signText, direction);
    const oldV = ctx.visual;
    const oldT = ctx.towards;
    const newV = where === 'visual' ? [...oldV, item] : oldV;
    const newT = where === 'visual' ? oldT : [...oldT, item];
    if (where === 'visual') ctx.setVisual(newV);
    else ctx.setTowards(newT);
    const part = `${tiShieldCode(item)}${direction ? ` ${direction}` : ''}`;
    tiSyncTts(ctx, oldV, oldT, newV, newT, where === 'visual' ? null : (cur) => tiTtsWithTowardsPart(cur, part));
  }

  // If "Înspre" already has something (even just "»"), asks: add after it,
  // or replace it with the warning.
  function tiAddWarning(w, value) {
    const ctx = tiCtx();
    if (!ctx) return;
    const chip = w.chip.replace('{v}', value || '');
    const phrase = w.tts.replace('{v}', value || '');
    const apply = (replace) => {
      const c = tiCtx();
      if (!c) return;
      const oldT = c.towards;
      const newT = replace ? [tiTextItem(chip)] : [...oldT, tiTextItem(chip)];
      c.setTowards(newT);
      tiSyncTts(c, c.visual, oldT, c.visual, newT, (cur) => (cur.includes(phrase) ? cur : `${cur} ${phrase}`));
    };
    if (!tiHasContent(ctx.towards)) {
      apply(false);
      return;
    }
    const now = ctx.towards
      .map((it) => (it.type === 'ROAD_SHIELD' ? `[${tiShieldCode(it)}${it.direction ? ` ${it.direction}` : ''}]` : it.text))
      .join(' ');
    tiConfirm(
      L('„Înspre” are deja conținut', '"Towards" already has content'),
      L(`Acum în „Înspre”: ${now}\n\nAvertizarea „${chip}” înlocuiește tot ce e acolo sau se adaugă după?`, `Now in "Towards": ${now}\n\nShould the warning "${chip}" replace everything there or be added after it?`),
      L('Adaugă după', 'Add after'),
      () => apply(false),
      { text: L('Înlocuiește', 'Replace'), onClick: () => apply(true) }
    );
  }

  function tiTtsAction(kind, anchorEl) {
    const ctx = tiCtx();
    if (!ctx) return;
    if (kind === 'clear') {
      ctx.dispatch({ type: 'SET_TTS', tts: '' });
      return;
    }
    if (kind === 'all') {
      ctx.dispatch({ type: 'SET_TTS', tts: tiBuildTts(ctx.visual, ctx.towards) });
      return;
    }
    const main = tiMainTts(ctx.visual);
    let text;
    if (kind === 'main') text = main;
    else {
      const sec = tiTowardsTts(ctx.towards, main);
      text = sec ? `» ${sec}` : '';
    }
    if (!text) {
      phShowToast(kind === 'main' ? L('Zona principală e goală.', 'The main area is empty.') : L('Nimic de transcris din „Înspre”.', 'Nothing to transcribe from "Towards".'), true, anchorEl.getBoundingClientRect());
      return;
    }
    const f = tiActiveField(ctx);
    if (f && f.kind === 'tts') {
      tiInsertAtCursor(ctx, text, anchorEl);
      return;
    }
    const cur = String(ctx.state.tts || '').trim();
    ctx.dispatch({ type: 'SET_TTS', tts: cur ? `${cur} ${text}` : text });
  }

  // ---- Voice simulation -----------------------------------------------

  function tiFindTtsService(panel) {
    const btn = panel.querySelector('.w-icon-voice');
    let f = tiFiberOf(btn || panel);
    for (let i = 0; f && i < 25; i++, f = f.return) {
      for (let h = f.memoizedState, j = 0; h && j < 40; h = h.next, j++) {
        const v = h.memoizedState;
        if (v && typeof v === 'object') {
          if (typeof v.sayTextInLocale === 'function') return v;
          for (const k of Object.keys(v).slice(0, 20)) {
            const x = v[k];
            if (x && typeof x === 'object' && typeof x.sayTextInLocale === 'function') return x;
          }
        }
      }
    }
    return null;
  }

  function tiBearing(a, b) {
    const k = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
    return (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) * 180) / Math.PI;
  }

  // Angle of a turn (degrees, + = right) between the last piece of `from`
  // and the first piece of `to`, in the travel directions.
  function tiTurnAngle(from, fromFwd, to, toFwd) {
    const fc = from.geometry.coordinates;
    const tc = to.geometry.coordinates;
    // Travel direction: forward = A->B = coordinate order.
    const f1 = fromFwd ? fc[fc.length - 2] : fc[1];
    const f2 = fromFwd ? fc[fc.length - 1] : fc[0];
    const t1 = toFwd ? tc[0] : tc[tc.length - 1];
    const t2 = toFwd ? tc[1] : tc[tc.length - 2];
    let a = tiBearing(t1, t2) - tiBearing(f1, f2);
    while (a > 180) a -= 360;
    while (a <= -180) a += 360;
    return a;
  }

  // Default Waze prompt (opcode null) - the rules JAI (Junction Angle Info)
  // shows (v0.45.4, Paul: "fie e implicit Waze caz în care [...]
  // determinăm așa cum determină JAI"):
  // - roundabout segment -> roundabout; same segment -> U-turn;
  // - |angle| > 45.04° -> turn left / right (>= 170° U-turn);
  // - within ±45.04°: the only allowed branch there -> continue; else the
  //   "best continuation" (the only branch with the incoming street name)
  //   continues, the other branches get keep - or exit when they lead to a
  //   ramp from a non-ramp - on the side they lie (rightmost = right).
  // Returns { op, angle, why }.
  const TI_KEEP_ZONE_DEG = 45.04;
  const TI_RAMP = 4;
  function tiDefaultOp(ctx) {
    const ids = tiTurnIds(ctx);
    if (!ids) return { op: 'CONTINUE', why: '' };
    const seg = (id) => {
      try {
        return sdk.DataModel.Segments.getById({ segmentId: id });
      } catch (e) {
        return null;
      }
    };
    const name = (s) => {
      try {
        const st = s && s.primaryStreetId != null ? sdk.DataModel.Streets.getById({ streetId: s.primaryStreetId }) : null;
        return (st && st.name) || '';
      } catch (e) {
        return '';
      }
    };
    const from = seg(ids.fromSegId);
    const to = seg(ids.toSegId);
    if (!from || !to) return { op: 'CONTINUE', why: '' };
    if (ids.fromSegId === ids.toSegId) return { op: 'UTURN', why: L('întoarcere pe același segment', 'back onto the same segment') };
    if (from.junctionId || to.junctionId) return { op: 'ROUNDABOUT', why: L('sens giratoriu', 'roundabout') };
    const a = tiTurnAngle(from, ids.fromFwd, to, ids.toFwd);
    const deg = `${Math.abs(a).toFixed(1)}°`;
    if (Math.abs(a) > TI_KEEP_ZONE_DEG) {
      if (Math.abs(a) >= 170) return { op: 'UTURN', angle: a, why: deg };
      return { op: a > 0 ? 'TURN_RIGHT' : 'TURN_LEFT', angle: a, why: L(`${deg}, peste 45°`, `${deg}, over 45°`) };
    }
    // Other allowed branches from the same approach inside the keep zone.
    const nodeId = ids.fromFwd ? from.toNodeId : from.fromNodeId;
    let turns = [];
    try {
      turns = sdk.DataModel.Turns.getTurnsThroughNode({ nodeId });
    } catch (e) {
      turns = [];
    }
    const others = turns
      .filter((t) => t.fromSegmentId === from.id && t.fromSegmentFwd === ids.fromFwd && t.isAllowed && t.toSegmentId !== to.id && t.toSegmentId !== from.id)
      .map((t) => {
        const s = seg(t.toSegmentId);
        return s ? { s, a: tiTurnAngle(from, ids.fromFwd, s, t.toSegmentFwd) } : null;
      })
      .filter((o) => o && Math.abs(o.a) <= TI_KEEP_ZONE_DEG);
    if (!others.length) return { op: 'CONTINUE', angle: a, why: L(`${deg}, singura ramificație sub 45°`, `${deg}, the only branch under 45°`) };
    const fromName = name(from);
    const bc = fromName ? [to, ...others.map((o) => o.s)].filter((s) => name(s) === fromName) : [];
    if (bc.length === 1 && bc[0] === to) return { op: 'CONTINUE', angle: a, why: L(`${deg}, continuarea firească (același nume)`, `${deg}, best continuation (same name)`) };
    const right = others.every((o) => a > o.a);
    const exit = to.roadType === TI_RAMP && from.roadType !== TI_RAMP;
    return {
      op: `${exit ? 'EXIT' : 'KEEP'}_${right ? 'RIGHT' : 'LEFT'}`,
      angle: a,
      why: exit ? L(`${deg}, spre rampă, ramificație ${right ? 'dreapta' : 'stânga'}`, `${deg}, to a ramp, ${right ? 'right' : 'left'} branch`) : L(`${deg}, ramificație ${right ? 'dreapta' : 'stânga'}`, `${deg}, ${right ? 'right' : 'left'} branch`),
    };
  }

  // Readable name of a prompt type (for the toast).
  function tiOpLabel(op) {
    const d = CUSTOM_TEXT_DEFS.find((x) => x.key === `voice.${op}`);
    return d ? d.label : op;
  }

  function tiSimulate(anchorEl) {
    const ctx = tiCtx();
    if (!ctx) return;
    let tts = String(ctx.state.tts || '').trim();
    if (!tts) tts = tiBuildTts(ctx.visual, ctx.towards);
    if (!tts) {
      phShowToast(L('TTS e gol și nu am ce construi din instrucțiuni.', 'TTS is empty and there is nothing to build it from.'), true, anchorEl.getBoundingClientRect());
      return;
    }
    const op = ctx.state.opcode;
    if (op === 'NONE') {
      phShowToast(L('Prompt voce „Fără”: Waze nu anunță acest viraj.', 'Voice prompt "None": Waze does not announce this turn.'), true, anchorEl.getBoundingClientRect());
      return;
    }
    // Forced in "Prompt voce", else Waze's default (JAI rules).
    const def = op ? null : tiDefaultOp(ctx);
    const useOp = op || def.op;
    const phrase = tiVoice(useOp);
    const text = `${CT('voice.distance')} ${phrase} ${tts}`;
    const kind = op
      ? L(`Prompt voce: ${tiOpLabel(useOp)} (setat)`, `Voice prompt: ${tiOpLabel(useOp)} (set)`)
      : L(`Implicit Waze → ${tiOpLabel(useOp)}${def.why ? ` (${def.why})` : ''}`, `Waze default → ${tiOpLabel(useOp)}${def.why ? ` (${def.why})` : ''}`);
    const svc = tiFindTtsService(ctx.panel);
    if (!svc) {
      phShowToast(L('Nu am găsit serviciul de voce al WME.', 'Could not find the WME voice service.'), true, anchorEl.getBoundingClientRect());
      return;
    }
    const sel = ctx.panel.querySelector('wz-select[class*="localeSelector"]');
    const locale = (sel && sel.value) || 'ro-RO';
    try {
      if (!ctx.lonlat) throw new Error(L('lipsește poziția virajului', 'turn position is missing'));
      svc.sayTextInLocale(text, ctx.lonlat, locale);
      phShowToast(`🔊 ${kind} · „${text}”`, false, anchorEl.getBoundingClientRect());
    } catch (e) {
      phShowToast(L(`Simularea vocală a eșuat: ${e.message}`, `Voice simulation failed: ${e.message}`), true, anchorEl.getBoundingClientRect());
    }
  }

  // ---- Shields: typed codes + the ones seen on the map -----------------

  // "A2", "DN1A", "E60", "DEx12", "DJ601", "DC43", "CB" -> { signType, signText }
  function tiParseShieldCode(code) {
    const c = String(code || '').replace(/\s+/g, '').toUpperCase();
    let m;
    if (c === 'CB' || c === 'DNCB') return { signType: TI_SIGN.NATIONAL, signText: 'CB' };
    if ((m = /^A(\d{1,3})$/.exec(c))) return { signType: TI_SIGN.MOTORWAY, signText: `A${m[1]}` };
    if ((m = /^E(\d{1,3})$/.exec(c))) return { signType: TI_SIGN.EUROPEAN, signText: `E${m[1]}` };
    if ((m = /^DEX(\d{1,3})$/.exec(c))) return { signType: TI_SIGN.EXPRESS, signText: `DEx${m[1]}` };
    if ((m = /^DN(\w{1,5})$/.exec(c))) return { signType: TI_SIGN.NATIONAL, signText: m[1] };
    if ((m = /^DJ(\w{1,4})$/.exec(c))) return { signType: TI_SIGN.COUNTY, signText: m[1] };
    if ((m = /^DC(\w{1,4})$/.exec(c))) return { signType: TI_SIGN.COMMUNAL, signText: m[1] };
    return null;
  }

  function tiLoadShields() {
    try {
      const v = JSON.parse(localStorage.getItem(TI_LS_SHIELDS) || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch (e) {
      return {};
    }
  }

  function tiSaveShields(map) {
    try {
      const entries = Object.entries(map).sort((a, b) => (b[1].last || 0) - (a[1].last || 0)).slice(0, TI_SHIELDS_MAX);
      localStorage.setItem(TI_LS_SHIELDS, JSON.stringify(Object.fromEntries(entries)));
    } catch (e) {
      // ignore
    }
  }

  function tiStateIdOfStreet(st) {
    try {
      const city = st && st.cityId ? sdk.DataModel.Cities.getById({ cityId: st.cityId }) : null;
      return city && city.stateId != null ? city.stateId : null;
    } catch (e) {
      return null;
    }
  }

  // Remembers the shields of the streets loaded on the map (per county),
  // so the picker can offer them later without helper segments.
  function tiScanShields(force) {
    const now = Date.now();
    if (!force && now - tiState.lastScan < TI_SCAN_MS) return;
    tiState.lastScan = now;
    let streets;
    try {
      streets = sdk.DataModel.Streets.getAll();
    } catch (e) {
      return;
    }
    const valid = new Set(Object.values(TI_SIGN));
    const map = tiLoadShields();
    let changed = false;
    for (const st of streets) {
      if (!st.signType || !valid.has(Number(st.signType))) continue;
      const text = String(st.signText || '').trim();
      if (!text) continue;
      const key = `${st.signType}|${text}`;
      const e = map[key] || { t: Number(st.signType), x: text, states: [] };
      const sid = tiStateIdOfStreet(st);
      if (sid != null && !e.states.includes(sid)) e.states.push(sid);
      if (!map[key] || now - (e.last || 0) > 60000) {
        e.last = now;
        changed = true;
      }
      map[key] = e;
    }
    if (changed) tiSaveShields(map);
  }

  function tiCurrentStateId(ctx) {
    const ids = tiTurnIds(ctx);
    try {
      const seg = ids && sdk.DataModel.Segments.getById({ segmentId: ids.toSegId });
      const st = seg && sdk.DataModel.Streets.getById({ streetId: seg.primaryStreetId });
      return tiStateIdOfStreet(st);
    } catch (e) {
      return null;
    }
  }

  const TI_SIGN_ORDER = [TI_SIGN.MOTORWAY, TI_SIGN.EXPRESS, TI_SIGN.NATIONAL, TI_SIGN.EUROPEAN, TI_SIGN.COUNTY, TI_SIGN.COMMUNAL];

  function tiShieldList(ctx) {
    const map = tiLoadShields();
    const sid = tiCurrentStateId(ctx);
    const minor = new Set([TI_SIGN.COUNTY, TI_SIGN.COMMUNAL]);
    const all = Object.values(map).filter((e) => tiState.showMinorShields || !minor.has(e.t));
    const local = sid == null ? all : all.filter((e) => e.states && e.states.includes(sid));
    const list = local.length ? local : all;
    const num = (s) => {
      const m = /\d+/.exec(s);
      return m ? Number(m[0]) : 0;
    };
    list.sort((a, b) => TI_SIGN_ORDER.indexOf(a.t) - TI_SIGN_ORDER.indexOf(b.t) || num(a.x) - num(b.x) || a.x.localeCompare(b.x));
    return { list, inCounty: sid != null && local.length > 0 };
  }

  function tiBadge(signType, signText) {
    const b = document.createElement('span');
    b.textContent = tiShieldCode({ signType, signText }).replace(CT('ti.ringRoad'), 'CB');
    if (signType === TI_SIGN.NATIONAL || signType === TI_SIGN.COUNTY || signType === TI_SIGN.COMMUNAL) b.textContent = String(signText).trim();
    b.style.cssText = `display:inline-block; min-width:22px; text-align:center; padding:0 4px; border-radius:4px; font:700 11px/16px Arial, sans-serif; ${TI_SIGN_STYLE[signType] || ''}`;
    return b;
  }

  // ---- Small UI pieces ------------------------------------------------

  function tiBtn(text, title, onClick, extraCss) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.title = title;
    b.style.cssText = `font:600 12px/1 Rubik, Arial, sans-serif; padding:4px 7px; border-radius:4px; cursor:pointer; border:1px solid var(--separator_default, #888); background:var(--background_variant, #f2f4f7); color:var(--content_default, #202124); white-space:nowrap; ${extraCss || ''}`;
    // Keep the focus (and the cursor) in the field being edited.
    b.addEventListener('mousedown', (ev) => ev.preventDefault());
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      try {
        onClick(b, ev);
      } catch (e) {
        phShowToast(L(`Eroare: ${e.message}`, `Error: ${e.message}`), true, b.getBoundingClientRect());
      }
    });
    return b;
  }

  function tiClosePop() {
    const p = document.getElementById(TI_POP_ID);
    if (p) p.remove();
    document.removeEventListener('mousedown', tiPopOutside, true);
    document.removeEventListener('keydown', tiPopKey, true);
  }

  function tiPopOutside(ev) {
    const p = document.getElementById(TI_POP_ID);
    if (p && !p.contains(ev.target) && !(ev.target.closest && ev.target.closest(`.${TI_BAR_CLASS}`))) tiClosePop();
  }

  function tiPopKey(ev) {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      tiClosePop();
    }
  }

  function tiOpenPop(anchorEl, build) {
    const wasSame = document.getElementById(TI_POP_ID) && document.getElementById(TI_POP_ID).dataset.anchor === anchorEl.dataset.tiKey;
    tiClosePop();
    if (wasSame) return; // second click on the same button closes it
    const t = currentTheme();
    const pop = document.createElement('div');
    pop.id = TI_POP_ID;
    pop.dataset.anchor = anchorEl.dataset.tiKey || '';
    pop.style.cssText = `position:fixed; z-index:100002; background:${t.menuBg}; color:${t.menuText}; border:1px solid ${t.menuBorder}; border-radius:8px; box-shadow:0 8px 24px rgba(0,0,0,0.45); padding:10px; font:12px/1.4 Rubik, Arial, sans-serif; width:300px; max-height:70vh; overflow:auto; box-sizing:border-box;`;
    build(pop);
    document.body.appendChild(pop);
    const r = anchorEl.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    const left = Math.min(window.innerWidth - pr.width - 8, Math.max(8, r.left));
    let top = r.bottom + 6;
    if (top + pr.height > window.innerHeight - 8) top = Math.max(8, r.top - pr.height - 6);
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
    setTimeout(() => {
      document.addEventListener('mousedown', tiPopOutside, true);
      document.addEventListener('keydown', tiPopKey, true);
    }, 0);
  }

  // `extra` = optional { text, onClick }: a second choice next to OK.
  function tiConfirm(title, message, okText, onOk, extra) {
    const old = document.getElementById(TI_CONFIRM_ID);
    if (old) old.remove();
    const t = currentTheme();
    const overlay = document.createElement('div');
    overlay.id = TI_CONFIRM_ID;
    overlay.style.cssText =
      'position:fixed; inset:0; z-index:100003; background:rgba(0,0,0,0.45); display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
    const box = document.createElement('div');
    box.style.cssText = `background:${t.menuBg}; color:${t.menuText}; border:1px solid ${t.menuBorder}; border-radius:8px; box-shadow:0 8px 28px rgba(0,0,0,0.45); width:440px; max-width:100%; padding:16px; box-sizing:border-box; font:13px/1.45 Rubik, Arial, sans-serif;`;
    const h = document.createElement('div');
    h.style.cssText = 'font-weight:600; font-size:14px; margin-bottom:8px;';
    h.textContent = title;
    const m = document.createElement('div');
    m.style.cssText = 'margin-bottom:14px; white-space:pre-wrap;';
    m.textContent = message;
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex; justify-content:flex-end; gap:8px;';
    const close = () => {
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        close();
      }
    };
    const cancel = document.createElement('wz-button');
    cancel.setAttribute('color', 'secondary');
    cancel.setAttribute('size', 'sm');
    cancel.textContent = L('Anulează', 'Cancel');
    cancel.addEventListener('click', close);
    const ok = document.createElement('wz-button');
    ok.setAttribute('size', 'sm');
    ok.textContent = okText;
    ok.addEventListener('click', () => {
      close();
      onOk();
    });
    actions.appendChild(cancel);
    if (extra) {
      const alt = document.createElement('wz-button');
      alt.setAttribute('color', 'secondary');
      alt.setAttribute('size', 'sm');
      alt.textContent = extra.text;
      alt.addEventListener('click', () => {
        close();
        extra.onClick();
      });
      actions.appendChild(alt);
    }
    actions.appendChild(ok);
    box.appendChild(h);
    box.appendChild(m);
    box.appendChild(actions);
    overlay.appendChild(box);
    overlay.addEventListener('mousedown', (ev) => {
      if (ev.target === overlay) close();
    });
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKey, true);
  }

  function tiBuildWarningsPop(pop) {
    const title = document.createElement('div');
    title.textContent = L('Avertizare în „Înspre” + TTS', 'Warning in "Towards" + TTS');
    title.style.cssText = 'font-weight:600; margin-bottom:8px;';
    pop.appendChild(title);
    for (const w of TI_WARNINGS) {
      const row = document.createElement('div');
      row.style.cssText = 'margin-bottom:10px;';
      const lab = document.createElement('div');
      lab.textContent = w.label;
      lab.style.cssText = 'margin-bottom:4px; opacity:0.85;';
      row.appendChild(lab);
      const btns = document.createElement('div');
      btns.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px; align-items:center;';
      const add = (v) => {
        tiAddWarning(w, v);
        tiClosePop();
      };
      if (!w.values) {
        btns.appendChild(tiBtn(w.chip, `TTS: ${w.tts}`, () => add('')));
      } else {
        for (const v of w.values) btns.appendChild(tiBtn(`${v} ${w.unit}`, `${w.chip.replace('{v}', v)}\nTTS: ${w.tts.replace('{v}', v)}`, () => add(v)));
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.placeholder = L('altă', 'other');
        inp.style.cssText = 'width:52px; font:12px Arial; padding:3px 4px; border-radius:4px; border:1px solid var(--separator_default, #888); background:transparent; color:inherit;';
        inp.addEventListener('keydown', (ev) => {
          ev.stopPropagation();
          if (ev.key === 'Enter' && inp.value.trim()) add(inp.value.trim().replace(',', '.'));
        });
        btns.appendChild(inp);
        btns.appendChild(tiBtn('OK', L('Adaugă cu valoarea tastată', 'Add with the typed value'), () => {
          if (inp.value.trim()) add(inp.value.trim().replace(',', '.'));
        }));
      }
      row.appendChild(btns);
      pop.appendChild(row);
    }
  }

  function tiBuildShieldsPop(pop) {
    const ctx = tiCtx();
    if (!ctx) return;
    tiScanShields(true);
    const title = document.createElement('div');
    title.textContent = L('Adaugă insignă', 'Add shield');
    title.style.cssText = 'font-weight:600; margin-bottom:6px;';
    pop.appendChild(title);

    const where = document.createElement('div');
    where.style.cssText = 'display:flex; gap:10px; margin-bottom:8px;';
    for (const [val, text] of [
      ['visual', L('Principal', 'Main')],
      ['towards', L('Înspre', 'Towards')],
    ]) {
      const l = document.createElement('label');
      l.style.cssText = 'display:flex; gap:4px; align-items:center; cursor:pointer;';
      const r = document.createElement('input');
      r.type = 'radio';
      r.name = 'ro-ti-where';
      r.checked = tiState.shieldTarget === val;
      r.addEventListener('change', () => {
        tiState.shieldTarget = val;
      });
      l.appendChild(r);
      l.appendChild(document.createTextNode(text));
      where.appendChild(l);
    }
    pop.appendChild(where);

    // Typed code + optional name.
    const form = document.createElement('div');
    form.style.cssText = 'display:flex; gap:4px; margin-bottom:4px;';
    const inCss = 'font:12px Arial; padding:4px; border-radius:4px; border:1px solid var(--separator_default, #888); background:transparent; color:inherit; min-width:0;';
    const code = document.createElement('input');
    code.placeholder = 'A2, DN1A, E60, DEx12, CB…';
    code.style.cssText = `${inCss} width:110px;`;
    const dir = document.createElement('input');
    dir.placeholder = L('localitate (opțional)', 'locality (optional)');
    dir.style.cssText = `${inCss} flex:1;`;
    const hint = document.createElement('div');
    hint.style.cssText = 'font-size:11px; opacity:0.75; margin-bottom:8px; min-height:14px;';
    const preview = () => {
      const p = tiParseShieldCode(code.value);
      hint.textContent = '';
      if (!code.value.trim()) {
        hint.textContent = L('A = autostradă, E = european, DEx = drum expres, DN / DJ / DC, CB = Centura București', 'A = motorway, E = European, DEx = expressway, DN / DJ / DC, CB = Centura București (Bucharest ring road)');
        return;
      }
      if (!p) {
        hint.textContent = L('Cod necunoscut', 'Unknown code');
        return;
      }
      hint.appendChild(tiBadge(p.signType, p.signText));
      hint.appendChild(document.createTextNode(`  TTS: ${tiShieldCode(p)}`));
    };
    const submit = () => {
      const p = tiParseShieldCode(code.value);
      if (!p) {
        phShowToast(L('Cod de insignă necunoscut (ex. A2, DN1A, E60, DEx12, DJ601, DC43, CB).', 'Unknown shield code (e.g. A2, DN1A, E60, DEx12, DJ601, DC43, CB).'), true, code.getBoundingClientRect());
        return;
      }
      tiAddShield(p.signType, p.signText, dir.value.trim(), tiState.shieldTarget);
      tiClosePop();
    };
    [code, dir].forEach((el) => {
      el.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter') submit();
      });
      el.addEventListener('input', preview);
    });
    form.appendChild(code);
    form.appendChild(dir);
    form.appendChild(tiBtn(L('Adaugă', 'Add'), L('Adaugă insigna tastată', 'Add the typed shield'), submit));
    pop.appendChild(form);
    pop.appendChild(hint);
    preview();

    // Shields seen on the map.
    const { list, inCounty } = tiShieldList(ctx);
    const sub = document.createElement('div');
    sub.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin:4px 0;';
    const st = document.createElement('span');
    st.textContent = inCounty ? L('Văzute în acest județ:', 'Seen in this county:') : L('Văzute pe hartă:', 'Seen on the map:');
    st.style.cssText = 'font-weight:600;';
    const minorL = document.createElement('label');
    minorL.style.cssText = 'display:flex; gap:4px; align-items:center; cursor:pointer; font-size:11px;';
    const minor = document.createElement('input');
    minor.type = 'checkbox';
    minor.checked = tiState.showMinorShields;
    minor.addEventListener('change', () => {
      tiState.showMinorShields = minor.checked;
      tiClosePop();
      tiOpenPop(document.querySelector(`.${TI_BAR_CLASS} [data-ti-key="shields"]`) || pop, tiBuildShieldsPop);
    });
    minorL.appendChild(minor);
    minorL.appendChild(document.createTextNode(L('și DJ / DC', 'also DJ / DC')));
    sub.appendChild(st);
    sub.appendChild(minorL);
    pop.appendChild(sub);
    const grid = document.createElement('div');
    grid.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px;';
    if (!list.length) {
      const e = document.createElement('div');
      e.style.cssText = 'opacity:0.75; font-size:11px;';
      e.textContent = L('Încă nimic - insignele se rețin automat din drumurile încărcate pe hartă cât editezi.', 'Nothing yet - shields are remembered automatically from the roads loaded on the map while you edit.');
      grid.appendChild(e);
    }
    for (const e of list) {
      const b = tiBtn('', L(`Adaugă ${tiShieldCode({ signType: e.t, signText: e.x })} (cu numele din câmpul „localitate”, dacă e completat)`, `Add ${tiShieldCode({ signType: e.t, signText: e.x })} (with the name from the "locality" field, if filled in)`), () => {
        tiAddShield(e.t, e.x, dir.value.trim(), tiState.shieldTarget);
        tiClosePop();
      }, 'padding:2px; background:transparent; border-color:transparent;');
      b.appendChild(tiBadge(e.t, e.x));
      grid.appendChild(b);
    }
    pop.appendChild(grid);
    setTimeout(() => code.focus(), 0);
  }

  // ---- Injection ------------------------------------------------------

  function tiInject() {
    const panel = tiPanel();
    if (!panel) {
      tiClosePop();
      return;
    }
    const cp = panel.querySelector('.copy-paste-container');
    if (cp && !panel.querySelector(`.${TI_BAR_CLASS}`)) {
      const bar = document.createElement('div');
      bar.className = TI_BAR_CLASS;
      bar.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px; padding:4px 16px 0 16px;';
      bar.appendChild(tiBtn(L('⚡ Implicit', '⚡ Default'), L('Completează: principal = insigna + numele local al drumului spre care se face virajul, Înspre = „»”, TTS refăcut. Cere confirmare dacă există deja date.', 'Fills in: main = shield + local name of the road the turn goes to, Towards = "»", TTS rebuilt. Asks for confirmation if there is already data.'), (b) => tiFillDefault(b)));
      bar.appendChild(tiBtn('»', L('Inserează „»” (TTS îl citește „înspre”) unde e cursorul', 'Inserts "»" (TTS reads it as "înspre" / towards) at the cursor'), (b) => {
        const ctx = tiCtx();
        if (ctx) tiInsertAtCursor(ctx, '»', b);
      }));
      bar.appendChild(tiBtn('·', L('Inserează „·” (separator între destinații, ex. București · Constanța) unde e cursorul', 'Inserts "·" (separator between destinations, e.g. București · Constanța) at the cursor'), (b) => {
        const ctx = tiCtx();
        if (ctx) tiInsertAtCursor(ctx, '·', b);
      }));
      const sh = tiBtn(L('🛡 Insigne', '🛡 Shields'), L('Adaugă o insignă tastată (A2, DN1A, E60, DEx12, CB…) sau una văzută pe hartă - fără segmente helper', 'Add a typed shield (A2, DN1A, E60, DEx12, CB…) or one seen on the map - no helper segments'), (b) => tiOpenPop(b, tiBuildShieldsPop));
      sh.dataset.tiKey = 'shields';
      bar.appendChild(sh);
      const wb = tiBtn(L('⚠️ Avertizare', '⚠️ Warning'), L('Gabarit înălțime, tonaj, Bus/Taxi - în Înspre și în TTS', 'Height limit, weight limit, Bus/Taxi - in Towards and in TTS'), (b) => tiOpenPop(b, tiBuildWarningsPop));
      wb.dataset.tiKey = 'warn';
      bar.appendChild(wb);
      cp.insertAdjacentElement('afterend', bar);
    }
    // "nume local" next to the "Înspre" label (2nd label of the window).
    // Checks are on the whole panel: after wrapping, the labels move.
    const towardsLabel = panel.querySelectorAll('.panel-content wz-label')[1];
    if (towardsLabel && !panel.querySelector('.wme-ro-tools-ti-local')) {
      const b = tiBtn(L('+ nume local', '+ local name'), L('Inserează numele local al drumului spre care se face virajul (unde e cursorul; fără cursor: casetă nouă în Înspre)', 'Inserts the local name of the road the turn goes to (at the cursor; without a cursor: new box in Towards)'), (el) => tiInsertLocalName(el), 'padding:2px 6px; font-size:11px; margin-left:8px;');
      b.classList.add('wme-ro-tools-ti-local');
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex; align-items:center;';
      towardsLabel.insertAdjacentElement('beforebegin', wrap);
      wrap.appendChild(towardsLabel);
      wrap.appendChild(b);
    }
    // TTS tools next to the TTS label.
    const ttsBox = panel.querySelector('wz-textarea#tts');
    const ttsLabel = ttsBox && ttsBox.parentElement && ttsBox.parentElement.querySelector('wz-label');
    if (ttsLabel && !panel.querySelector('.wme-ro-tools-ti-tts')) {
      const row = document.createElement('div');
      row.className = 'wme-ro-tools-ti-tts';
      row.style.cssText = 'display:flex; align-items:center; gap:4px; flex-wrap:wrap;';
      ttsLabel.insertAdjacentElement('beforebegin', row);
      row.appendChild(ttsLabel);
      const tools = document.createElement('div');
      tools.style.cssText = 'display:flex; gap:4px; margin-left:auto;';
      const small = 'padding:2px 6px; font-size:11px;';
      tools.appendChild(tiBtn(L('⟳ Tot', '⟳ All'), L('Refă TTS din principal » Înspre (prima insignă cu numele ei + max. 2 insigne; fără ce e deja în principal; avertizările la final)', 'Rebuilds TTS from main » Towards (first shield with its name + max. 2 shields; nothing already in main; warnings at the end)'), (b) => tiTtsAction('all', b), small));
      tools.appendChild(tiBtn('+P', L('Transcrie zona principală (unde e cursorul în TTS, altfel la final)', 'Transcribes the main area (at the cursor in TTS, otherwise at the end)'), (b) => tiTtsAction('main', b), small));
      tools.appendChild(tiBtn(L('+Î', '+T'), L('Transcrie „Înspre” (unde e cursorul în TTS, altfel la final)', 'Transcribes "Towards" (at the cursor in TTS, otherwise at the end)'), (b) => tiTtsAction('towards', b), small));
      tools.appendChild(tiBtn('🗑', L('Șterge tot textul TTS', 'Clears all TTS text'), (b) => tiTtsAction('clear', b), small));
      tools.appendChild(tiBtn(L('🔊 Simulare', '🔊 Simulate'), L(`Redă cu vocea WME instrucțiunea completă: „${CT('voice.distance')} virează la dreapta pe …” (după Prompt voce; implicit Waze = regulile JAI: continuă / ține / ieși / virează)`, `Plays the full instruction with the WME voice: "${CT('voice.distance')} virează la dreapta pe …" (by Voice prompt; Waze default = JAI rules: continue / keep / exit / turn)`), (b) => tiSimulate(b), small));
      row.appendChild(tools);
    }
  }

  // ---- Drag to reorder chips ("⋮" handle) ----------------------------
  //
  // A small "⋮" grip is prepended to every chip (`span.turn-instruction-
  // item`) of the main and "Înspre" areas. Dragging it moves the chip left
  // or right within the same area: the chip list (React state) is
  // re-ordered through the same hook dispatch as the other tools, so the
  // preview and "Aplică" follow. Chips wrap on several rows, so the drop
  // place is the chip nearest to the pointer (before/after its center).
  // An extra DOM node inside the chip is safe: React only moves/removes the
  // nodes it owns. Re-added by the poll when React re-creates a chip.

  const TI_GRIP_CLASS = 'wme-ro-tools-ti-grip';
  const tiDrag = { active: null };

  // Chip containers in render order: [main, towards].
  function tiChipContainers(panel) {
    return [...panel.querySelectorAll('.panel-content [class*="chips--"]')].slice(0, 2);
  }

  function tiInjectGrips(panel) {
    tiChipContainers(panel).forEach((box) => {
      box.querySelectorAll(':scope > span.turn-instruction-item').forEach((chip) => {
        if (chip.querySelector(`:scope > .${TI_GRIP_CLASS}`)) return;
        const g = document.createElement('span');
        g.className = TI_GRIP_CLASS;
        g.textContent = '⋮';
        g.title = L('Trage ca să muți caseta la stânga / dreapta', 'Drag to move the box left / right');
        g.style.cssText =
          'display:inline-flex; align-items:center; padding:0 3px 0 1px; cursor:grab; opacity:0.55; font:700 14px/1 Arial, sans-serif; user-select:none; touch-action:none;';
        g.addEventListener('pointerdown', tiGripDown);
        chip.insertBefore(g, chip.firstChild);
      });
    });
  }

  function tiDropTarget(chips, x, y) {
    let best = null;
    chips.forEach((c, i) => {
      const r = c.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      // Rows count more than columns (chips wrap).
      const d = Math.abs(x - cx) + 3 * Math.abs(y - cy);
      if (!best || d < best.d) best = { i, r, d, after: x > cx };
    });
    return best;
  }

  function tiGripDown(ev) {
    if (ev.button !== 0) return;
    const grip = ev.currentTarget;
    const chip = grip.parentElement;
    const panel = tiPanel();
    if (!chip || !panel) return;
    const boxes = tiChipContainers(panel);
    const area = boxes.indexOf(chip.parentElement);
    if (area < 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const chips = [...chip.parentElement.querySelectorAll(':scope > span.turn-instruction-item')];
    const marker = document.createElement('div');
    marker.style.cssText =
      'position:fixed; z-index:100005; width:3px; border-radius:2px; background:var(--primary, #33ccff); pointer-events:none; display:none;';
    document.body.appendChild(marker);
    chip.style.opacity = '0.45';
    grip.style.cursor = 'grabbing';
    tiDrag.active = { area, chip, chips, from: chips.indexOf(chip), to: null, marker, grip };
    document.addEventListener('pointermove', tiGripMove, true);
    document.addEventListener('pointerup', tiGripUp, true);
    document.addEventListener('keydown', tiGripKey, true);
  }

  function tiGripMove(ev) {
    const d = tiDrag.active;
    if (!d) return;
    ev.preventDefault();
    const t = tiDropTarget(d.chips, ev.clientX, ev.clientY);
    if (!t) return;
    d.to = t.after ? t.i + 1 : t.i;
    const x = t.after ? t.r.right + 1 : t.r.left - 3;
    d.marker.style.left = `${Math.round(x)}px`;
    d.marker.style.top = `${Math.round(t.r.top)}px`;
    d.marker.style.height = `${Math.round(t.r.height)}px`;
    d.marker.style.display = d.to === d.from || d.to === d.from + 1 ? 'none' : 'block';
  }

  function tiGripEnd() {
    const d = tiDrag.active;
    tiDrag.active = null;
    document.removeEventListener('pointermove', tiGripMove, true);
    document.removeEventListener('pointerup', tiGripUp, true);
    document.removeEventListener('keydown', tiGripKey, true);
    if (!d) return null;
    d.marker.remove();
    d.chip.style.opacity = '';
    d.grip.style.cursor = 'grab';
    return d;
  }

  function tiGripKey(ev) {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      tiGripEnd();
    }
  }

  function tiGripUp(ev) {
    ev.preventDefault();
    const d = tiGripEnd();
    if (!d || d.to == null || d.from < 0) return;
    const to = d.to > d.from ? d.to - 1 : d.to;
    if (to === d.from) return;
    tiMoveChip(d.area, d.from, to, d.chips.length);
  }

  // Moves chip `from` -> `to` in area 0 (main) / 1 (towards); the TTS is
  // rebuilt if it was still automatic. `expectedLen` guards against the
  // DOM and the state being out of sync.
  function tiMoveChip(area, from, to, expectedLen) {
    const ctx = tiCtx();
    if (!ctx) return false;
    const oldV = ctx.visual;
    const oldT = ctx.towards;
    const list = area === 0 ? oldV : oldT;
    if (expectedLen != null && list.length !== expectedLen) return false;
    const arr = [...list];
    const [moved] = arr.splice(from, 1);
    arr.splice(to, 0, moved);
    const newV = area === 0 ? arr : oldV;
    const newT = area === 0 ? oldT : arr;
    if (area === 0) ctx.setVisual(arr);
    else ctx.setTowards(arr);
    tiSyncTts(ctx, oldV, oldT, newV, newT, null);
    return true;
  }

  function initTurnInstructionsHelper() {
    setInterval(perfFn('tiPoll', () => {
      if (!settings.turnInstructionsHelper) return;
      try {
        tiInject();
        const panel = tiPanel();
        if (panel && !tiDrag.active) tiInjectGrips(panel);
        tiScanShields(false);
      } catch (e) {
        // ignore - WME DOM changed
      }
    }), TI_POLL_MS);
  }

  function tiRemoveAll() {
    tiClosePop();
    document.querySelectorAll(`.${TI_BAR_CLASS}, .wme-ro-tools-ti-local, .wme-ro-tools-ti-tts > div:last-child, .${TI_GRIP_CLASS}`).forEach((el) => el.remove());
  }

  // ---------------------------------------------------------------------
  // "Ce e nou" window
  //
  // Once per new version: the VERSION_HISTORY entries newer than the
  // version this browser last saw (localStorage LS_SEEN_VERSION). First
  // run (no saved version) shows the whole history. Bug-fix-only updates
  // have no entries, so no window - the saved version is just updated.
  // ---------------------------------------------------------------------

  const WHATS_NEW_ID = 'wme-ro-tools-whats-new';

  function compareVersions(a, b) {
    const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0);
    const pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d;
    }
    return 0;
  }

  function markVersionSeen() {
    try {
      localStorage.setItem(LS_SEEN_VERSION, SCRIPT_VERSION);
    } catch (e) {
      // ignore
    }
  }

  // `forceFull`: opened from the settings tab - always the whole history.
  function showWhatsNew(forceFull) {
    let seen = null;
    try {
      seen = localStorage.getItem(LS_SEEN_VERSION);
    } catch (e) {
      if (!forceFull) return;
    }
    const firstRun = !seen;
    const fresh = firstRun ? VERSION_HISTORY : VERSION_HISTORY.filter((r) => compareVersions(r.v, seen) > 0);
    if (!forceFull) {
      if (seen && compareVersions(SCRIPT_VERSION, seen) <= 0) return;
      if (!fresh.length) {
        markVersionSeen();
        return;
      }
    }
    const old = document.getElementById(WHATS_NEW_ID);
    if (old) old.remove();
    const t = currentTheme();
    const overlay = document.createElement('div');
    overlay.id = WHATS_NEW_ID;
    overlay.style.cssText =
      'position:fixed; inset:0; z-index:100004; background:rgba(0,0,0,0.45); display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
    const box = document.createElement('div');
    box.style.cssText = `background:${t.menuBg}; color:${t.menuText}; border:1px solid ${t.menuBorder}; border-radius:8px; box-shadow:0 8px 28px rgba(0,0,0,0.45); width:520px; max-width:100%; max-height:80vh; display:flex; flex-direction:column; padding:16px; box-sizing:border-box; font:13px/1.45 Rubik, Arial, sans-serif;`;
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:600; font-size:15px; margin-bottom:4px;';
    const sub = document.createElement('div');
    sub.style.cssText = 'font-size:12px; opacity:0.75; margin-bottom:10px;';
    // Development warning: shown with the full history (first install,
    // "Changelog complet", settings link).
    const warn = document.createElement('div');
    warn.style.cssText =
      'margin:0 0 10px; padding:8px 10px; border-radius:6px; border:1px solid #f18200; background:rgba(241,130,0,0.12); font-size:12px; line-height:1.4;';
    warn.textContent = `⚠️ ${DEV_WARNING_TEXT}`;
    const fbLink = document.createElement('a');
    fbLink.href = GREASYFORK_FEEDBACK_URL;
    fbLink.target = '_blank';
    fbLink.rel = 'noopener noreferrer';
    fbLink.textContent = 'Feedback';
    fbLink.style.cssText = 'color:inherit; font-weight:600; text-decoration:underline;';
    warn.append(fbLink, '.');
    const list = document.createElement('div');
    list.style.cssText = `overflow:auto; min-height:0; flex:1 1 auto; border:1px solid ${t.menuBorder}; border-radius:6px; padding:8px 12px;`;
    const render = (rows, full) => {
      list.textContent = '';
      warn.style.display = full ? 'block' : 'none';
      title.textContent = firstRun
        ? L(`Bun venit în ${SCRIPT_NAME} ${SCRIPT_VERSION} - istoric versiuni`, `Welcome to ${SCRIPT_NAME} ${SCRIPT_VERSION} - version history`)
        : full
          ? L(`${SCRIPT_NAME} - istoric versiuni`, `${SCRIPT_NAME} - version history`)
          : L(`Ce e nou în ${SCRIPT_NAME} ${SCRIPT_VERSION}`, `What's new in ${SCRIPT_NAME} ${SCRIPT_VERSION}`);
      sub.textContent = full
        ? L(`Versiunea instalată: ${SCRIPT_VERSION}. Doar funcțiile noi; reparațiile mici nu apar aici.`, `Installed version: ${SCRIPT_VERSION}. New features only; small fixes are not listed here.`)
        : L(`Față de versiunea pe care o aveai (${seen}).`, `Compared to the version you had (${seen}).`);
      for (const r of rows) {
        const h = document.createElement('div');
        h.textContent = `v${r.v}`;
        h.style.cssText = 'font-weight:600; margin:6px 0 2px;';
        const ul = document.createElement('ul');
        ul.style.cssText = 'margin:0 0 4px 18px; padding:0;';
        for (const it of r.items) {
          const li = document.createElement('li');
          li.textContent = it;
          li.style.cssText = 'margin:2px 0;';
          ul.appendChild(li);
        }
        list.appendChild(h);
        list.appendChild(ul);
      }
    };
    const showFull = forceFull || firstRun;
    render(showFull ? VERSION_HISTORY : fresh, showFull);
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex; justify-content:flex-end; gap:8px; margin-top:12px;';
    const close = () => {
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
      markVersionSeen();
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        close();
      }
    };
    if (!showFull) {
      const full = document.createElement('wz-button');
      full.setAttribute('color', 'secondary');
      full.setAttribute('size', 'sm');
      full.textContent = L('Changelog complet', 'Full changelog');
      full.addEventListener('click', () => {
        render(VERSION_HISTORY, true);
        full.remove();
      });
      actions.appendChild(full);
    }
    const ok = document.createElement('wz-button');
    ok.setAttribute('size', 'sm');
    ok.textContent = L('Am înțeles', 'Got it');
    ok.addEventListener('click', close);
    actions.appendChild(ok);
    box.appendChild(title);
    box.appendChild(sub);
    box.appendChild(warn);
    box.appendChild(list);
    box.appendChild(actions);
    overlay.appendChild(box);
    overlay.addEventListener('mousedown', (ev) => {
      if (ev.target === overlay) close();
    });
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKey, true);
  }

  // ---------------------------------------------------------------------
  // Bootstrap (standard pattern used across the project's scripts)
  // ---------------------------------------------------------------------

  // ---------------------------------------------------------------------
  // Clickable GPS coordinates in UR / MP texts (v0.40)
  //
  // Paul: users answer with coordinates either as "44.223232, 23.0909034"
  // or as "45°03'19.8"N 26°25'37.8"E"; a click should center the map there.
  // Text nodes inside the open problem panel are scanned by a poll. The
  // React-owned text node is never removed: it keeps the text before the
  // match and our nodes are inserted after it, so a later React update or
  // unmount can't hit a missing node.
  // ---------------------------------------------------------------------

  const COORD_LINK_CLASS = 'wme-ro-tools-coord-link';
  const COORD_POLL_MS = 800;
  const COORD_MIN_ZOOM = 17;
  // Decimal: two numbers with >= 3 decimals, separated by comma/semicolon/
  // space or (v0.46.1) a short word / sign: "44.305 si 26.178", "44.3 & 26.1".
  const COORD_DEC_RE = /(-?\d{1,3}\.\d{3,})\s*(?:[,;&/|+]|\s(?:si|și|şi|and|et|y|-)\s)?\s*(-?\d{1,3}\.\d{3,})/i;
  // v0.64.2 - decimal COMMA (Paul: Google Maps on a phone in Romanian
  // shares "46,4098013, 22,4830233"): two numbers with a comma and >= 4
  // decimals each (4+ so prose like "1,500, 2,000" is not taken), separated
  // by "," (with or without spaces) / ";" / "/" / spaces / a short word. Not preceded or followed
  // by more digits / decimal marks.
  const COORD_DEC_COMMA_RE = /(?<![\d.,])(-?\d{1,3}),(\d{4,})(?:\s*[;/|&+]\s*|\s*,\s*|\s+(?:si|și|şi|and|et|y|-)\s+|\s+)(-?\d{1,3}),(\d{4,})(?![\d])/i;
  // DMS: 45°03'19.8"N 26°25'37.8"E. Also (v0.46.1, Paul: "44*18'18.0'N si
  // 26*10'41.6''E"): * º ˚ for degrees, ' ′ ’ ` ´ for minutes, the seconds
  // mark may be " ″ ” '' or a single ', decimal minutes (44°18.305'N),
  // comma as decimal sign, and anything short between the two (a word like
  // "si" / "și" / "and", a comma, "&", "/"...). Hemisphere letter before or
  // after, or missing (then N / E).
  const COORD_DMS_PART = String.raw`(\d{1,3})\s*[°º˚*]\s*(\d{1,2}(?:[.,]\d+)?)\s*['′’\`´]\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:''|["″”'′’\`´])?)?`;
  const COORD_DMS_RE = new RegExp(
    String.raw`([NS])?\s*${COORD_DMS_PART}\s*([NS])?[^\d\n]{0,15}?([EWV])?\s*${COORD_DMS_PART}\s*([EWV])?`,
    'i'
  );

  function coordDmsToDec(d, m, sec) {
    return Number(d) + Number(String(m).replace(',', '.')) / 60 + (sec ? Number(String(sec).replace(',', '.')) : 0) / 3600;
  }

  // First coordinate pair in `text`: { index, length, lat, lon } or null.
  function coordFind(text) {
    const found = [];
    const dms = COORD_DMS_RE.exec(text);
    if (dms) {
      const latH = (dms[1] || dms[5] || 'N').toUpperCase();
      const lonH = (dms[6] || dms[10] || 'E').toUpperCase();
      if (Number(dms[2]) <= 90 && Number(dms[7]) <= 180) {
        let lat = coordDmsToDec(dms[2], dms[3], dms[4]);
        let lon = coordDmsToDec(dms[7], dms[8], dms[9]);
        if (latH === 'S') lat = -lat;
        if (lonH === 'W' || lonH === 'V') lon = -lon;
        found.push({ index: dms.index, length: dms[0].length, lat, lon });
      }
    }
    const decComma = COORD_DEC_COMMA_RE.exec(text);
    const dec = COORD_DEC_RE.exec(text) || (decComma && Object.assign([decComma[0], `${decComma[1]}.${decComma[2]}`, `${decComma[3]}.${decComma[4]}`], { index: decComma.index }));
    if (dec) {
      let a = Number(dec[1] ?? dec[3]);
      let b = Number(dec[2] ?? dec[4]);
      // "lon, lat" written the other way round.
      if (Math.abs(a) > 90 && Math.abs(b) <= 90) [a, b] = [b, a];
      // Same for Romania, where the ranges don't overlap (lon 20-30,
      // lat 43-48.5): "26.1025, 44.4355" is clearly lon, lat.
      else if (a >= 20 && a <= 30.5 && b >= 43 && b <= 48.5) [a, b] = [b, a];
      if (Math.abs(a) <= 90 && Math.abs(b) <= 180) found.push({ index: dec.index, length: dec[0].length, lat: a, lon: b });
    }
    if (!found.length) return null;
    found.sort((x, y) => x.index - y.index);
    const r = found[0];
    // Trim spaces / separators captured at either end by the regexes.
    const raw = text.substr(r.index, r.length);
    const lead = raw.length - raw.replace(/^\s+/, '').length;
    r.index += lead;
    r.length = raw.slice(lead).replace(/[\s,;]+$/, '').length;
    return r;
  }

  function coordMakeLink(label, lat, lon) {
    const a = document.createElement('span');
    a.className = COORD_LINK_CLASS;
    a.textContent = label;
    a.title = L(`Centrează harta pe ${lat.toFixed(6)}, ${lon.toFixed(6)}`, `Center the map on ${lat.toFixed(6)}, ${lon.toFixed(6)}`);
    a.style.cssText = 'cursor:pointer; text-decoration:underline dotted; text-underline-offset:2px; color:var(--primary, #33ccff);';
    a.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      coordGoTo(lat, lon);
    });
    return a;
  }

  function coordGoTo(lat, lon) {
    try {
      const zoom = sdk.Map.getZoomLevel();
      sdk.Map.setMapCenter({ lonLat: { lon, lat }, zoomLevel: Math.max(zoom, COORD_MIN_ZOOM) });
    } catch (e) {
      console.warn(`${SCRIPT_NAME}: nu am putut centra harta.`, e);
      return;
    }
    // Pulse at the map center (= the point) for a few seconds.
    const mapEl = document.getElementById('WazeMap');
    if (!mapEl) return;
    const r = mapEl.getBoundingClientRect();
    const ring = document.createElement('div');
    ring.style.cssText = `position:fixed; left:${Math.round(r.left + r.width / 2)}px; top:${Math.round(r.top + r.height / 2)}px; width:18px; height:18px; margin:-9px 0 0 -9px; border:3px solid #ff3b30; border-radius:50%; box-shadow:0 0 0 2px rgba(255,255,255,0.8); pointer-events:none; z-index:${OWN_UI_Z_INDEX};`;
    getMapOverlayContainer().appendChild(ring);
    try {
      ring.animate(
        [
          { transform: 'scale(1)', opacity: 1 },
          { transform: 'scale(2.6)', opacity: 0.15 },
        ],
        { duration: 900, iterations: 4 }
      );
    } catch (e) {
      // no Web Animations - the static ring is enough
    }
    setTimeout(() => ring.remove(), 3700);
  }

  function coordLinkifyTextNode(node) {
    let current = node;
    let guard = 0;
    while (current && guard++ < 20) {
      const text = current.data;
      const m = coordFind(text);
      if (!m) return;
      const label = text.substr(m.index, m.length);
      const after = text.slice(m.index + m.length);
      // Keep the original node (React's reference) with the text before.
      current.data = text.slice(0, m.index);
      const link = coordMakeLink(label, m.lat, m.lon);
      current.parentNode.insertBefore(link, current.nextSibling);
      if (!after) return;
      const rest = document.createTextNode(after);
      link.parentNode.insertBefore(rest, link.nextSibling);
      current = rest;
    }
  }

  const COORD_SKIP_SELECTOR = `form, textarea, input, wz-textarea, button, wz-button, a, script, style, .${COORD_LINK_CLASS}`;

  function coordPoll() {
    if (!settings.urCoordLinks) return;
    // The UR / MP window is a floating card (`#ISSUE_WINDOW_...`), not in
    // `#panel-container`.
    document.querySelectorAll('.problem-edit').forEach(coordScanPanel);
  }

  function coordScanPanel(panel) {
    // Cheap pre-check on the whole text before walking nodes.
    const all = panel.textContent || '';
    if (!/\d\.\d{3,}|[°º˚]|\d\s*\*\s*\d/.test(all)) return;
    const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (!n.data || n.data.length < 7) return NodeFilter.FILTER_REJECT;
        const el = n.parentElement;
        if (!el || el.closest(COORD_SKIP_SELECTOR)) return NodeFilter.FILTER_REJECT;
        return /\d\.\d{3,}|[°º˚]|\d\s*\*\s*\d/.test(n.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(coordLinkifyTextNode);
  }

  function coordUnlinkAll() {
    document.querySelectorAll(`.${COORD_LINK_CLASS}`).forEach((a) => {
      a.replaceWith(document.createTextNode(a.textContent));
    });
  }

  // ---------------------------------------------------------------------
  // Image link preview in UR / MP conversations (v0.46, Paul: "când cineva
  // adaugă un link către o poză, precum cea din imgbb.com [...] să apară un
  // buton de preview în dreptul linkului [...] uneori utilizatorii pun punct
  // după linkul către imgbb.com [...] previzualizarea pozei să se facă în
  // editor, într-o fereastră, cu posibilitatea de zoom și drag").
  // - A 🖼 button is added after every http(s) link in the problem window
  //   (anchors and plain-text URLs). Trailing punctuation is dropped.
  // - Direct image URLs are shown as they are; pages (ibb.co/xyz, imgur...)
  //   are fetched with GM_xmlhttpRequest (WME's CSP blocks fetch) and the
  //   image is taken from og:image / twitter:image. If the host refuses a
  //   direct <img>, the bytes come through GM_xmlhttpRequest as a blob.
  // - Viewer: floating window (drag by the title, resizable), wheel zoom at
  //   the cursor, drag to pan, double click = fit / 2x, rotate, Esc closes.
  // ---------------------------------------------------------------------
  const IMG_BTN_CLASS = 'wme-ro-tools-img-btn';
  const IMG_VIEWER_ID = 'wme-ro-tools-img-viewer';
  const IMG_POLL_MS = 900;
  const IMG_URL_RE = /https?:\/\/[^\s<>"'`]+/g;
  const IMG_EXT_RE = /\.(jpe?g|png|gif|webp|bmp|avif|heic)(\?|#|$)/i;
  const imgResolveCache = new Map(); // page url -> Promise<image url|null>

  // "https://ibb.co/5xtrGBNs." -> "https://ibb.co/5xtrGBNs"
  function imgCleanUrl(u) {
    let s = String(u || '').trim();
    while (/[.,;:!?…)\]}»”"']$/.test(s)) {
      // keep a ")" that closes a "(" inside the URL
      if (s.endsWith(')') && (s.match(/\(/g) || []).length >= (s.match(/\)/g) || []).length) break;
      s = s.slice(0, -1);
    }
    return s;
  }

  function imgGm(url, responseType) {
    return new Promise((resolve) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        resolve(null);
        return;
      }
      try {
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          timeout: 20000,
          responseType: responseType || 'text',
          onload: (r) => resolve(r.status >= 200 && r.status < 300 ? r : null),
          onerror: () => resolve(null),
          ontimeout: () => resolve(null),
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  // Page / link -> direct image URL (or null).
  function imgResolve(url) {
    if (IMG_EXT_RE.test(url)) return Promise.resolve(url);
    let m = /^https?:\/\/(?:www\.)?imgur\.com\/([A-Za-z0-9]{5,8})(?:[?#].*)?$/.exec(url);
    if (m) return Promise.resolve(`https://i.imgur.com/${m[1]}.jpg`);
    if (imgResolveCache.has(url)) return imgResolveCache.get(url);
    const p = imgGm(url, 'text').then((r) => {
      if (!r) return null;
      const ct = String(r.responseHeaders || '').match(/content-type:\s*([^\r\n;]+)/i);
      if (ct && /^image\//i.test(ct[1])) return r.finalUrl || url;
      const html = String(r.responseText || '');
      const pick = (re) => {
        const x = re.exec(html);
        return x ? x[1].replace(/&amp;/g, '&') : null;
      };
      const found =
        pick(/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]*content=["']([^"']+)["']/i) ||
        pick(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image["']/i) ||
        pick(/<meta[^>]+name=["']twitter:image(?::src)?["'][^>]*content=["']([^"']+)["']/i) ||
        pick(/<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)["']/i);
      if (!found) return null;
      try {
        return new URL(found, r.finalUrl || url).href;
      } catch (e) {
        return null;
      }
    });
    imgResolveCache.set(url, p);
    return p;
  }

  function imgMakeButton(url) {
    const b = document.createElement('span');
    b.className = IMG_BTN_CLASS;
    // SVG icon: the 🖼 emoji is missing from some fonts (shown as a box).
    b.innerHTML = '<svg width="13" height="11" viewBox="0 0 16 13" fill="none" stroke="currentColor" stroke-width="1.6" style="display:block"><rect x="1" y="1" width="14" height="11" rx="1.5"/><circle cx="5" cy="4.6" r="1.3"/><path d="M1.8 11.2l4.2-4.2 3 3 2-2 3.4 3.4"/></svg>';
    b.title = L('Previzualizare imagine în editor', 'Preview the image in the editor');
    b.style.cssText = 'cursor:pointer; margin:0 3px; padding:1px 3px; border-radius:4px; border:1px solid currentColor; display:inline-block; vertical-align:middle; opacity:0.85; color:var(--primary, #33ccff);';
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      imgOpenViewer(url);
    });
    return b;
  }

  function imgPoll() {
    if (!settings.urImagePreview) return;
    document.querySelectorAll('.problem-edit').forEach(imgScanPanel);
  }

  function imgScanPanel(panel) {
    if (!/https?:\/\//.test(panel.textContent || '') && !panel.querySelector('a[href^="http"]')) return;
    // Anchors made by WME.
    panel.querySelectorAll('a[href^="http"]').forEach((a) => {
      if (a.dataset.roImg || a.closest('form, wz-textarea, textarea')) return;
      a.dataset.roImg = '1';
      const url = imgCleanUrl(a.textContent && /^https?:\/\//.test(a.textContent.trim()) ? a.textContent.trim() : a.getAttribute('href'));
      if (!/^https?:\/\/[^/]+\.[^/]+/.test(url)) return;
      // A trailing dot typed by the user would break the native link too.
      if (a.getAttribute('href') !== url && imgCleanUrl(a.getAttribute('href')) === url) a.setAttribute('href', url);
      a.parentNode.insertBefore(imgMakeButton(url), a.nextSibling);
    });
    // Plain-text URLs.
    const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (!n.data || n.data.indexOf('http') < 0) return NodeFilter.FILTER_REJECT;
        const el = n.parentElement;
        if (!el || el.closest(`form, textarea, input, wz-textarea, a, script, style, .${IMG_BTN_CLASS}`)) return NodeFilter.FILTER_REJECT;
        // Already handled: we split after the URL and put our button right
        // after this node (v0.46.2 - without this check every poll added
        // one more button after the same link).
        const nx = n.nextSibling;
        if (nx && nx.nodeType === 1 && nx.classList.contains(IMG_BTN_CLASS)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((node) => {
      // Keep React's text node (text before the URL + the URL), add our
      // button and the rest after it.
      let current = node;
      let guard = 0;
      while (current && guard++ < 10) {
        IMG_URL_RE.lastIndex = 0;
        const m = IMG_URL_RE.exec(current.data);
        if (!m) return;
        const url = imgCleanUrl(m[0]);
        const end = m.index + url.length;
        const after = current.data.slice(end);
        current.data = current.data.slice(0, end);
        const btn = imgMakeButton(url);
        current.parentNode.insertBefore(btn, current.nextSibling);
        if (!after) return;
        const rest = document.createTextNode(after);
        btn.parentNode.insertBefore(rest, btn.nextSibling);
        current = rest;
      }
    });
  }

  function imgCloseViewer() {
    const v = document.getElementById(IMG_VIEWER_ID);
    if (!v) return;
    if (v._roCleanup) v._roCleanup();
    v.remove();
  }

  function imgOpenViewer(url) {
    imgCloseViewer();
    const t = currentTheme();
    const win = document.createElement('div');
    win.id = IMG_VIEWER_ID;
    const w = Math.min(900, Math.round(window.innerWidth * 0.6));
    const h = Math.min(700, Math.round(window.innerHeight * 0.7));
    win.style.cssText = `position:fixed; left:${Math.round((window.innerWidth - w) / 2)}px; top:${Math.round((window.innerHeight - h) / 2)}px; width:${w}px; height:${h}px; min-width:280px; min-height:220px; z-index:100003; display:flex; flex-direction:column; background:${t.menuBg}; color:${t.menuText}; border:1px solid ${t.menuBorder}; border-radius:8px; box-shadow:0 10px 32px rgba(0,0,0,0.5); resize:both; overflow:hidden; font:12px/1.4 Rubik, Arial, sans-serif;`;

    const head = document.createElement('div');
    head.style.cssText = `display:flex; align-items:center; gap:6px; padding:6px 8px; border-bottom:1px solid ${t.menuBorder}; cursor:move; flex:0 0 auto;`;
    const title = document.createElement('div');
    title.style.cssText = 'flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; opacity:0.85;';
    title.textContent = url;
    title.title = url;
    const btnCss = `cursor:pointer; padding:1px 7px; border:1px solid ${t.menuBorder}; border-radius:4px; background:transparent; color:inherit; font:12px Rubik, Arial, sans-serif;`;
    const hb = (text, tip, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.title = tip;
      b.style.cssText = btnCss;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        fn();
      });
      head.appendChild(b);
      return b;
    };
    head.appendChild(title);

    const stage = document.createElement('div');
    stage.style.cssText = 'position:relative; flex:1 1 auto; overflow:hidden; background:#111; cursor:grab; user-select:none;';
    const img = document.createElement('img');
    img.draggable = false;
    img.style.cssText = 'position:absolute; left:0; top:0; transform-origin:0 0; max-width:none; max-height:none; display:none;';
    const msg = document.createElement('div');
    msg.style.cssText = 'position:absolute; inset:0; display:flex; align-items:center; justify-content:center; color:#ccc; padding:16px; text-align:center;';
    msg.textContent = L('Se încarcă imaginea…', 'Loading the image…');
    stage.append(img, msg);

    // View state: scale, rotation (0/90/180/270), translation of the image's
    // top-left corner inside the stage.
    const st = { s: 1, rot: 0, x: 0, y: 0, fit: 1 };
    const dims = () => {
      const r90 = st.rot % 180 !== 0;
      return { w: r90 ? img.naturalHeight : img.naturalWidth, h: r90 ? img.naturalWidth : img.naturalHeight };
    };
    const apply = () => {
      // rotate around the image center, then scale + move
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      img.style.transform = `translate(${st.x}px, ${st.y}px) scale(${st.s}) translate(${dims().w / 2}px, ${dims().h / 2}px) rotate(${st.rot}deg) translate(${-iw / 2}px, ${-ih / 2}px)`;
      zoomLab.textContent = `${Math.round(st.s * 100)}%`;
    };
    const fitView = () => {
      const r = stage.getBoundingClientRect();
      const d = dims();
      if (!d.w || !d.h) return;
      st.fit = Math.min(r.width / d.w, r.height / d.h, 1);
      st.s = st.fit;
      st.x = (r.width - d.w * st.s) / 2;
      st.y = (r.height - d.h * st.s) / 2;
      apply();
    };
    const zoomAt = (factor, cx, cy) => {
      const ns = Math.max(0.05, Math.min(20, st.s * factor));
      st.x = cx - ((cx - st.x) * ns) / st.s;
      st.y = cy - ((cy - st.y) * ns) / st.s;
      st.s = ns;
      apply();
    };
    const center = () => {
      const r = stage.getBoundingClientRect();
      return [r.width / 2, r.height / 2];
    };
    hb('−', L('Micșorează', 'Zoom out'), () => zoomAt(1 / 1.25, ...center()));
    const zoomLab = document.createElement('span');
    zoomLab.style.cssText = 'min-width:42px; text-align:center; opacity:0.8;';
    head.appendChild(zoomLab);
    hb('+', L('Mărește', 'Zoom in'), () => zoomAt(1.25, ...center()));
    hb(L('Potrivește', 'Fit'), L('Toată imaginea în fereastră', 'Whole image in the window'), fitView);
    hb('1:1', L('Mărime reală', 'Actual size'), () => {
      const [cx, cy] = center();
      zoomAt(1 / st.s, cx, cy);
    });
    hb('⟳', L('Rotește 90°', 'Rotate 90°'), () => {
      st.rot = (st.rot + 90) % 360;
      fitView();
    });
    hb('↗', L('Deschide linkul într-un tab nou', 'Open the link in a new tab'), () => window.open(url, '_blank', 'noopener'));
    hb('✕', L('Închide (Esc)', 'Close (Esc)'), imgCloseViewer);

    win.append(head, stage);
    document.body.appendChild(win);

    // Window drag by the title bar.
    head.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('button')) return;
      const r0 = win.getBoundingClientRect();
      const dx = ev.clientX - r0.left;
      const dy = ev.clientY - r0.top;
      const mv = (e) => {
        win.style.left = `${Math.max(0, Math.min(window.innerWidth - 60, e.clientX - dx))}px`;
        win.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy))}px`;
      };
      const up = () => {
        document.removeEventListener('pointermove', mv, true);
        document.removeEventListener('pointerup', up, true);
      };
      document.addEventListener('pointermove', mv, true);
      document.addEventListener('pointerup', up, true);
    });
    // Pan the image.
    stage.addEventListener('pointerdown', (ev) => {
      if (img.style.display === 'none') return;
      ev.preventDefault();
      stage.setPointerCapture(ev.pointerId);
      stage.style.cursor = 'grabbing';
      const sx = ev.clientX - st.x;
      const sy = ev.clientY - st.y;
      const mv = (e) => {
        st.x = e.clientX - sx;
        st.y = e.clientY - sy;
        apply();
      };
      const up = () => {
        stage.style.cursor = 'grab';
        stage.removeEventListener('pointermove', mv);
        stage.removeEventListener('pointerup', up);
      };
      stage.addEventListener('pointermove', mv);
      stage.addEventListener('pointerup', up);
    });
    stage.addEventListener(
      'wheel',
      (ev) => {
        if (img.style.display === 'none') return;
        ev.preventDefault();
        ev.stopPropagation();
        const r = stage.getBoundingClientRect();
        zoomAt(ev.deltaY < 0 ? 1.15 : 1 / 1.15, ev.clientX - r.left, ev.clientY - r.top);
      },
      { passive: false }
    );
    stage.addEventListener('dblclick', (ev) => {
      const r = stage.getBoundingClientRect();
      if (st.s > st.fit * 1.05) fitView();
      else zoomAt(2 / st.s, ev.clientX - r.left, ev.clientY - r.top);
    });
    const onKey = (ev) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        imgCloseViewer();
      }
    };
    document.addEventListener('keydown', onKey, true);
    let ro = null;
    try {
      ro = new ResizeObserver(() => {
        if (img.style.display !== 'none' && Math.abs(st.s - st.fit) < 1e-6) fitView();
      });
      ro.observe(stage);
    } catch (e) {
      ro = null;
    }
    let blobUrl = null;
    win._roCleanup = () => {
      document.removeEventListener('keydown', onKey, true);
      if (ro) ro.disconnect();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };

    const fail = (text) => {
      msg.style.display = 'flex';
      msg.textContent = text;
    };
    const show = (src, viaBlob) =>
      new Promise((resolve) => {
        img.onload = () => {
          msg.style.display = 'none';
          img.style.display = 'block';
          fitView();
          resolve(true);
        };
        img.onerror = () => resolve(false);
        if (viaBlob) img.removeAttribute('referrerpolicy');
        else img.referrerPolicy = 'no-referrer';
        img.src = src;
      });
    imgResolve(url).then(async (direct) => {
      if (!document.body.contains(win)) return;
      if (!direct) {
        fail(L('Nu am găsit o imagine la acest link. Folosește ↗ ca să-l deschizi.', 'No image found at this link. Use ↗ to open it.'));
        return;
      }
      title.textContent = direct;
      if (await show(direct, false)) return;
      // The host refused a direct <img> - get the bytes ourselves.
      const r = await imgGm(direct, 'blob');
      if (!document.body.contains(win)) return;
      if (r && r.response) {
        blobUrl = URL.createObjectURL(r.response);
        if (await show(blobUrl, true)) return;
      }
      fail(L('Imaginea nu a putut fi încărcată. Folosește ↗ ca să deschizi linkul.', 'The image could not be loaded. Use ↗ to open the link.'));
    });
  }

  function imgRemoveAll() {
    document.querySelectorAll(`.${IMG_BTN_CLASS}`).forEach((b) => b.remove());
    document.querySelectorAll('a[data-ro-img]').forEach((a) => delete a.dataset.roImg);
    imgCloseViewer();
  }

  // ---------------------------------------------------------------------
  // Junction Box: warning about routes that are not allowed (v0.47, Paul:
  // "când creez un JB nou sau interacționez cu un JB sau dau click pe un JB
  // să îmi apară o avertizare să îmi spună dinspre ce segmente înspre ce
  // segment e interzis" - only then, not all the time on the map; a bug
  // sometimes recreates a JB with its main route disabled).
  // While exactly one JB is selected (clicked, just created or being
  // edited), its routes (`BigJunctions.getAllPossibleTurns`) are checked;
  // the ones with `isAllowed: false` are listed in a small window under the
  // toolbar, with the reason (restriction type / schedule) and "show on the
  // map" (the route drawn through the box). The list refreshes when the
  // routes change; closing it hides it until the routes change again.
  // ---------------------------------------------------------------------
  const JB_WARN_ID = 'wme-ro-tools-jb-warn';
  const JB_POLL_MS = 700;
  const JB_ROUTE_LAYER = 'wme-ro-tools-jb-route';
  const jbState = { sig: '', dismissedSig: '', layer: false, saved: null, pendingSave: null };

  function jbSegName(id) {
    try {
      const seg = sdk.DataModel.Segments.getById({ segmentId: id });
      const st = seg && seg.primaryStreetId != null ? sdk.DataModel.Streets.getById({ streetId: seg.primaryStreetId }) : null;
      return (st && st.name) || L('fără nume', 'no name');
    } catch (e) {
      return '?';
    }
  }

  // Where a segment lies relative to the JB centre ("N", "SE"...), so two
  // routes on the same road can be told apart ("DN1 (S) → DN1 (N)").
  function jbSide(segId, center) {
    try {
      const seg = sdk.DataModel.Segments.getById({ segmentId: segId });
      const c = seg && seg.geometry.coordinates;
      if (!c || !center) return '';
      const p = c[Math.floor(c.length / 2)];
      const k = Math.cos((center[1] * Math.PI) / 180);
      const ang = (Math.atan2((p[0] - center[0]) * k, p[1] - center[1]) * 180) / Math.PI;
      const names = LANG === 'ro' ? ['N', 'NE', 'E', 'SE', 'S', 'SV', 'V', 'NV'] : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      return names[Math.round(((ang + 360) % 360) / 45) % 8];
    } catch (e) {
      return '';
    }
  }

  function jbCenter(id) {
    try {
      const jb = sdk.DataModel.BigJunctions.getById({ bigJunctionId: id });
      const ring = jb && jb.geometry && jb.geometry.coordinates && jb.geometry.coordinates[0];
      if (!ring || !ring.length) return null;
      let x = 0;
      let y = 0;
      ring.forEach((p) => {
        x += p[0];
        y += p[1];
      });
      return [x / ring.length, y / ring.length];
    } catch (e) {
      return null;
    }
  }

  // Readable reason of a route that is not allowed.
  function jbReason(t) {
    const rs = t.restrictions || [];
    if (!rs.length) return L('interzisă', 'not allowed');
    return rs
      .map((r) => {
        const type = r.defaultType === 'DIFFICULT' ? L('viraj dificil', 'difficult turn') : r.defaultType === 'BLOCKED' ? L('blocată', 'blocked') : L(`restricție ${String(r.defaultType || '').toLowerCase()}`, `restriction ${String(r.defaultType || '').toLowerCase()}`);
        const tf = (r.timeFrames || [])[0];
        const always = !tf || ((!tf.weekdays || tf.weekdays.length === 7) && !tf.fromTime && !tf.toTime && !tf.startDate && !tf.endDate);
        const veh = r.vehicleRules && Object.keys(r.vehicleRules).length ? L(', doar anumite vehicule', ', some vehicles only') : '';
        return `${type}${always ? L(', permanent', ', always') : L(', după program', ', on a schedule')}${veh}`;
      })
      .join('; ');
  }

  function jbRouteLayer() {
    if (jbState.layer) return true;
    try {
      sdk.Map.addLayer({
        layerName: JB_ROUTE_LAYER,
        styleRules: [
          { predicate: (p) => p.kind === 'path', style: { strokeColor: '#e5484d', strokeWidth: 8, strokeOpacity: 0.85 } },
          { predicate: (p) => p.kind === 'end', style: { strokeColor: '#ff9800', strokeWidth: 8, strokeOpacity: 0.9, strokeDashstyle: 'dash' } },
        ],
      });
      jbState.layer = true;
    } catch (e) {
      console.warn(`${SCRIPT_NAME}: stratul pentru rutele JB nu a putut fi creat.`, e);
    }
    return jbState.layer;
  }

  function jbClearRoute() {
    if (!jbState.layer) return;
    try {
      sdk.Map.removeAllFeaturesFromLayer({ layerName: JB_ROUTE_LAYER });
    } catch (e) {
      // ignore
    }
  }

  function jbShowRoute(t) {
    if (!jbRouteLayer()) return;
    jbClearRoute();
    const feats = [];
    const add = (id, kind) => {
      try {
        const seg = sdk.DataModel.Segments.getById({ segmentId: id });
        if (seg) feats.push({ type: 'Feature', id: `jb-${kind}-${id}-${feats.length}`, geometry: seg.geometry, properties: { kind } });
      } catch (e) {
        // not loaded
      }
    };
    add(t.fromSegmentId, 'end');
    (t.segmentPath || []).forEach((id) => add(id, 'path'));
    add(t.toSegmentId, 'end');
    try {
      sdk.Map.addFeaturesToLayer({ layerName: JB_ROUTE_LAYER, features: feats });
    } catch (e) {
      // ignore
    }
  }

  function jbHide() {
    const el = document.getElementById(JB_WARN_ID);
    if (el) el.remove();
    jbClearRoute();
  }

  // Routes of a JB: { turns, bad } (bad = isAllowed === false).
  function jbRoutes(id) {
    let turns = [];
    try {
      turns = sdk.DataModel.BigJunctions.getAllPossibleTurns({ bigJunctionId: id }) || [];
    } catch (e) {
      turns = [];
    }
    return { turns, bad: turns.filter((x) => x && x.isAllowed === false) };
  }

  // JBs created / changed and not saved yet (legacy model: isNew / isUpdated).
  function jbUnsavedIds() {
    const col = window.W && window.W.model && window.W.model.bigJunctions;
    if (!col) return [];
    let arr = [];
    try {
      arr = typeof col.getObjectArray === 'function' ? col.getObjectArray() : Object.values(col.objects || {});
    } catch (e) {
      arr = [];
    }
    return arr.filter((o) => o && ((o.isNew && o.isNew()) || (o.isUpdated && o.isUpdated()))).map((o) => o.attributes.id);
  }

  // entries: [{ id, bad, total }]; mode: 'live' (selected / unsaved JB) or
  // 'saved' (found after "Salvează" - stays until closed).
  function jbRender(entries, mode) {
    const t = currentTheme();
    let box = document.getElementById(JB_WARN_ID);
    if (!box) {
      box = document.createElement('div');
      box.id = JB_WARN_ID;
      box.className = 'save-popover'; // native look, dark / light
      document.body.appendChild(box);
    }
    const toolbar = document.querySelector('.toolbar');
    const top = toolbar ? toolbar.getBoundingClientRect().bottom + 8 : 50;
    box.style.cssText = `position:fixed; top:${Math.round(top)}px; left:50%; transform:translateX(-50%); z-index:8; width:480px; max-width:calc(100vw - 32px); max-height:55vh; overflow:auto; box-sizing:border-box; padding:12px 16px 14px; font:12px/1.4 Rubik, Arial, sans-serif;`;
    box.textContent = '';
    const nBad = entries.reduce((n, e) => n + e.bad.length, 0);
    const head = document.createElement('div');
    head.style.cssText = 'display:flex; align-items:center; gap:6px;';
    const alert = document.createElement('wz-alert');
    alert.setAttribute('level', 'page');
    alert.setAttribute('variant', mode === 'saved' ? 'danger' : 'warning');
    alert.style.cssText = 'flex:1; min-width:0;';
    const at = document.createElement('span');
    at.setAttribute('slot', 'header');
    if (mode === 'saved') {
      at.textContent = L(`Salvat: ${entries.length === 1 ? 'un Junction Box are' : `${entries.length} Junction Box-uri au`} ${nBad} ${nBad === 1 ? 'rută nepermisă' : 'rute nepermise'}`, `Saved: ${entries.length === 1 ? 'a Junction Box has' : `${entries.length} Junction Boxes have`} ${nBad} ${nBad === 1 ? 'route' : 'routes'} not allowed`);
    } else {
      const e0 = entries[0];
      at.textContent = L(`Junction Box: ${e0.bad.length} din ${e0.total} ${e0.total === 1 ? 'rută' : 'rute'} ${e0.bad.length === 1 ? 'nepermisă' : 'nepermise'}`, `Junction Box: ${e0.bad.length} of ${e0.total} ${e0.total === 1 ? 'route' : 'routes'} not allowed`);
    }
    alert.appendChild(at);
    head.appendChild(alert);
    head.appendChild(
      savedWarnIconButton('w-icon-x', mode === 'saved' ? L('Închide', 'Close') : L('Ascunde (reapare dacă rutele se schimbă)', 'Hide (comes back if the routes change)'), () => {
        if (mode === 'saved') jbState.saved = null;
        else jbState.dismissedSig = jbState.sig;
        jbState.sig = '';
        jbHide();
      })
    );
    box.appendChild(head);
    if (mode === 'saved') {
      const note = document.createElement('div');
      note.style.cssText = 'opacity:0.8; margin-top:6px;';
      note.textContent = L('După salvare WME ar trebui să lase toate rutele permise - verifică dacă e intenționat (ex. o bretea care ocolește intersecția) sau e bug-ul care dezactivează ruta principală.', 'After saving WME should leave all routes allowed - check whether it is intended (e.g. a slip road around the junction) or the bug that disables the main route.');
      box.appendChild(note);
    }
    entries.forEach((e) => {
      const center = jbCenter(e.id);
      const side = (segId) => {
        const x = jbSide(segId, center);
        return x ? ` (${x})` : '';
      };
      if (entries.length > 1 || mode === 'saved') {
        const gh = document.createElement('div');
        gh.style.cssText = 'display:flex; align-items:center; justify-content:space-between; margin-top:10px; font-weight:600;';
        const gt = document.createElement('span');
        gt.textContent = L(`Junction Box ${e.id} - ${e.bad.length} din ${e.total} nepermise`, `Junction Box ${e.id} - ${e.bad.length} of ${e.total} not allowed`);
        gh.appendChild(gt);
        gh.appendChild(
          savedWarnIconButton('w-icon-recenter', L('Selectează JB-ul', 'Select the JB'), () => {
            try {
              const c = jbCenter(e.id);
              if (c) sdk.Map.setMapCenter({ lonLat: { lon: c[0], lat: c[1] } });
              sdk.Editing.setSelection({ selection: { objectType: 'bigJunction', ids: [e.id] } });
            } catch (err) {
              // not loaded
            }
          })
        );
        box.appendChild(gh);
      }
      e.bad.forEach((r) => {
        const row = document.createElement('div');
        row.style.cssText = `display:flex; align-items:flex-start; gap:6px; border-top:1px solid ${t.menuBorder}; padding:6px 2px; margin-top:6px;`;
        const c = document.createElement('div');
        c.style.cssText = 'flex:1; min-width:0;';
        const l1 = document.createElement('div');
        l1.style.fontWeight = '600';
        l1.textContent = L(`Dinspre ${jbSegName(r.fromSegmentId)}${side(r.fromSegmentId)} → spre ${jbSegName(r.toSegmentId)}${side(r.toSegmentId)}`, `From ${jbSegName(r.fromSegmentId)}${side(r.fromSegmentId)} → to ${jbSegName(r.toSegmentId)}${side(r.toSegmentId)}`);
        const l2 = document.createElement('div');
        l2.style.cssText = 'opacity:0.75;';
        l2.textContent = L(`segment ${r.fromSegmentId} → ${r.toSegmentId} · prin ${(r.segmentPath || []).length} ${(r.segmentPath || []).length === 1 ? 'segment' : 'segmente'} · ${jbReason(r)}`, `segment ${r.fromSegmentId} → ${r.toSegmentId} · through ${(r.segmentPath || []).length} segment(s) · ${jbReason(r)}`);
        c.append(l1, l2);
        row.appendChild(c);
        row.appendChild(savedWarnIconButton('w-icon-recenter', L('Arată ruta pe hartă (mouse deasupra)', 'Show the route on the map (hover)'), () => jbShowRoute(r)));
        row.addEventListener('mouseenter', () => jbShowRoute(r));
        row.addEventListener('mouseleave', jbClearRoute);
        box.appendChild(row);
      });
    });
  }

  function jbPoll() {
    if (!settings.jbWarnings) {
      if (jbState.sig) {
        jbState.sig = '';
        jbState.saved = null;
        jbHide();
      }
      return;
    }
    // After a save with a problem: that list stays until closed.
    if (jbState.saved) {
      const sig = `saved|${jbState.saved.map((e) => `${e.id}:${e.bad.length}`).join(',')}`;
      if (sig !== jbState.sig || !document.getElementById(JB_WARN_ID)) {
        jbState.sig = sig;
        jbRender(jbState.saved, 'saved');
      }
      return;
    }
    // The selected JB, else a JB created / changed and not saved yet (v0.47.4:
    // also right after creating one, even if WME does not select it).
    let sel = null;
    try {
      sel = sdk.Editing.getSelection();
    } catch (e) {
      sel = null;
    }
    const selId = sel && sel.objectType === 'bigJunction' && sel.ids && sel.ids.length === 1 ? sel.ids[0] : null;
    const ids = selId != null ? [selId] : jbUnsavedIds();
    const entries = [];
    ids.forEach((id) => {
      const r = jbRoutes(id);
      if (r.bad.length) entries.push({ id, bad: r.bad, total: r.turns.length });
    });
    const sig = entries.map((e) => `${e.id}|${e.total}|${e.bad.map((x) => `${x.id}:${(x.restrictions || []).length}`).join(',')}`).join(';');
    if (sig === jbState.sig && (document.getElementById(JB_WARN_ID) || !entries.length || sig === jbState.dismissedSig)) return;
    jbState.sig = sig;
    if (!entries.length || sig === jbState.dismissedSig) {
      jbHide();
      return;
    }
    jbRender(entries, 'live');
  }

  // --- check after "Salvează" (v0.47.4) ----------------------------------
  // Before the save: remember the JBs being created / changed (+ the
  // selected one) by their segments and centre - new JBs and segments get
  // new ids when saved. After the save: find them again and check routes;
  // if any is not allowed, a list that stays until closed.
  function jbBeforeSave() {
    if (!settings.jbWarnings) return;
    const col = window.W && window.W.model && window.W.model.bigJunctions;
    const ids = new Set(jbUnsavedIds());
    try {
      const sel = sdk.Editing.getSelection();
      if (sel && sel.objectType === 'bigJunction') (sel.ids || []).forEach((x) => ids.add(x));
    } catch (e) {
      // ignore
    }
    jbState.pendingSave = [...ids].map((id) => {
      const o = col && col.getObjectById(id);
      return { id, segIds: (o && o.attributes && o.attributes.segIDs) || [], center: jbCenter(id) };
    });
  }

  function jbAfterSave() {
    const recs = jbState.pendingSave || [];
    jbState.pendingSave = null;
    if (!recs.length || !settings.jbWarnings) return;
    // Give WME time to reload the saved objects (new ids).
    setTimeout(() => {
      let all = [];
      try {
        all = sdk.DataModel.BigJunctions.getAll() || [];
      } catch (e) {
        all = [];
      }
      const found = new Map();
      recs.forEach((rec) => {
        let jb = all.find((x) => x.id === rec.id);
        if (!jb && rec.segIds.length) jb = all.find((x) => (x.segmentIds || []).some((sid) => rec.segIds.includes(sid)));
        if (!jb && rec.center) {
          let best = 40; // m
          all.forEach((x) => {
            const c = jbCenter(x.id);
            if (!c) return;
            const d = savedWarnPointToSegmentM(rec.center, c, c);
            if (d < best) {
              best = d;
              jb = x;
            }
          });
        }
        if (jb) found.set(jb.id, jb);
      });
      const entries = [];
      found.forEach((jb) => {
        const r = jbRoutes(jb.id);
        if (r.bad.length) entries.push({ id: jb.id, bad: r.bad, total: r.turns.length });
      });
      if (!entries.length) return;
      jbState.saved = entries;
      jbState.sig = '';
      jbPoll();
    }, 2500);
  }

  // ---------------------------------------------------------------------
  // Edit suggestions helper (v0.44 / v0.45, Paul): for a map edit
  // suggestion ("Sugestie hartă" window, `#ISSUE_WINDOW_MAP_SUGGESTION`):
  // - "Analiză modificări" panel: every proposed change with a status
  //   (correct / wrong / I'll redo it) and an explanation; the composed
  //   plain-text message goes to the rejection dialog or to the WME chat
  //   with the suggester ("Trimite în chat" - Paul presses Send himself);
  // - the native rejection dialog gets bigger, a list of the changes to
  //   insert at the cursor, "Inserează analiza" and a per-suggestion draft
  //   (the native "Anulează" / X closes the whole suggestion window);
  // - after rejecting, the changes go to a list at the top right (kept in
  //   localStorage until deleted) where every change not marked wrong can
  //   be reproduced as an ordinary UNSAVED edit: new segment, road type,
  //   street name, house number, flags (unpaved...), turns incl. U-turns.
  // Data: the React props of the suggestion window (`suggestionChanges`,
  // `editSuggestion`). Nothing is sent to Waze by the script: rejecting
  // and sending chat messages are always the native buttons.
  // ---------------------------------------------------------------------
  const ES_PANEL_SEL = '#ISSUE_WINDOW_MAP_SUGGESTION';
  const ES_DIALOG_SEL = 'wz-dialog.suggestion-rejection-dialog';
  const ES_ANALYSIS_ID = 'wme-ro-tools-es-analysis';
  const ES_BAR_CLASS = 'wme-ro-tools-es-bar';
  const ES_DLG_BOX_CLASS = 'wme-ro-tools-es-dlg';
  const ES_LIST_ID = 'wme-ro-tools-es-apply';
  const ES_LIST_BTN_ID = 'wme-ro-tools-es-apply-btn';
  const LS_ES_DRAFTS = 'wme-ro-tools.esDrafts';
  const LS_ES_QUEUE = 'wme-ro-tools.esApplyQueue';
  // v0.45.8 (Paul): drafts are kept 3 days, and dropped once the suggestion
  // is approved or rejected.
  const ES_DRAFT_MAX_AGE_MS = 3 * 24 * 3600 * 1000;
  const ES_POLL_MS = 500;
  const ES_NEARBY_STREET_M = 250;

  const esState = {
    lastCtx: null, // last read suggestion context (kept while the dialog is open)
    pendingRejectId: null, // suggestion rejected - move it to the list once the window closes
    pendingApproveId: null, // suggestion approved - drop its draft once the window closes
    listOpen: true,
    listCollapsed: false,
    listPanel: null,
    listBtn: null,
  };

  // Segment boolean flags a suggestion can change (attribute name ->
  // updateSegment flagAttributes key + label).
  const ES_FLAGS = {
    unpaved: { flag: 'unpaved', label: () => L('Neasfaltat', 'Unpaved') },
    headlights: { flag: 'headlightsRequired', label: () => L('Faruri obligatorii', 'Headlights required') },
    tunnel: { flag: 'tunnel', label: () => L('Tunel', 'Tunnel') },
    nearbyHOV: { flag: 'nearbyHOV', label: () => L('HOV în apropiere', 'Nearby HOV') },
    beacons: { flag: 'beacons', label: () => L('Balize', 'Beacons') },
  };

  function esLoadJson(key, def) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || 'null');
      return v == null ? def : v;
    } catch (e) {
      return def;
    }
  }

  function esSaveJson(key, v) {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch (e) {
      // storage full / unavailable - kept only in memory
    }
  }

  function esLoadDrafts() {
    const all = esLoadJson(LS_ES_DRAFTS, {}) || {};
    const now = Date.now();
    Object.keys(all).forEach((k) => {
      if (!all[k] || now - (all[k].at || 0) > ES_DRAFT_MAX_AGE_MS) delete all[k];
    });
    return all;
  }

  function esDraft(esId) {
    const d = esLoadDrafts()[esId] || {};
    return { at: Date.now(), msg: '', statuses: {}, notes: {}, ...d };
  }

  function esDeleteDraft(esId) {
    const all = esLoadDrafts();
    if (!all[esId]) return;
    delete all[esId];
    esSaveJson(LS_ES_DRAFTS, all);
  }

  function esSaveDraft(esId, d) {
    const all = esLoadDrafts();
    d.at = Date.now();
    all[esId] = d;
    esSaveJson(LS_ES_DRAFTS, all);
  }

  function esFiber(el) {
    const k = el && Object.keys(el).find((x) => x.startsWith('__reactFiber'));
    return k ? el[k] : null;
  }

  function esStreetName(streetId) {
    if (streetId == null) return '';
    try {
      const st = sdk.DataModel.Streets.getById({ streetId });
      return (st && st.name) || '';
    } catch (e) {
      return '';
    }
  }

  // Genitive in Romanian ("capătul B al segmentului nou").
  function esSegmentLabel(segId) {
    if (segId < 0) return L('segmentului nou', 'the new segment');
    let seg = null;
    try {
      seg = sdk.DataModel.Segments.getById({ segmentId: segId });
    } catch (e) {
      seg = null;
    }
    const name = seg && esStreetName(seg.primaryStreetId);
    return name ? L(`străzii ${name}`, name) : L(`segmentului ${segId}`, `segment ${segId}`);
  }

  function esMidPoint(geometry) {
    const c = geometry && geometry.coordinates;
    if (!c || !c.length) return null;
    if (typeof c[0] === 'number') return c.slice(0, 2);
    return c[Math.floor(c.length / 2)].slice(0, 2);
  }

  // "Str. Sg. Petrache Florea 33" -> "Str. Sg. Petrache Florea": users often
  // type the house number into the street name.
  function esCleanStreetName(name) {
    return String(name || '').replace(/\s+(nr\.?\s*)?\d+\s*[A-Za-z]?$/i, '').trim();
  }

  function esParseGuidance(v) {
    if (v == null || v === 'null' || v === '') return null;
    if (typeof v === 'object') return v;
    try {
      return JSON.parse(String(v));
    } catch (e) {
      return null;
    }
  }

  // Shield image from the Waze sign renderer (what WME's own turn
  // instruction preview uses): <renderer>/<signType>?text=<signText>.
  function esShieldUrl(type, text) {
    const env = new URLSearchParams(location.search).get('env') || 'row';
    const host = env === 'usa' ? 'renderer-am' : env === 'il' ? 'renderer-il' : 'renderer-row';
    return `https://${host}.waze.com/renderer/v1/signs/${encodeURIComponent(type)}?text=${encodeURIComponent(text || '')}`;
  }

  // "$RS-0 » X" -> [{shield}, ' » X'].
  function esGuidanceTokens(str, g) {
    const out = [];
    String(str || '')
      .split(/(\$RS-\d+)/)
      .forEach((part) => {
        const m = /^\$(RS-\d+)$/.exec(part);
        const sh = m && g.roadShields && g.roadShields[m[1]];
        if (sh) out.push({ shield: sh });
        else if (part) out.push({ text: part });
      });
    return out;
  }

  function esGuidanceTokensText(str, g) {
    return esGuidanceTokens(str, g)
      .map((t) => (t.shield ? `[${tiShieldCode({ signType: t.shield.type, signText: t.shield.text })}]${t.shield.direction ? ` ${t.shield.direction}` : ''}` : t.text))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function esExitSignsText(g) {
    return (g.exitSigns || []).map((x) => (x && (x.text || x.signText)) || '').filter(Boolean).join(', ');
  }

  // Plain-text form (message, rejection dialog).
  function esGuidanceText(g) {
    const parts = [];
    const main = esGuidanceTokensText(g.visualInstruction, g);
    const tow = esGuidanceTokensText(g.towards, g);
    const ex = esExitSignsText(g);
    if (ex) parts.push(`${L('Ieșire', 'Exit')}: ${ex}`);
    if (main) parts.push(`${L('Principal', 'Main')}: ${main}`);
    if (tow) parts.push(`${L('Înspre', 'Towards')}: ${tow}`);
    if (g.tts) parts.push(`TTS: „${String(g.tts).replace(/\s+/g, ' ').trim()}”`);
    return parts.join('; ') || L('instrucțiune goală', 'empty instruction');
  }

  // Readable block with the shield images.
  function esGuidanceEl(g, struck) {
    const box = document.createElement('div');
    box.style.cssText = `font-size:12px; margin-top:3px; padding:4px 6px; border-left:3px solid ${struck ? '#e5484d' : '#2db84c'}; ${struck ? 'opacity:0.65;' : ''}`;
    if (!g) {
      box.textContent = L('fără instrucțiune', 'no instruction');
      if (struck) box.style.textDecoration = 'line-through';
      return box;
    }
    const line = (label, str) => {
      const toks = esGuidanceTokens(str, g);
      if (!toks.length) return;
      const r = document.createElement('div');
      r.style.cssText = 'display:flex; align-items:center; flex-wrap:wrap; gap:4px; margin:1px 0;';
      const l = document.createElement('span');
      l.style.cssText = 'opacity:0.7; min-width:58px;';
      l.textContent = `${label}:`;
      r.appendChild(l);
      toks.forEach((t) => {
        if (t.shield) {
          const img = document.createElement('img');
          img.src = esShieldUrl(t.shield.type, t.shield.text);
          img.alt = tiShieldCode({ signType: t.shield.type, signText: t.shield.text });
          img.title = img.alt;
          img.style.cssText = 'height:24px; width:auto; vertical-align:middle;';
          r.appendChild(img);
          if (t.shield.direction) {
            const d = document.createElement('span');
            d.textContent = t.shield.direction;
            r.appendChild(d);
          }
        } else {
          const sp = document.createElement('span');
          sp.textContent = t.text.trim();
          if (sp.textContent) r.appendChild(sp);
        }
      });
      box.appendChild(r);
    };
    const ex = esExitSignsText(g);
    if (ex) {
      const r = document.createElement('div');
      r.textContent = `${L('Ieșire', 'Exit')}: ${ex}`;
      box.appendChild(r);
    }
    line(L('Principal', 'Main'), g.visualInstruction);
    line(L('Înspre', 'Towards'), g.towards);
    if (g.tts) {
      const r = document.createElement('div');
      r.style.cssText = 'margin:1px 0;';
      const l = document.createElement('span');
      l.style.cssText = 'opacity:0.7; margin-right:4px;';
      l.textContent = 'TTS:';
      const v = document.createElement('span');
      v.textContent = `„${String(g.tts).replace(/\s+/g, ' ').trim()}”`;
      r.append(l, v);
      box.appendChild(r);
    }
    return box;
  }

  // --- geometry changes ---------------------------------------------------
  const ES_GEOM_LAYER = 'wme-ro-tools-es-geometry';
  let esGeomLayerReady = false;

  function esLineOf(v) {
    let g = v;
    if (typeof g === 'string') {
      try {
        g = JSON.parse(g);
      } catch (e) {
        return null;
      }
    }
    return g && g.type === 'LineString' && Array.isArray(g.coordinates) ? { type: 'LineString', coordinates: g.coordinates.map((c) => c.slice(0, 2)) } : null;
  }

  function esLenM(line) {
    const c = (line && line.coordinates) || [];
    let m = 0;
    for (let i = 1; i < c.length; i++) {
      const k = Math.cos((((c[i][1] + c[i - 1][1]) / 2) * Math.PI) / 180);
      const dx = (c[i][0] - c[i - 1][0]) * 111320 * k;
      const dy = (c[i][1] - c[i - 1][1]) * 111320;
      m += Math.sqrt(dx * dx + dy * dy);
    }
    return m;
  }

  function esGeomSummary(line) {
    if (!line) return '';
    const n = line.coordinates.length;
    return L(`${n} puncte, ${Math.round(esLenM(line))} m`, `${n} points, ${Math.round(esLenM(line))} m`);
  }

  // Vertices present only in one of the two lines (± ~0.5 m).
  function esVertexDiff(a, b) {
    const same = (p, q) => Math.abs(p[0] - q[0]) < 6e-6 && Math.abs(p[1] - q[1]) < 4e-6;
    const ca = (a && a.coordinates) || [];
    const cb = (b && b.coordinates) || [];
    return { added: cb.filter((p) => !ca.some((q) => same(p, q))), removed: ca.filter((p) => !cb.some((q) => same(p, q))) };
  }

  // Short description of what changed ("+1 punct de geometrie, +3 m").
  function esGeomChangeText(it) {
    if (!it.geomOld) return '';
    const d = esVertexDiff(it.geomOld, it.geomNew);
    const parts = [];
    if (d.added.length) parts.push(L(`${d.added.length} ${d.added.length === 1 ? 'punct adăugat / mutat' : 'puncte adăugate / mutate'}`, `${d.added.length} point(s) added / moved`));
    if (d.removed.length) parts.push(L(`${d.removed.length} ${d.removed.length === 1 ? 'punct eliminat / mutat' : 'puncte eliminate / mutate'}`, `${d.removed.length} point(s) removed / moved`));
    const dl = Math.round(esLenM(it.geomNew) - esLenM(it.geomOld));
    parts.push(L(`lungime ${dl >= 0 ? '+' : ''}${dl} m`, `length ${dl >= 0 ? '+' : ''}${dl} m`));
    return parts.join(', ');
  }

  function esGeomLayer() {
    if (esGeomLayerReady) return true;
    try {
      sdk.Map.addLayer({
        layerName: ES_GEOM_LAYER,
        styleRules: [
          { predicate: (p) => p.kind === 'old', style: { strokeColor: '#e5484d', strokeWidth: 9, strokeOpacity: 0.85, strokeDashstyle: 'dash' } },
          { predicate: (p) => p.kind === 'new', style: { strokeColor: '#2db84c', strokeWidth: 5, strokeOpacity: 0.95 } },
          { predicate: (p) => p.kind === 'added', style: { pointRadius: 7, fillColor: '#2db84c', fillOpacity: 1, strokeColor: '#fff', strokeWidth: 2 } },
          { predicate: (p) => p.kind === 'removed', style: { pointRadius: 7, fillColor: '#e5484d', fillOpacity: 1, strokeColor: '#fff', strokeWidth: 2 } },
        ],
      });
      esGeomLayerReady = true;
    } catch (e) {
      console.warn(`${SCRIPT_NAME}: stratul pentru geometrie nu a putut fi creat.`, e);
    }
    return esGeomLayerReady;
  }

  function esGeomClear() {
    if (!esGeomLayerReady) return;
    try {
      sdk.Map.removeAllFeaturesFromLayer({ layerName: ES_GEOM_LAYER });
    } catch (e) {
      // ignore
    }
  }

  // which: 'old' | 'new' - draws that line (+ the vertices that differ).
  function esGeomShow(it, which) {
    if (!esGeomLayer()) return;
    esGeomClear();
    const line = which === 'old' ? it.geomOld : it.geomNew;
    if (!line) return;
    const d = esVertexDiff(it.geomOld, it.geomNew);
    const pts = which === 'old' ? d.removed.map((c) => ['removed', c]) : d.added.map((c) => ['added', c]);
    const feats = [{ type: 'Feature', id: `es-geom-${which}`, geometry: line, properties: { kind: which } }];
    pts.forEach(([kind, c], i) => feats.push({ type: 'Feature', id: `es-geom-${kind}-${i}`, geometry: { type: 'Point', coordinates: c }, properties: { kind } }));
    try {
      sdk.Map.addFeaturesToLayer({ layerName: ES_GEOM_LAYER, features: feats });
    } catch (e) {
      console.warn(`${SCRIPT_NAME}: geometria nu a putut fi desenată.`, e);
    }
  }

  // "veche" / "nouă" chips: hover = show on the map, click = keep it shown
  // and center the map on it (click again = hide).
  function esGeomChips(it) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-top:4px; font-size:11px;';
    let pinned = null;
    const mk = (which, text, color) => {
      const b = document.createElement('span');
      b.textContent = text;
      b.style.cssText = `cursor:pointer; padding:1px 8px; border-radius:10px; border:2px ${which === 'old' ? 'dashed' : 'solid'} ${color};`;
      b.title = L('Treci cu mouse-ul ca să o vezi pe hartă; click = rămâne afișată și centrează harta.', 'Hover to see it on the map; click = keep it shown and center the map.');
      b.addEventListener('mouseenter', () => esGeomShow(it, which));
      b.addEventListener('mouseleave', () => {
        if (pinned) esGeomShow(it, pinned);
        else esGeomClear();
      });
      b.addEventListener('click', () => {
        pinned = pinned === which ? null : which;
        b.style.background = pinned === which ? color : 'transparent';
        [...wrap.children].forEach((x) => {
          if (x !== b && x.dataset.which) x.style.background = 'transparent';
        });
        if (pinned) {
          esGeomShow(it, pinned);
          const p = esMidPoint(pinned === 'old' ? it.geomOld : it.geomNew);
          if (p) {
            try {
              sdk.Map.setMapCenter({ lonLat: { lon: p[0], lat: p[1] } });
            } catch (e) {
              // ignore
            }
          }
        } else esGeomClear();
      });
      b.dataset.which = which;
      return b;
    };
    const lab = document.createElement('span');
    lab.style.opacity = '0.7';
    lab.textContent = L('Pe hartă:', 'On the map:');
    wrap.appendChild(lab);
    if (it.geomOld) wrap.appendChild(mk('old', L('veche', 'old'), '#e5484d'));
    wrap.appendChild(mk('new', L('nouă', 'new'), '#2db84c'));
    const ch = esGeomChangeText(it);
    if (ch) {
      const t = document.createElement('span');
      t.style.opacity = '0.8';
      t.textContent = ch;
      wrap.appendChild(t);
    }
    return wrap;
  }

  function esPlaceOf(it, items) {
    const id = it.kind === 'turn' && it.from ? it.from.seg : it.segmentId;
    if (id != null && id > 0) {
      try {
        const a = sdk.DataModel.Segments.getAddress({ segmentId: id });
        if (a) {
          const street = (a.street && a.street.name) || L('Fără nume', 'No name');
          const city = a.city && !a.city.isEmpty && a.city.name ? a.city.name : '';
          return city ? `${street}, ${city}` : street;
        }
      } catch (e) {
        // not loaded - fall through
      }
    }
    if (id != null && id < 0) {
      const st = items.find((x) => x.kind === 'street' && x.segmentId === id);
      return st ? [st.streetName, st.cityName].filter(Boolean).join(', ') : L('Segment nou', 'New segment');
    }
    const parts = String(it.loc || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (parts.length >= 3 && /^(Județul|Municipiul)\b/i.test(parts[parts.length - 1])) parts.pop();
    return parts.join(', ') || L('Alte modificări', 'Other changes');
  }

  // Changes grouped by street + city, in the order they first appear.
  function esGroupByPlace(items) {
    const groups = [];
    items.forEach((it) => {
      const key = it.place || '';
      let g = groups.find((x) => x.place === key);
      if (!g) {
        g = { place: key, items: [] };
        groups.push(g);
      }
      g.items.push(it);
    });
    return groups;
  }

  function esCountText(n) {
    return L(`${n} ${n === 1 ? 'modificare' : 'modificări'}`, `${n} ${n === 1 ? 'change' : 'changes'}`);
  }

  // Reads the open suggestion window: { esId, author, items } or null.
  function esReadPanel() {
    const panel = document.querySelector(ES_PANEL_SEL);
    if (!panel) return null;
    // One list item per change (a new object has no "description--" block).
    const lis = [...panel.querySelectorAll('wz-list-item')].filter((li) => li.querySelector('[slot="item-key"]'));
    let f = esFiber(lis[0] || panel.querySelector('form'));
    let changes = null;
    let es = null;
    for (let i = 0; i < 40 && f; i++) {
      const p = f.memoizedProps || {};
      if (!changes && Array.isArray(p.suggestionChanges)) changes = p.suggestionChanges;
      if (!es && p.editSuggestion && p.editSuggestion.attributes) es = p.editSuggestion;
      if (changes && es) break;
      f = f.return;
    }
    if (!changes || !es) return null;
    const items = [];
    changes.forEach((c, ci) => {
      const li = lis[ci];
      const locEl = li && li.querySelector('[class*="link--"]');
      const subEl = li && li.querySelector('[slot="subtitle"]');
      const loc = locEl ? locEl.textContent.trim() : subEl ? subEl.textContent.trim() : '';
      const keyEl = li && li.querySelector('[slot="item-key"]');
      // Title = the first innermost div ("Update turn instruction dinspre X către Y").
      const keyTitle = keyEl && [...keyEl.querySelectorAll('div')].find((x) => !x.querySelector('div') && x.textContent.trim());
      const keyText = keyTitle ? keyTitle.textContent.trim() : '';
      const ff = (c.focusedFeatures || [])[0];
      const ffa = ff && ff.attributes;
      const segFromFeature = ffa && ffa.id;
      const ffPoint = ffa && esMidPoint(ffa.geoJSONGeometry);
      const acs = c.attributeChanges || [];
      // A change without attribute changes = a whole new object (segment).
      if (!acs.length) {
        const it = {
          key: `${c.suggestionId || ci}:new`,
          label: keyText || L('Obiect nou', 'New object'),
          oldText: '',
          newText: '',
          loc,
          kind: null,
          point: ffPoint,
        };
        if (ffa && ff.type === 'segment' && ffa.geoJSONGeometry && ffa.geoJSONGeometry.type === 'LineString') {
          it.kind = 'segAdd';
          it.segmentId = ffa.id;
          it.geometry = { type: 'LineString', coordinates: ffa.geoJSONGeometry.coordinates.map((p) => p.slice(0, 2)) };
          it.roadType = ffa.roadType;
          it.fwd = !!ffa.fwdDirection;
          it.rev = !!ffa.revDirection;
        }
        items.push(it);
        return;
      }
      acs.forEach((a, ai) => {
        const it = {
          key: `${c.suggestionId || ci}:${a.id || ai}`,
          label: String(a.displayName || a.name || '').trim(),
          oldText: a.oldValue == null ? '' : String(a.oldValue),
          newText: a.newValue == null ? '' : String(a.newValue),
          loc,
          kind: null,
          point: ffPoint,
        };
        const raw = a.newValueRaw;
        if (a.objectType === 'segment' && a.name === 'roadType' && typeof raw === 'number') {
          it.kind = 'roadType';
          it.segmentId = segFromFeature;
          it.roadType = raw;
        } else if (a.objectType === 'segment' && a.name === 'primaryStreetID' && it.newText) {
          it.kind = 'street';
          it.segmentId = segFromFeature;
          const k = it.newText.lastIndexOf(', ');
          it.streetName = k >= 0 ? it.newText.slice(0, k).trim() : it.newText.trim();
          it.cityName = k >= 0 ? it.newText.slice(k + 2).trim() : '';
        } else if (a.objectType === 'segment' && a.name === 'geometry' && raw && raw.type === 'LineString') {
          // Geometry: shown as points + length (no coordinates in the
          // message) and drawn on the map from the "veche" / "nouă" chips.
          it.kind = 'geometry';
          it.segmentId = segFromFeature;
          it.geomOld = esLineOf(a.oldValueRaw);
          it.geomNew = esLineOf(raw);
          it.oldText = it.geomOld ? esGeomSummary(it.geomOld) : '';
          it.newText = esGeomSummary(it.geomNew);
          it.point = esMidPoint(it.geomNew);
        } else if (a.objectType === 'segment' && ES_FLAGS[a.name] && typeof raw === 'boolean') {
          it.kind = 'flag';
          it.segmentId = segFromFeature;
          it.flag = ES_FLAGS[a.name].flag;
          it.value = raw;
          it.label = ES_FLAGS[a.name].label();
          it.oldText = a.oldValueRaw ? L('Da', 'Yes') : L('Nu', 'No');
          it.newText = raw ? L('Da', 'Yes') : L('Nu', 'No');
        } else if (a.objectType === 'houseNumber' && a.name === 'ADD' && raw && raw.attributes) {
          const h = raw.attributes;
          const pt = h.geoJSONGeometry || h.fractionPoint;
          if (h.number && h.segID && pt && pt.coordinates) {
            it.kind = 'hnAdd';
            it.segmentId = h.segID;
            it.hnNumber = String(h.number);
            it.hnPoint = { type: 'Point', coordinates: pt.coordinates.slice(0, 2) };
            it.point = it.hnPoint.coordinates;
          }
        } else if (a.objectType === 'nodeConnection' && a.name === 'turnGuidance') {
          // Turn instruction: old / new value = JSON strings ({roadShields:
          // {"RS-0": {type, text, direction}}, visualInstruction "$RS-0",
          // towards, tts, exitSigns}). Shown readable, with shield images.
          it.guidance = { old: esParseGuidance(a.oldValue), new: esParseGuidance(a.newValue) };
          it.label = keyText ? keyText.replace(/^Update turn instruction/i, L('Instrucțiune viraj', 'Turn instruction')).replace(/Submitted.*$/, '').trim() : L('Instrucțiune viraj', 'Turn instruction');
          it.oldText = it.guidance.old ? esGuidanceText(it.guidance.old) : '';
          it.newText = it.guidance.new ? esGuidanceText(it.guidance.new) : L('fără instrucțiune', 'no instruction');
        } else if (a.objectType === 'nodeConnection' && raw && raw.fromVertex && raw.toVertex && raw.turnData) {
          // Turn: from/to vertex = {segmentID, direction 'fwd'|'rev'};
          // turnData.state 1 = allowed, 2 = not allowed. Same segment in
          // both = U-turn: fwd -> rev at node B, rev -> fwd at node A.
          const fv = raw.fromVertex;
          const tv = raw.toVertex;
          it.kind = 'turn';
          it.from = { seg: fv.segmentID, fwd: fv.direction === 'fwd' };
          it.to = { seg: tv.segmentID, fwd: tv.direction === 'fwd' };
          it.allowed = raw.turnData.state === 1;
          it.segmentId = fv.segmentID;
          if (fv.segmentID === tv.segmentID) {
            it.uTurn = true;
            it.label = L(`Întoarcere U la capătul ${it.from.fwd ? 'B' : 'A'} al ${esSegmentLabel(fv.segmentID)}`, `U-turn at end ${it.from.fwd ? 'B' : 'A'} of ${esSegmentLabel(fv.segmentID)}`);
          } else {
            it.label = L(`Viraj dinspre ${esSegmentLabel(fv.segmentID)} spre ${esSegmentLabel(tv.segmentID)}`.replace(/(dinspre|spre) străzii /g, '$1 ').replace(/(dinspre|spre) segmentului /g, '$1 segmentul '), `Turn: ${esSegmentLabel(fv.segmentID)} → ${esSegmentLabel(tv.segmentID)}`);
          }
        }
        if (it.kind && !it.segmentId) it.kind = null;
        items.push(it);
      });
    });
    // Street + city of every change (v0.45.6, Paul: group the message by
    // street). From the segment in the model, else the street proposed for
    // that new segment in the same suggestion, else the window's location
    // text without the county.
    items.forEach((it) => {
      it.place = esPlaceOf(it, items);
    });
    // Points for turns on a new segment: take them from that segment.
    items.forEach((it) => {
      if (it.point || it.segmentId == null) return;
      const src = items.find((x) => x.kind === 'segAdd' && x.segmentId === it.segmentId);
      if (src) it.point = esMidPoint(src.geometry);
      else {
        try {
          const seg = sdk.DataModel.Segments.getById({ segmentId: it.segmentId });
          if (seg) it.point = esMidPoint(seg.geometry);
        } catch (e) {
          // not loaded
        }
      }
    });
    const at = es.attributes;
    // The suggester's name is only in the window header ("Sursa: <name>");
    // `createdBy` is a numeric user id.
    const who = panel.querySelector('wz-caption wz-a');
    return { esId: at.id, author: (who && who.textContent.trim()) || '', createdOn: at.createdOn || null, note: String(at.description || '').trim(), items };
  }

  function esItemLine(it) {
    if (it.kind === 'geometry') {
      const ch = esGeomChangeText(it);
      return `${it.label}: ${it.oldText ? `${it.oldText} → ` : ''}${it.newText}${ch ? ` (${ch})` : ''}`;
    }
    if (it.oldText && it.newText) return `${it.label}: ${it.oldText} → ${it.newText}`;
    if (it.newText) return `${it.label}: ${it.newText}`;
    return it.label;
  }

  const ES_STATUS = {
    ok: { icon: '✔', ct: 'es.ok', color: '#2db84c', label: () => L('Corectă', 'Correct') },
    bad: { icon: '✖', ct: 'es.bad', color: '#e5484d', label: () => L('Greșită', 'Wrong') },
    redo: { icon: '↻', ct: 'es.redo', color: '#f18200', label: () => L('O refac eu', "I'll redo it") },
  };

  function esPad2(n) {
    return String(n).padStart(2, '0');
  }

  // Opening of the message (approve / reject template) with the date of the
  // suggestion and, optionally, the suggester's note.
  function esIntro(ctx, mode) {
    const tpl = CT(mode === 'approve' ? 'es.introApprove' : 'es.introReject') || '';
    const dt = ctx.createdOn ? new Date(ctx.createdOn) : null;
    const data = dt ? `${esPad2(dt.getDate())}.${esPad2(dt.getMonth() + 1)}.${dt.getFullYear()}` : '';
    const ora = dt ? `${esPad2(dt.getHours())}:${esPad2(dt.getMinutes())}` : '';
    const note = settings.esIncludeNote && ctx.note ? CT('es.note').replace('{text}', ctx.note) : '';
    return tpl
      .replace(/\{data\}/g, data)
      .replace(/\{ora\}/g, ora)
      .replace(/^[ \t]*\{nota\}[ \t]*\n?/m, note ? `${note}\n` : '')
      .replace(/\{nota\}/g, note)
      .trim();
  }

  // Plain-text message (e-mail / chat; no formatting needed). `mode`:
  // 'approve' | 'reject' - picks the opening text.
  function esComposeMessage(ctx, d, mode) {
    // One block per street: "📍 Strada, Oraș - N modificări" + the observed
    // changes of that street.
    const obs = [];
    esGroupByPlace(ctx.items).forEach((g) => {
      const lines = [];
      g.items.forEach((it) => {
        const st = d.statuses[it.key];
        const note = String(d.notes[it.key] || '').trim();
        if (!st && !note) return;
        const head = st ? `${ES_STATUS[st].icon} ${CT(ES_STATUS[st].ct)}` : '';
        lines.push(`• ${esItemLine(it)}\n  ${[head, note].filter(Boolean).join(': ')}`);
      });
      if (!lines.length) return;
      obs.push(`📍 ${g.place || L('Modificări', 'Changes')} - ${esCountText(g.items.length)}\n${lines.join('\n')}`);
    });
    if (!obs.length) return '';
    const parts = [];
    const intro = esIntro(ctx, mode || d.mode || 'reject');
    if (intro) parts.push(intro);
    parts.push(...obs);
    const outro = CT('es.outro');
    if (outro) parts.push(outro);
    return parts.join('\n\n');
  }

  // "Include the suggester's note" checkbox (remembered in the settings).
  function esNoteCheckbox(ctx, onChange) {
    const lab = document.createElement('label');
    lab.style.cssText = 'display:flex; align-items:center; gap:6px; font-size:12px; cursor:pointer;';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!settings.esIncludeNote;
    cb.addEventListener('change', () => {
      settings.esIncludeNote = cb.checked;
      saveSettings();
      if (onChange) onChange();
    });
    const txt = document.createElement('span');
    txt.textContent = ctx.note ? L('Include nota utilizatorului în mesaj', "Include the user's note in the message") : L('Include nota utilizatorului (sugestia nu are notă)', "Include the user's note (no note on this suggestion)");
    if (ctx.note) lab.title = ctx.note;
    lab.append(cb, txt);
    return lab;
  }

  // --- WME chat with the suggester -------------------------------------
  // The person icon next to the name (`.waze-chat-with-user`) opens the WME
  // chat (same-origin iframe /chat/embed). We put the text in its box; the
  // user presses Send.
  // `done(ok)` is called once the text is in the chat box (or it failed).
  function esSendToChat(author, msg, done) {
    const fin = (ok) => {
      if (done) done(ok);
    };
    const icon = document.querySelector(`${ES_PANEL_SEL} .waze-chat-with-user`);
    if (!icon) {
      phShowToast(L('Nu am găsit butonul de chat al utilizatorului.', "The user's chat button was not found."), true);
      fin(false);
      return;
    }
    icon.click();
    let tries = 0;
    const fill = () => {
      tries++;
      const fr = [...document.querySelectorAll('iframe')].find((x) => /\/chat\/embed/.test(x.src || ''));
      let doc = null;
      try {
        doc = fr && fr.contentDocument;
      } catch (e) {
        doc = null;
      }
      const ta = doc && doc.querySelector('textarea');
      const ready = ta && (!author || (doc.body.innerText || '').includes(author));
      if (!ready) {
        if (tries < 30) setTimeout(fill, 300);
        else {
          navigator.clipboard.writeText(msg).catch(() => {});
          phShowToast(L('Chatul nu s-a deschis la timp - mesajul e în clipboard.', 'The chat did not open in time - the message is in the clipboard.'), true);
          fin(false);
        }
        return;
      }
      const W2 = fr.contentWindow;
      const cur = String(ta.value || '').trim();
      const val = cur ? `${cur}\n\n${msg}` : msg;
      Object.getOwnPropertyDescriptor(W2.HTMLTextAreaElement.prototype, 'value').set.call(ta, val);
      ta.dispatchEvent(new W2.Event('input', { bubbles: true }));
      ta.focus();
      phShowToast(L('Mesajul e în chat - verifică-l și apasă Trimite.', 'The message is in the chat - check it and press Send.'));
      fin(true);
    };
    setTimeout(fill, 400);
  }

  // --- applying a change (unsaved edit) ---------------------------------
  function esSeg(id) {
    try {
      return sdk.DataModel.Segments.getById({ segmentId: Number(id) });
    } catch (e) {
      return null;
    }
  }

  // Segment id in the map now: ids of segments the suggestion created are
  // negative (only in the suggestion) - after "Apply" on the new segment,
  // `group.idMap` points to the real one.
  function esResolveSeg(group, id) {
    const real = group.idMap && group.idMap[id] != null ? group.idMap[id] : id;
    const seg = esSeg(real);
    if (!seg) {
      throw new Error(
        id < 0 && !(group.idMap && group.idMap[id] != null)
          ? L('E pe segmentul nou propus - aplică întâi segmentul nou.', 'It is on the proposed new segment - apply the new segment first.')
          : L('Segmentul nu e încărcat - du harta în zona sugestiei (butonul ⌖).', 'The segment is not loaded - move the map to the suggestion (⌖ button).')
      );
    }
    return seg;
  }

  function esCityFor(seg, cityName) {
    const cur = seg.primaryStreetId != null ? sdk.DataModel.Streets.getById({ streetId: seg.primaryStreetId }) : null;
    let curCity = cur && cur.cityId != null ? sdk.DataModel.Cities.getById({ cityId: cur.cityId }) : null;
    if (!curCity) {
      // New / unnamed segment: borrow the country / county from the
      // nearest segment that has a real city.
      const p = esMidPoint(seg.geometry);
      let best = Infinity;
      for (const s2 of p ? sdk.DataModel.Segments.getAll() : []) {
        const st2 = s2.primaryStreetId != null ? sdk.DataModel.Streets.getById({ streetId: s2.primaryStreetId }) : null;
        const c2 = st2 && st2.cityId != null ? sdk.DataModel.Cities.getById({ cityId: st2.cityId }) : null;
        const g2 = s2.geometry && s2.geometry.coordinates;
        if (!c2 || c2.countryId == null || !g2 || g2.length < 2) continue;
        const d = savedWarnPointToSegmentM(p, g2[0], g2[g2.length - 1]);
        if (d < best) {
          best = d;
          curCity = c2;
        }
      }
    }
    const where = curCity ? { countryId: curCity.countryId, stateId: curCity.stateId } : {};
    let city = sdk.DataModel.Cities.getCity({ cityName: cityName || '', ...where });
    if (!city) city = sdk.DataModel.Cities.addCity({ cityName: cityName || '', ...where });
    if (!city) throw new Error(L('Nu am găsit localitatea.', 'City not found.'));
    return city;
  }

  function esSetStreet(seg, streetName, cityName) {
    const city = esCityFor(seg, cityName);
    let street = sdk.DataModel.Streets.getStreet({ streetName, cityId: city.id });
    if (!street) street = sdk.DataModel.Streets.addStreet({ streetName, cityId: city.id });
    sdk.DataModel.Segments.updateAddress({ segmentId: seg.id, primaryStreetId: street.id });
  }

  // City of the street proposed in the same suggestion (for the "set a name
  // first" path of house numbers).
  function esGroupCity(group) {
    const st = group.items.find((x) => x.kind === 'street');
    return st ? st.cityName : '';
  }

  // Existing street names around a point, nearest first.
  function esNearbyStreetNames(point) {
    if (!point) return [];
    const best = new Map();
    for (const seg of sdk.DataModel.Segments.getAll()) {
      const name = esStreetName(seg.primaryStreetId);
      const c = seg.geometry && seg.geometry.coordinates;
      if (!name || !c || c.length < 2) continue;
      let d = Infinity;
      for (let i = 1; i < c.length; i++) d = Math.min(d, savedWarnPointToSegmentM(point, c[i - 1], c[i]));
      if (d <= ES_NEARBY_STREET_M && (!best.has(name) || best.get(name) > d)) best.set(name, d);
    }
    return [...best.entries()].sort((a, b) => a[1] - b[1]).map((e) => e[0]).slice(0, 10);
  }

  function esSetTurn(group, it) {
    const a = esResolveSeg(group, it.from.seg);
    const b = esResolveSeg(group, it.to.seg);
    const turnId = `${a.id}${it.from.fwd ? 'f' : 'r'}${b.id}${it.to.fwd ? 'f' : 'r'}`;
    try {
      sdk.DataModel.Turns.updateTurn({ turnId, isAllowed: it.allowed });
      return;
    } catch (e) {
      // U-turns at a dead end are not in the SDK data model - fall back to
      // WME's own turn graph action (what the turn arrow does).
    }
    const Wm = window.W && window.W.model;
    const req = window.require;
    if (!Wm || typeof req !== 'function') throw new Error(L('Virajul nu poate fi setat.', 'The turn cannot be set.'));
    const segA = Wm.segments.getObjectById(a.id);
    const segB = Wm.segments.getObjectById(b.id);
    const nodeId = it.from.fwd ? segA.attributes.toNodeID : segA.attributes.fromNodeID;
    const node = Wm.nodes.getObjectById(nodeId);
    const tg = Wm.getTurnGraph();
    const turn = node && tg.getTurnThroughNode(node, segA, segB);
    if (!turn) throw new Error(L('Virajul nu există (segmentele nu sunt conectate).', 'The turn does not exist (segments not connected).'));
    const SetTurn = req('Waze/Model/Graph/Actions/SetTurn');
    Wm.actionManager.add(new SetTurn(tg, turn.withTurnData(turn.getTurnData().withState(it.allowed ? 1 : 2))));
  }

  // Throws Error; `err.needName` = the segment has no street name.
  function esApply(group, it, opts) {
    const o = opts || {};
    if (it.kind === 'segAdd') {
      const id = sdk.DataModel.Segments.addSegment({ geometry: it.geometry, roadType: it.roadType || 1 });
      group.idMap = group.idMap || {};
      group.idMap[it.segmentId] = id;
      const dir = it.fwd && it.rev ? 'TWO_WAY' : it.fwd ? 'A_TO_B' : it.rev ? 'B_TO_A' : null;
      if (dir) {
        // A segment without direction sometimes refuses TWO_WAY directly.
        try {
          sdk.DataModel.Segments.updateSegment({ segmentId: id, direction: dir });
        } catch (e) {
          try {
            sdk.DataModel.Segments.updateSegment({ segmentId: id, direction: 'A_TO_B' });
            if (dir !== 'A_TO_B') sdk.DataModel.Segments.updateSegment({ segmentId: id, direction: dir });
          } catch (e2) {
            // direction stays to be set by hand
          }
        }
      }
      try {
        sdk.Editing.setSelection({ selection: { objectType: 'segment', ids: [id] } });
      } catch (e) {
        // ignore
      }
      return;
    }
    const seg = esResolveSeg(group, it.segmentId);
    if (it.kind === 'roadType') {
      sdk.DataModel.Segments.updateSegment({ segmentId: seg.id, roadType: it.roadType });
    } else if (it.kind === 'flag') {
      sdk.DataModel.Segments.updateSegment({ segmentId: seg.id, flagAttributes: { [it.flag]: it.value } });
    } else if (it.kind === 'geometry') {
      // Keep the segment's current end points (its nodes) - only the
      // inner points come from the suggestion.
      const cur = seg.geometry.coordinates;
      const c = it.geomNew.coordinates.map((x) => x.slice());
      c[0] = cur[0].slice();
      c[c.length - 1] = cur[cur.length - 1].slice();
      sdk.DataModel.Segments.updateSegment({ segmentId: seg.id, geometry: { type: 'LineString', coordinates: c } });
    } else if (it.kind === 'street') {
      esSetStreet(seg, String(o.streetName || it.streetName).trim(), it.cityName);
    } else if (it.kind === 'hnAdd') {
      if (o.streetName) esSetStreet(seg, String(o.streetName).trim(), esGroupCity(group));
      const fresh = esSeg(seg.id);
      if (!esStreetName(fresh && fresh.primaryStreetId)) {
        const err = new Error(L('Segmentul nu are nume de stradă - WME nu permite numere de imobil pe un drum fără nume. Alege un nume mai jos.', 'The segment has no street name - WME does not allow house numbers on an unnamed road. Pick a name below.'));
        err.needName = true;
        throw err;
      }
      sdk.DataModel.HouseNumbers.addHouseNumber({ number: it.hnNumber, point: it.hnPoint, segmentId: seg.id });
    } else if (it.kind === 'turn') {
      esSetTurn(group, it);
    } else {
      throw new Error(L('Modificarea nu se poate reproduce automat.', 'This change cannot be reproduced automatically.'));
    }
  }

  function esGoTo(group, it) {
    if (it.point) {
      try {
        sdk.Map.setMapCenter({ lonLat: { lon: it.point[0], lat: it.point[1] }, zoomLevel: Math.max(sdk.Map.getZoomLevel(), 18) });
      } catch (e) {
        // ignore
      }
    }
    const id = group.idMap && group.idMap[it.segmentId] != null ? group.idMap[it.segmentId] : it.segmentId;
    if (id == null || id < 0) return;
    let tries = 0;
    const sel = () => {
      tries++;
      if (esSeg(id)) {
        try {
          sdk.Editing.setSelection({ selection: { objectType: 'segment', ids: [id] } });
        } catch (e) {
          // ignore
        }
      } else if (tries < 14) setTimeout(sel, 300);
    };
    setTimeout(sel, 250);
  }

  // --- analysis panel (before rejecting) --------------------------------
  function esCloseAnalysis() {
    const el = document.getElementById(ES_ANALYSIS_ID);
    if (el) el.remove();
    esGeomClear();
  }

  function esOpenAnalysis(ctx) {
    esCloseAnalysis();
    const t = currentTheme();
    const d = esDraft(ctx.esId);
    d.snapshot = { esId: ctx.esId, author: ctx.author, items: ctx.items };
    if (!d.mode) d.mode = 'reject';
    esSaveDraft(ctx.esId, d);

    const box = document.createElement('div');
    box.id = ES_ANALYSIS_ID;
    const panel = document.querySelector(ES_PANEL_SEL);
    const pr = panel ? panel.getBoundingClientRect() : null;
    const left = pr ? Math.min(window.innerWidth - 420, pr.right + 10) : 80;
    const top = pr ? Math.max(50, pr.top) : 60;
    box.style.cssText = `position:fixed; left:${Math.max(8, left)}px; top:${top}px; width:400px; max-width:calc(100vw - 16px); max-height:calc(100vh - ${top + 16}px); z-index:100002; display:flex; flex-direction:column; background:${t.menuBg}; color:${t.menuText}; border:1px solid ${t.menuBorder}; border-radius:8px; box-shadow:0 8px 28px rgba(0,0,0,0.45); font:13px/1.4 Rubik, Arial, sans-serif;`;

    const head = document.createElement('div');
    head.style.cssText = `display:flex; align-items:center; gap:8px; padding:10px 12px; border-bottom:1px solid ${t.menuBorder}; cursor:move;`;
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:600; flex:1;';
    title.textContent = L('Analiză modificări propuse', 'Proposed changes - review');
    const x = document.createElement('span');
    x.textContent = '✕';
    x.title = L('Închide (analiza rămâne salvată)', 'Close (the review stays saved)');
    x.style.cssText = 'cursor:pointer; opacity:0.7; padding:0 4px;';
    x.addEventListener('click', esCloseAnalysis);
    head.append(title, x);
    head.addEventListener('pointerdown', (ev) => {
      if (ev.target === x) return;
      const r0 = box.getBoundingClientRect();
      const dx = ev.clientX - r0.left;
      const dy = ev.clientY - r0.top;
      const mv = (e) => {
        box.style.left = `${Math.max(0, e.clientX - dx)}px`;
        box.style.top = `${Math.max(0, e.clientY - dy)}px`;
      };
      const up = () => {
        document.removeEventListener('pointermove', mv, true);
        document.removeEventListener('pointerup', up, true);
      };
      document.addEventListener('pointermove', mv, true);
      document.addEventListener('pointerup', up, true);
    });

    const sub = document.createElement('div');
    sub.style.cssText = 'font-size:11px; opacity:0.75; padding:6px 12px 0;';
    sub.textContent = L(
      `Pentru fiecare modificare a lui ${ctx.author || 'utilizator'}: alege starea și scrie explicația. După respingere, modificările nemarcate „Greșită” apar în lista din dreapta sus, de unde le poți aplica.`,
      `For each change by ${ctx.author || 'the user'}: pick a status and write the explanation. After rejecting, the changes not marked "Wrong" go to the list at the top right, where you can apply them.`
    );

    // Message type (opening text for Copy / chat) + the suggester's note.
    const opts = document.createElement('div');
    opts.style.cssText = 'display:flex; flex-direction:column; gap:6px; padding:8px 12px 0;';
    const modeRow = document.createElement('div');
    modeRow.style.cssText = 'display:flex; align-items:center; gap:6px; flex-wrap:wrap; font-size:12px;';
    const modeLab = document.createElement('span');
    modeLab.textContent = L('Mesaj pentru:', 'Message for:');
    modeRow.appendChild(modeLab);
    const modeBtns = {};
    const paintMode = () => {
      Object.entries(modeBtns).forEach(([k, b]) => {
        const on = d.mode === k;
        b.style.background = on ? (k === 'approve' ? '#2db84c' : '#e5484d') : 'transparent';
        b.style.color = on ? '#fff' : t.menuText;
      });
    };
    [
      ['approve', L('✅ Aprobare', '✅ Approval')],
      ['reject', L('❌ Respingere', '❌ Rejection')],
    ].forEach(([k, text]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.style.cssText = `font-size:11px; padding:1px 8px; border:1px solid ${k === 'approve' ? '#2db84c' : '#e5484d'}; border-radius:10px; cursor:pointer;`;
      b.addEventListener('click', () => {
        d.mode = k;
        esSaveDraft(ctx.esId, d);
        paintMode();
        renderFoot();
      });
      modeBtns[k] = b;
      modeRow.appendChild(b);
    });
    paintMode();
    const modeHint = document.createElement('div');
    modeHint.style.cssText = 'font-size:11px; opacity:0.6;';
    modeHint.textContent = L(
      'Aprobare: mesajul (text de aprobare) merge în chatul WME cu utilizatorul, apoi sugestia se aprobă. Respingere: mesajul merge în fereastra de respingere (Waze îl trimite prin e-mail) și, opțional, și în chat. Mesajul rămâne editabil - în chat apeși tu Trimite.',
      'Approval: the message (approval text) goes to the WME chat with the user, then the suggestion is approved. Rejection: the message goes to the rejection dialog (Waze e-mails it) and, optionally, to the chat too. The message stays editable - in the chat you press Send.'
    );
    opts.append(modeRow, esNoteCheckbox(ctx), modeHint);

    const list = document.createElement('div');
    list.style.cssText = 'overflow:auto; padding:6px 12px 10px; flex:1 1 auto; min-height:0;';
    const save = () => esSaveDraft(ctx.esId, d);

    const groups = esGroupByPlace(ctx.items);
    const rowItems = [];
    groups.forEach((g) => {
      const gh = document.createElement('div');
      gh.style.cssText = 'font-weight:600; font-size:12px; margin-top:10px; opacity:0.9;';
      gh.textContent = `📍 ${g.place} - ${esCountText(g.items.length)}`;
      rowItems.push({ header: gh });
      g.items.forEach((it) => rowItems.push({ it }));
    });
    rowItems.forEach(({ header, it }) => {
      if (header) {
        list.appendChild(header);
        return;
      }
      const row = document.createElement('div');
      row.style.cssText = `border:1px solid ${t.menuBorder}; border-radius:6px; padding:8px; margin-top:8px;`;
      const h = document.createElement('div');
      h.style.cssText = 'font-weight:600;';
      h.textContent = it.label;
      const vals = esValuesEl(it);
      const loc = document.createElement('div');
      loc.style.cssText = 'font-size:11px; opacity:0.6;';
      loc.textContent = it.loc;
      const sts = document.createElement('div');
      sts.style.cssText = 'display:flex; gap:4px; flex-wrap:wrap; margin-top:6px;';
      const stBtns = {};
      const paint = () => {
        Object.entries(stBtns).forEach(([k, b]) => {
          const on = d.statuses[it.key] === k;
          b.style.background = on ? ES_STATUS[k].color : 'transparent';
          b.style.color = on ? '#fff' : t.menuText;
          b.style.borderColor = ES_STATUS[k].color;
        });
      };
      Object.keys(ES_STATUS).forEach((k) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = `${ES_STATUS[k].icon} ${ES_STATUS[k].label()}`;
        b.style.cssText = 'font-size:11px; padding:1px 7px; border:1px solid; border-radius:10px; cursor:pointer; background:transparent;';
        b.addEventListener('click', () => {
          if (d.statuses[it.key] === k) delete d.statuses[it.key];
          else d.statuses[it.key] = k;
          save();
          paint();
        });
        stBtns[k] = b;
        sts.appendChild(b);
      });
      paint();
      const ta = document.createElement('textarea');
      ta.rows = 2;
      ta.placeholder = L('Explicație pentru utilizator…', 'Explanation for the user…');
      ta.value = d.notes[it.key] || '';
      ta.style.cssText = `width:100%; box-sizing:border-box; margin-top:6px; font:12px/1.4 Rubik, Arial, sans-serif; resize:vertical; background:transparent; color:${t.menuText}; border:1px solid ${t.menuBorder}; border-radius:4px; padding:4px 6px;`;
      ta.addEventListener('input', () => {
        d.notes[it.key] = ta.value;
        save();
      });
      ta.addEventListener('keydown', (ev) => ev.stopPropagation()); // no WME shortcuts while typing
      row.append(h);
      if (vals) row.append(vals);
      row.append(loc, sts, ta);
      list.appendChild(row);
    });

    const foot = document.createElement('div');
    foot.style.cssText = `display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end; padding:10px 12px; border-top:1px solid ${t.menuBorder};`;
    const fbtn = (text, primary, fn, tip) => {
      const b = document.createElement('wz-button');
      b.setAttribute('size', 'sm');
      if (!primary) b.setAttribute('color', 'secondary');
      b.textContent = text;
      if (tip) b.title = tip;
      b.addEventListener('click', fn);
      foot.appendChild(b);
      return b;
    };
    const needMsg = (mode) => {
      const msg = esComposeMessage(ctx, d, mode);
      if (!msg) phShowToast(L('Analiza e goală - alege o stare sau scrie o explicație.', 'The review is empty - pick a status or write an explanation.'), true);
      return msg;
    };
    const nativeBtn = (submit) => {
      const panelEl = document.querySelector(ES_PANEL_SEL);
      return panelEl && [...panelEl.querySelectorAll('wz-button')].find((b) => (submit ? b.getAttribute('type') === 'submit' : b.getAttribute('type') !== 'submit' && /Respinge|Reject/i.test(b.textContent)));
    };
    const hasChat = () => !!document.querySelector(`${ES_PANEL_SEL} .waze-chat-with-user`);
    const openReject = () => {
      d.msg = esComposeMessage(ctx, d, 'reject');
      d.msgAuto = d.msg; // not edited by hand yet
      save();
      esCloseAnalysis();
      const rej = nativeBtn(false);
      if (rej) rej.click();
      else phShowToast(L('Nu am găsit butonul Respinge.', 'Reject button not found.'), true);
    };
    // Footer by message type (v0.45.8, Paul).
    function renderFoot() {
      foot.textContent = '';
      if (d.mode === 'approve') {
        if (!document.querySelector(ES_PANEL_SEL)) return;
        fbtn(
          L('Aprobă și trimite mesaj privat', 'Approve and send a private message'),
          true,
          () => {
            const msg = needMsg('approve');
            if (!msg) return;
            if (!hasChat()) {
              phShowToast(L('Nu am găsit chatul utilizatorului - nu am aprobat nimic.', "The user's chat was not found - nothing was approved."), true);
              return;
            }
            esSendToChat(ctx.author, msg, (ok) => {
              if (!ok) {
                phShowToast(L('Mesajul nu a ajuns în chat - sugestia NU a fost aprobată.', 'The message did not reach the chat - the suggestion was NOT approved.'), true);
                return;
              }
              const ok2 = nativeBtn(true);
              if (!ok2) {
                phShowToast(L('Nu am găsit „Actualizare hartă” - aprobă manual.', 'Could not find "Update map" - approve by hand.'), true);
                return;
              }
              esState.pendingApproveId = ctx.esId;
              esCloseAnalysis();
              ok2.click();
            });
          },
          L('Pune mesajul (cu textul de aprobare) în chatul WME cu utilizatorul - îl verifici și apeși Trimite - și aprobă sugestia („Actualizare hartă”).', 'Puts the message (approval text) in the WME chat with the user - you check it and press Send - and approves the suggestion ("Update map").')
        );
        return;
      }
      fbtn(L('Copiază', 'Copy'), false, async () => {
        const msg = needMsg('reject');
        if (!msg) return;
        try {
          await navigator.clipboard.writeText(msg);
          phShowToast(L('Mesajul a fost copiat.', 'Message copied.'));
        } catch (e) {
          window.prompt(L('Copiază mesajul:', 'Copy the message:'), msg);
        }
      });
      if (!document.querySelector(ES_PANEL_SEL)) return;
      if (hasChat()) {
        const lab = document.createElement('label');
        lab.style.cssText = 'display:flex; align-items:center; gap:4px; font-size:12px; cursor:pointer; margin-right:auto;';
        lab.title = L('Pe lângă e-mailul trimis de Waze la respingere, pune același mesaj și în chatul WME cu utilizatorul (tu apeși Trimite).', 'Besides the e-mail Waze sends on rejection, also put the same message in the WME chat with the user (you press Send).');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!settings.esAlsoChat;
        cb.addEventListener('change', () => {
          settings.esAlsoChat = cb.checked;
          saveSettings();
        });
        const sp = document.createElement('span');
        sp.textContent = L('💬 Trimite și în chat', '💬 Also send in chat');
        lab.append(cb, sp);
        foot.insertBefore(lab, foot.firstChild);
      }
      fbtn(
        L('Respinge cu acest mesaj', 'Reject with this message'),
        true,
        () => {
          const msg = needMsg('reject');
          if (!msg) return;
          if (settings.esAlsoChat && hasChat()) esSendToChat(ctx.author, msg, () => openReject());
          else openReject();
        },
        L('Deschide fereastra de respingere cu mesajul compus (îl poți modifica acolo). Waze îl trimite utilizatorului prin e-mail.', 'Opens the rejection dialog with the composed message (you can edit it there). Waze e-mails it to the user.')
      );
    }
    renderFoot();
    box.append(head, sub, opts, list, foot);
    document.body.appendChild(box);
  }

  function esValuesEl(it) {
    if (it.kind === 'geometry' && it.geomNew) {
      const wrap = document.createElement('div');
      const v = document.createElement('div');
      v.style.cssText = 'font-size:12px; margin-top:2px;';
      if (it.oldText) {
        const o = document.createElement('span');
        o.textContent = it.oldText;
        o.style.cssText = 'text-decoration:line-through; opacity:0.65; margin-right:6px;';
        v.appendChild(o);
      }
      const n = document.createElement('span');
      n.textContent = `${it.oldText ? '→ ' : ''}${it.newText}`;
      n.style.cssText = 'color:#2db84c;';
      v.appendChild(n);
      wrap.append(v, esGeomChips(it));
      return wrap;
    }
    if (it.guidance) {
      const wrap = document.createElement('div');
      if (it.guidance.old) wrap.appendChild(esGuidanceEl(it.guidance.old, true));
      wrap.appendChild(esGuidanceEl(it.guidance.new, false));
      return wrap;
    }
    if (!it.oldText && !it.newText) return null;
    const vals = document.createElement('div');
    vals.style.cssText = 'font-size:12px; margin-top:2px;';
    if (it.oldText) {
      const o = document.createElement('span');
      o.textContent = it.oldText;
      o.style.cssText = 'text-decoration:line-through; opacity:0.65; margin-right:6px;';
      vals.appendChild(o);
    }
    if (it.newText) {
      const n = document.createElement('span');
      n.textContent = `${it.oldText ? '→ ' : ''}${it.newText}`;
      n.style.cssText = 'color:#2db84c;';
      vals.appendChild(n);
    }
    return vals;
  }

  // --- button in the suggestion window ----------------------------------
  function esInjectBar(ctx) {
    const panel = document.querySelector(ES_PANEL_SEL);
    if (!panel || panel.querySelector(`.${ES_BAR_CLASS}`)) return;
    const rej = [...panel.querySelectorAll('wz-button')].find((b) => b.getAttribute('type') !== 'submit' && /Respinge|Reject/i.test(b.textContent));
    const footer = rej && rej.parentElement;
    if (!footer) return;
    const bar = document.createElement('div');
    bar.className = ES_BAR_CLASS;
    bar.style.cssText = 'display:flex; justify-content:center; padding:6px 0 4px; width:100%;';
    const b = document.createElement('wz-button');
    b.setAttribute('size', 'sm');
    b.setAttribute('color', 'secondary');
    const dr = esLoadDrafts()[ctx.esId];
    const started = dr && (Object.keys(dr.statuses || {}).length || Object.values(dr.notes || {}).some((v) => String(v).trim()));
    b.textContent = `📝 ${L('Analiză modificări', 'Review changes')} (${ctx.items.length})${started ? ' •' : ''}`;
    b.title = L('Fiecare modificare propusă, cu stare și explicație; mesajul merge la respingere sau în chat.', 'Each proposed change, with status and explanation; the message goes to the rejection or to the chat.');
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const c = esReadPanel();
      if (c) esOpenAnalysis(c);
    });
    bar.appendChild(b);
    footer.parentElement.insertBefore(bar, footer);
    // Native "Actualizare hartă" = approval: drop the draft afterwards.
    const approve = [...panel.querySelectorAll('wz-button')].find((x) => x.getAttribute('type') === 'submit');
    if (approve) {
      approve.addEventListener(
        'click',
        () => {
          esState.pendingApproveId = ctx.esId;
        },
        true
      );
    }
  }

  // --- native rejection dialog ------------------------------------------
  function esSetText(w, value) {
    w.value = value;
    w.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    w.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  function esEnhanceDialog(dlg, ctx) {
    if (dlg.querySelector(`.${ES_DLG_BOX_CLASS}`)) return;
    dlg.setAttribute('size', 'xl');
    const w = dlg.querySelector('wz-textarea');
    const inner = w && w.shadowRoot && w.shadowRoot.querySelector('textarea');
    if (!w) return;
    if (w.shadowRoot && !w.shadowRoot.querySelector('style[data-ro-tools]')) {
      const st = document.createElement('style');
      st.setAttribute('data-ro-tools', '1');
      st.textContent = 'textarea{min-height:240px!important;resize:vertical!important}';
      w.shadowRoot.appendChild(st);
    }
    const d = esDraft(ctx.esId);
    d.snapshot = { esId: ctx.esId, author: ctx.author, items: ctx.items };
    esSaveDraft(ctx.esId, d);
    // Fill the (always empty) native box: a text edited by hand is restored
    // as it was; otherwise the message is composed again from the current
    // review (v0.45.7: an old auto-composed draft could come back without
    // the street names / latest notes).
    if (!String(w.value || '').trim()) {
      if (d.msg && d.msg !== d.msgAuto) esSetText(w, d.msg);
      else {
        const fresh = esComposeMessage(ctx, d, 'reject');
        if (fresh) {
          esSetText(w, fresh);
          d.msg = fresh;
          d.msgAuto = fresh;
          esSaveDraft(ctx.esId, d);
        } else if (d.msg) esSetText(w, d.msg);
      }
    }

    const t = currentTheme();
    const box = document.createElement('div');
    box.className = ES_DLG_BOX_CLASS;
    box.style.cssText = 'margin-top:8px; font:12px/1.4 Rubik, Arial, sans-serif;';
    const cap = document.createElement('div');
    cap.style.cssText = 'opacity:0.75; margin-bottom:4px;';
    cap.textContent = L('Modificări propuse - click inserează la cursor (✓ = deja în text):', 'Proposed changes - click inserts at the cursor (✓ = already in the text):');
    const chips = document.createElement('div');
    chips.style.cssText = 'display:flex; flex-direction:column; gap:3px;';
    const chipEls = [];
    const refreshUsed = () => {
      const val = String(w.value || '');
      chipEls.forEach(({ el, it }) => {
        const used = val.includes(esItemLine(it));
        el.firstChild.textContent = used ? '✓ ' : '+ ';
        el.style.opacity = used ? '0.6' : '1';
      });
    };
    ctx.items.forEach((it) => {
      const el = document.createElement('div');
      el.style.cssText = `cursor:pointer; padding:3px 8px; border:1px solid ${t.menuBorder}; border-radius:4px;`;
      const mark = document.createElement('span');
      const txt = document.createElement('span');
      txt.textContent = esItemLine(it);
      el.append(mark, txt);
      el.title = it.loc;
      el.addEventListener('mousedown', (ev) => ev.preventDefault()); // keep the caret in the textarea
      el.addEventListener('click', () => {
        const val = String(w.value || '');
        const pos = inner && typeof inner.selectionStart === 'number' && document.activeElement === w ? inner.selectionStart : val.length;
        const before = val.slice(0, pos);
        const after = val.slice(pos);
        const ins = `${before && !before.endsWith('\n') ? '\n\n' : ''}• ${esItemLine(it)}\n  `;
        esSetText(w, before + ins + after);
        if (inner) {
          inner.focus();
          const c = (before + ins).length;
          inner.setSelectionRange(c, c);
        }
        refreshUsed();
      });
      chipEls.push({ el, it });
      chips.appendChild(el);
    });
    const btns = document.createElement('div');
    btns.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap; margin-top:6px;';
    const mk = (text, fn, tip) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      if (tip) b.title = tip;
      b.style.cssText = `font-size:11px; padding:2px 8px; cursor:pointer; background:transparent; color:inherit; border:1px solid ${t.menuBorder}; border-radius:4px;`;
      b.addEventListener('click', fn);
      btns.appendChild(b);
    };
    mk(
      L('Inserează analiza', 'Insert the review'),
      () => {
        const msg = esComposeMessage(ctx, esDraft(ctx.esId), 'reject');
        if (!msg) {
          phShowToast(L('Analiza e goală - deschide „Analiză modificări”.', 'The review is empty - open "Review changes".'), true);
          return;
        }
        const val = String(w.value || '').trim();
        esSetText(w, val ? `${val}\n\n${msg}` : msg);
        refreshUsed();
      },
      L('Adaugă mesajul compus din panoul „Analiză modificări”.', 'Adds the message built in the "Review changes" panel.')
    );
    mk(
      L('↻ Refă din analiză', '↻ Rebuild from review'),
      () => {
        const dd = esDraft(ctx.esId);
        const fresh = esComposeMessage(ctx, dd, 'reject');
        if (!fresh) {
          phShowToast(L('Analiza e goală - deschide „Analiză modificări”.', 'The review is empty - open "Review changes".'), true);
          return;
        }
        const cur = String(w.value || '');
        if (cur.trim() && cur !== dd.msgAuto && !window.confirm(L('Înlocuiești textul din casetă cu mesajul compus din analiză?', 'Replace the text in the box with the message built from the review?'))) return;
        esSetText(w, fresh);
        dd.msg = fresh;
        dd.msgAuto = fresh;
        esSaveDraft(ctx.esId, dd);
        refreshUsed();
      },
      L('Înlocuiește textul cu mesajul compus acum din analiză (texte de început, străzi, stări, explicații).', 'Replaces the text with the message built now from the review (opening text, streets, statuses, explanations).')
    );
    mk(L('Golește', 'Clear'), () => {
      esSetText(w, '');
      refreshUsed();
    });
    const note = document.createElement('span');
    note.style.cssText = 'opacity:0.6; align-self:center;';
    note.textContent = L('Textul se păstrează dacă închizi fereastra.', 'The text is kept if you close the window.');
    btns.appendChild(note);
    const noteRow = document.createElement('div');
    noteRow.style.cssText = 'margin-top:6px;';
    noteRow.appendChild(esNoteCheckbox(ctx));
    box.append(cap, chips, btns, noteRow);
    w.parentElement.appendChild(box);
    refreshUsed();

    w.addEventListener('input', () => {
      const dd = esDraft(ctx.esId);
      dd.msg = String(w.value || '');
      esSaveDraft(ctx.esId, dd);
      refreshUsed();
    });
    // The native "Respinge" of the dialog: after the window closes, the
    // changes go to the "apply" list.
    const rejBtn = [...dlg.querySelectorAll('wz-button')].find((b) => /^\s*(Respinge|Reject)\s*$/i.test(b.textContent));
    if (rejBtn) {
      rejBtn.addEventListener(
        'click',
        () => {
          const dd = esDraft(ctx.esId);
          dd.msg = String(w.value || '');
          esSaveDraft(ctx.esId, dd);
          esState.pendingRejectId = ctx.esId;
        },
        true
      );
    }
  }

  // --- list of rejected suggestions (top right) -------------------------
  function esQueue() {
    return esLoadJson(LS_ES_QUEUE, []) || [];
  }

  function esSaveQueue(q) {
    esSaveJson(LS_ES_QUEUE, q);
    esRenderList();
  }

  function esQueueAdd(esId) {
    const d = esLoadDrafts()[esId];
    if (!d || !d.snapshot) return;
    const q = esQueue().filter((g) => g.esId !== esId);
    q.unshift({
      esId,
      author: d.snapshot.author,
      ts: Date.now(),
      items: d.snapshot.items.map((it) => ({ ...it, status: (d.statuses || {})[it.key] || null })),
      idMap: {},
      applied: {},
    });
    esState.listOpen = true;
    esState.listCollapsed = false;
    esSaveQueue(q);
  }

  function esUpdateGroup(esId, fn) {
    const q = esQueue();
    const g = q.find((x) => x.esId === esId);
    if (!g) return;
    fn(g);
    esSaveQueue(q.filter((x) => x.items.length));
  }

  function esListCount() {
    return esQueue().reduce((n, g) => n + g.items.filter((it) => it.kind && it.status !== 'bad' && !g.applied[it.key]).length, 0);
  }

  function esPositionList() {
    const panel = esState.listPanel;
    if (!panel || panel.style.display === 'none') return;
    const toolbar = document.querySelector('.toolbar');
    let top = toolbar ? toolbar.getBoundingClientRect().bottom + 8 : 43;
    const sw = document.getElementById(SAVED_WARN_ROOT_ID);
    if (sw && sw.style.display !== 'none' && sw.offsetParent) top = Math.max(top, sw.getBoundingClientRect().bottom + 8);
    panel.style.top = `${Math.round(top)}px`;
    panel.style.right = '16px';
    panel.style.maxHeight = `calc(100vh - ${Math.round(top) + 24}px)`;
  }

  function esRenderList() {
    esRenderListButton();
    const q = settings.editSuggestionHelper ? esQueue() : [];
    let panel = esState.listPanel && document.body.contains(esState.listPanel) ? esState.listPanel : null;
    if (!q.length || !esState.listOpen) {
      if (panel) panel.style.display = 'none';
      return;
    }
    savedWarnEnsureStyle();
    if (!panel) {
      panel = document.createElement('div');
      panel.id = ES_LIST_ID;
      panel.className = 'save-popover'; // native look, dark / light
      panel.style.cssText = 'position:fixed; z-index:8; width:440px; max-width:calc(100vw - 32px); box-sizing:border-box; display:flex; flex-direction:column; padding:16px 20px 18px;';
      document.body.appendChild(panel);
      esState.listPanel = panel;
    }
    panel.style.display = 'flex';
    panel.textContent = '';
    const t = currentTheme();

    const head = document.createElement('div');
    head.style.cssText = 'display:flex; align-items:center; gap:4px;';
    const alert = document.createElement('wz-alert');
    alert.setAttribute('level', 'page');
    alert.setAttribute('variant', 'info');
    alert.style.cssText = 'flex:1; min-width:0; cursor:pointer;';
    const at = document.createElement('span');
    at.setAttribute('slot', 'header');
    const n = esListCount();
    at.textContent = L(`Sugestii respinse - ${n} ${n === 1 ? 'modificare' : 'modificări'} de aplicat`, `Rejected suggestions - ${n} ${n === 1 ? 'change' : 'changes'} to apply`);
    alert.appendChild(at);
    alert.addEventListener('click', () => {
      esState.listCollapsed = !esState.listCollapsed;
      esRenderList();
    });
    head.appendChild(alert);
    head.appendChild(
      savedWarnIconButton(esState.listCollapsed ? 'w-icon-chevron-down' : 'w-icon-chevron-up', esState.listCollapsed ? L('Extinde lista', 'Expand list') : L('Restrânge lista', 'Collapse list'), () => {
        esState.listCollapsed = !esState.listCollapsed;
        esRenderList();
      })
    );
    head.appendChild(
      savedWarnIconButton('w-icon-x', L('Ascunde (lista rămâne - butonul 📝 de lângă Salvează o redeschide)', 'Hide (the list is kept - the 📝 button next to Save reopens it)'), () => {
        esState.listOpen = false;
        esRenderList();
      })
    );
    panel.appendChild(head);
    if (esState.listCollapsed) {
      esPositionList();
      return;
    }

    const scroll = document.createElement('div');
    scroll.style.cssText = 'overflow-y:auto; min-height:0; flex:1; margin-top:8px; font:12px/1.4 Rubik, Arial, sans-serif;';
    for (const g of q) {
      const gh = document.createElement('div');
      gh.style.cssText = 'display:flex; align-items:center; justify-content:space-between; margin:10px 4px 2px; opacity:0.85;';
      const gt = document.createElement('wz-caption');
      gt.textContent = L(`${g.author || 'Sugestie'} · respinsă la ${savedWarnTime(g.ts)}`, `${g.author || 'Suggestion'} · rejected at ${savedWarnTime(g.ts)}`);
      gh.appendChild(gt);
      gh.appendChild(
        savedWarnIconButton('w-icon-trash', L('Șterge sugestia din listă', 'Remove the suggestion from the list'), () => {
          esSaveQueue(esQueue().filter((x) => x.esId !== g.esId));
        })
      );
      scroll.appendChild(gh);
      for (const it of g.items) scroll.appendChild(esListRow(g, it, t));
    }
    panel.appendChild(scroll);
    esPositionList();
  }

  function esListRow(g, it, t) {
    const row = document.createElement('div');
    row.style.cssText = `border-top:1px solid ${t.menuBorder}; padding:6px 4px; display:flex; gap:6px; align-items:flex-start;`;
    const content = document.createElement('div');
    content.style.cssText = 'flex:1; min-width:0;';
    const h = document.createElement('div');
    h.style.cssText = 'font-weight:600;';
    const st = it.status && ES_STATUS[it.status];
    h.textContent = `${st ? `${st.icon} ` : ''}${it.label}`;
    if (st) h.title = st.label();
    content.appendChild(h);
    if (it.place) {
      const pl = document.createElement('div');
      pl.style.cssText = 'font-size:11px; opacity:0.65;';
      pl.textContent = `📍 ${it.place}`;
      content.appendChild(pl);
    }
    const vals = esValuesEl(it);
    if (vals) content.appendChild(vals);
    const act = document.createElement('div');
    act.style.cssText = 'display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-top:4px;';
    const msg = document.createElement('span');
    msg.style.cssText = 'font-size:11px; opacity:0.85;';
    const btnCss = `font-size:11px; padding:2px 8px; cursor:pointer; background:transparent; color:inherit; border:1px solid #0099ff; border-radius:4px;`;
    const nameRow = document.createElement('div');
    nameRow.style.cssText = 'display:none; gap:4px; align-items:center; margin-top:4px; width:100%;';

    const doApply = (opts) => {
      try {
        esApply(g, it, opts);
        esUpdateGroup(g.esId, (gg) => {
          gg.applied[it.key] = Date.now();
          gg.idMap = { ...gg.idMap, ...g.idMap };
        });
        phShowToast(L('Aplicată - nesalvată. Verific-o și apasă Salvează.', 'Applied - unsaved. Check it and press Save.'));
      } catch (e) {
        console.warn(`${SCRIPT_NAME}: aplicarea modificării a eșuat.`, e);
        msg.textContent = `⚠ ${(e && e.message) || L('eroare', 'error')}`;
        if (e && e.needName) showNameRow();
      }
    };

    // Street name picker: proposed name (without a typed house number) +
    // existing names around.
    const showNameRow = () => {
      nameRow.textContent = '';
      nameRow.style.display = 'flex';
      const inp = document.createElement('input');
      inp.type = 'text';
      const dlId = `${ES_LIST_ID}-dl-${Math.random().toString(36).slice(2)}`;
      inp.setAttribute('list', dlId);
      inp.style.cssText = `flex:1; min-width:0; font:12px Rubik, Arial, sans-serif; padding:2px 6px; background:transparent; color:inherit; border:1px solid ${t.menuBorder}; border-radius:4px;`;
      const dl = document.createElement('datalist');
      dl.id = dlId;
      const prop = g.items.find((x) => x.kind === 'street');
      const names = [];
      if (it.kind === 'street') names.push(it.streetName, esCleanStreetName(it.streetName));
      else if (prop) names.push(esCleanStreetName(prop.streetName), prop.streetName);
      names.push(...esNearbyStreetNames(it.point));
      [...new Set(names.filter(Boolean))].forEach((nm) => {
        const o = document.createElement('option');
        o.value = nm;
        dl.appendChild(o);
      });
      inp.value = names.find(Boolean) || '';
      inp.addEventListener('keydown', (ev) => ev.stopPropagation());
      const ok = document.createElement('button');
      ok.type = 'button';
      ok.textContent = it.kind === 'street' ? L('Aplică numele', 'Apply name') : L('Pune numele și adaugă', 'Set name and add');
      ok.style.cssText = btnCss;
      ok.addEventListener('click', () => {
        if (!inp.value.trim()) return;
        doApply({ streetName: inp.value.trim() });
      });
      nameRow.append(inp, dl, ok);
      inp.focus();
    };

    if (g.applied[it.key]) {
      msg.textContent = L('✓ aplicată (verifică și salvează)', '✓ applied (check and save)');
      act.appendChild(msg);
    } else if (it.status === 'bad') {
      msg.textContent = L('marcată greșită - nu se aplică', 'marked wrong - not applied');
      msg.style.opacity = '0.6';
      act.appendChild(msg);
    } else if (it.kind) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = L('Aplică pe hartă', 'Apply on the map');
      b.style.cssText = btnCss;
      b.addEventListener('click', () => doApply());
      act.appendChild(b);
      if (it.kind === 'street') {
        const e = document.createElement('button');
        e.type = 'button';
        e.textContent = L('Alt nume…', 'Other name…');
        e.title = L('Alege sau corectează numele (propunerea fără număr, străzile din jur).', 'Pick or correct the name (the proposal without a number, nearby streets).');
        e.style.cssText = btnCss.replace('#0099ff', t.menuBorder);
        e.addEventListener('click', showNameRow);
        act.appendChild(e);
      }
      act.appendChild(msg);
    } else {
      msg.textContent = L('se reface manual', 'redo by hand');
      msg.style.opacity = '0.6';
      act.appendChild(msg);
    }
    act.appendChild(nameRow);
    content.appendChild(act);
    row.appendChild(content);
    const acts = document.createElement('div');
    acts.style.cssText = 'display:flex; flex-direction:column;';
    if (it.point) acts.appendChild(savedWarnIconButton('w-icon-recenter', L('Du-mă acolo', 'Take me there'), () => esGoTo(g, it)));
    acts.appendChild(
      savedWarnIconButton('w-icon-trash', L('Scoate din listă', 'Remove from the list'), () => {
        esUpdateGroup(g.esId, (gg) => {
          gg.items = gg.items.filter((x) => x.key !== it.key);
        });
      })
    );
    row.appendChild(acts);
    return row;
  }

  // Toolbar indicator next to Save while the list has entries.
  function esRenderListButton() {
    const want = settings.editSuggestionHelper && esQueue().length > 0;
    let btn = esState.listBtn;
    if (!want) {
      if (btn) btn.remove();
      esState.listBtn = null;
      return;
    }
    const host = document.querySelector('.secondary-toolbar .secondary-toolbar-actions');
    if (!host) return;
    savedWarnEnsureStyle();
    if (!btn || !host.contains(btn)) {
      if (btn) btn.remove();
      btn = document.createElement('div');
      btn.id = ES_LIST_BTN_ID;
      btn.style.cssText = 'position:relative; display:inline-flex; align-items:center;';
      const wb = document.createElement('wz-button');
      wb.setAttribute('color', 'clear-icon');
      wb.setAttribute('size', 'sm');
      wb.textContent = '📝';
      wb.addEventListener('click', (ev) => {
        ev.stopPropagation();
        esState.listOpen = !esState.listOpen;
        if (esState.listOpen) esState.listCollapsed = false;
        esRenderList();
      });
      btn.appendChild(wb);
      const badge = document.createElement('span');
      badge.className = 'ro-sw-badge';
      badge.style.cssText = 'position:absolute; top:-3px; right:-4px; min-width:15px; height:15px; padding:0 3px; box-sizing:border-box; border-radius:8px; background:#0099ff; color:#fff; font:600 10px/15px Rubik, sans-serif; text-align:center; pointer-events:none;';
      btn.appendChild(badge);
      host.appendChild(btn);
      esState.listBtn = btn;
    }
    const n = esListCount();
    btn.lastChild.textContent = String(n);
    btn.lastChild.style.display = n ? '' : 'none';
    btn.firstChild.title = L(`Sugestii respinse - ${n} modificări de aplicat`, `Rejected suggestions - ${n} changes to apply`);
  }

  function esPoll() {
    if (!settings.editSuggestionHelper) return;
    const panel = document.querySelector(ES_PANEL_SEL);
    if (panel) {
      const ctx = esReadPanel();
      if (ctx && ctx.items.length) {
        esState.lastCtx = ctx;
        esInjectBar(ctx);
      }
    }
    const dlg = document.querySelector(ES_DIALOG_SEL);
    if (dlg && esState.lastCtx) esEnhanceDialog(dlg, esState.lastCtx);
    // After a rejection: once the dialog and the window are gone, the
    // changes go to the list at the top right.
    if (esState.pendingRejectId && !dlg && !panel) {
      const id = esState.pendingRejectId;
      esState.pendingRejectId = null;
      esCloseAnalysis();
      esQueueAdd(id);
      esDeleteDraft(id);
    }
    if (esState.pendingApproveId && !panel) {
      esDeleteDraft(esState.pendingApproveId);
      esState.pendingApproveId = null;
    }
    // WME re-renders the toolbar - keep our button.
    if (esQueue().length && (!esState.listBtn || !document.body.contains(esState.listBtn))) esRenderList();
  }

  // ---------------------------------------------------------------------
  // Update check (v0.43, Paul: "verifică la deschidere dacă există versiune
  // nouă pe greasyfork; dacă există, buton de deschidere actualizare").
  // Reads @version from the Greasy Fork meta file through
  // GM_xmlhttpRequest (the WME CSP blocks fetch to greasyfork.org). At most
  // once every UPDATE_CHECK_EVERY_MS, unless forced from the settings tab.
  // A version the user dismissed ("Mai târziu") is not shown again.
  // ---------------------------------------------------------------------
  const GREASYFORK_META_URL = 'https://update.greasyfork.org/scripts/601073/WME%20RO%20Tools.meta.js';
  const GREASYFORK_INSTALL_URL = 'https://update.greasyfork.org/scripts/601073/WME%20RO%20Tools.user.js';
  const UPDATE_CHECK_EVERY_MS = 6 * 3600 * 1000;
  const LS_UPDATE_CHECK = 'wme-ro-tools.updateCheck'; // { at, latest, dismissed }
  const UPDATE_BANNER_ID = 'wme-ro-tools-update-banner';

  function updateLoadState() {
    try {
      return JSON.parse(localStorage.getItem(LS_UPDATE_CHECK) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function updateSaveState(st) {
    try {
      localStorage.setItem(LS_UPDATE_CHECK, JSON.stringify(st));
    } catch (e) {
      // storage unavailable - check again next time
    }
  }

  // Resolves with the latest version string from Greasy Fork, or null.
  function updateFetchLatest() {
    return new Promise((resolve) => {
      const done = (text) => {
        const m = /@version\s+(\S+)/.exec(String(text || ''));
        resolve(m ? m[1] : null);
      };
      const url = `${GREASYFORK_META_URL}?t=${Date.now()}`;
      if (typeof GM_xmlhttpRequest === 'function') {
        try {
          GM_xmlhttpRequest({
            method: 'GET',
            url,
            timeout: 15000,
            headers: { 'Cache-Control': 'no-cache' },
            onload: (r) => done(r.status === 200 ? r.responseText : null),
            onerror: () => resolve(null),
            ontimeout: () => resolve(null),
          });
          return;
        } catch (e) {
          // fall through to fetch
        }
      }
      // Without GM_xmlhttpRequest (another manager / grant none) the WME CSP
      // usually blocks this - then there is simply no check.
      fetch(url, { cache: 'no-store', credentials: 'omit' })
        .then((r) => (r.ok ? r.text() : null))
        .then(done)
        .catch(() => resolve(null));
    });
  }

  function updateShowBanner(latest) {
    const old = document.getElementById(UPDATE_BANNER_ID);
    if (old) old.remove();
    const t = currentTheme();
    const box = document.createElement('div');
    box.id = UPDATE_BANNER_ID;
    box.style.cssText = `position:fixed; top:56px; left:50%; transform:translateX(-50%); z-index:100003; display:flex; align-items:center; gap:10px; flex-wrap:wrap; max-width:calc(100vw - 32px); box-sizing:border-box; padding:10px 14px; border-radius:8px; background:${t.menuBg}; color:${t.menuText}; border:1px solid #2db84c; box-shadow:0 6px 20px rgba(0,0,0,0.4); font:13px/1.4 Rubik, Arial, sans-serif;`;
    const txt = document.createElement('span');
    txt.textContent = L(
      `🔄 ${SCRIPT_NAME} ${latest} e disponibil (ai ${SCRIPT_VERSION}).`,
      `🔄 ${SCRIPT_NAME} ${latest} is available (you have ${SCRIPT_VERSION}).`
    );
    const mkBtn = (text, primary, onClick, title) => {
      const b = document.createElement('wz-button');
      b.setAttribute('size', 'sm');
      if (!primary) b.setAttribute('color', 'secondary');
      b.textContent = text;
      if (title) b.title = title;
      b.addEventListener('click', onClick);
      return b;
    };
    const close = () => box.remove();
    box.append(
      txt,
      mkBtn(L('Actualizează', 'Update'), true, () => {
        window.open(GREASYFORK_INSTALL_URL, '_blank', 'noopener');
        close();
      }, L('Deschide actualizarea în Tampermonkey; după instalare, reîncarcă WME.', 'Opens the update in Tampermonkey; reload WME after installing.')),
      mkBtn(L('Ce e nou', "What's new"), false, () => {
        window.open(GREASYFORK_URL, '_blank', 'noopener');
      }),
      mkBtn(L('Mai târziu', 'Later'), false, () => {
        const st = updateLoadState();
        st.dismissed = latest;
        updateSaveState(st);
        close();
      }, L('Nu mai arăta pentru această versiune', "Don't show again for this version"))
    );
    document.body.appendChild(box);
  }

  // `force`: from the settings tab - ignores the interval and a dismissed
  // version; reports the result through `onResult(latest|null)`.
  async function updateCheck(force, onResult) {
    if (!force && !settings.updateCheck) return;
    const st = updateLoadState();
    if (!force && st.at && Date.now() - st.at < UPDATE_CHECK_EVERY_MS) {
      // Recent check: show again only a newer, not dismissed version.
      if (st.latest && compareVersions(st.latest, SCRIPT_VERSION) > 0 && st.dismissed !== st.latest) {
        updateShowBanner(st.latest);
      }
      return;
    }
    const latest = await updateFetchLatest();
    if (onResult) onResult(latest);
    if (!latest) return;
    st.at = Date.now();
    st.latest = latest;
    updateSaveState(st);
    if (compareVersions(latest, SCRIPT_VERSION) > 0 && (force || st.dismissed !== latest)) {
      updateShowBanner(latest);
    }
  }

  async function init() {
    sdk = window.getWmeSdk({ scriptId: SCRIPT_ID, scriptName: SCRIPT_NAME });
    await sdk.Events.once({ eventName: 'wme-ready' });

    settings = loadSettings();
    await buildSettingsTab();
    attachSegmentAutomation();
    registerCutShortcut();
    phRegisterShortcuts();
    scStartSync();
    if (settings.forceSidebarOpen) startForceSidebarOpenWatchdog();
    if (settings.unpublishedSegmentsWarning) startUnpublishedWarnWatchdog();
    if (settings.lock1Badges) startLock1Badges();
    if (settings.mapNoteTitles || settings.mapNoteHover) startMapNotes();
    if (settings.dupVertexGuard) startDvg();
    if (settings.saveErrorTurns) startSve();
    if (settings.hazardMoveFix) startHmf();
    initLocationLabelFix();
    initUnpublishedWarnPassthrough();
    initSavedWarnings();
    initShortcutsAndLayerButtons();
    initTurnInstructionsHelper();

    setInterval(perfFn('checkSelection', checkSelection), SELECTION_POLL_MS);
    setInterval(perfFn('publishSidebarRefresh', () => {
      try {
        publishSidebarRefresh();
      } catch (e) {
        // sidebar not ready - next tick
      }
      try {
        suggBadgeWrap();
      } catch (e) {
        // WME DOM changed - ignore
      }
    }), 700);
    setInterval(perfFn('urBulkPoll', urBulkPoll), UR_FORM_POLL_MS);
    setInterval(perfFn('coordPoll', coordPoll), COORD_POLL_MS);
    setInterval(perfFn('imgPoll', imgPoll), IMG_POLL_MS);
    setInterval(perfFn('jbPoll', jbPoll), JB_POLL_MS);
    setInterval(perfFn('drawLenWatch', drawLenWatch), DRAW_LEN_WATCH_MS);
    dateTimeApply();
    mapIconsApply(true);
    setInterval(perfFn('mapIconsApply', () => mapIconsApply(false)), MAP_ICONS_POLL_MS);
    plPoll();
    setInterval(perfFn('plPoll', plPoll), PL_POLL_MS);
    rcInit();
    gTrafficInit();
    emPoll();
    setInterval(perfFn('emPoll', emPoll), EM_POLL_MS);
    setInterval(perfFn('lvbPoll', lvbPoll), LVB_POLL_MS);
    setInterval(perfFn('lvaPoll', lvaPoll), LVA_POLL_MS);
    setInterval(perfFn('rsPoll', rsPoll), RS_POLL_MS);
    srPoll();
    setInterval(perfFn('srPoll', srPoll), 2000);

    setTimeout(() => showWhatsNew(false), 3000);
    setTimeout(() => updateCheck(false), 8000);
    setInterval(perfFn('esPoll', esPoll), ES_POLL_MS);

    console.log(`${SCRIPT_NAME} v${SCRIPT_VERSION}: pornit.`);
  }

  function bootstrap() {
    if (!window.SDK_INITIALIZED) {
      console.error(`${SCRIPT_NAME}: window.SDK_INITIALIZED indisponibil - scriptul nu poate porni.`);
      return;
    }
    window.SDK_INITIALIZED.then(init);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(typeof unsafeWindow !== 'undefined' ? unsafeWindow : window);
