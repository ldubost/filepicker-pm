(function attachAppSharePopupUi(global) {
  const registry = {};

  function createShell(key) {
    if (registry[key]) {
      return registry[key];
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

    registry[key] = {
      host,
      dialog,
      show() {
        host.style.display = 'flex';
      },
      hide() {
        host.style.display = 'none';
      }
    };

    return registry[key];
  }

  global.createAppSharePopupShell = createShell;
})(window);
