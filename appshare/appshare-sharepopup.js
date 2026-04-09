(function attachSharePopup(global) {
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

  function formatToCapabilityKey(format) {
    const normalized = toCanonicalFormat(format);
    if (normalized === 'Link') {
      return 'link';
    }
    if (normalized === 'Text') {
      return 'text';
    }
    if (normalized === 'Original File' || normalized === 'File as PDF') {
      return 'file';
    }
    return String(normalized || '').toLowerCase();
  }

  function resolveReceiverActions(manifest, capabilityKey) {
    const actions = manifest.receiverActions || {};
    if (!actions || typeof actions !== 'object') {
      return [];
    }

    const candidates = [capabilityKey];
    if (capabilityKey === 'text') {
      candidates.push('txt');
    }
    if (capabilityKey === 'file') {
      candidates.push('other');
    }

    for (const key of candidates) {
      if (Array.isArray(actions[key]) && actions[key].length) {
        return actions[key];
      }
    }

    return [];
  }

  function normalizePath(path) {
    if (!path) {
      return '';
    }

    return path.endsWith('/') ? path : `${path}/`;
  }

  function createSharePopup(appPathsOrOptions, callerAppPath, options) {
    const config = (appPathsOrOptions && !Array.isArray(appPathsOrOptions) && typeof appPathsOrOptions === 'object')
      ? appPathsOrOptions
      : (options || {});
    const onLaunch = typeof config.onLaunch === 'function' ? config.onLaunch : function noop() {};
    const onLog = typeof config.onLog === 'function' ? config.onLog : function noop() {};
    const servicesUrl = config.servicesUrl || './appshare-services.json';
    const manifestUrl = config.currentAppUrl || './appshare.json';
    const state = {
      loaded: false,
      targets: [],
      currentManifest: null
    };

    let overlay = null;

    function loadJsonViaXhr(url) {
      return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('GET', url, true);
        request.onreadystatechange = function onReadyStateChange() {
          if (request.readyState !== 4) {
            return;
          }

          if (request.status >= 200 && request.status < 300) {
            try {
              resolve(JSON.parse(request.responseText));
            } catch (error) {
              reject(new Error(`Invalid JSON at ${url}`));
            }
            return;
          }

          if (request.status === 0 && request.responseText) {
            try {
              resolve(JSON.parse(request.responseText));
            } catch (_error) {
              reject(new Error(`Invalid JSON at ${url}`));
            }
            return;
          }

          reject(new Error(`Cannot load JSON: ${url}`));
        };

        request.onerror = function onError() {
          reject(new Error(`Cannot load JSON: ${url}`));
        };

        request.send();
      });
    }

    async function loadJson(url) {
      try {
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`Cannot load JSON: ${url}`);
        }

        return await response.json();
      } catch (_error) {
        return loadJsonViaXhr(url);
      }
    }

    function ensureOverlay() {
      if (typeof global.createAppSharePopupShell === 'function') {
        const shell = global.createAppSharePopupShell('appshare-share');
        overlay = { host: shell.host, dialog: shell.dialog };
        return overlay;
      }

      if (overlay) {
        return overlay;
      }

      const host = global.document.createElement('div');
      host.style.position = 'fixed';
      host.style.inset = '0';
      host.style.background = 'rgba(12, 20, 20, 0.48)';
      host.style.backdropFilter = 'blur(2px)';
      host.style.display = 'none';
      host.style.alignItems = 'center';
      host.style.justifyContent = 'center';
      host.style.padding = '1rem';
      host.style.zIndex = '1000';

      const dialog = global.document.createElement('div');
      dialog.style.width = 'min(760px, 100%)';
      dialog.style.maxHeight = '88vh';
      dialog.style.overflow = 'auto';
      dialog.style.background = '#fff';
      dialog.style.border = '1px solid #d4d9d8';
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

    async function loadServices() {
      const services = await loadJson(servicesUrl);
      return Array.isArray(services) ? services : [];
    }

    function supportsFormat(manifest, format) {
      const accept = (manifest.acceptFormats || manifest.shareFormats || []).map(toCanonicalFormat);
      const normalized = toCanonicalFormat(format);
      if (accept.includes(normalized)) {
        return true;
      }

      if (normalized === 'Text') {
        return accept.includes('Original File');
      }

      return false;
    }

    function resolveShareUrl(serviceManifest) {
      const entry = serviceManifest.shareEntry || 'share.html';
      if (serviceManifest.appPath) {
        const base = normalizePath(serviceManifest.appPath);
        return `${base}${entry}`;
      }

      if (serviceManifest.url) {
        const base = normalizePath(serviceManifest.url);
        return `${base}${entry}`;
      }

      return entry;
    }

    async function ensureLoaded() {
      if (state.loaded) {
        return;
      }

      let serviceManifests = [];
      try {
        serviceManifests = await loadServices();
      } catch (_error) {
        serviceManifests = [];
      }

      try {
        state.currentManifest = await loadJson(manifestUrl);
      } catch (_error) {
        state.currentManifest = null;
      }

      const targets = serviceManifests.length
        ? serviceManifests
            .map((serviceManifest) => {
              return {
                path: serviceManifest.appPath || serviceManifest.url || '',
                manifest: serviceManifest,
                shareUrl: resolveShareUrl(serviceManifest),
                appUrl: serviceManifest.url || serviceManifest.appPath || serviceManifest.appId
              };
            })
            .filter((item) => item.manifest && item.manifest.appId)
        : [];

      state.targets = targets.filter((item) => (item.manifest.roles || []).includes('receiver'));
      state.loaded = true;
    }

    function open(context) {
      const file = (context && context.file) || null;
      ensureLoaded()
        .then(() => {
          const ui = ensureOverlay();
          const manifestFormats = state.currentManifest
            ? (state.currentManifest.outputFormats || state.currentManifest.shareFormats || [])
            : [];
          const providedFormats = (context && context.outputFormats) || config.outputFormats || [];
          const senderFormats = (providedFormats.length ? providedFormats : manifestFormats).map(toCanonicalFormat);
          const sourceAppName = (context && context.sourceAppName) || config.sourceAppName || 'Current app';
          let selectedSenderFormat = senderFormats[0] || 'Link';
          let selectedTarget = null;

          function render() {
            const compatibleTargets = state.targets.filter((target) => supportsFormat(target.manifest, selectedSenderFormat));

            ui.dialog.innerHTML = `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:.75rem;margin-bottom:.65rem;">
                <h2 style="margin:0;font:600 1.05rem 'IBM Plex Sans','Segoe UI',sans-serif;color:#1f2c2b;">AppShare</h2>
                <button id="closeAppSharePopup" type="button" style="border:1px solid #d0d7d6;border-radius:8px;background:#f3f6f5;color:#2d4a47;padding:.4rem .6rem;cursor:pointer;">Close</button>
              </div>
              <p style="margin:.2rem 0 .7rem;color:#4e6562;font:400 .9rem 'IBM Plex Sans','Segoe UI',sans-serif;">${file ? `Selected file: ${file.name}` : 'Select destination app and format.'}</p>
              <div style="margin-bottom:.8rem;">
                <strong style="display:block;margin-bottom:.35rem;color:#284541;font:600 .88rem 'IBM Plex Sans','Segoe UI',sans-serif;">Output format from ${sourceAppName}</strong>
                <div id="appShareSourceFormats" style="display:flex;gap:.45rem;flex-wrap:wrap;"></div>
              </div>
              <div style="margin-bottom:.8rem;">
                <strong style="display:block;margin-bottom:.35rem;color:#284541;font:600 .88rem 'IBM Plex Sans','Segoe UI',sans-serif;">Target apps</strong>
                <div id="appShareTargets" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:.55rem;"></div>
              </div>
              <div>
                <strong style="display:block;margin-bottom:.35rem;color:#284541;font:600 .88rem 'IBM Plex Sans','Segoe UI',sans-serif;">Target capability</strong>
                <div id="appShareTargetFormats" style="display:flex;gap:.45rem;flex-wrap:wrap;color:#5d716f;font:400 .86rem 'IBM Plex Sans','Segoe UI',sans-serif;">Choose a target app first.</div>
              </div>
            `;

            const closeButton = ui.dialog.querySelector('#closeAppSharePopup');
            closeButton.addEventListener('click', () => {
              ui.host.style.display = 'none';
            });

            const sourceHost = ui.dialog.querySelector('#appShareSourceFormats');
            senderFormats.forEach((format) => {
              const btn = global.document.createElement('button');
              btn.type = 'button';
              btn.textContent = prettyFormat(format);
              btn.style.border = `1px solid ${format === selectedSenderFormat ? '#0d6f72' : '#c6d5d2'}`;
              btn.style.background = format === selectedSenderFormat ? '#0d6f72' : '#fff';
              btn.style.color = format === selectedSenderFormat ? '#fff' : '#2a4643';
              btn.style.borderRadius = '8px';
              btn.style.padding = '.35rem .6rem';
              btn.style.cursor = 'pointer';
              btn.addEventListener('click', () => {
                selectedSenderFormat = format;
                selectedTarget = null;
                render();
              });
              sourceHost.appendChild(btn);
            });

            const targetsHost = ui.dialog.querySelector('#appShareTargets');
            if (!compatibleTargets.length) {
              targetsHost.innerHTML = '<div style="color:#6d7c7a;">No target app supports this output format.</div>';
            } else {
              compatibleTargets.forEach((target) => {
                const card = global.document.createElement('button');
                card.type = 'button';
                card.style.border = `1px solid ${selectedTarget && selectedTarget.path === target.path ? '#0d6f72' : '#d3dbd9'}`;
                card.style.background = selectedTarget && selectedTarget.path === target.path ? '#e8f4f1' : '#fff';
                card.style.borderRadius = '10px';
                card.style.padding = '.55rem .6rem';
                card.style.cursor = 'pointer';
                card.style.textAlign = 'left';
                card.innerHTML = `<strong style="display:block;color:#21403d;">${target.manifest.name}</strong><small style="color:#5c726f;">${target.appUrl}</small>`;
                card.addEventListener('click', () => {
                  selectedTarget = target;
                  render();
                });
                targetsHost.appendChild(card);
              });
            }

            const targetFormatsHost = ui.dialog.querySelector('#appShareTargetFormats');
            if (!selectedTarget) {
              return;
            }

            const capabilityKey = formatToCapabilityKey(selectedSenderFormat);
            const capabilityOptions = resolveReceiverActions(selectedTarget.manifest, capabilityKey);

            if (capabilityOptions.length) {
              targetFormatsHost.innerHTML = '';
              capabilityOptions.forEach((capability) => {
                const launch = global.document.createElement('button');
                launch.type = 'button';
                launch.textContent = capability;
                launch.style.border = '1px solid #1f8f73';
                launch.style.background = '#1f8f73';
                launch.style.color = '#fff';
                launch.style.borderRadius = '8px';
                launch.style.padding = '.35rem .6rem';
                launch.style.cursor = 'pointer';
                launch.addEventListener('click', () => {
                  ui.host.style.display = 'none';
                  onLaunch({
                    sourceFormat: selectedSenderFormat,
                    targetFormat: selectedSenderFormat,
                    targetCapability: capability,
                    target: {
                      path: selectedTarget.path,
                      shareUrl: selectedTarget.shareUrl,
                      name: selectedTarget.manifest.name,
                      appId: selectedTarget.manifest.appId
                    },
                    file
                  });
                });
                targetFormatsHost.appendChild(launch);
              });
              return;
            }

            const receiverFormats = (selectedTarget.manifest.acceptFormats || selectedTarget.manifest.shareFormats || []).map(toCanonicalFormat);
            let targetFormats = receiverFormats.filter((format) => format === selectedSenderFormat);
            if (selectedSenderFormat === 'Text' && !targetFormats.length && receiverFormats.includes('Original File')) {
              targetFormats = ['Original File'];
            }
            targetFormatsHost.innerHTML = '';
            if (!targetFormats.length) {
              targetFormatsHost.textContent = 'No compatible target format for the selected receiver.';
              return;
            }
            targetFormats.forEach((targetFormat) => {
              const launch = global.document.createElement('button');
              launch.type = 'button';
              launch.textContent = prettyFormat(targetFormat);
              launch.style.border = '1px solid #1f8f73';
              launch.style.background = '#1f8f73';
              launch.style.color = '#fff';
              launch.style.borderRadius = '8px';
              launch.style.padding = '.35rem .6rem';
              launch.style.cursor = 'pointer';
              launch.addEventListener('click', () => {
                ui.host.style.display = 'none';
                onLaunch({
                  sourceFormat: selectedSenderFormat,
                  targetFormat,
                  target: {
                    path: selectedTarget.path,
                    shareUrl: selectedTarget.shareUrl,
                    name: selectedTarget.manifest.name,
                    appId: selectedTarget.manifest.appId
                  },
                  file
                });
              });
              targetFormatsHost.appendChild(launch);
            });
          }

          render();
          ui.host.style.display = 'flex';
        })
        .catch((error) => {
          onLog(`AppShare popup error: ${error.message}`);
        });
    }

    return {
      open
    };
  }

  global.createSharePopup = createSharePopup;
})(window);
