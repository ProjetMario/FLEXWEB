// Only use in browser contexts that block external traffic and intercept intake.
export async function mockQuoteTurnstile(context, origin) {
  const local = new URL(origin);
  if (!['localhost', '127.0.0.1'].includes(local.hostname)) throw new Error('Loopback preview required for the simulated widget');
  await context.addInitScript(expectedOrigin => {
    if (location.origin !== expectedOrigin) return;
    let counter = 0;
    window.turnstile = {
      render(element, options) {
        if (options.action !== 'quote' || !options.sitekey) throw Error('Unexpected quote widget configuration');
        const id = 'local-quote-' + (++counter);
        element.dataset.mockQuote = id;
        options.callback('simulated-token-' + id);
        return id;
      },
      remove() {},
    };
  }, local.origin);
}
