/**
 * Insight Circle Palace - Christmas season decorations (public pages)
 *
 * - Falling Christmas trees, gifts, Santa hats, bells, candy canes, stars and snowflakes drawn on a layer that never blocks clicks.
 * - A short "Merry Christmas" banner below the navigation bar. Closing it also stops the
 *   falling decorations, and the choice is remembered.
 * - People who ask their device for reduced motion see the banner without movement.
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
    var CLOSED_KEY = 'icp-festive-banner-off-' + season;

    function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function write(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

    var CSS = [
        '.icp-snow{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9000}',
        /* z-index sits under the navigation bar (50) so an open phone menu covers the banner */
        '.icp-banner{position:fixed;left:0;right:0;z-index:45;display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:38px;padding:5px 44px 5px 12px;background:#a61e2d;border-bottom:1px solid #ffd978;color:#fff;font-size:13px;font-weight:700;line-height:1.35;text-align:center}',
        '.icp-banner .icp-tree{flex:none;width:24px;height:28px;margin:0 8px;display:block}',
        '.icp-banner span{display:inline-flex;align-items:center;justify-content:center;flex-wrap:wrap}',
        '.icp-banner button{position:absolute;right:8px;top:50%;transform:translateY(-50%);display:grid;place-items:center;width:28px;height:28px;border:0;border-radius:999px;background:rgba(255,255,255,.18);color:#fff;cursor:pointer;font-size:13px;line-height:1}',
        '.icp-banner button:hover{background:rgba(255,255,255,.32)}',
        '.icp-banner button:focus-visible{outline:2px solid #ffd978;outline-offset:2px}',
        '@media print{.icp-snow,.icp-banner{display:none!important}}'
    ].join('');

    // A small decorated Christmas tree, drawn as an inline picture so it looks the same on every device.
    var TREE = '<svg class="icp-tree" viewBox="0 0 24 28" aria-hidden="true" focusable="false">' +
        '<polygon points="12,3 18,12 15,12 20,19 16.5,19 22,25 2,25 7.5,19 4,19 9,12 6,12" fill="#2f9e62" stroke="#1f7a49" stroke-width=".6" stroke-linejoin="round"/>' +
        '<rect x="10" y="25" width="4" height="3" fill="#8a5a35"/>' +
        '<path d="M12 .4l.9 1.9 2.1.3-1.5 1.5.4 2.1-1.9-1-1.9 1 .4-2.1L9 2.6l2.1-.3z" fill="#ffd978"/>' +
        '<circle cx="9.5" cy="16" r="1.3" fill="#ff5a5f"/><circle cx="14.5" cy="21" r="1.3" fill="#ffd978"/>' +
        '<circle cx="11" cy="21.5" r="1.1" fill="#4cc9f0"/><circle cx="14" cy="14.5" r="1.1" fill="#ffd978"/>' +
        '</svg>';

    function el(tag, className, html) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (html) node.innerHTML = html;
        return node;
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

    // ---------- short greeting banner ----------
    function banner(effect) {
        var box = el('div', 'icp-banner', '<span>' + TREE + 'ICP wishes you a Merry Christmas!' + TREE + '</span>');
        box.setAttribute('role', 'region');
        box.setAttribute('aria-label', 'Christmas greeting');
        var close = el('button', '', '&#10005;');
        close.type = 'button';
        close.title = 'Close the greeting';
        close.setAttribute('aria-label', close.title);
        box.appendChild(close);
        document.body.appendChild(box);

        // Move the page down by the banner's height so the banner does not hide content.
        // A sticky bar takes the space below itself; otherwise the body takes it.
        var spaced = document.body;
        var side = 'paddingTop';
        var navs = document.querySelectorAll('nav, header');
        for (var n = 0; n < navs.length; n++) {
            var style = window.getComputedStyle(navs[n]);
            if (style.position === 'sticky' && parseFloat(style.top) === 0) {
                spaced = navs[n];
                side = 'marginBottom';
                break;
            }
        }
        var before = spaced.style[side];
        spaced.style[side] = (parseFloat(window.getComputedStyle(spaced)[side]) || 0) + box.offsetHeight + 'px';

        // Sit just under the navigation bar, and under any session or event notice.
        function place() {
            var top = 0;
            var bars = document.querySelectorAll('nav, header, #icp-hover-announcement.active');
            for (var i = 0; i < bars.length; i++) {
                var position = window.getComputedStyle(bars[i]).position;
                var r = bars[i].getBoundingClientRect();
                if ((position === 'fixed' || position === 'sticky') && r.height && r.top < 160 && r.bottom < 280) {
                    top = Math.max(top, r.bottom);
                }
            }
            box.style.top = top + 'px';
        }
        place();
        var timer = window.setInterval(place, 500);

        close.addEventListener('click', function () {
            write(CLOSED_KEY, '1');
            window.clearInterval(timer);
            if (effect) effect.stop();
            box.remove();
            spaced.style[side] = before;
        });
    }

    function init() {
        if (read(CLOSED_KEY)) return;
        document.head.appendChild(el('style', '', CSS));
        var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var effect = null; // falling decorations are switched off; only the short banner shows
        banner(effect);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
