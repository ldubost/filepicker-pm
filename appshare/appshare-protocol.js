(function attachExchangeProtocol(global) {
  function createExchangeProtocol(options) {
    const config = options || {};
    const expectedOrigin = config.expectedOrigin || global.location.origin;
    const allowFileOrigin = config.allowFileOrigin !== false;
    const onRejectedOrigin = typeof config.onRejectedOrigin === 'function' ? config.onRejectedOrigin : null;
    const handlers = [];

    function isAllowedOrigin(origin) {
      if (typeof config.originValidator === 'function') {
        return !!config.originValidator(origin, expectedOrigin);
      }

      if (origin === expectedOrigin) {
        return true;
      }

      return allowFileOrigin && expectedOrigin === 'null' && origin === 'null';
    }

    function toMessage(type, payload) {
      if (typeof type === 'object' && type !== null) {
        return type;
      }

      return Object.assign({ type: type || '' }, payload || {});
    }

    function send(targetWindow, type, payload, targetOrigin) {
      if (!targetWindow || typeof targetWindow.postMessage !== 'function') {
        return false;
      }

      targetWindow.postMessage(toMessage(type, payload), targetOrigin || '*');
      return true;
    }

    function sendToOpener(type, payload, targetOrigin) {
      if (!global.opener || global.opener.closed) {
        return false;
      }

      return send(global.opener, type, payload, targetOrigin);
    }

    function getTargetOrigin(targetPath) {
      const origin = new URL(targetPath, global.location.href).origin;
      return origin === 'null' ? '*' : origin;
    }

    function getOpenerTargetOrigin() {
      if (global.document.referrer) {
        try {
          return new URL(global.document.referrer).origin;
        } catch (_error) {
          // Use fallback below.
        }
      }

      return global.location.origin === 'null' ? '*' : global.location.origin;
    }

    function receive(type, handler) {
      handlers.push({ type: type || '*', handler: handler });
    }

    function onMessage(event) {
      if (!isAllowedOrigin(event.origin)) {
        if (onRejectedOrigin) {
          onRejectedOrigin(event.origin);
        }
        return;
      }

      const data = event.data || {};
      const messageType = typeof data.type === 'string' ? data.type : '';

      handlers.forEach((entry) => {
        if (entry.type !== '*' && entry.type !== messageType) {
          return;
        }

        entry.handler({
          data,
          event,
          source: event.source,
          origin: event.origin,
          type: messageType,
          reply: function reply(type, payload, targetOrigin) {
            const origin = targetOrigin || (event.origin === 'null' ? '*' : event.origin);
            return send(event.source, type, payload, origin);
          }
        });
      });
    }

    global.addEventListener('message', onMessage);

    return {
      send,
      sendToOpener,
      receive,
      getTargetOrigin,
      getOpenerTargetOrigin,
      destroy: function destroy() {
        global.removeEventListener('message', onMessage);
      }
    };
  }

  global.createExchangeProtocol = createExchangeProtocol;
  global.createAppShare = createExchangeProtocol;
})(window);
