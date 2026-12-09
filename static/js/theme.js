// Light or dark theme. The choice is remembered in this browser; the first visit follows the system setting.
// Loaded in <head> without defer, so the page is painted in the right theme from the start.
(function () {
    var root = document.documentElement;
    var saved = null;
    try {
        saved = localStorage.getItem('theme');
    } catch (error) {
        // storage can be unavailable (private mode and the like): just don't remember the choice
    }
    var prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
    root.dataset.theme = saved === 'light' || saved === 'dark' ? saved : (prefersLight ? 'light' : 'dark');

    document.addEventListener('DOMContentLoaded', function () {
        var button = document.getElementById('themeToggle');
        if (!button)
            return;
        button.addEventListener('click', function () {
            var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
            root.dataset.theme = next;
            try {
                localStorage.setItem('theme', next);
            } catch (error) {
                // see above
            }
        });
    });
})();
