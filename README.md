# TinyFish Search

A Juggler extension that adds the [TinyFish](https://www.tinyfish.ai)
[TinySearch API](https://docs.tinyfish.ai/tinysearch/api/search) as a search
backend for Juggler's built-in `WebSearch` tool.

Once enabled, Juggler's `WebSearch` asks TinyFish first (if it is placed first
in the order) and falls through to any other configured backends if TinyFish
fails.

## Features

- One entry, **TinyFish Search**, in **Settings → Web search**
- One setting: a TinyFish API key, stored as a secret in the Juggler
  credential store
- Uses TinyFish's defaults for location and language (US / English) unless
  TinyFish resolves one from the other
- Passes `include_domains` / `exclude_domains` through when they fit
  TinySearch's 1000-character limit; Juggler still filters results by domain
  afterwards
- Reports rate limits and low wallet balances as blocked, so Juggler rests the
  backend and tries the next one
- Reports an invalid key as a clear error naming the setting to check

## Install

### From GitHub

Clone this repository into Juggler's extensions directory, then restart or
reconnect Juggler:

```bash
git clone https://github.com/james-doyle_cggithub/tinyfish-search.git \
  ~/.juggler/extensions/tinyfish-search
```

Juggler also has a command for this:

```bash
juggler ext add github.com/james-doyle_cggithub/tinyfish-search
```

If your Juggler configuration lives in another directory (for example
`~/.config/juggler`), clone or link into that directory's `extensions/`
folder instead.

### From a local checkout

```bash
juggler ext link /path/to/tinyfish-search
```

This creates a symlink in Juggler's `extensions/` directory, so editing files
in your checkout hot-reloads the extension in connected Juggler viewers.

### Enable it

1. Create an API key at
   [agent.tinyfish.ai/api-keys](https://agent.tinyfish.ai/api-keys).
2. In Juggler, open **Settings → Extensions → TinyFish Search** and paste the
   key into **TinyFish API key**.
3. Open **Settings → Web search**, switch **TinyFish Search** on, and place it
   where you want it in the order.
4. Ask a question that needs current web information. The `WebSearch` tool
   result will show which backend answered.

Until the key is set, **Settings → Web search** shows a link to the settings
page instead of a switch.

## How it searches

The backend sends:

```
GET https://api.search.tinyfish.ai?query=<query>
```

with:

- `X-API-Key: <your key>`
- `include_domains` / `exclude_domains` when the combined list is at most 1000
  characters
- no `location` or `language`, leaving TinyFish's defaults in place

It maps each TinySearch result to Juggler's search result shape:

| TinySearch field | Juggler field |
| --- | --- |
| `title` | `title` |
| `url` | `url` |
| `snippet` | `description` |
| `date` (when present) | `date` |

TinySearch currently returns a fixed page of results and ignores unknown query
parameters, so the backend requests page 0 and slices the results to the
count Juggler asks for.

### Error behaviour

| TinySearch response | Juggler behaviour |
| --- | --- |
| `401` invalid key | Plain error naming the setting to check; Juggler tries the next backend and shows the message |
| `402` wallet balance too low | Blocked; Juggler rests this backend and tries the next one |
| `429` rate limit or daily allowance | Blocked; Juggler rests this backend and tries the next one |
| Other non-200 | Plain error; Juggler tries the next backend |
| Non-JSON body or missing `results` array | Plain error |
| Empty `results` array | Empty result list, not an error |

## Development

### Requirements

- Juggler
- The `juggler` CLI (ships with Juggler; see the
  [Juggler extension guide](https://github.com/juggler-ai/juggler/blob/main/docs/extension_guide.md)
  and the
  [extension tutorial](https://github.com/juggler-ai/juggler/blob/main/docs/extension_tutorial.md))
- Node.js is not required to load the extension; Juggler imports the `juggler/*`
  modules itself

### Link and run

```bash
juggler ext validate .
juggler ext link .
```

Then open Juggler. Editing any file hot-reloads the extension in connected
viewers; a reload is logged by Juggler's plugin watcher.

To unlink, remove the symlink from Juggler's `extensions/` directory.

### Project layout

```
tinyfish-search/
├── juggler.extension.json          # extension manifest
├── search-backends/
│   └── tinyfish-backend.js         # the Search Backend capability
├── README.md
├── LICENSE
└── .gitignore
```

The manifest declares:

- extension id `@local/tinyfish-search`
- `engineApi` `^1.3.0` (the minimum for `provides.searchBackends`)
- permission `network.http:api.search.tinyfish.ai`
- one secret setting, `api_key`
- the `searchBackends` glob `search-backends/*-backend.js`

The backend's `MANIFEST.id` is `tinyfish`. Juggler stores the enabled backend
as `@local/tinyfish-search/tinyfish`; changing either the extension id or the
backend id drops it from the saved search order.

### Verify changes

```bash
juggler ext validate .
```

This runs the same admission check Juggler runs at load: required manifest
fields, `engineApi` compatibility, and that every `provides` glob resolves to
real files.

Then smoke-test in Juggler:

1. Make sure **TinyFish Search** is switched on under **Settings → Web search**.
2. Ask a question that triggers `WebSearch`.
3. Check that the result says it came from TinyFish Search.

### Notes from testing

- TinySearch ignores unrecognised query parameters. Sending `count=2` still
  returned 10 results, which is why the backend requests one page and slices
  the mapped results to `count`.
- TinySearch `page` accepts 0–10 and returns a `page` field in the response.
- A nonsense query still returned 10 results. An empty `results` array is rare
  in practice, but the backend treats it as "nothing found", not an error.
- TinySearch `401` bodies look like
  `{"error":{"code":"INVALID_API_KEY","message":"Invalid or expired API key"}}`.
- Omitting `location` and `language` means TinyFish applies its US / English
  defaults. The Juggler UI locale is not sent.
- The backend maps `402` and `429` to `SearchBlockedError`, so Juggler rests
  the backend and tries the next one. `401` and other unexpected statuses are
  plain errors.
- The `api_key` setting is stored in Juggler's credential store under
  `ext:@local/tinyfish-search:api_key`, not in the extension's plain-text
  settings file.

### Deferred ideas

- Follow the Juggler UI locale with `getLocale()` from `juggler/i18n`
  (unverified in the engine realm where backends run)
- Pagination beyond page 0
- Per-call `domain_type`, `purpose`, and date filters via a context-item tool
  rather than backend settings

## Documentation

Juggler:

- [Writing Juggler extensions](https://github.com/juggler-ai/juggler/blob/main/docs/extension_guide.md)
- [Extension tutorial](https://github.com/juggler-ai/juggler/blob/main/docs/extension_tutorial.md)
- [Search Backend SDK](https://github.com/juggler-ai/juggler/blob/main/web/sdk/search-backend.js)
- [Example extensions](https://github.com/juggler-ai/juggler/tree/main/examples/extensions)
- [Juggler](https://juggler.studio/)

TinyFish:

- [TinySearch API reference](https://docs.tinyfish.ai/tinysearch/api/search)
- [TinySearch overview](https://docs.tinyfish.ai/tinysearch)
- [TinyFish authentication](https://docs.tinyfish.ai/authentication)
- [TinyFish API keys](https://agent.tinyfish.ai/api-keys)

## License

MIT. See [LICENSE](LICENSE).
