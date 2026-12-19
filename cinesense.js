/* CineSenseAI for Lampa — shows the score, the age with its reasons, the mood and the
 * irritants of a title on its card, a row of home-screen picks, and (optionally) works
 * with a connected CineSenseAI account. Data: CineSenseAI (cinesenseai.com).
 * Sends the title id, the type and the interface language; once an account is
 * connected, also its token, only to cinesenseai.com. Plain ES2017. */
(function () {
    'use strict';

    if (window.csai_door_ready) return;
    window.csai_door_ready = true;

    var API_BASE = window.csai_door_api_base || 'https://api.cinesenseai.com';
    var CACHE_LIMIT = 100;
    var ROW_LIMIT = 20;
    var PREFIX = 'csai-door';
    var TOKEN_KEY = 'csai_token';
    var ROWS_NAME = 'csai_rows';
    var ROWS_STORE = 'csai_rows_cache';
    var SEP = ' · ';
    // Copy of settings.TRANSLATION_LANGUAGES + en; guarded by a test.
    var SITE_LANGS = ['bg', 'cs', 'de', 'el', 'es', 'fr', 'he', 'hu', 'it', 'ja', 'ko', 'pl', 'pt', 'ro', 'ru', 'uk', 'en'];

    var cache = {};
    var cacheKeys = [];
    var rowsState = { key: '', list: null, waiting: null, served: false, entry: null, fresh: '' };
    var pairing = null;
    var settingsItems = {};

    function siteLang(lang) {
        lang = String(lang || '').toLowerCase();
        return SITE_LANGS.indexOf(lang) >= 0 ? lang : 'en';
    }

    function uiLang() {
        return siteLang(Lampa.Storage.get('language', 'ru'));
    }

    function getToken() {
        var t = Lampa.Storage.get(TOKEN_KEY, '');
        return typeof t === 'string' ? t : '';
    }

    // Personal and anonymous answers never share a slot.
    function viewerKey() {
        return getToken() ? 'p' : 'a';
    }

    function cachePut(key, value) {
        if (!(key in cache)) {
            cacheKeys.push(key);
            if (cacheKeys.length > CACHE_LIMIT) delete cache[cacheKeys.shift()];
        }
        cache[key] = value;
    }

    function dropViewerState() {
        cache = {};
        cacheKeys = [];
        rowsState.list = null;
        rowsState.key = '';
        rowsState.fresh = '';
        attempt(function () { Lampa.Storage.set(ROWS_STORE, ''); });
    }

    function safeLink(url) {
        try {
            var u = new URL(url);
            return u.protocol === 'https:' || u.protocol === 'http:' ? String(url) : '';
        } catch (e) {
            return '';
        }
    }

    function addStrings() {
        Lampa.Lang.add({
            csai_door_button: { ru: 'CineSenseAI', en: 'CineSenseAI' },
            csai_door_about: {
                ru: 'О подписке', en: 'About the subscription', uk: 'Про підписку', bg: 'За абонамента', cs: 'O předplatném',
                he: 'על המנוי', ro: 'Despre abonament', fr: "À propos de l'abonnement", pl: 'O subskrypcji', pt: 'Sobre a assinatura', es: 'Sobre la suscripción'
            },
            csai_door_data: {
                ru: 'Данные: CineSenseAI', en: 'Data: CineSenseAI', uk: 'Дані: CineSenseAI', bg: 'Данни: CineSenseAI', cs: 'Data: CineSenseAI',
                he: 'נתונים: CineSenseAI', ro: 'Date: CineSenseAI', fr: 'Données : CineSenseAI', pl: 'Dane: CineSenseAI', pt: 'Dados: CineSenseAI', es: 'Datos: CineSenseAI'
            },
            csai_door_open: {
                ru: 'Открыть на сайте', en: 'Open on the website', uk: 'Відкрити на сайті', bg: 'Отвори в сайта', cs: 'Otevřít na webu',
                he: 'פתח באתר', ro: 'Deschide pe site', fr: 'Ouvrir sur le site', pl: 'Otwórz na stronie', pt: 'Abrir no site', es: 'Abrir en el sitio'
            },
            csai_door_scan: {
                ru: 'Наведите камеру, чтобы открыть полный разбор', en: 'Scan to open the full breakdown',
                uk: 'Наведіть камеру, щоб відкрити повний розбір', bg: 'Сканирайте, за да отворите пълния разбор',
                cs: 'Naskenujte pro otevření úplného rozboru', he: 'סרקו כדי לפתוח את הפירוט המלא',
                ro: 'Scanați pentru a deschide analiza completă', fr: "Scannez pour ouvrir l'analyse complète",
                pl: 'Zeskanuj, aby otworzyć pełny opis', pt: 'Escaneie para abrir a análise completa', es: 'Escanea para abrir el análisis completo'
            },
            csai_door_scan_offer: {
                ru: 'Наведите камеру, чтобы узнать о подписке', en: 'Scan to read about the subscription',
                uk: 'Наведіть камеру, щоб дізнатися про підписку', bg: 'Сканирайте, за да научите за абонамента',
                cs: 'Naskenujte a přečtěte si o předplatném', he: 'סרקו כדי לקרוא על המנוי',
                ro: 'Scanați pentru a afla despre abonament', fr: "Scannez pour découvrir l'abonnement",
                pl: 'Zeskanuj, aby przeczytać o subskrypcji', pt: 'Escaneie para saber mais sobre a assinatura', es: 'Escanea para saber más sobre la suscripción'
            },
            csai_door_connect: {
                ru: 'Подключить аккаунт', en: 'Connect account', uk: 'Підключити акаунт', bg: 'Свързване на акаунт', cs: 'Připojit účet',
                he: 'חיבור חשבון', ro: 'Conectează contul', fr: 'Connecter le compte', pl: 'Połącz konto', pt: 'Conectar conta', es: 'Conectar la cuenta'
            },
            csai_door_disconnect: {
                ru: 'Отключить', en: 'Disconnect', uk: 'Відключити', bg: 'Изключване', cs: 'Odpojit',
                he: 'ניתוק', ro: 'Deconectează', fr: 'Déconnecter', pl: 'Rozłącz', pt: 'Desconectar', es: 'Desconectar'
            },
            csai_door_connected: {
                ru: 'Подключено', en: 'Connected', uk: 'Підключено', bg: 'Свързано', cs: 'Připojeno',
                he: 'מחובר', ro: 'Conectat', fr: 'Connecté', pl: 'Połączono', pt: 'Conectado', es: 'Conectado'
            },
            csai_door_disconnect_hint: {
                ru: 'Доступ окончательно отзывается в «Подключениях» на сайте.', en: 'Access is revoked for good in Connections on the website.',
                uk: 'Доступ остаточно відкликається в «Підключеннях» на сайті.', bg: 'Достъпът се отменя окончателно в „Връзки“ на сайта.',
                cs: 'Přístup se trvale ruší v části Připojení na webu.', he: 'ביטול הגישה לצמיתות נעשה ב״חיבורים״ באתר.',
                ro: 'Accesul se revocă definitiv din Conexiuni, pe site.', fr: "L'accès se révoque définitivement dans Connexions, sur le site.",
                pl: 'Dostęp cofa się na stałe w Połączeniach na stronie.', pt: 'O acesso é revogado de vez em Conexões, no site.', es: 'El acceso se revoca del todo en Conexiones, en el sitio.'
            },
            csai_door_pairing: {
                ru: 'Откройте адрес на телефоне или компьютере и подтвердите код', en: 'Open the address on your phone or computer and confirm the code',
                uk: 'Відкрийте адресу на телефоні або комп’ютері та підтвердьте код', bg: 'Отворете адреса на телефон или компютър и потвърдете кода',
                cs: 'Otevřete adresu v telefonu nebo počítači a potvrďte kód', he: 'פתחו את הכתובת בטלפון או במחשב ואשרו את הקוד',
                ro: 'Deschideți adresa pe telefon sau computer și confirmați codul', fr: "Ouvrez l'adresse sur votre téléphone ou ordinateur et confirmez le code",
                pl: 'Otwórz adres na telefonie lub komputerze i potwierdź kod', pt: 'Abra o endereço no telefone ou no computador e confirme o código',
                es: 'Abre la dirección en el teléfono o el ordenador y confirma el código'
            },
            csai_door_season: {
                ru: 'Сезон {n}', en: 'Season {n}', uk: 'Сезон {n}', bg: 'Сезон {n}', cs: 'Sezóna {n}',
                he: 'עונה {n}', ro: 'Sezonul {n}', fr: 'Saison {n}', pl: 'Sezon {n}', pt: 'Temporada {n}', es: 'Temporada {n}'
            }
        });
    }

    function tr(key, vars) {
        var s = Lampa.Lang.translate(key);
        if (vars) for (var k in vars) s = s.replace('{' + k + '}', vars[k]);
        return s;
    }

    function addStyle() {
        if (document.getElementById(PREFIX + '-style')) return;
        var st = document.createElement('style');
        st.id = PREFIX + '-style';
        st.textContent =
            '.' + PREFIX + '{margin:0.8em 0 0.4em;font-size:1.1em}' +
            '.' + PREFIX + '__line{display:flex;align-items:center;margin-bottom:0.4em;line-height:1.4}' +
            '.' + PREFIX + '__label{flex:0 0 9em;opacity:0.6;padding-right:0.8em}' +
            '.' + PREFIX + '__value{flex:1 1 auto;min-width:0}' +
            '.' + PREFIX + '__badge{height:1.9em;vertical-align:middle;margin-right:0.5em}' +
            '.' + PREFIX + '__over{color:#f29558;font-weight:600;margin-bottom:0.15em}' +
            '.' + PREFIX + '__offer{margin-top:0.6em;padding:0.6em 0.8em;border-radius:6px;background:rgba(255,255,255,0.08)}' +
            '.' + PREFIX + '__offer.focus{background:rgba(255,255,255,0.22)}' +
            '.' + PREFIX + '__offer-label{font-weight:700;margin-bottom:0.2em}' +
            '.' + PREFIX + '__offer-text{margin-bottom:0.2em;line-height:1.4}' +
            '.' + PREFIX + '__offer-btn{display:inline-block;margin-top:0.4em;font-size:0.85em;background:#fff;color:#000;border-radius:6px;padding:0.15em 0.7em}' +
            '.' + PREFIX + '__text{margin-bottom:1em;line-height:1.4}' +
            '.' + PREFIX + '__qr{width:12em;height:12em;margin:0.5em auto;background:#fff}' +
            '.' + PREFIX + '__link{word-break:break-all;opacity:0.7;text-align:center}' +
            '.' + PREFIX + '__code{font-size:3em;font-weight:700;letter-spacing:0.12em;text-align:center;margin:0.3em 0}' +
            '.' + PREFIX + '__open{display:inline-block;background:rgba(255,255,255,0.18);border-radius:6px;padding:0.5em 1em;margin:0.5em 0}' +
            '.' + PREFIX + '__open.focus{background:#fff;color:#000}';
        document.head.appendChild(st);
    }

    function el(tag, cls, text) {
        var node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function jq(node) {
        var $ = window.$ || window.jQuery;
        return $(node);
    }

    function texts(list) {
        if (!Array.isArray(list)) return [];
        return list.filter(function (s) { return typeof s === 'string' && s; });
    }

    function isRow(row) {
        return !!row && typeof row === 'object';
    }

    // ── requests ─────────────────────────────────────────────────────────────

    function call(path, body, ok, fail, personal) {
        var params = { withCredentials: false };
        var headers = {};
        var token = personal ? getToken() : '';
        if (token) headers.Authorization = 'Bearer ' + token;
        if (body) headers['Content-Type'] = 'application/json';
        if (token || body) params.headers = headers;
        var net = new Lampa.Reguest();
        net.silent(API_BASE + path, ok, fail || function () { /* silence */ }, body ? JSON.stringify(body) : false, params);
    }

    function getJson(path, ok, personal) {
        call(path, null, ok, null, personal);
    }

    function errorCode(xhr) {
        var body = xhr && xhr.responseJSON;
        if (!body && xhr && typeof xhr.responseText === 'string') {
            try { body = JSON.parse(xhr.responseText); } catch (e) { body = null; }
        }
        return body && typeof body.error === 'string' ? body.error : '';
    }

    // ── the card ─────────────────────────────────────────────────────────────

    function buildLine(label, parts, over, badge) {
        var line = el('div', PREFIX + '__line');
        line.appendChild(el('div', PREFIX + '__label', label));
        var value = el('div', PREFIX + '__value');
        if (over) value.appendChild(el('div', PREFIX + '__over', over));
        var wrap = el('div');
        var badgeUrl = typeof badge === 'string' ? safeLink(badge) : '';
        if (badgeUrl) {
            var img = el('img', PREFIX + '__badge');
            img.src = badgeUrl;
            img.alt = '';
            img.addEventListener('error', function () {
                if (img.parentNode) img.parentNode.removeChild(img);
            });
            wrap.appendChild(img);
        }
        if (parts.length) wrap.appendChild(el('span', PREFIX + '__parts', parts.join(SEP)));
        value.appendChild(wrap);
        line.appendChild(value);
        return line;
    }

    function rowLine(row) {
        if (!isRow(row)) return null;
        var parts = texts(row.parts);
        var over = row.kind === 'irritants' && typeof row.over_text === 'string' && row.over_text ? row.over_text : '';
        var badge = row.kind === 'age' ? row.badge : '';
        // A subscriber's season summary (`seasons`) is drawn as the mood row is; a kind not known here is skipped.
        if (row.kind !== 'age' && row.kind !== 'mood' && row.kind !== 'irritants' && row.kind !== 'seasons') return null;
        if (!parts.length && !over) return null;
        return buildLine(typeof row.label === 'string' ? row.label : '', parts, over, badge);
    }

    function appendRows(box, rows) {
        var shown = false;
        rows.forEach(function (row) {
            var line = rowLine(row);
            if (line) {
                box.appendChild(line);
                shown = true;
            }
        });
        return shown;
    }

    function offerRow(rows) {
        for (var i = 0; i < rows.length; i++) {
            if (isRow(rows[i]) && rows[i].kind === 'offer' && texts(rows[i].parts).length) return rows[i];
        }
        return null;
    }

    function closeModal(controller) {
        Lampa.Modal.close();
        Lampa.Controller.toggle(controller || 'full_start');
    }

    function openLink(link) {
        if (Lampa.Platform.is('android') && Lampa.Android && typeof Lampa.Android.openBrowser === 'function') {
            Lampa.Android.openBrowser(link);
        } else {
            window.open(link, '_blank');
        }
    }

    // The way to the website: a QR code on a TV screen, a focusable item elsewhere.
    function appendWay(body, link, scanKey) {
        if (!link) return;
        if (Lampa.Platform.screen('tv')) {
            var qr = el('div', PREFIX + '__qr');
            body.appendChild(el('div', PREFIX + '__text', tr(scanKey)));
            body.appendChild(qr);
            body.appendChild(el('div', PREFIX + '__link', link));
            Lampa.Utils.qrcode(link, qr);
        } else {
            var open = el('div', PREFIX + '__open selector', tr('csai_door_open'));
            jq(open).on('hover:enter', function () {
                try { openLink(link); } catch (e) { /* silence */ }
            });
            body.appendChild(open);
        }
    }

    function openOfferModal(row) {
        var body = el('div', PREFIX + '__modal');
        texts(row.parts).forEach(function (p) { body.appendChild(el('div', PREFIX + '__text', p)); });
        appendWay(body, safeLink(row.link), 'csai_door_scan_offer');
        Lampa.Modal.open({ title: typeof row.label === 'string' && row.label ? row.label : 'CineSenseAI', html: jq(body), onBack: closeModal });
    }

    function buildOffer(row) {
        var box = el('div', PREFIX + '__offer selector');
        box.appendChild(el('div', PREFIX + '__offer-label', typeof row.label === 'string' ? row.label : ''));
        texts(row.parts).forEach(function (p) { box.appendChild(el('div', PREFIX + '__offer-text', p)); });
        box.appendChild(el('span', PREFIX + '__offer-btn', tr('csai_door_about')));
        jq(box).on('hover:enter', function () {
            try { openOfferModal(row); } catch (e) { /* silence */ }
        });
        return box;
    }

    function seasonLine(entry) {
        if (!isRow(entry) || !Array.isArray(entry.rows)) return null;
        var age = null;
        var over = '';
        entry.rows.forEach(function (row) {
            if (!isRow(row)) return;
            if (row.kind === 'age' && !age) age = row;
            if (row.kind === 'irritants' && typeof row.over_text === 'string' && row.over_text) over = row.over_text;
        });
        var parts = age ? texts(age.parts) : [];
        if (!parts.length && !over) return null;
        return buildLine(tr('csai_door_season', { n: entry.season }), parts, over, '');
    }

    function openFullModal(answer) {
        var body = el('div', PREFIX + '__modal');
        var list = el('div', PREFIX);
        appendRows(list, answer.rows);
        if (Array.isArray(answer.seasons)) {
            answer.seasons.forEach(function (entry) {
                var line = seasonLine(entry);
                if (line) list.appendChild(line);
            });
        }
        body.appendChild(list);
        body.appendChild(el('div', PREFIX + '__text ' + PREFIX + '__attribution', tr('csai_door_data')));
        appendWay(body, answer.title && typeof answer.title.url === 'string' ? safeLink(answer.title.url) : '', 'csai_door_scan');
        Lampa.Modal.open({ title: 'CineSenseAI', html: jq(body), onBack: closeModal });
    }

    function buildButton(answer) {
        var btn = el('div', 'full-start__button selector ' + PREFIX + '-button', tr('csai_door_button'));
        jq(btn).on('hover:enter', function () {
            try { openFullModal(answer); } catch (e) { /* silence */ }
        });
        return btn;
    }

    function buildDoor(rows) {
        var box = el('div', PREFIX);
        var shown = appendRows(box, rows);
        var offer = offerRow(rows);
        if (offer) {
            box.appendChild(buildOffer(offer));
            shown = true;
        }
        return shown ? box : null;
    }

    function render(root, answer) {
        if (!answer || !Array.isArray(answer.rows) || !answer.rows.length) return;
        var block = buildDoor(answer.rows);
        if (!block) return;
        addStyle();
        if (!root.querySelector('.' + PREFIX)) {
            var rate = root.querySelector('.full-start-new__rate-line');
            if (rate && rate.parentNode) rate.parentNode.insertBefore(block, rate.nextSibling);
        }
        if (!root.querySelector('.' + PREFIX + '-button')) {
            var buttons = root.querySelector('.full-start-new__buttons');
            if (buttons) buttons.appendChild(buildButton(answer));
        }
    }

    function fetchTitle(type, id, lang, done) {
        var key = viewerKey() + ':' + type + ':' + id + ':' + lang;
        if (key in cache) return done(cache[key]);
        var path = '/lampa/title/' + type + '/' + encodeURIComponent(id) + '?lang=' + lang;
        getJson(path, function (json) {
            if (json && typeof json === 'object' && Array.isArray(json.rows)) {
                cachePut(key, json);
                done(json);
            }
        }, true);
    }

    function onFull(e) {
        if (!e || e.type !== 'complite') return;
        var movie = e.data && e.data.movie;
        var type = e.object && e.object.method;
        if (!movie || !movie.id || (type !== 'movie' && type !== 'tv')) return;
        var rootJq = e.object.activity.render();
        var root = rootJq && rootJq[0] ? rootJq[0] : rootJq;
        if (!root || !root.querySelector) return;
        fetchTitle(type, movie.id, uiLang(), function (answer) {
            try { render(root, answer); } catch (err) { /* silence */ }
        });
    }

    // ── home rows ────────────────────────────────────────────────────────────

    function toCard(item) {
        if (!isRow(item) || !item.id || typeof item.title !== 'string') return null;
        var tv = item.type === 'tv';
        var card = { id: item.id, source: 'tmdb', media_type: tv ? 'tv' : 'movie' };
        var date = typeof item.year === 'number' && item.year > 0 ? item.year + '-01-01' : '';
        var original = typeof item.original_title === 'string' ? item.original_title : item.title;
        if (tv) {
            card.name = item.title;
            card.original_name = original;
            if (date) card.first_air_date = date;
        } else {
            card.title = item.title;
            card.original_title = original;
            if (date) card.release_date = date;
        }
        if (typeof item.poster_path === 'string' && item.poster_path) card.poster_path = item.poster_path;
        return card;
    }

    function fetchRow(id, done) {
        var path = '/lampa/row/' + encodeURIComponent(id) + '?lang=' + uiLang() + '&page=1';
        var finished = false;
        function finish(items) {
            if (finished) return;
            finished = true;
            done(items);
        }
        call(path, null, function (json) {
            var items = json && Array.isArray(json.items) ? json.items : [];
            var cards = [];
            items.forEach(function (item) {
                var card = toCard(item);
                if (card && cards.length < ROW_LIMIT) cards.push(card);
            });
            finish(cards);
        }, function () { finish([]); }, true);
    }

    function rowLineFn(row) {
        var line = function (done) {
            try {
                fetchRow(row.id, function (cards) {
                    if (cards.length) done({ title: row.title, results: cards, page: 1, total_pages: 1 });
                    else done();
                });
            } catch (e) {
                done();
            }
        };
        line.row_name = 'csai_' + row.id;
        line.row_title = row.title;
        return line;
    }

    function loadRows(then) {
        var key = viewerKey() + ':' + uiLang();
        if (rowsState.waiting) {
            if (then) rowsState.waiting.push(then);
            return;
        }
        rowsState.waiting = then ? [then] : [];
        function settle(list) {
            var waiting = rowsState.waiting;
            rowsState.waiting = null;
            if (list && key === viewerKey() + ':' + uiLang()) {
                rowsState.list = list;
                rowsState.key = key;
                rowsState.fresh = key;
                attempt(function () { Lampa.Storage.set(ROWS_STORE, { key: key, list: list, saved_at: Date.now() }); });
                if (!waiting.length && !rowsState.served && list.length) attempt(registerRows);
            }
            waiting.forEach(function (fn) { fn(); });
        }
        call('/lampa/rows?lang=' + uiLang(), null, function (json) {
            var list = [];
            if (json && Array.isArray(json.rows)) {
                json.rows.forEach(function (r) {
                    if (isRow(r) && typeof r.id === 'string' && r.id && typeof r.title === 'string' && r.title) list.push({ id: r.id, title: r.title });
                });
            }
            settle(list);
        }, function () { settle(null); }, true);
    }

    // The last list the server sent for this viewer and language, whatever its age.
    function storedRows(key) {
        try {
            var saved = Lampa.Storage.get(ROWS_STORE, '');
            if (typeof saved === 'string') saved = saved ? JSON.parse(saved) : null;
            if (!saved || typeof saved !== 'object' || saved.key !== key || !Array.isArray(saved.list)) return null;
            var list = [];
            saved.list.forEach(function (r) {
                if (isRow(r) && typeof r.id === 'string' && r.id && typeof r.title === 'string' && r.title) list.push({ id: r.id, title: r.title });
            });
            return list;
        } catch (e) {
            return null;
        }
    }

    function rowsCall() {
        var key = viewerKey() + ':' + uiLang();
        if (!rowsState.list || rowsState.key !== key) {
            var stored = storedRows(key);
            if (stored) {
                rowsState.list = stored;
                rowsState.key = key;
            } else {
                loadRows();
                rowsState.served = false;
                return [];
            }
        }
        var lines = rowsState.list.map(rowLineFn);
        rowsState.served = lines.length > 0;
        if (rowsState.fresh !== key) loadRows();
        return lines;
    }

    // Lampa's late path puts a row's lines by the row's own name among the names of the lines,
    // so once a list is known the entry is named like its first line.
    function entryName() {
        var list = rowsState.list;
        return list && list.length ? 'csai_' + list[0].id : ROWS_NAME;
    }

    // Rows that arrive after the main screen was built join it through ContentRows' late path.
    function registerRows() {
        if (rowsState.entry) Lampa.ContentRows.remove(rowsState.entry);
        if (!rowsState.list) {
            var key = viewerKey() + ':' + uiLang();
            rowsState.list = storedRows(key);
            if (rowsState.list) rowsState.key = key;
        }
        rowsState.entry = { name: entryName(), title: 'CineSenseAI', screen: ['main'], index: 1, call: rowsCall };
        Lampa.ContentRows.add(rowsState.entry);
    }

    // ── account connection ───────────────────────────────────────────────────

    function deviceLabel() {
        var P = Lampa.Platform;
        if (P.is('android')) return P.screen('tv') ? 'Android TV' : 'Android';
        if (P.is('tizen')) return 'Tizen';
        if (P.is('webos')) return 'webOS';
        if (P.is('apple_tv')) return 'Apple TV';
        return 'Browser';
    }

    function refreshActivity() {
        var active = Lampa.Activity.active();
        if (active) Lampa.Activity.refresh();
    }

    function syncSettings() {
        var on = !!getToken();
        if (settingsItems.connect) settingsItems.connect[on ? 'hide' : 'show']();
        if (settingsItems.status) settingsItems.status[on ? 'show' : 'hide']();
        if (settingsItems.disconnect) settingsItems.disconnect[on ? 'show' : 'hide']();
    }

    function tokenChanged() {
        dropViewerState();
        syncSettings();
        loadRows(function () {
            try { refreshActivity(); } catch (e) { /* silence */ }
        });
    }

    function stopPairing() {
        if (!pairing) return;
        if (pairing.timer) clearTimeout(pairing.timer);
        pairing.stopped = true;
        pairing = null;
    }

    function endPairing() {
        stopPairing();
        closeModal('settings_component');
    }

    function finishPairing(token) {
        stopPairing();
        Lampa.Storage.set(TOKEN_KEY, token);
        closeModal('settings_component');
        Lampa.Noty.show(tr('csai_door_connected'));
        tokenChanged();
    }

    function pollLater(session) {
        session.timer = setTimeout(function () {
            session.timer = 0;
            if (session.stopped) return;
            session.elapsed += session.wait;
            if (session.elapsed > session.expires) return endPairing();
            call('/lampa/pair/poll', { device_code: session.deviceCode }, function (json) {
                if (session.stopped) return;
                if (json && typeof json.token === 'string' && json.token) finishPairing(json.token);
                else pollLater(session);
            }, function (xhr) {
                if (session.stopped) return;
                var code = errorCode(xhr);
                if (code === 'access_denied' || code === 'expired_token') return endPairing();
                if (code === 'slow_down') session.wait += 5000;
                pollLater(session);
            }, false);
        }, session.wait);
    }

    function openPairModal(res) {
        var body = el('div', PREFIX + '__modal');
        var qr = el('div', PREFIX + '__qr');
        body.appendChild(qr);
        body.appendChild(el('div', PREFIX + '__code', res.user_code));
        body.appendChild(el('div', PREFIX + '__text', tr('csai_door_pairing')));
        body.appendChild(el('div', PREFIX + '__link', res.verification_uri));
        stopPairing();
        var session = {
            deviceCode: res.device_code,
            wait: Math.max(1, Number(res.interval) || 5) * 1000,
            elapsed: 0,
            expires: Math.max(1, Number(res.expires_in) || 600) * 1000,
            timer: 0,
            stopped: false
        };
        pairing = session;
        Lampa.Modal.open({
            title: tr('csai_door_connect'),
            html: jq(body),
            onBack: function () {
                stopPairing();
                closeModal('settings_component');
            }
        });
        Lampa.Utils.qrcode(res.verification_uri_complete, qr);
        pollLater(session);
    }

    function startPairing() {
        if (pairing) return;
        call('/lampa/pair', { device: deviceLabel() }, function (res) {
            try {
                var ok = res && typeof res === 'object' && typeof res.device_code === 'string' && typeof res.user_code === 'string' &&
                    safeLink(res.verification_uri) && safeLink(res.verification_uri_complete);
                if (ok) openPairModal(res);
            } catch (e) { /* silence */ }
        }, null, false);
    }

    function disconnect() {
        Lampa.Storage.set(TOKEN_KEY, '');
        tokenChanged();
    }

    function addSettings() {
        Lampa.SettingsApi.addComponent({
            component: 'csai',
            name: 'CineSenseAI',
            icon: '<svg width="38" height="38" viewBox="0 0 38 38" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="7" width="32" height="24" rx="4" stroke="white" stroke-width="3"/><path d="M12 19l5 5 9-10" stroke="white" stroke-width="3" stroke-linecap="round"/></svg>'
        });
        function item(key) {
            return function (node) { settingsItems[key] = node; syncSettings(); };
        }
        Lampa.SettingsApi.addParam({
            component: 'csai',
            param: { name: 'csai_connect', type: 'button' },
            field: { name: tr('csai_door_connect') },
            onRender: item('connect'),
            onChange: function () { try { startPairing(); } catch (e) { /* silence */ } }
        });
        Lampa.SettingsApi.addParam({
            component: 'csai',
            param: { name: 'csai_status', type: 'button' },
            field: { name: tr('csai_door_connected'), description: tr('csai_door_disconnect_hint') },
            onRender: item('status')
        });
        Lampa.SettingsApi.addParam({
            component: 'csai',
            param: { name: 'csai_disconnect', type: 'button' },
            field: { name: tr('csai_door_disconnect') },
            onRender: item('disconnect'),
            onChange: function () { try { disconnect(); } catch (e) { /* silence */ } }
        });
    }

    function attempt(fn) {
        try { fn(); } catch (e) { /* silence */ }
    }

    function init() {
        attempt(addStrings);
        attempt(addSettings);
        attempt(registerRows);
        Lampa.Listener.follow('full', function (e) {
            try { onFull(e); } catch (err) { /* silence */ }
        });
    }

    try {
        if (window.appready) init();
        else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') init(); });
    } catch (e) { /* silence */ }
})();
