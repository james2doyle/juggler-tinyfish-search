import SearchBackend, { SearchBlockedError, SearchNotConfiguredError } from 'juggler/search-backend';
import { extensionConfigResolve, httpRequest } from 'juggler/ops';

// Must match "id" in juggler.extension.json — settings are keyed by it.
const EXTENSION_ID = '@local/tinyfish-search';
const ENDPOINT = 'https://api.search.tinyfish.ai';

// TinySearch caps include_domains + exclude_domains at 1000 chars together.
const MAX_DOMAIN_FILTER_CHARS = 1000;

export default class TinyFishSearchBackend extends SearchBackend {
  static MANIFEST = {
    id: 'tinyfish',
    name: 'TinyFish Search',
    version: '1.0.0',
    description: 'Searches the web with the TinyFish TinySearch API (needs an API key)',
    requiredSettings: ['api_key']
  };

  async search({ query, count, allowedDomains, blockedDomains, signal }) {
    const config = await extensionConfigResolve({ extId: EXTENSION_ID }, signal);
    const apiKey = typeof config?.api_key === 'string' ? config.api_key.trim() : '';
    if (!apiKey) {
      throw new SearchNotConfiguredError(
        'TinyFish API key is not set (Settings → Extensions → TinyFish Search). ' +
        'Create one at https://agent.tinyfish.ai/api-keys');
    }

    // location and language are deliberately not sent: TinySearch defaults
    // them to US/en and resolves one from the other when only one is given.
    const url = new URL(ENDPOINT);
    url.searchParams.set('query', query);

    // Domain filters are only a hint (WebSearch filters results afterwards),
    // so send them when they fit TinySearch's limit and skip them otherwise.
    const include = Array.isArray(allowedDomains) ? allowedDomains.join(',') : '';
    const exclude = Array.isArray(blockedDomains) ? blockedDomains.join(',') : '';
    if (include.length + exclude.length <= MAX_DOMAIN_FILTER_CHARS) {
      if (include) url.searchParams.set('include_domains', include);
      if (exclude) url.searchParams.set('exclude_domains', exclude);
    }

    const res = await httpRequest({
      method: 'GET',
      url: url.toString(),
      headers: { 'X-API-Key': apiKey, accept: 'application/json' }
    }, signal);

    if (res.status === 429 || res.status === 402) {
      // 429: per-minute or daily limit; 402: wallet balance too low.
      // The tool rests this backend and tries the next in the user's order.
      throw new SearchBlockedError(
        res.status === 402
          ? 'TinyFish says the wallet balance is too low (HTTP 402). Add funds at https://agent.tinyfish.ai/wallet.'
          : 'TinyFish is rate-limiting this key (HTTP 429).');
    }
    if (res.status === 401) {
      throw new Error('TinyFish rejected the API key (HTTP 401). Check it in Settings → Extensions → TinyFish Search.');
    }
    if (res.status !== 200) {
      throw new Error(`TinyFish search failed (HTTP ${res.status})`);
    }

    let payload;
    try {
      payload = JSON.parse(res.body);
    } catch {
      throw new Error('TinyFish returned a response that is not JSON');
    }
    if (!Array.isArray(payload?.results)) {
      throw new Error("TinyFish's response has no result list");
    }

    const limit = typeof count === 'number' && count >= 0 ? count : payload.results.length;
    const results = payload.results
      .slice(0, limit)
      .filter((r) => typeof r?.url === 'string' && r.url)
      .map((r) => ({
        title: typeof r.title === 'string' && r.title ? r.title : r.url,
        url: r.url,
        description: typeof r.snippet === 'string' ? r.snippet : '',
        ...(typeof r.date === 'string' && r.date ? { date: r.date } : {})
      }));

    return { results };
  }
}
