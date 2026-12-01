/**
 * Insight Circle Palace - Christmas season decorations (public pages)
 *
 * - Falling Christmas trees, gifts, Santa hats, bells, candy canes, stars and snowflakes drawn on a layer that never blocks clicks.
 * - A "Merry Christmas" greeting above the footer, and a small floating greeting.
 * - Visitors can pause the snow or close the floating greeting; the choice is remembered.
 * - People who ask their device for reduced motion see the greeting without movement.
 * - Shows by itself from 1 December to 6 January (visitor's date), then disappears.
 *
 * To remove it early, delete the festive.js <script> line from the pages.
 */
(function () {
    var now = new Date();
    var month = now.getMonth(); // 0 = January, 11 = December
    if (!(month === 11 || (month === 0 && now.getDate() <= 6))) return;
    if (window.__icpFestive) return;
    window.__icpFestive = true;

    // Year of the Christmas being celebrated, so early January still counts as last December.
    var season = month === 11 ? now.getFullYear() : now.getFullYear() - 1;
    var SNOW_KEY = 'icp-festive-snow-off-' + season;
    var CHIP_KEY = 'icp-festive-greeting-closed-' + season;

    function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function write(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

    var CSS = [
        '.icp-snow{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9000}',
        '.icp-xmas{position:relative;overflow:hidden;text-align:center;padding:56px 20px 44px;background:linear-gradient(180deg,#0b3b2a,#07271c);color:#fff;border-top:1px solid rgba(255,255,255,.08)}',
        '.icp-xmas h2{margin:12px 0 8px;font-size:clamp(28px,6vw,44px);font-weight:800;line-height:1.15;color:#ffd978}',
        '.icp-xmas p{margin:0 auto;max-width:560px;font-size:15px;line-height:1.6;color:#eaf5ef}',
        '.icp-xmas .icp-from{margin-top:14px;font-size:13px;font-weight:700;color:#ffd978}',
        '.icp-xmas>svg{display:block;margin:0 auto}',
        /* the cookie notice sits in the same corner, so the greeting waits until it is answered */
        'body:has(#insight-cookie-banner) .icp-chip{display:none}',
        '.icp-lights{position:absolute;top:0;left:0;right:0;display:flex;justify-content:space-between;padding:0 10px;border-top:2px solid rgba(255,255,255,.25)}',
        '.icp-lights i{width:9px;height:14px;border-radius:50% 50% 50% 50%/40% 40% 60% 60%;margin-top:2px;background:currentColor;box-shadow:0 0 10px 2px currentColor;animation:icp-glow 1.8s ease-in-out infinite}',
        '.icp-lights i:nth-child(4n+1){color:#ff5a5f}.icp-lights i:nth-child(4n+2){color:#ffd166}.icp-lights i:nth-child(4n+3){color:#4cc9f0}.icp-lights i:nth-child(4n){color:#80ed99}',
        '.icp-lights i:nth-child(odd){animation-delay:.9s}',
        '@keyframes icp-glow{0%,100%{opacity:1}50%{opacity:.35}}',
        '.icp-chip{position:fixed;left:16px;bottom:66px;z-index:9001;display:flex;align-items:center;gap:6px;max-width:calc(100vw - 96px);padding:6px 6px 6px 14px;border-radius:999px;background:#a61e2d;color:#fff;font-size:13px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.35)}',
        '.icp-chip button{display:grid;place-items:center;width:30px;height:30px;flex:none;border:0;border-radius:999px;background:rgba(255,255,255,.18);color:#fff;cursor:pointer;font-size:15px;line-height:1}',
        '.icp-chip button:hover{background:rgba(255,255,255,.32)}',
        '.icp-chip button:focus-visible{outline:2px solid #ffd978;outline-offset:2px}',
        '@media (prefers-reduced-motion:reduce){.icp-lights i{animation:none}}',
        '@media print{.icp-snow,.icp-chip,.icp-xmas{display:none!important}}'
    ].join('');

    var TREE = '<svg viewBox="0 0 96 104" width="86" height="94" aria-hidden="true">' +
        '<path d="M48 14 70 42H58l20 26H62l22 24H12l22-24H18l20-26H26z" fill="#2f9e62"/>' +
        '<rect x="42" y="92" width="12" height="11" rx="2" fill="#8a5a35"/>' +
        '<path d="m48 1 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z" fill="#ffd166"/>' +
        '<g fill="#ff5a5f"><circle cx="40" cy="46" r="4"/><circle cx="62" cy="62" r="4"/><circle cx="30" cy="80" r="4"/></g>' +
        '<g fill="#ffd166"><circle cx="56" cy="36" r="3"/><circle cx="36" cy="64" r="3"/><circle cx="66" cy="84" r="3"/></g>' +
        '<g fill="#4cc9f0"><circle cx="50" cy="76" r="3.5"/><circle cx="49" cy="55" r="3"/></g></svg>';

    function el(tag, className, html) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (html) node.innerHTML = html;
        return node;
    }

    function greetingBand() {
        var lights = new Array(window.innerWidth < 640 ? 13 : 27).join('<i></i>');
        var band = el('section', 'icp-xmas',
            '<div class="icp-lights" aria-hidden="true">' + lights + '</div>' + TREE +
            '<h2>Merry Christmas!</h2>' +
            '<p>Wishing you and your loved ones joy, peace and a bright, successful New Year.</p>' +
            '<p class="icp-from">From all of us at Insight Circle Palace</p>');
        band.setAttribute('aria-label', 'Christmas greeting');
        var footers = document.querySelectorAll('body footer');
        var footer = footers[footers.length - 1];
        if (footer) footer.parentNode.insertBefore(band, footer);
    }

    // ---------- falling Christmas decorations ----------
    function snow() {
        var canvas = el('canvas', 'icp-snow');
        canvas.setAttribute('aria-hidden', 'true');
        var ctx = canvas.getContext && canvas.getContext('2d');
        if (!ctx) return null;
        document.body.appendChild(canvas);

        var w = 0, h = 0, flakes = [], frame = 0, last = 0, running = false;

        // How often each Christmas shape appears (repeats make it more common).
        var KINDS = ['tree', 'tree', 'gift', 'gift', 'hat', 'hat', 'bell', 'cane', 'bauble', 'star', 'flake', 'flake', 'flake'];

        function make(anywhere) {
            var kind = KINDS[Math.floor(Math.random() * KINDS.length)];
            var size = 8 + Math.random() * 6; // half the height of the shape, in pixels
            return {
                kind: kind, size: size,
                x: Math.random() * w, y: anywhere ? Math.random() * h : -24,
                speed: 24 + size * 3 + Math.random() * 16, // pixels per second
                sway: 8 + Math.random() * 22, phase: Math.random() * 6.28,
                color: Math.random() < 0.5 ? '#e63946' : '#4cc9f0'
            };
        }

        function resize() {
            var ratio = Math.min(window.devicePixelRatio || 1, 2);
            w = window.innerWidth;
            h = window.innerHeight;
            canvas.width = w * ratio;
            canvas.height = h * ratio;
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            var count = Math.min(46, Math.max(16, Math.round(w / 32)));
            flakes = [];
            for (var i = 0; i < count; i++) flakes.push(make(true));
        }

        function shape(color, points) {
            ctx.fillStyle = color;
            ctx.beginPath();
            for (var i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
            ctx.closePath();
            ctx.fill();
        }

        function disc(color, x, y, radius) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, 6.29);
            ctx.fill();
        }

        function box(color, x, y, width, height) {
            ctx.fillStyle = color;
            ctx.fillRect(x, y, width, height);
        }

        // Every shape is drawn in a 20 x 20 square centred on (0, 0), then scaled to its size.
        var SHAPES = {
            tree: function () {
                box('#8a5a35', -1.5, 6, 3, 4);
                shape('#2f9e62', [0, -9, 5, -2, 2.5, -2, 7, 3, 4, 3, 8.5, 7, -8.5, 7, -4, 3, -7, 3, -2.5, -2, -5, -2]);
                disc('#ffd166', 0, -9, 1.8);
                disc('#ff5a5f', -2, 1, 1.2);
                disc('#4cc9f0', 3, 5, 1.2);
            },
            gift: function (f) {
                box(f.color, -8, -3, 16, 12);
                box(f.color, -9, -5, 18, 4);
                box('#ffd166', -1.5, -5, 3, 14);
                ctx.strokeStyle = '#ffd166';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.arc(-3, -7, 2.4, 0, 6.29);
                ctx.moveTo(5.4, -7);
                ctx.arc(3, -7, 2.4, 0, 6.29);
                ctx.stroke();
            },
            hat: function () {
                ctx.fillStyle = '#d62839';
                ctx.beginPath();
                ctx.moveTo(-7, 5);
                ctx.quadraticCurveTo(-3, -10, 5, -7);
                ctx.quadraticCurveTo(9, -5, 8, 0);
                ctx.quadraticCurveTo(5, -4, 4, -2);
                ctx.lineTo(7, 5);
                ctx.fill();
                box('#ffffff', -8.5, 4, 17, 4.5);
                disc('#ffffff', 8, 1, 2.6);
            },
            bell: function () {
                ctx.fillStyle = '#f4b92e';
                ctx.beginPath();
                ctx.moveTo(-8, 6);
                ctx.quadraticCurveTo(-5, 3, -5, -2);
                ctx.quadraticCurveTo(-5, -8, 0, -8);
                ctx.quadraticCurveTo(5, -8, 5, -2);
                ctx.quadraticCurveTo(5, 3, 8, 6);
                ctx.fill();
                disc('#f4b92e', 0, 8, 2);
                disc('#d62839', -2, -8, 2);
                disc('#d62839', 2, -8, 2);
            },
            cane: function () {
                ctx.lineCap = 'round';
                ctx.lineWidth = 3.6;
                ctx.beginPath();
                ctx.moveTo(3, 9);
                ctx.lineTo(3, -4);
                ctx.arc(-1, -4, 4, 0, Math.PI, true);
                ctx.strokeStyle = '#ffffff';
                ctx.stroke();
                ctx.setLineDash([2.5, 3.5]);
                ctx.lineCap = 'butt';
                ctx.strokeStyle = '#d62839';
                ctx.stroke();
                ctx.setLineDash([]);
            },
            bauble: function (f) {
                box('#ffd166', -2, -9, 4, 3.5);
                disc(f.color, 0, 1, 7.5);
                disc('rgba(255,255,255,.7)', -3, -2, 1.8);
            },
            star: function (f, light) {
                var points = [];
                for (var p = 0; p < 10; p++) {
                    var rad = p % 2 ? 4 : 9;
                    var ang = (p * Math.PI) / 5 - Math.PI / 2;
                    points.push(Math.cos(ang) * rad, Math.sin(ang) * rad);
                }
                shape(light ? '#d99a00' : '#ffd166', points);
            },
            flake: function (f, light) {
                ctx.rotate(f.phase);
                ctx.strokeStyle = light ? '#6fa8dc' : '#ffffff'; // white snow is invisible on a light page
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                for (var a = 0; a < 3; a++) {
                    ctx.rotate(Math.PI / 3);
                    ctx.moveTo(-7, 0);
                    ctx.lineTo(7, 0);
                }
                ctx.stroke();
            }
        };

        function draw(f, x, light) {
            ctx.save();
            ctx.translate(x, f.y);
            ctx.scale(f.size / 10, f.size / 10);
            if (f.kind !== 'flake') ctx.rotate(Math.sin(f.phase) * 0.25); // gentle swing
            // A soft shadow keeps white parts visible on a light page.
            ctx.shadowColor = light ? 'rgba(0,0,0,.35)' : 'transparent';
            ctx.shadowBlur = light ? 2 : 0;
            ctx.globalAlpha = 0.9;
            SHAPES[f.kind](f, light);
            ctx.restore();
        }

        function tick(time) {
            if (!running) return;
            var dt = Math.min((time - last) / 1000, 0.05) || 0;
            last = time;
            var light = document.documentElement.classList.contains('light-mode');
            ctx.clearRect(0, 0, w, h);
            for (var i = 0; i < flakes.length; i++) {
                var f = flakes[i];
                f.y += f.speed * dt;
                f.phase += dt;
                if (f.y > h + 24) f = flakes[i] = make(false);
                draw(f, f.x + Math.sin(f.phase) * f.sway, light);
            }
            frame = window.requestAnimationFrame(tick);
        }

        var resizeTimer;
        window.addEventListener('resize', function () {
            // Phones fire resize when the address bar hides; only rebuild when the width changes.
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(function () { if (window.innerWidth !== w) resize(); }, 200);
        });
        resize();

        return {
            start: function () {
                if (running) return;
                running = true;
                canvas.style.display = '';
                last = window.performance.now();
                frame = window.requestAnimationFrame(tick);
            },
            stop: function () {
                running = false;
                window.cancelAnimationFrame(frame);
                canvas.style.display = 'none';
            }
        };
    }

    // ---------- floating greeting with pause and close ----------
    function chip(effect) {
        if (read(CHIP_KEY)) return;
        var box = el('div', 'icp-chip', '<span>&#127876; Merry Christmas!</span>');
        if (effect) {
            var pause = el('button');
            pause.type = 'button';
            var label = function () {
                var off = read(SNOW_KEY) === '1';
                pause.innerHTML = off ? '&#10052;' : '&#10074;&#10074;';
                pause.title = off ? 'Start the decorations' : 'Pause the decorations';
                pause.setAttribute('aria-label', pause.title);
            };
            pause.addEventListener('click', function () {
                var turnOff = read(SNOW_KEY) !== '1';
                write(SNOW_KEY, turnOff ? '1' : '0');
                if (turnOff) effect.stop(); else effect.start();
                label();
            });
            label();
            box.appendChild(pause);
        }
        var close = el('button', '', '&#10005;');
        close.type = 'button';
        close.setAttribute('aria-label', 'Close the Christmas greeting and stop the decorations');
        close.title = 'Close and stop the decorations';
        close.addEventListener('click', function () {
            write(CHIP_KEY, '1');
            write(SNOW_KEY, '1');
            if (effect) effect.stop();
            box.remove();
        });
        box.appendChild(close);
        document.body.appendChild(box);
    }

    function init() {
        document.head.appendChild(el('style', '', CSS));
        greetingBand();
        var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var effect = still ? null : snow();
        if (effect && read(SNOW_KEY) !== '1') effect.start();
        chip(effect);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
