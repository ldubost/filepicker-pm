(function attachImportPopup(global) {
  function toCanonicalFormat(label) {
    const raw = String(label || '').trim().toLowerCase();
    if (raw === 'link') {
      return 'Link';
    }
    if (raw === 'file' || raw === 'original file') {
      return 'Original File';
    }
    if (raw === 'text' || raw === 'txt') {
      return 'Text';
    }
    if (raw === 'pdf' || raw === 'file as pdf') {
      return 'File as PDF';
    }
    return label;
  }

  function prettyFormat(format) {
    if (format === 'Original File') {
      return 'File';
    }
    if (format === 'Text') {
      return 'TXT';
    }
    if (format === 'File as PDF') {
      return 'PDF';
    }
    return format;
  }

  function formatToMimeType(format) {
    const normalized = toCanonicalFormat(format);
    if (normalized === 'Link') {
      return 'text/uri-list';
    }
    if (normalized === 'Text') {
      return 'text/plain';
    }
    if (normalized === 'File as PDF') {
      return 'application/pdf';
    }
    if (normalized === 'Original File') {
      return 'application/octet-stream';
    }
    return '';
  }

  function mimeTypeToFormat(mimeType) {
    const normalized = String(mimeType || '').trim().toLowerCase();
    if (normalized === 'text/uri-list') {
      return 'Link';
    }
    if (normalized === 'text/plain') {
      return 'Text';
    }
    if (normalized === 'application/pdf') {
      return 'File as PDF';
    }
    if (normalized === 'application/octet-stream') {
      return 'Original File';
    }
    return '';
  }

  function getCapability(manifest, action) {
    const capabilities = Array.isArray(manifest && manifest.capabilities) ? manifest.capabilities : [];
    return capabilities.find((capability) => String(capability && capability.action || '').toUpperCase() === action) || null;
  }

  function getMimeTypes(capability) {
    const mimeTypes = capability && capability.properties && Array.isArray(capability.properties.mimeTypes)
      ? capability.properties.mimeTypes
      : [];
    return mimeTypes
      .map((mimeType) => String(mimeType || '').trim().toLowerCase())
      .filter(Boolean);
  }

  function normalizePath(path) {
    if (!path) {
      return '';
    }
    return path.endsWith('/') ? path : `${path}/`;
  }

  function resolveUrl(base, entry) {
    const rawEntry = String(entry || '').trim();
    if (!rawEntry) {
      return '';
    }

    try {
      return new URL(rawEntry).href;
    } catch (_error) {
      // Relative URL, continue.
    }

    if (!base) {
      return rawEntry;
    }

    try {
      return new URL(rawEntry, normalizePath(base)).href;
    } catch (_error) {
      const normalizedBase = normalizePath(base);
      return `${normalizedBase}${rawEntry.replace(/^\/+/, '')}`;
    }
  }

  function unique(values) {
    return values.filter((value, index, array) => array.indexOf(value) === index);
  }

  function appendQueryParams(url, query) {
    const [basePart, hashPart] = String(url || '').split('#');
    const pairs = Object.entries(query || {})
      .filter((entry) => entry[1] !== undefined && entry[1] !== null && entry[1] !== '')
      .map((entry) => `${encodeURIComponent(entry[0])}=${encodeURIComponent(String(entry[1]))}`);

    if (!pairs.length) {
      return url;
    }

    const joiner = basePart.includes('?') ? '&' : '?';
    return `${basePart}${joiner}${pairs.join('&')}${hashPart ? `#${hashPart}` : ''}`;
  }

  function createPickerRequestId() {
    return `picker-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
  }

  function importFormatToResponseTypes(format) {
    const normalized = toCanonicalFormat(format);
    if (normalized === 'Link') {
      return ['sharingUrl'];
    }
    if (normalized === 'Text') {
      return ['payload'];
    }
    return ['downloadUrl', 'payload'];
  }

  function createImportPopup(options) {
    const config = options || {};
    const supportedInputFormats = (config.supportedInputFormats || []).map(toCanonicalFormat);
    const onImport = typeof config.onImport === 'function' ? config.onImport : function noop() {};
    const onLog = typeof config.onLog === 'function' ? config.onLog : function noop() {};
    const sourceAppName = config.sourceAppName || 'Current app';
    const defaultPickMode = normalizePickMode(config.pickMode) || 'open';
    const friendsUrl = config.friendsUrl || './appshare-friends.json';
    const manifestUrl = config.currentAppUrl || './appshare.json';
    const state = {
      loaded: false,
      importFormats: [],
      sources: []
    };

    let overlay = null;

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

    async function loadFriendManifests() {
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

    function ensureOverlay() {
      if (typeof global.createAppSharePopupShell === 'function') {
        const shell = global.createAppSharePopupShell('appshare-import');
        overlay = { host: shell.host, dialog: shell.dialog };
        return overlay;
      }

      if (overlay) {
        return overlay;
      }

      const host = global.document.createElement('div');
      host.style.position = 'fixed';
      host.style.inset = '0';
      host.style.background = 'rgba(15, 22, 20, 0.48)';
      host.style.display = 'none';
      host.style.alignItems = 'center';
      host.style.justifyContent = 'center';
      host.style.padding = '1rem';
      host.style.zIndex = '1001';

      const dialog = global.document.createElement('div');
      dialog.style.width = 'min(760px, 100%)';
      dialog.style.maxHeight = '88vh';
      dialog.style.overflow = 'auto';
      dialog.style.background = '#fff';
      dialog.style.border = '1px solid #d3dbd9';
      dialog.style.borderRadius = '12px';
      dialog.style.padding = '0.95rem';
      dialog.style.boxShadow = '0 16px 45px rgba(16, 24, 24, 0.2)';

      host.appendChild(dialog);
      host.addEventListener('click', (event) => {
        if (event.target === host) {
          host.style.display = 'none';
        }
      });

      global.document.body.appendChild(host);
      overlay = { host, dialog };
      return overlay;
    }

    function sourceSupportsFormat(sourceManifest, format) {
      const pickCapability = getCapability(sourceManifest, 'PICK');
      const sourceMimeTypes = getMimeTypes(pickCapability);
      const mimeType = formatToMimeType(format);
      return !!mimeType && sourceMimeTypes.includes(mimeType);
    }

    function getSourceExportFormats(sourceManifest, selectedImportFormat) {
      if (!sourceSupportsFormat(sourceManifest, selectedImportFormat)) {
        return [];
      }
      return [prettyFormat(selectedImportFormat)];
    }

    function buildShareUrl(service) {
      const saveCapability = getCapability(service, 'SAVE');
      const entry = String(saveCapability && saveCapability.path || 'share.html');
      return resolveUrl(service.url || '', entry);
    }

    function buildSelectUrl(service, query) {
      const pickCapability = getCapability(service, 'PICK');
      const entry = String(pickCapability && pickCapability.path || 'select.html');
      const resolved = resolveUrl(service.url || '', entry);
      return appendQueryParams(resolved, query);
    }

    async function ensureLoaded() {
      if (state.loaded) {
        return;
      }

      const currentManifest = await loadJson(manifestUrl);
      const services = await loadFriendManifests();

      const currentSaveCapability = getCapability(currentManifest, 'SAVE');
      const manifestFormats = unique(getMimeTypes(currentSaveCapability)
        .map((mimeType) => mimeTypeToFormat(mimeType))
        .filter(Boolean));
      state.importFormats = unique(supportedInputFormats)
        .filter((format) => manifestFormats.includes(format));
      state.sources = Array.isArray(services) ? services : [];
      state.loaded = true;
    }

    function iconForApp(app) {
      const id = String(app && app.id || '').toLowerCase();
      const byId = {
        cryptpad: 'CP',
        webmail: 'WM',
        xwiki: 'XW'
      };
      if (byId[id]) {
        return byId[id];
      }
      const words = String(app.name || id || '?').split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        return `${words[0][0]}${words[1][0]}`.toUpperCase();
      }
      return String(words[0] || '?').slice(0, 2).toUpperCase();
    }

    function normalizePickMode(value) {
      const mode = String(value || '').trim().toLowerCase();
      return ['open', 'tab', 'iframe'].includes(mode) ? mode : '';
    }

    function open(openOptions) {
      const requestedMode = normalizePickMode(openOptions && openOptions.mode);
      const activePickMode = requestedMode || defaultPickMode || 'open';
      ensureLoaded()
        .then(() => {
          const ui = ensureOverlay();
          let selectedSource = null;

          function render() {
            const sourceCards = state.sources
              .filter((source) => !!getCapability(source, 'PICK'))
              .map((source) => {
                const pickCapability = getCapability(source, 'PICK');
                const mimeTypes = getMimeTypes(pickCapability);
                return { source, mimeTypes };
              })
              .sort((a, b) => String(a.source.name || '').localeCompare(String(b.source.name || '')));

            if (!selectedSource || !sourceCards.find((item) => item.source.id === selectedSource.id)) {
              selectedSource = sourceCards[0] ? sourceCards[0].source : null;
            }

            const selectedEntry = sourceCards.find((entry) => selectedSource && entry.source.id === selectedSource.id) || null;
            const selectedMimeTypes = selectedEntry ? selectedEntry.mimeTypes : [];

            ui.dialog.innerHTML = `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:.75rem;margin-bottom:.65rem;">
                <h2 style="margin:0;font:600 1.05rem 'IBM Plex Sans','Segoe UI',sans-serif;color:#1f2c2b;">AppShare Import</h2>
                <button id="closeAppShareImportPopup" type="button" style="border:1px solid #d0d7d6;border-radius:8px;background:#f3f6f5;color:#2d4a47;padding:.4rem .6rem;cursor:pointer;">Close</button>
              </div>
              <p style="margin:.2rem 0 .7rem;color:#4e6562;font:400 .9rem 'IBM Plex Sans','Segoe UI',sans-serif;">Import into ${sourceAppName} from AppShare sources.</p>
              <div style="margin-bottom:.8rem;">
                <strong style="display:block;margin-bottom:.35rem;color:#284541;font:600 .88rem 'IBM Plex Sans','Segoe UI',sans-serif;">Source apps</strong>
                <div id="appShareImportSources" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:.55rem;"></div>
              </div>
              <div style="margin-bottom:.8rem;">
                <strong style="display:block;margin-bottom:.35rem;color:#284541;font:600 .88rem 'IBM Plex Sans','Segoe UI',sans-serif;">Allowed Mime Types</strong>
                <div id="appShareImportDelivery" style="display:flex;gap:.45rem;flex-wrap:wrap;align-items:center;color:#5d716f;font:400 .86rem 'IBM Plex Sans','Segoe UI',sans-serif;"></div>
              </div>
              <div style="display:flex;justify-content:flex-end;">
                <button id="launchAppShareImport" type="button" style="border:1px solid #1f8f73;border-radius:8px;background:#1f8f73;color:#fff;padding:.38rem .65rem;cursor:pointer;" ${selectedSource ? '' : 'disabled'}>Open selection</button>
              </div>
            `;

            ui.dialog.querySelector('#closeAppShareImportPopup').addEventListener('click', () => {
              ui.host.style.display = 'none';
            });

            const sourcesHost = ui.dialog.querySelector('#appShareImportSources');
            if (!sourceCards.length) {
              sourcesHost.innerHTML = '<div style="color:#6d7c7a;">No source app exposes PICK capability.</div>';
            } else {
              sourceCards.forEach((entry) => {
                const source = entry.source;
                const card = global.document.createElement('button');
                card.type = 'button';
                card.style.border = `1px solid ${selectedSource && selectedSource.id === source.id ? '#0d6f72' : '#d3dbd9'}`;
                card.style.background = selectedSource && selectedSource.id === source.id ? '#e8f4f1' : '#fff';
                card.style.borderRadius = '10px';
                card.style.padding = '.55rem .6rem';
                card.style.cursor = 'pointer';
                card.style.textAlign = 'left';
                const icon = iconForApp(source);
                card.innerHTML = `<span style="display:inline-grid;place-items:center;width:22px;height:22px;border-radius:6px;background:#2c6f6c;color:#fff;font:700 .67rem 'IBM Plex Sans','Segoe UI',sans-serif;letter-spacing:.03em;margin-right:.4rem;vertical-align:middle;">${icon}</span><strong style="color:#21403d;vertical-align:middle;">${source.name}</strong><small style="display:block;color:#5c726f;margin-top:.25rem;">${source.url || source.id}</small>`;
                card.addEventListener('click', () => {
                  selectedSource = source;
                  render();
                });
                sourcesHost.appendChild(card);
              });
            }

            const filesHost = ui.dialog.querySelector('#appShareImportDelivery');
            if (!selectedMimeTypes.length) {
              filesHost.innerHTML = '<div style="color:#6d7c7a;">Choose a source app first.</div>';
            } else {
              filesHost.textContent = selectedMimeTypes.join(', ');
            }

            ui.dialog.querySelector('#launchAppShareImport').addEventListener('click', () => {
              if (!selectedSource) {
                return;
              }
              const pickerRequestId = createPickerRequestId();
              const responseTypes = ['sharingUrl', 'downloadUrl', 'payload'];
              const allowedMimeType = selectedMimeTypes.join(',');
              const pickerOptions = {
                clientUrl: global.location && global.location.href ? global.location.href : '',
                id: pickerRequestId,
                type: responseTypes.join(','),
                allowedMimeType,
                multiple: false,
                mode: activePickMode
              };

              ui.host.style.display = 'none';
              onImport({
                importFormat: 'Any',
                exportFormat: 'Any',
                picker: {
                  id: pickerRequestId,
                  clientUrl: pickerOptions.clientUrl,
                  types: responseTypes,
                  allowedMimeType: selectedMimeTypes,
                  multiple: false,
                  mode: pickerOptions.mode
                },
                source: {
                  id: selectedSource.id,
                  name: selectedSource.name,
                  shareUrl: buildShareUrl(selectedSource),
                  selectUrl: buildSelectUrl(selectedSource, pickerOptions),
                  url: selectedSource.url || ''
                }
              });
            });
          }

          render();
          ui.host.style.display = 'flex';
        })
        .catch((error) => {
          onLog(`AppShare import popup error: ${error.message}`);
        });
    }

    return { open };
  }

  global.createImportPopup = createImportPopup;
})(window);
