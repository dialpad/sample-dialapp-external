# 2. Run the demo

Run the app on your machine, with a page that stands in for Dialpad, then inside
Dialpad itself.

## Install

You need Node 26, Corepack (for pnpm 12), and Python 3.14. Node 26 doesn't
include Corepack, so `npm run bootstrap` in `client/` installs the version
`client/package.json` pins, enables it, and installs the client's dependencies. To run the server's
checks with tox, you also need [uv](https://docs.astral.sh/uv/).

```sh
nvm use                                  # reads .nvmrc (26)
cd client && npm run bootstrap

cd ../server
python3.14 -m venv .venv
.venv/bin/pip install -r requirements.txt --group dev
```

The client installs the SDK from npm, as
[`@dialpad/dialapp-external-sdk`](https://www.npmjs.com/package/@dialpad/dialapp-external-sdk).
Nothing needs Dialpad's private registry. The server installs only public packages: `requirements.txt`
has what it runs on, and the `dev` dependency group in `server/pyproject.toml`
adds the test, lint, type-check, and style tools.

### Upgrade the SDK

To move to a new SDK version, from `client/`:

1. Install it:

   ```sh
   pnpm add @dialpad/dialapp-external-sdk@<version>
   ```

   This updates the dependency in `package.json` and `pnpm-lock.yaml`.

2. Refresh the contract copy: `pnpm sync:contract`.
3. Run the client's checks: `pnpm types:check && pnpm test:run`, and
   `pnpm test:e2e` if you keep the browser tests.

**From 0.2.0 to 0.3.0:** Dialpad no longer reloads the panel when the user opens
another contact. `state.contact` changes instead. A panel that reads the contact
only when it starts must follow `state.contact`
([chapter 7](07-show-the-crm-record.md#when-the-user-opens-another-contact)).

The [contract](01-the-big-picture.md#the-contract) ships in the SDK package as
`@dialpad/dialapp-external-sdk/openapi.json`. `contract/openapi.json` is a copy,
and its `info.version` names the SDK version it describes. Step 2 refreshes it,
and `pnpm contract:ci` checks that it matches. The server uses no Dialpad library,
but if the contract changes, update the server's implementation of it in
`acme_dialpad_rightbar/dialpad/contract.py`.

## Run it locally

_Local mode_ runs everything on `http://localhost`, with a _dev host_ page that
stands in for Dialpad. In two terminals:

```sh
cd server && LOCAL_MODE=1 .venv/bin/python -m acme_dialpad_rightbar   # http://localhost:8000
cd client && pnpm dev                                                  # http://localhost:5173
```

Open <http://localhost:5173/dev-host/>. The SDK's `mountDevHost()` draws the
dev host; `client/dev-host/main.ts` only gives it the page's heading and the
server's `/dev/frame-url`. The dev host asks the server for a page URL with a
mock idtoken, frames the panel, and gives you buttons to:

- Change the open contact (it cycles through three).
- Change the call: ringing, connected, ended, and a new call ringing.
- Switch between light and dark.
- Press **Refresh Contact**, the refresh button in Dialpad's panel header, which
  the panel shows once you've connected. The panel looks the contact up again.
- Pick an item in the panel menu the panel set, the way Dialpad's panel menu
  does. Once you've connected, it holds **Rematch** and **Create Task**, which
  the demo answers with a toast saying they aren't implemented, and
  **Disconnect**.
- Give the app the `rightbar_replaces_call_context` flag, and see the **More
  Info** section, which stands in for Dialpad's own, follow the panel's **Hide
  More info** button during a connected call
  ([chapter 14](14-features-dialpad-turns-on.md)).
- Set where the call's context came from, a call service or an IVR, and press
  **New call service return**, to see when Dialpad takes the panel's answer.

The links at the top show the panel at 318 pixels, the right sidebar's default
width, or at 250 pixels, the width of Dialpad Everywhere. Under the panel, the
dev host lists the toasts the panel asked for, which Dialpad shows outside the
panel, and the record the panel linked, which Dialpad opens from a ↗
button in the panel's header.

<img src="images/dev-host.png" width="600" alt="The dev host after Connect: the buttons to change the contact, the call, and the theme, the Refresh Contact button, the panel menu holding Rematch, Create Task, and Disconnect, the More Info section reading No call, with its flag checkbox, call context source, and New call service return controls, the connected panel at 318 pixels showing the user and the contact with its fields prefixed Acme, and the Connected to Acme CRM toast under the panel.">

### Try Connect

1. Click **Connect**. A popup opens the demo's fake authorize page, and the panel
   shows "Waiting for you to finish connecting".
2. Click **Authorize** in the popup. The popup goes to the callback and closes.
3. The panel finds out on its next check, after 7 seconds and then every 5
   seconds. It then shows you and the open contact, with its fields prefixed
   `Acme `.
4. Click **Disconnect** and confirm.

The dev host never answers the Connect request, like the desktop app, so the
SDK's polling is what finishes Connect here.

### What local mode changes

`LOCAL_MODE=1` fills in every setting a local run needs, including a test client
secret that the dev host also uses for its mock idtoken. It changes the page's
`Content-Security-Policy` in three places: `frame-ancestors` is the dev host's
origin, `script-src` adds the Vite dev server, and `connect-src` adds its
websocket. It also adds the `/dev/frame-url` route that mints the mock idtoken.
It's configuration only; no request can turn it on.

Browsers treat `localhost` as a secure context, so the app's `Secure` cookie
works in Chrome and Firefox. Safari may not treat `localhost` as secure for
cookies; for Safari, use a trusted local certificate such as `mkcert`.

## Run it in Dialpad

You need an OAuth app that Dialpad sets up for you
([Get your app from Dialpad](#get-your-app-from-dialpad)).

1. Build the panel (`pnpm build` in `client/`), and run the server from `server/`
   without `LOCAL_MODE`, with the four required settings. `DIALPAD_CLIENT_SECRET`
   is the client secret Dialpad sends you:

   ```sh
   cd server && DIALPAD_CLIENT_SECRET=... DIALPAD_ORIGIN=https://dialpad.com \
     APP_SECRET=... BASE_URL=https://your-public-url .venv/bin/python -m acme_dialpad_rightbar
   ```

2. Make the server reachable at the sidebar URI you sent Dialpad. If the URL
   changes, ask Dialpad to update it.
3. As a company admin, open
   [Integrations settings](https://dialpad.com/adminsettings/integrations), and
   turn on **Enable this feature** for the app.
4. Open a contact in Dialpad. The panel appears, and Connect and Disconnect work
   against the real Dialpad.

The demo works in the Dialpad desktop app and the latest versions of Chrome,
Edge, Firefox, and Safari. The SDK itself supports Chrome 109 and later and the
Dialpad desktop app.

[`deployment/README.md`](../deployment/README.md) shows how to run the app as a
container on any host. The
[reference](reference.md#the-servers-environment-variables) lists every
environment variable the server reads.

### Get your app from Dialpad

Ask your Dialpad contact for an OAuth app for your panel, and send them:

| What you send  | Details                                                                                                                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name           | The name users see in the right sidebar and on the Integrations settings page. Pick a name that differs from the sections Dialpad's sidebar has, such as "Notes".                                                                     |
| Description    | One line.                                                                                                                                                                                                                             |
| Contacts       | A support email, and a developer's name and email.                                                                                                                                                                                    |
| Sidebar URI    | The HTTPS URL of your panel page, with no query string: Dialpad adds `?idtoken=…`. Give the exact URL your server serves the page at, including any trailing slash. Dialpad accepts the panel's messages only from that URL's origin. |
| Two SVG icons  | One for the panel's section in the right sidebar, and one for the Integrations settings page.                                                                                                                                         |
| Dialpad scopes | Only if your server calls Dialpad's API ([chapter 8](08-call-dialpad.md)). The API key in the idtoken gets exactly these scopes, so ask for only what your app needs.                                                                 |
| Flags          | Only for a feature Dialpad turns on for your app ([chapter 14](14-features-dialpad-turns-on.md)). Say what your panel does with it.                                                                                                   |

Dialpad needs no redirect URIs: your users connect to your service with your own
OAuth ([chapter 6](06-connect-to-the-crm.md)), not Dialpad's.

Dialpad sends you back:

- **A client ID**, which names your app to Dialpad. Quote it when you ask Dialpad
  about your app; your server doesn't use it.
- **A client secret**, through a secure channel. It's your server's
  `DIALPAD_CLIENT_SECRET`, for decoding the idtoken
  ([The four secrets](01-the-big-picture.md#the-four-secrets)). Keep it in your
  secret store, never in your code.

Your app starts private: only the companies Dialpad installs it for can turn it
on, starting with yours. When you and Dialpad agree it's ready, Dialpad makes it
public, and every company can turn it on. In both cases, a company admin turns
on the app on the Integrations settings page, and an office admin can turn it on
for one office. Users on Dialpad's Pro and Enterprise plans then see your panel
in the right sidebar.

## In this demo

The fake authorize page, the `Acme ` prefix, and the dev host exist only for the
demo. [Chapter 11](11-from-demo-to-your-app.md) lists what to replace.

---

**Previous:** [1. The big picture](01-the-big-picture.md) ·
**Next:** [3. Load the panel page](03-load-the-panel-page.md) ·
[Contents](../README.md#the-guide)
