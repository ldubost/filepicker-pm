(function attachSharePopup(global) {
  function normalizePickMode(value) {
    const mode = String(value || '').trim().toLowerCase();
    return ['open', 'tab', 'iframe'].includes(mode) ? mode : '';
  }

  function createRequestId() {
    return `share-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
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

  function fileToMimeType(file) {
    if (file && file.mimeType) {
      return String(file.mimeType).trim().toLowerCase();
    }
    const ext = String(file && file.type || '').trim().toLowerCase();
    if (ext === 'txt') {
      return 'text/plain';
    }
    if (ext === 'pdf') {
      return 'application/pdf';
    }
    if (ext === 'docx') {
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    if (ext === 'xlsx') {
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    }
    return 'application/octet-stream';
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

  function createSharePopup(appPathsOrOptions, callerAppPath, options) {
    const config = (appPathsOrOptions && !Array.isArray(appPathsOrOptions) && typeof appPathsOrOptions === 'object')
      ? appPathsOrOptions
      : (options || {});
    const onLaunch = typeof config.onLaunch === 'function' ? config.onLaunch : function noop() {};
    const onLog = typeof config.onLog === 'function' ? config.onLog : function noop() {};
    const onNotify = typeof config.onNotify === 'function'
      ? config.onNotify
      : function defaultNotify(message) {
          onLog(message);
        };
    const onDone = typeof config.onDone === 'function'
      ? config.onDone
      : function defaultOnDone() {
          const text = 'AppShare upload success';
          global.console.log(text);
          onNotify(text, 'success');
        };
    const onError = typeof config.onError === 'function'
      ? config.onError
      : function defaultOnError(payload) {
          const message = payload && payload.message ? payload.message : 'unknown error';
          const text = `AppShare upload error ${message}`;
          global.console.error(text);
          onNotify(text, 'error');
        };
    const onCancel = typeof config.onCancel === 'function'
      ? config.onCancel
      : function defaultOnCancel() {
          const text = 'AppShare upload cancelled';
          global.console.log(text);
          onNotify(text, 'info');
        };
    const friendsUrl = config.friendsUrl || './appshare-friends.json';
    const manifestUrl = config.currentAppUrl || './appshare.json';
    const defaultShareMode = normalizePickMode(config.shareMode) || 'open';
    const state = {
      loaded: false,
      targets: [],
      currentManifest: null
    };

    let overlay = null;

    function supportsMimeType(manifest, mimeType) {
      const supportedMimeTypes = getMimeTypes(getCapability(manifest, 'SAVE'));
      if (!supportedMimeTypes.length) {
        return false;
      }

      if (supportedMimeTypes.includes('application/octet-stream') || supportedMimeTypes.includes('*/*')) {
        return true;
      }

      if (supportedMimeTypes.includes(mimeType)) {
        return true;
      }

      const slashIndex = mimeType.indexOf('/');
      if (slashIndex > 0) {
        const wildcard = `${mimeType.slice(0, slashIndex)}/*`;
        return supportedMimeTypes.includes(wildcard);
      }

      return false;
    }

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
            } catch (_error) {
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
      let friends = [];
      try {
        friends = await loadJson(friendsUrl);
      } catch (_error) {
        friends = [];
      }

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

    function resolveShareUrl(serviceManifest, query) {
      const saveCapability = getCapability(serviceManifest, 'SAVE');
      const entry = String(saveCapability && saveCapability.path || 'share.html');
      const resolved = resolveUrl(serviceManifest && serviceManifest.url || '', entry);
      return appendQueryParams(resolved, query);
    }

    async function ensureLoaded() {
      if (state.loaded) {
        return;
      }

      const serviceManifests = await loadFriendManifests();

      try {
        state.currentManifest = await loadJson(manifestUrl);
      } catch (_error) {
        state.currentManifest = null;
      }

      const targets = Array.isArray(serviceManifests)
        ? serviceManifests
            .map((serviceManifest) => {
              const appId = String(serviceManifest && serviceManifest.id || '').trim();
              if (!appId || !getCapability(serviceManifest, 'SAVE')) {
                return null;
              }

              return {
                id: appId,
                path: serviceManifest.url || '',
                manifest: serviceManifest,
                shareUrl: resolveShareUrl(serviceManifest),
                appUrl: serviceManifest.url || appId
              };
            })
            .filter(Boolean)
        : [];

      state.targets = targets;
      state.loaded = true;
    }

    function open(context) {
      const file = (context && context.file) || null;
      const fileMimeType = fileToMimeType(file);
      const requestedMode = normalizePickMode(context && context.mode);
      const mode = requestedMode || defaultShareMode || 'open';
      ensureLoaded()
        .then(() => {
          const ui = ensureOverlay();
          const sourceAppName = (context && context.sourceAppName) || config.sourceAppName || 'Current app';
          let selectedTarget = null;

          function render() {
            const compatibleTargets = state.targets.filter((target) => supportsMimeType(target.manifest, fileMimeType));
            if (selectedTarget && !compatibleTargets.find((target) => target.id === selectedTarget.id)) {
              selectedTarget = null;
            }

            ui.dialog.innerHTML = `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:.75rem;margin-bottom:.65rem;">
                <h2 style="margin:0;font:600 1.05rem 'IBM Plex Sans','Segoe UI',sans-serif;color:#1f2c2b;">AppShare</h2>
                <button id="closeAppSharePopup" type="button" style="border:1px solid #d0d7d6;border-radius:8px;background:#f3f6f5;color:#2d4a47;padding:.4rem .6rem;cursor:pointer;">Close</button>
              </div>
              <p style="margin:.2rem 0 .7rem;color:#4e6562;font:400 .9rem 'IBM Plex Sans','Segoe UI',sans-serif;">${file ? `Selected file: ${file.name} (${fileMimeType})` : `Select destination app for ${sourceAppName}.`}</p>
              <div style="margin-bottom:.8rem;">
                <strong style="display:block;margin-bottom:.35rem;color:#284541;font:600 .88rem 'IBM Plex Sans','Segoe UI',sans-serif;">Target apps</strong>
                <div id="appShareTargets" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:.55rem;"></div>
              </div>
              <div>
                <strong style="display:block;margin-bottom:.35rem;color:#284541;font:600 .88rem 'IBM Plex Sans','Segoe UI',sans-serif;">Delivery</strong>
                <div id="appShareTargetSelection" style="color:#5d716f;font:400 .86rem 'IBM Plex Sans','Segoe UI',sans-serif;">${selectedTarget ? `Destination: ${selectedTarget.manifest.name}` : 'Choose a target app first.'}</div>
              </div>
              <div style="margin-top:.9rem;display:flex;justify-content:flex-end;">
                <button id="launchAppShareSend" type="button" style="border:1px solid #1f8f73;border-radius:8px;background:${selectedTarget ? '#1f8f73' : '#e2ece9'};color:${selectedTarget ? '#fff' : '#6b7e7b'};padding:.38rem .65rem;cursor:${selectedTarget ? 'pointer' : 'not-allowed'};" ${selectedTarget ? '' : 'disabled'}>Send</button>
              </div>
            `;

            ui.dialog.querySelector('#closeAppSharePopup').addEventListener('click', () => {
              ui.host.style.display = 'none';
            });

            const targetsHost = ui.dialog.querySelector('#appShareTargets');
            if (!compatibleTargets.length) {
              targetsHost.innerHTML = '<div style="color:#6d7c7a;">No target app supports this file mime type.</div>';
            } else {
              compatibleTargets.forEach((target) => {
                const card = global.document.createElement('button');
                card.type = 'button';
                card.style.border = `1px solid ${selectedTarget && selectedTarget.id === target.id ? '#0d6f72' : '#d3dbd9'}`;
                card.style.background = selectedTarget && selectedTarget.id === target.id ? '#e8f4f1' : '#fff';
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

            ui.dialog.querySelector('#launchAppShareSend').addEventListener('click', () => {
              if (!selectedTarget) {
                return;
              }
              const requestId = createRequestId();
              const query = {
                clientUrl: global.location && global.location.href ? global.location.href : '',
                id: requestId,
                type: 'sharingUrl,downloadUrl,payload',
                allowedMimeType: fileMimeType,
                multiple: false,
                mode
              };

              ui.host.style.display = 'none';
              onLaunch({
                target: {
                  path: selectedTarget.path,
                  shareUrl: resolveShareUrl(selectedTarget.manifest, query),
                  name: selectedTarget.manifest.name,
                  id: selectedTarget.id
                },
                share: {
                  id: requestId,
                  mode,
                  mimeType: fileMimeType
                },
                file
              });
            });
          }

          render();
          ui.host.style.display = 'flex';
        })
        .catch((error) => {
          onLog(`AppShare popup error: ${error.message}`);
        });
    }

    function handleStatus(message) {
      const status = String(message && (message.status || message.type) || '').toLowerCase();
      if (status === 'done') {
        onDone(message || {});
        return;
      }
      if (status === 'error') {
        onError(message || {});
        return;
      }
      if (status === 'cancel') {
        onCancel(message || {});
      }
    }

    return {
      open,
      handleStatus
    };
  }

  global.createSharePopup = createSharePopup;
})(window);
