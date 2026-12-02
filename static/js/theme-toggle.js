/**
 * Insight Circle Palace - theme
 * The site now uses one clean light theme. This file only clears any old saved
 * dark/light choice so returning visitors see the current design.
 */
(function () {
    try { localStorage.removeItem('theme'); } catch (e) {}
    document.documentElement.classList.remove('light-mode');
    window.toggleLightMode = function () {};
})();
