// The dev host: a stand-in for Dialpad, for running the iframe panel locally without Dialpad.
//
// The SDK draws it (`mountDevHost()`), so this app's host is the same as every other app's on the
// SDK: the same controls, labels and element ids, and the same Playwright helpers
// (`@dialpad/dialapp-external-sdk/testing/playwright`). This file only names the app's part: the
// page's heading and the server endpoint that answers with the iframe panel's page URL and a mock
// idtoken made by `server/acme_dialpad_rightbar/dialpad/idtoken.py`, which the server serves in
// local mode only.
//
// The host frames the panel at the right sidebar's width or, with `?dpe`, at DPE's, and answers the
// SDK's `init` and `get/user` like Dialpad does. Connect opens the fake authorize URL in a popup (a
// page marked as fake, with an Authorize button) and, like the desktop app, never replies, so the
// SDK's polling completes the connection once Authorize is pressed. Its buttons change the contact
// without reloading the panel, step a call through its states, and switch light and dark. Around the
// panel it shows what Dialpad shows as the panel drives it: the header's Refresh button, the panel
// menu, toasts, the linked record, and, during a call, the More Info section with the
// `rightbar_replaces_call_context` flag (chapter 14 of the guide). Playwright tests drive the same
// host through `window.mockHost`, which the SDK declares.
import { mountDevHost } from '@dialpad/dialapp-external-sdk/testing';

/** Where the server runs in local mode; the server allows this page's origin by CORS. */
const SERVER = 'http://localhost:8000';

await mountDevHost({
  frameUrl: `${SERVER}/dev/frame-url`,
  title: 'Acme for Dialpad: dev host',
});
