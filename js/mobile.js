/** Mobile UX helpers — touch, safe areas, overflow guard */
export function initMobile() {
  preventDoubleTapZoom();
  guardHorizontalOverflow();
  setupModalClose();
  setupMobileNav();
}

function preventDoubleTapZoom() {
  let lastTouch = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = Date.now();
      if (now - lastTouch < 350) {
        const tag = e.target.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
        }
      }
      lastTouch = now;
    },
    { passive: false }
  );
}

function guardHorizontalOverflow() {
  const check = () => {
    if (document.documentElement.scrollWidth > window.innerWidth + 2) {
      document.documentElement.style.overflowX = 'hidden';
      document.body.style.overflowX = 'hidden';
    }
  };
  window.addEventListener('resize', check);
  window.addEventListener('orientationchange', check);
  check();
}

function setupModalClose() {
  document.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', () => {
      import('./ui.js').then((ui) => ui.closeHowToPlay());
    });
  });
}

function setupMobileNav() {
  const menuBtn = document.getElementById('btn-menu');
  const nav = document.getElementById('mobile-nav');
  if (!menuBtn || !nav) return;

  menuBtn.addEventListener('click', () => {
    const hidden = nav.classList.toggle('hidden');
    nav.setAttribute('aria-hidden', hidden ? 'true' : 'false');
  });

  nav.querySelectorAll('.nav-item[data-nav]').forEach((item) => {
    item.addEventListener('click', async () => {
      nav.classList.add('hidden');
      const target = item.dataset.nav;
      const ui = await import('./ui.js');
      if (target === 'dashboard') ui.showScreen('dashboard');
      if (target === 'leaderboard') {
        const app = await import('./app.js');
        app.openLeaderboard();
      }
      if (target === 'howto') ui.openHowToPlay();
    });
  });
}
