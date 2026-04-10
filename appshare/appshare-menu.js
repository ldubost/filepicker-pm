(function attachAppMenu(global) {
  if (global.__appshareMenuFactoryLoaded) {
    return;
  }
  global.__appshareMenuFactoryLoaded = true;

  function getId(app) {
    return String((app && app.id) || '').trim();
  }

  function iconFor(app) {
    const words = String(app.name || getId(app) || '?').split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return `${words[0][0]}${words[1][0]}`.toUpperCase();
    }

    return String(words[0] || '?').slice(0, 2).toUpperCase();
  }

  async function loadJson(url) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Cannot load ${url}`);
    }
    return response.json();
  }

  function resolveManifestUrl(entry) {
    const raw = String(entry || '').trim();
    if (!raw) {
      return '';
    }
    if (/\.json(?:[?#]|$)/i.test(raw)) {
      return raw;
    }
    const base = raw.endsWith('/') ? raw : `${raw}/`;
    return `${base}appshare.json`;
  }

  async function loadFriendManifests(friendsUrl) {
    const friends = await loadJson(friendsUrl);
    const urls = Array.isArray(friends) ? friends.map(resolveManifestUrl).filter(Boolean) : [];
    const loaded = await Promise.all(urls.map(async (url) => {
      try {
        return await loadJson(url);
      } catch (_error) {
        return null;
      }
    }));
    return loaded.filter(Boolean);
  }

  function resolveHref(app, currentAppId) {
    if (getId(app) === currentAppId) {
      return '/';
    }

    if (app.url) {
      return app.url;
    }

    return '#';
  }

  function renderMenu(currentApp, services, options) {
    const settings = options || {};
    const menuLabel = String(settings.menuLabel || 'AppShare').trim() || 'AppShare';
    const normalizedMenuLabel = menuLabel.toLowerCase() === 'appshare file' ? 'AppShare' : menuLabel;
    const currentId = getId(currentApp);

    if (!currentId) {
      return;
    }

    const map = new Map();
    map.set(currentId, currentApp);
    (services || []).forEach((service) => {
      const id = getId(service);
      if (!id) {
        return;
      }
      map.set(id, service);
    });

    const apps = Array.from(map.values()).sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));

    const root = global.document.createElement('div');
    root.style.position = 'fixed';
    root.style.top = '.8rem';
    root.style.right = '.8rem';
    root.style.zIndex = '120';

    const burger = global.document.createElement('button');
    burger.type = 'button';
    burger.setAttribute('aria-label', `Open ${normalizedMenuLabel} menu`);
    burger.title = normalizedMenuLabel;
    burger.style.width = '40px';
    burger.style.height = '40px';
    burger.style.border = '1px solid #cfdad8';
    burger.style.borderRadius = '10px';
    burger.style.background = '#ffffff';
    burger.style.color = '#22413c';
    burger.style.font = "700 1.1rem 'IBM Plex Sans','Segoe UI',sans-serif";
    burger.style.cursor = 'pointer';
    burger.textContent = '\u2630';

    const panel = global.document.createElement('div');
    panel.style.position = 'absolute';
    panel.style.top = '46px';
    panel.style.right = '0';
    panel.style.minWidth = '220px';
    panel.style.maxWidth = '280px';
    panel.style.background = '#fff';
    panel.style.border = '1px solid #d8dfdd';
    panel.style.borderRadius = '10px';
    panel.style.boxShadow = '0 12px 26px rgba(19, 30, 29, 0.18)';
    panel.style.padding = '.45rem';
    panel.style.display = 'none';

    const title = global.document.createElement('div');
    title.textContent = normalizedMenuLabel;
    title.style.font = "700 .8rem 'IBM Plex Sans','Segoe UI',sans-serif";
    title.style.color = '#2b4a45';
    title.style.padding = '.15rem .35rem .4rem';
    panel.appendChild(title);

    apps.forEach((app) => {
      const appId = getId(app);
      const link = global.document.createElement('a');
      link.href = resolveHref(app, currentId);
      link.style.display = 'flex';
      link.style.alignItems = 'center';
      link.style.gap = '.45rem';
      link.style.padding = '.42rem .5rem';
      link.style.border = '1px solid #d2d9d8';
      link.style.borderRadius = '8px';
      link.style.textDecoration = 'none';
      link.style.font = "600 .82rem 'IBM Plex Sans','Segoe UI',sans-serif";
      link.style.color = '#22413c';
      link.style.background = appId === currentId ? '#e9f3f1' : '#fff';
      link.style.marginBottom = '.34rem';
      if (appId === currentId) {
        link.setAttribute('aria-current', 'page');
      }

      const icon = global.document.createElement('span');
      icon.textContent = iconFor(app);
      icon.style.width = '22px';
      icon.style.height = '22px';
      icon.style.borderRadius = '6px';
      icon.style.display = 'grid';
      icon.style.placeItems = 'center';
      icon.style.background = '#2c6f6c';
      icon.style.color = '#fff';
      icon.style.fontSize = '.67rem';
      icon.style.letterSpacing = '.03em';

      const label = global.document.createElement('span');
      label.textContent = app.name || appId;

      link.appendChild(icon);
      link.appendChild(label);
      panel.appendChild(link);
    });

    burger.addEventListener('click', () => {
      panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    });

    global.document.addEventListener('click', (event) => {
      if (!root.contains(event.target)) {
        panel.style.display = 'none';
      }
    });

    root.appendChild(burger);
    root.appendChild(panel);
    global.document.body.appendChild(root);
  }

  async function initAppShareMenu(options) {
    const settings = options || {};
    const friendsUrl = settings.friendsUrl || './appshare-friends.json';
    const currentAppUrl = settings.currentAppUrl || './appshare.json';

    try {
      const services = await loadFriendManifests(friendsUrl);
      const current = await loadJson(currentAppUrl);
      renderMenu(current, services, settings);
    } catch (_error) {
      // Keep silent to avoid disturbing app behavior.
    }
  }

  global.initAppShareMenu = initAppShareMenu;
})(window);
