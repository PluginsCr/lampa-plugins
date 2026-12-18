/* CineSenseAI for Lampa — shows the age (with reason), mood words and the main
 * irritant of a title on its card. Data: CineSenseAI (cinesenseai.com).
 * Sends only the title id, the type and the interface language. Plain ES2017. */
(function () {
    'use strict';

    if (window.csai_door_ready) return;
    window.csai_door_ready = true;

    var API_BASE = window.csai_door_api_base || 'https://api.cinesenseai.com/v1';
    var CACHE_LIMIT = 100;
    var UTM_SOURCE = 'lampa';
    var PREFIX = 'csai-door';
    // Copy of settings.TRANSLATION_LANGUAGES + en; guarded by a test.
    var SITE_LANGS = ['bg', 'cs', 'de', 'el', 'es', 'fr', 'he', 'hu', 'it', 'ja', 'ko', 'pl', 'pt', 'ro', 'ru', 'uk', 'en'];

    var cache = {};
    var cacheKeys = [];

    function siteLang(lang) {
        lang = String(lang || '').toLowerCase();
        return SITE_LANGS.indexOf(lang) >= 0 ? lang : 'en';
    }

    function cachePut(key, value) {
        if (!(key in cache)) {
            cacheKeys.push(key);
            if (cacheKeys.length > CACHE_LIMIT) delete cache[cacheKeys.shift()];
        }
        cache[key] = value;
    }

    function titleLink(url) {
        try {
            var u = new URL(url);
            u.searchParams.set('utm_source', UTM_SOURCE);
            return u.toString();
        } catch (e) {
            return '';
        }
    }

    function addStrings() {
        Lampa.Lang.add({
            csai_door_button: {
                ru: 'Почему {age}', en: 'Why {age}', uk: 'Чому {age}', bg: 'Защо {age}', cs: 'Proč {age}',
                he: 'למה {age}', ro: 'De ce {age}', fr: 'Pourquoi {age}', pl: 'Dlaczego {age}', pt: 'Por que {age}', es: 'Por qué {age}'
            },
            csai_door_button_plain: { ru: 'CineSenseAI', en: 'CineSenseAI' },
            csai_door_bother: {
                ru: 'Может задеть', en: 'May bother', uk: 'Може зачепити', bg: 'Може да притесни', cs: 'Může vadit',
                he: 'עלול להפריע', ro: 'Poate deranja', fr: 'Peut déranger', pl: 'Może przeszkadzać', pt: 'Pode incomodar', es: 'Puede molestar'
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
            '.' + PREFIX + '{margin:0.8em 0 0.4em}' +
            '.' + PREFIX + '__row{display:flex;flex-wrap:wrap;align-items:center;font-size:1.1em;margin-bottom:0.4em}' +
            '.' + PREFIX + '__badge{background:#fff;color:#000;font-weight:600;border-radius:6px;padding:0.15em 0.55em;margin:0 0.5em 0.3em 0}' +
            '.' + PREFIX + '__chip{background:rgba(255,255,255,0.18);border-radius:6px;padding:0.15em 0.55em;margin:0 0.5em 0.3em 0}' +
            '.' + PREFIX + '__irritant{opacity:0.85}' +
            '.' + PREFIX + '__text{margin-bottom:1em;line-height:1.4}' +
            '.' + PREFIX + '__qr{width:12em;height:12em;margin:0.5em auto;background:#fff}' +
            '.' + PREFIX + '__link{word-break:break-all;opacity:0.7;text-align:center}' +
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

    function irritantLine(door) {
        var irr = door.main_irritant;
        if (!irr || !irr.text) return '';
        var line = tr('csai_door_bother') + ': ' + irr.text;
        if (irr.level_text) line += ' — ' + irr.level_text;
        return line;
    }

    function hasAge(door) {
        return !!(door.age && door.age.rating);
    }

    function buildBlock(door) {
        var box = el('div', PREFIX);
        var shown = false;
        var row1 = el('div', PREFIX + '__row');
        if (hasAge(door)) {
            row1.appendChild(el('span', PREFIX + '__badge', door.age.rating));
            shown = true;
        }
        var mood = Array.isArray(door.mood) ? door.mood : [];
        mood.forEach(function (m) {
            if (m && m.text) {
                row1.appendChild(el('span', PREFIX + '__chip', m.text));
                shown = true;
            }
        });
        if (row1.childNodes.length) box.appendChild(row1);
        var line = irritantLine(door);
        if (line) {
            box.appendChild(el('div', PREFIX + '__row ' + PREFIX + '__irritant', line));
            shown = true;
        }
        return shown ? box : null;
    }

    function jq(node) {
        var $ = window.$ || window.jQuery;
        return $(node);
    }

    function closeModal() {
        Lampa.Modal.close();
        Lampa.Controller.toggle('full_start');
    }

    function openLink(link) {
        if (Lampa.Platform.is('android') && Lampa.Android && typeof Lampa.Android.openBrowser === 'function') {
            Lampa.Android.openBrowser(link);
        } else {
            window.open(link, '_blank');
        }
    }

    function openModal(title, door) {
        var link = titleLink(title.url);
        var body = el('div', PREFIX + '__modal');
        if (door.age && door.age.reason) body.appendChild(el('div', PREFIX + '__text', door.age.reason));
        var line = irritantLine(door);
        if (line) body.appendChild(el('div', PREFIX + '__text', line));
        body.appendChild(el('div', PREFIX + '__text ' + PREFIX + '__attribution', tr('csai_door_data')));

        if (link) {
            var tv = Lampa.Platform.screen('tv');
            if (tv) {
                var qr = el('div', PREFIX + '__qr');
                body.appendChild(el('div', PREFIX + '__text', tr('csai_door_scan')));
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

        Lampa.Modal.open({
            title: hasAge(door) ? tr('csai_door_button', { age: door.age.rating }) : 'CineSenseAI',
            html: jq(body),
            onBack: closeModal
        });
    }

    function buildButton(title, door) {
        var btn = el('div', 'full-start__button selector ' + PREFIX + '-button',
            hasAge(door) ? tr('csai_door_button', { age: door.age.rating }) : 'CineSenseAI');
        jq(btn).on('hover:enter', function () {
            try { openModal(title, door); } catch (e) { /* silence */ }
        });
        return btn;
    }

    function render(root, title) {
        var door = title && title.door;
        if (!door || typeof door !== 'object') return;
        var block = buildBlock(door);
        if (!block) return;
        addStyle();
        if (!root.querySelector('.' + PREFIX)) {
            var rate = root.querySelector('.full-start-new__rate-line');
            if (rate && rate.parentNode) rate.parentNode.insertBefore(block, rate.nextSibling);
        }
        if (!root.querySelector('.' + PREFIX + '-button')) {
            var buttons = root.querySelector('.full-start-new__buttons');
            if (buttons) buttons.appendChild(buildButton(title, door));
        }
    }

    function fetchTitle(type, id, lang, done) {
        var key = type + ':' + id + ':' + lang;
        if (key in cache) return done(cache[key]);
        var url = API_BASE + '/titles/' + encodeURIComponent(id) + '?type=' + type + '&lang=' + lang;
        var net = new Lampa.Reguest();
        net.silent(url, function (json) {
            var title = json && json.title;
            if (title && typeof title === 'object') {
                cachePut(key, title);
                done(title);
            }
        }, function () { /* silence */ }, false, { withCredentials: false });
    }

    function onFull(e) {
        if (!e || e.type !== 'complite') return;
        var movie = e.data && e.data.movie;
        var type = e.object && e.object.method;
        if (!movie || !movie.id || (type !== 'movie' && type !== 'tv')) return;
        var lang = siteLang(Lampa.Storage.get('language', 'ru'));
        var rootJq = e.object.activity.render();
        var root = rootJq && rootJq[0] ? rootJq[0] : rootJq;
        if (!root || !root.querySelector) return;
        fetchTitle(type, movie.id, lang, function (title) {
            try { render(root, title); } catch (err) { /* silence */ }
        });
    }

    function init() {
        addStrings();
        Lampa.Listener.follow('full', function (e) {
            try { onFull(e); } catch (err) { /* silence */ }
        });
    }

    try {
        if (window.appready) init();
        else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') init(); });
    } catch (e) { /* silence */ }
})();
