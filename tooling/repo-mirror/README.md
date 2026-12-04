# repo-mirror

Serves the three read-only services this app would otherwise take from
Zotero's servers: translator and style updates, and spell-check dictionaries.

Nothing here is required for the app to run. It exists so that a build handed
to more than a few people is not leaning on infrastructure someone else pays
for -- `/repo/` is bandwidth on Zotero's side, and a fork that sends it real
traffic is a terms question as much as a technical one. The sources are all
public and openly licensed; mirroring them is the intended way to do this.

| Served | From | Licence |
|---|---|---|
| `/repo/updated` | github.com/zotero/translators | AGPL-3.0 |
| `/repo/updated` | github.com/citation-style-language/styles | CC BY-SA 3.0 |
| `/dictionaries/` | Mozilla's dictionary add-ons | per-dictionary, open |

## Use it

```bash
node tooling/repo-mirror/sync.mjs          # fetch the sources into ./data
node tooling/repo-mirror/serve.mjs 8080    # serve them
```

Then point a build at it, without rebuilding:

```
extensions.zotero.repositoryURL    http://localhost:8080/repo/
extensions.zotero.dictionaries.url http://localhost:8080/dictionaries/
```

or set `REPOSITORY_URL` and `DICTIONARIES_URL` in `platform/resource/config.mjs`
for a build that ships pointing at your own host.

`sync.mjs` is a cron job -- run it nightly. `serve.mjs` holds the corpus in
memory and reads nothing per request, so it costs a few hundred MB of RSS and
no disk I/O.

## Why this is not a bucket of static files

`/repo/updated` takes `?last=<unix timestamp>` and must answer with only what
changed since then. A plain object store cannot filter, so it would have to
send the whole corpus on every check -- about 12 MB per client per hour. The
filtering is the only dynamic part, and it is a timestamp comparison; anything
that runs JavaScript will do, including a CDN worker.

## The protocol, as the client actually uses it

Read out of `schema.js` (`_handleRepositoryResponse`, `_translatorXMLToFile`,
`_styleXMLToFile`) rather than from documentation, so this matches what the
app parses:

```
POST /repo/updated?last=<unix>&version=<client>[&m=<mode>]
body: styles=<urlencoded JSON [{id, updated, url?}]>
```

```xml
<xml>
  <currentTime>1700000000</currentTime>
  <translator id="<uuid>" type="4" minVersion="3.0" maxVersion=""
              browserSupport="gcsibv" lastUpdated="2021-07-12 18:01:40">
    <label>…</label>
    <creator>…</creator>
    <target>…</target>
    <priority>100</priority>
    <configOptions>{…}</configOptions>
    <displayOptions>{…}</displayOptions>
    <hiddenPrefs>{…}</hiddenPrefs>
    <detectCode><![CDATA[…]]></detectCode>
    <code><![CDATA[…]]></code>
  </translator>
  <style id="http://www.zotero.org/styles/apa" oldID="…"><![CDATA[…]]></style>
</xml>
```

Two deletions are expressed by absence rather than by a verb, which is easy to
get wrong when writing a server:

- a `<translator>` whose `<priority>` is `0` tells the client to delete its
  local copy;
- a `<style>` with no text content tells it to delete that style.

This mirror never emits either -- it only ever adds and updates -- but a client
pointed at it must still handle both, because upstream does send them.
