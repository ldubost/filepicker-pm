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
    if (format === 'File as PDF') {
      return 'PDF';
    }
    return format;
  }

  function iconForApp(app) {
    const byId = {
      cryptpad: 'CP',
      webmail: 'WM',
      xwiki: 'XW'
    };
    if (byId[app.appId]) {
      return byId[app.appId];
    }
    const words = String(app.name || app.appId || '?').split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return `${words[0][0]}${words[1][0]}`.toUpperCase();
    }
    return String(words[0] || '?').slice(0, 2).toUpperCase();
  }

  function toCapabilityKey(format) {
    const normalized = toCanonicalFormat(format);
    if (normalized === 'Link') {
      return 'link';
    }
    if (normalized === 'Original File' || normalized === 'File as PDF') {
      return 'file';
    }
    if (normalized === 'Text') {
      return 'text';
    }
    return String(normalized || '').toLowerCase();
  }

  function normalizePath(path) {
    if (!path) {
      return '';
    }
    return path.endsWith('/') ? path : `${path}/`;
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
      const sourceFormats = (sourceManifest.shareFormats || sourceManifest.acceptFormats || []).map(toCanonicalFormat);
      return sourceFormats.includes(format);
    }

    function getSourceExportFormats(sourceManifest, selectedImportFormat) {
      const key = toCapabilityKey(selectedImportFormat);
      const fromManifest = sourceManifest.sourceExportFormats || {};
      const explicit = Array.isArray(fromManifest[key]) ? fromManifest[key] : [];
      if (explicit.length) {
        return explicit;
      }

      if (sourceSupportsFormat(sourceManifest, selectedImportFormat)) {
        return [prettyFormat(selectedImportFormat)];
      }

      return [];
    }

    function buildShareUrl(service) {
      const entry = service.shareEntry || 'share.html';
      if (service.appPath) {
        return `${normalizePath(service.appPath)}${entry}`;
      }
      if (service.url) {
        return `${normalizePath(service.url)}${entry}`;
      }
      return entry;
    }

    function buildSelectUrl(service) {
      const entry = service.selectEntry || 'select.html';
      if (service.appPath) {
        return `${normalizePath(service.appPath)}${entry}`;
      }
      if (service.url) {
        return `${normalizePath(service.url)}${entry}`;
      }
      return entry;
    }

    async function ensureLoaded() {
      if (state.loaded) {
        return;
      }

      const currentManifest = await loadJson(manifestUrl);
      const services = await loadJson(servicesUrl);

      const manifestFormats = (currentManifest.acceptFormats || currentManifest.shareFormats || []).map(toCanonicalFormat);
      state.importFormats = supportedInputFormats.filter((format, index, arr) => arr.indexOf(format) === index && manifestFormats.includes(format));
      state.sources = services || [];
      state.loaded = true;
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
              const isCompatible = exportFormats.length > 0 && (source.roles || []).includes('source');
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

            if (!selectedSource || !compatibleSources.find((item) => item.source.appId === selectedSource.appId)) {
              selectedSource = compatibleSources[0] ? compatibleSources[0].source : null;
              const first = compatibleSources[0];
              selectedExportFormat = first && first.exportFormats[0] ? first.exportFormats[0] : null;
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
                <strong style="display:block;margin-bottom:.35rem;color:#284541;font:600 .88rem 'IBM Plex Sans','Segoe UI',sans-serif;">Export sources</strong>
                <div id="appShareImportFiles" style="display:flex;gap:.45rem;flex-wrap:wrap;align-items:center;"></div>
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
                  selectedFileId = null;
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
                card.style.border = `1px solid ${selectedSource && selectedSource.appId === source.appId ? '#0d6f72' : '#d3dbd9'}`;
                card.style.background = selectedSource && selectedSource.appId === source.appId ? '#e8f4f1' : '#fff';
                card.style.borderRadius = '10px';
                card.style.padding = '.55rem .6rem';
                card.style.cursor = 'pointer';
                card.style.textAlign = 'left';
                const icon = iconForApp(source);
                card.innerHTML = `<span style="display:inline-grid;place-items:center;width:22px;height:22px;border-radius:6px;background:#2c6f6c;color:#fff;font:700 .67rem 'IBM Plex Sans','Segoe UI',sans-serif;letter-spacing:.03em;margin-right:.4rem;vertical-align:middle;">${icon}</span><strong style="color:#21403d;vertical-align:middle;">${source.name}</strong><small style="display:block;color:#5c726f;margin-top:.25rem;">${source.url || source.appPath || source.appId}</small>`;
                card.addEventListener('click', () => {
                  selectedSource = source;
                  const match = compatibleSources.find((item) => item.source.appId === source.appId);
                  selectedExportFormat = match && match.exportFormats[0] ? match.exportFormats[0] : null;
                  render();
                });
                sourcesHost.appendChild(card);
              });
            }

            const filesHost = ui.dialog.querySelector('#appShareImportFiles');
            const selectedEntry = compatibleSources.find((entry) => selectedSource && entry.source.appId === selectedSource.appId);
            const exportFormats = selectedEntry ? selectedEntry.exportFormats : [];
            if (!exportFormats.length) {
              filesHost.innerHTML = '<div style="color:#6d7c7a;">No export source listed.</div>';
            } else {
              filesHost.innerHTML = '';
              exportFormats.forEach((exportFormat) => {
                const btn = global.document.createElement('button');
                btn.type = 'button';
                btn.textContent = exportFormat;
                btn.style.border = `1px solid ${exportFormat === selectedExportFormat ? '#1f8f73' : '#cfd9d7'}`;
                btn.style.background = exportFormat === selectedExportFormat ? '#ebf9f2' : '#fff';
                btn.style.color = '#2a4c47';
                btn.style.borderRadius = '8px';
                btn.style.padding = '.35rem .5rem';
                btn.style.cursor = 'pointer';
                btn.style.textAlign = 'left';
                btn.addEventListener('click', () => {
                  selectedExportFormat = exportFormat;
                  render();
                });
                filesHost.appendChild(btn);
              });
            }

            const importBtn = ui.dialog.querySelector('#launchAppShareImport');
            importBtn.addEventListener('click', () => {
              if (!selectedSource || !selectedExportFormat || !selectedImportFormat) {
                return;
              }
              ui.host.style.display = 'none';
              onImport({
                importFormat: selectedImportFormat,
                exportFormat: selectedExportFormat,
                source: {
                  appId: selectedSource.appId,
                  name: selectedSource.name,
                  shareUrl: buildShareUrl(selectedSource),
                  selectUrl: buildSelectUrl(selectedSource),
                  url: selectedSource.url || '',
                  appPath: selectedSource.appPath || ''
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
