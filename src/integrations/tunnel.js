/**
 * Optional public tunnel for local development (TUNNEL=ngrok).
 * Uses the official `@ngrok/ngrok` SDK when installed, otherwise the legacy `ngrok` package.
 */

let stopFn = null;

const isMissingModule = (err) => err?.code === 'ERR_MODULE_NOT_FOUND' || err?.code === 'MODULE_NOT_FOUND';

export async function startTunnel(config, logger) {
  if (config.tunnel.provider !== 'ngrok') return null;
  const { port } = config.server;
  const { authtoken, domain } = config.tunnel;

  try {
    const ngrok = await import('@ngrok/ngrok');
    const listener = await ngrok.forward({
      addr: port,
      ...(authtoken ? { authtoken } : { authtoken_from_env: true }),
      ...(domain && { domain }),
    });
    stopFn = () => listener.close();
    return listener.url();
  } catch (err) {
    if (!isMissingModule(err)) {
      logger.error('ngrok failed to start', { error: err.message });
      return null;
    }
  }

  try {
    const { default: ngrok } = await import('ngrok');
    const url = await ngrok.connect({ addr: port, ...(authtoken && { authtoken }), ...(domain && { hostname: domain }) });
    stopFn = async () => {
      await ngrok.disconnect();
      await ngrok.kill();
    };
    return url;
  } catch (err) {
    if (isMissingModule(err)) logger.warn('TUNNEL=ngrok but no ngrok package is installed. Run: npm install @ngrok/ngrok');
    else logger.error('ngrok failed to start', { error: err.message });
    return null;
  }
}

export async function stopTunnel() {
  if (!stopFn) return;
  const fn = stopFn;
  stopFn = null;
  await fn();
}
