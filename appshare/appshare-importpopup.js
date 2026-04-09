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

  function unique(values) {
    return values.filter((value, index, array) => array.indexOf(value) === index);
  }

  function createImportPopup(options) {
    const config = options || {};
    const supportedInputFormats = (config.supportedInputFormats || []).map(toCanonicalFormat);
    const onImport = typeof config.onImport === 'function' ? config.onImport : function noop() {};
    const onLog = typeof config.onLog === 'function' ? config.onLog : function noop() {};
    const sourceAppName = config.sourceAppName || 'Current app';
    const servicesUrl = config.servicesUrl || './appshare-services.json';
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
      const entry = String(saveCapability && saveCapability.path || 'share.html').replace(/^\/+/, '');
      const base = normalizePath(service.url || '');
      if (!base) {
        return entry;
      }
      return `${base}${entry}`;
    }

    function buildSelectUrl(service) {
      const pickCapability = getCapability(service, 'PICK');
      const entry = String(pickCapability && pickCapability.path || 'select.html').replace(/^\/+/, '');
      const base = normalizePath(service.url || '');
      if (!base) {
        return entry;
      }
      return `${base}${entry}`;
    }

    async function ensureLoaded() {
      if (state.loaded) {
        return;
      }

      const currentManifest = await loadJson(manifestUrl);
      const services = await loadJson(servicesUrl);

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

    function open() {
      ensureLoaded()
        .then(() => {
          const ui = ensureOverlay();
          let selectedImportFormat = state.importFormats[0] || null;
          let selectedSource = null;
          let selectedExportFormat = null;

          function render() {
            const sourceCards = state.sources.map((source) => {
              const exportFormats = selectedImportFormat
                ? getSourceExportFormats(source, selectedImportFormat)
                : [];
              const isCompatible = exportFormats.length > 0 && !!getCapability(source, 'PICK');
              return {
                source,
                exportFormats,
                isCompatible
              };
            }).sort((a, b) => {
              if (a.isCompatible === b.isCompatible) {
                return String(a.source.name || '').localeCompare(String(b.source.name || ''));
              }
              return a.isCompatible ? -1 : 1;
            });

            const compatibleSources = sourceCards.filter((item) => item.isCompatible);

            if (!selectedSource || !compatibleSources.find((item) => item.source.id === selectedSource.id)) {
              selectedSource = compatibleSources[0] ? compatibleSources[0].source : null;
              const first = compatibleSources[0];
              selectedExportFormat = first && first.exportFormats[0] ? first.exportFormats[0] : null;
            }

            const selectedEntry = compatibleSources.find((entry) => selectedSource && entry.source.id === selectedSource.id) || null;
            const exportFormats = selectedEntry ? selectedEntry.exportFormats : [];
            if (!selectedSource) {
              selectedExportFormat = null;
            } else if (!selectedExportFormat || !exportFormats.includes(selectedExportFormat)) {
              selectedExportFormat = exportFormats[0] || null;
            }

            ui.dialog.innerHTML = `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:.75rem;margin-bottom:.65rem;">
                <h2 style="margin:0;font:600 1.05rem 'IBM Plex Sans','Segoe UI',sans-serif;color:#1f2c2b;">AppShare Import</h2>
                <button id="closeAppShareImportPopup" type="button" style="border:1px solid #d0d7d6;border-radius:8px;background:#f3f6f5;color:#2d4a47;padding:.4rem .6rem;cursor:pointer;">Close</button>
              </div>
              <p style="margin:.2rem 0 .7rem;color:#4e6562;font:400 .9rem 'IBM Plex Sans','Segoe UI',sans-serif;">Import into ${sourceAppName} from AppShare sources.</p>
              <div style="margin-bottom:.8rem;">
                <strong style="display:block;margin-bottom:.35rem;color:#284541;font:600 .88rem 'IBM Plex Sans','Segoe UI',sans-serif;">Supported import formats</strong>
                <div id="appShareImportFormats" style="display:flex;gap:.45rem;flex-wrap:wrap;"></div>
              </div>
              <div style="margin-bottom:.8rem;">
                <strong style="display:block;margin-bottom:.35rem;color:#284541;font:600 .88rem 'IBM Plex Sans','Segoe UI',sans-serif;">Source apps</strong>
                <div id="appShareImportSources" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:.55rem;"></div>
              </div>
              <div style="margin-bottom:.8rem;">
                <strong style="display:block;margin-bottom:.35rem;color:#284541;font:600 .88rem 'IBM Plex Sans','Segoe UI',sans-serif;">Delivery</strong>
                <div id="appShareImportDelivery" style="display:flex;gap:.45rem;flex-wrap:wrap;align-items:center;color:#5d716f;font:400 .86rem 'IBM Plex Sans','Segoe UI',sans-serif;"></div>
              </div>
              <div style="display:flex;justify-content:flex-end;">
                <button id="launchAppShareImport" type="button" style="border:1px solid #1f8f73;border-radius:8px;background:#1f8f73;color:#fff;padding:.38rem .65rem;cursor:pointer;" ${selectedSource && selectedExportFormat ? '' : 'disabled'}>Open selection</button>
              </div>
            `;

            ui.dialog.querySelector('#closeAppShareImportPopup').addEventListener('click', () => {
              ui.host.style.display = 'none';
            });

            const formatsHost = ui.dialog.querySelector('#appShareImportFormats');
            if (!state.importFormats.length) {
              formatsHost.textContent = 'No supported import format from current app manifest.';
            } else {
              state.importFormats.forEach((format) => {
                const btn = global.document.createElement('button');
                btn.type = 'button';
                btn.textContent = prettyFormat(format);
                btn.style.border = `1px solid ${format === selectedImportFormat ? '#0d6f72' : '#c6d5d2'}`;
                btn.style.background = format === selectedImportFormat ? '#0d6f72' : '#fff';
                btn.style.color = format === selectedImportFormat ? '#fff' : '#2a4643';
                btn.style.borderRadius = '8px';
                btn.style.padding = '.35rem .6rem';
                btn.style.cursor = 'pointer';
                btn.addEventListener('click', () => {
                  selectedImportFormat = format;
                  selectedSource = null;
                  selectedExportFormat = null;
                  render();
                });
                formatsHost.appendChild(btn);
              });
            }

            const sourcesHost = ui.dialog.querySelector('#appShareImportSources');
            if (!compatibleSources.length) {
              sourcesHost.innerHTML = '<div style="color:#6d7c7a;">No source app supports this import format.</div>';
            } else {
              compatibleSources.forEach((entry) => {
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
                  const match = compatibleSources.find((item) => item.source.id === source.id);
                  selectedExportFormat = match && match.exportFormats[0] ? match.exportFormats[0] : null;
                  render();
                });
                sourcesHost.appendChild(card);
              });
            }

            const filesHost = ui.dialog.querySelector('#appShareImportDelivery');
            if (!exportFormats.length) {
              filesHost.innerHTML = '<div style="color:#6d7c7a;">Choose a source app first.</div>';
            } else {
              filesHost.textContent = `Source format: ${selectedExportFormat}`;
            }

            ui.dialog.querySelector('#launchAppShareImport').addEventListener('click', () => {
              if (!selectedSource || !selectedExportFormat || !selectedImportFormat) {
                return;
              }
              ui.host.style.display = 'none';
              onImport({
                importFormat: selectedImportFormat,
                exportFormat: selectedExportFormat,
                source: {
                  id: selectedSource.id,
                  name: selectedSource.name,
                  shareUrl: buildShareUrl(selectedSource),
                  selectUrl: buildSelectUrl(selectedSource),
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
